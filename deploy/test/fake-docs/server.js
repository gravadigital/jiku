'use strict';

/*
 * Fake jiku-docs module for the local stack and the end-to-end tests. jiku-docs is an OPTIONAL
 * external module (not in this repository); this stands in for it at the bus boundary, the way
 * fake-idp stands in for Zitadel. Nothing of the product is mocked: the api discovers it and calls
 * it exactly as it would the real module.
 *
 * What it does, as the real module would:
 *   - connects to NATS as the machine user `jiku-docs` (role `docs` -> auth-callout template
 *     docs.yaml): a token from the identity provider with the jwt-bearer grant, the sentinel creds
 *     and the inbox prefix the callout authorizes (`_INBOX.<hash(sub)>`);
 *   - serves the NATS micro services `jiku-docs-queries` and `jiku-docs-commands` on
 *     `{instance}.*.jiku-docs-{queries|commands}.v1.>` (they answer `$SRV.PING`, which is how the api
 *     tells whether the module is alive);
 *   - registers itself in the JetStream KV `JIKU_MODULES`, key `docs`
 *     (_jflow/apis/jiku-modules.asyncapi.yaml).
 *
 * What it answers (no persistence):
 *   - `shares.resolve` with FAKE_DOCS_SHARE_TOKEN: one fixed shared document;
 *   - `shares.resolve` with any other token: `share_not_found`;
 *   - the list and search queries the frontends make while rendering: an empty, valid reply;
 *   - `documents.get` of FAKE_DOCS_PUBLIC_DOCUMENT_ID: one fixed `public` document with one attachment,
 *     to any identity (the real module also checks the project of a client user: #636 leaves that
 *     rule to jiku-docs), and `attachments.{its attachment}.request-download`: a download ticket;
 *   - `documents.get` of FAKE_DOCS_DIAGRAM_DOCUMENT_ID: one fixed `public` document whose content has
 *     `mermaid` code blocks (a flowchart, a sequence diagram and one with a syntax error) and a
 *     plain code block, with every field the internal app reads, to any identity; its version 1
 *     (`documents.get` with `version: 1`, and both in `documents.versions.list`) has another diagram; and
 *     `documents.{that id}.lock` / `.unlock`: an edit lock for the session that asks, so the editor
 *     and its preview open (#781). Nothing is saved: every other command still fails;
 *   - `documents.get` of FAKE_DOCS_DENIED_DOCUMENT_ID: `permission_denied`, to any identity (how the
 *     real module could refuse a document the person may not read; the portal answers it as one that
 *     does not exist, #683);
 *   - `documents.get` of any other id / `folders.get`: `document_not_found` / `folder_not_found`;
 *   - every other method, and every command (writes): `internal_error` (the api answers it as a
 *     module error; nothing crashes).
 *
 * For the end-to-end tests it also serves HTTP on FAKE_DOCS_TEST_PORT: `GET /test/calls` lists the
 * last CALLS_KEPT calls it received, `{ seq, kind, method, actor: { id, roles } | null, answered }`,
 * newest last — how the tests see in whose name the api called the module (#636); `answered` is
 * `success` or the error code it replied (#683). `seq` numbers every call
 * since the module started (1, 2, …) and never repeats: a test takes the last `seq` before acting and
 * keeps the calls above it, which still works once the list is full and drops its oldest calls
 * (#687; its length stops growing then). No content, token or other claim is kept.
 */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const { connect, credsAuthenticator, tokenAuthenticator, JSONCodec } = require('nats');

const NATS_URL = process.env.NATS_URL || 'nats://nats:4222';
const NATS_CREDS = process.env.NATS_CREDS;
const INSTANCE = process.env.NATS_INSTANCE || 'local';
const ISSUER = (process.env.ZITADEL_ISSUER_URL || 'http://fake-idp:9400').replace(/\/$/, '');
const PROJECT_ID = process.env.ZITADEL_PROJECT_ID || 'jiku-project';
const KEY_FILE = process.env.ZITADEL_SERVICE_USER_KEY || '/idp-keys/jiku-docs.json';
const SERVICE_NAME = 'jiku-docs';
const PROTOCOL = 'v1';
// Must match the api's SHARE_TOKEN_PATTERN (/^jds_[A-Za-z0-9_-]{43}$/), or the api answers the
// generic 404 before reaching the bus.
const SHARE_TOKEN = process.env.FAKE_DOCS_SHARE_TOKEN || 'jds_e2e-shared-document-00000000000000000000000';
const TEST_PORT = Number(process.env.FAKE_DOCS_TEST_PORT || 9500);
// ULIDs (the api refuses any other id before the bus).
const PUBLIC_DOCUMENT_ID = process.env.FAKE_DOCS_PUBLIC_DOCUMENT_ID || '01KE2E00000000000000000D0C';
const PUBLIC_ATTACHMENT_ID = process.env.FAKE_DOCS_PUBLIC_ATTACHMENT_ID || '01KE2E00000000000000000A77';
const DENIED_DOCUMENT_ID = process.env.FAKE_DOCS_DENIED_DOCUMENT_ID || '01KE2E0000000000000000DENY';
const PUBLIC_DOCUMENT = {
  id: PUBLIC_DOCUMENT_ID,
  title: 'Documento público de prueba',
  version: 1,
  visibility: 'public',
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  content: '# Documento público de prueba\n\nContenido servido por el módulo jiku-docs falso.',
  attachments: [
    { id: PUBLIC_ATTACHMENT_ID, documentId: PUBLIC_DOCUMENT_ID, fileName: 'prueba.txt', mimeType: 'text/plain', sizeBytes: 5 },
  ],
};
const DIAGRAM_DOCUMENT_ID = process.env.FAKE_DOCS_DIAGRAM_DOCUMENT_ID || '01KE2E000000000000000D1AGR';
const DIAGRAM_CONTENT = [
  '# Documento con diagramas',
  '',
  'Flujo:',
  '',
  '```mermaid',
  'flowchart LR',
  '  Pedido[Pedido] --> Revision{Revisión}',
  '  Revision -->|aprobado| Entrega[Entrega]',
  '  Revision -->|rechazado| Pedido',
  '  Entrega --> Cierre[Cierre del pedido]',
  '```',
  '',
  'Secuencia:',
  '',
  '```mermaid',
  'sequenceDiagram',
  '  Cliente->>Portal: Abre el documento',
  '  Portal-->>Cliente: Muestra el diagrama',
  '```',
  '',
  'Con error:',
  '',
  '```mermaid',
  'flowchart LR',
  '  Inicio --',
  '```',
  '',
  'Código:',
  '',
  '```js',
  'const respuesta = 42;',
  '```',
  '',
].join('\n');
// Its previous version: another diagram, to open «una versión anterior» (#781).
const DIAGRAM_PREVIOUS_CONTENT = [
  '# Documento con diagramas',
  '',
  'Borrador:',
  '',
  '```mermaid',
  'flowchart TD',
  '  Borrador[Borrador del flujo] --> Pendiente[Pendiente de revisión]',
  '```',
  '',
].join('\n');
const DIAGRAM_DOCUMENT = {
  id: DIAGRAM_DOCUMENT_ID,
  title: 'Documento con diagramas',
  path: '/pruebas/diagramas.md',
  folderId: '01KE2E00000000000000000F01',
  fileName: 'diagramas.md',
  version: 2,
  checksum: `sha256:${crypto.createHash('sha256').update(DIAGRAM_CONTENT).digest('hex')}`,
  sizeBytes: Buffer.byteLength(DIAGRAM_CONTENT),
  visibility: 'public',
  createdAt: '2026-11-30T12:00:00.000Z',
  createdBy: 'jiku-docs',
  createdByName: null,
  updatedAt: '2026-11-30T12:00:00.000Z',
  updatedBy: 'jiku-docs',
  updatedByName: null,
  clients: [],
  projects: [],
  clientRefs: [],
  projectRefs: [],
  relations: { clients: [], projects: [], requirements: [], tasks: [] },
  topics: [],
  lock: null,
  content: DIAGRAM_CONTENT,
  attachments: [],
};
const DIAGRAM_PREVIOUS_DOCUMENT = {
  ...DIAGRAM_DOCUMENT,
  version: 1,
  checksum: `sha256:${crypto.createHash('sha256').update(DIAGRAM_PREVIOUS_CONTENT).digest('hex')}`,
  sizeBytes: Buffer.byteLength(DIAGRAM_PREVIOUS_CONTENT),
  updatedAt: '2026-11-29T12:00:00.000Z',
  content: DIAGRAM_PREVIOUS_CONTENT,
};
const diagramVersion = (document, kind) => ({
  version: document.version,
  checksum: document.checksum,
  sizeBytes: document.sizeBytes,
  author: document.updatedBy,
  authorName: null,
  kind,
  protected: false,
  via: 'service',
  sessionId: null,
  message: null,
  createdAt: document.updatedAt,
});
const DIAGRAM_VERSIONS = [diagramVersion(DIAGRAM_DOCUMENT, 'update'), diagramVersion(DIAGRAM_PREVIOUS_DOCUMENT, 'create')];
const DOWNLOAD_URL = process.env.FAKE_DOCS_DOWNLOAD_URL || 'http://storage.localhost:9000/fake-docs/prueba.txt';
const CALLS_KEPT = 200;
const calls = [];
let lastSeq = 0;

function record(kind, method, body, reply) {
  const actor = body && body.actor && typeof body.actor === 'object' ? body.actor : null;
  lastSeq += 1;
  const answered = reply.status === 'success' ? 'success' : reply.errorCode;
  calls.push({ seq: lastSeq, kind, method, actor: actor ? { id: actor.id, roles: actor.roles } : null, answered });
  if (calls.length > CALLS_KEPT) calls.shift();
}

const DOCUMENT = {
  shareId: 'fake-share-1',
  documentId: 'fake-document-1',
  title: process.env.FAKE_DOCS_TITLE || 'Documento compartido de prueba',
  version: 1,
  html: '<h1>Documento compartido de prueba</h1><p>Contenido servido por el módulo jiku-docs falso.</p>',
};

const log = (message) => console.log(`fake-docs: ${message}`);
const jc = JSONCodec();
const b64url = (value) => Buffer.from(value).toString('base64url');

/** sha256, base32 (RFC 4648, no padding), lowercase, first 16 chars: same as the callout. */
function inboxPrefix(userId) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of crypto.createHash('sha256').update(userId).digest()) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return `_INBOX.${out.slice(0, 16).toLowerCase()}`;
}

/** jwt-bearer grant, like packages/zitadel-auth. */
async function fetchToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: key.keyId }));
  const payload = b64url(JSON.stringify({ iss: key.userId, sub: key.userId, aud: ISSUER, iat: now, exp: now + 300 }));
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${payload}`).sign(key.key);
  const response = await fetch(`${ISSUER}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      // The project audience: the auth-callout refuses a token without it (#626, DEC-T35).
      scope: `openid profile urn:zitadel:iam:org:projects:roles urn:zitadel:iam:org:project:id:${PROJECT_ID}:aud`,
      assertion: `${header}.${payload}.${b64url(signature)}`,
    }),
  });
  if (!response.ok) throw new Error(`token endpoint answered ${response.status}`);
  const body = await response.json();
  return { token: body.access_token, expiresIn: body.expires_in || 3600 };
}

const success = (data) => ({ status: 'success', data });
const failure = (errorCode, errorMessage) => ({ status: 'failure', errorCode, errorMessage });

// Reads the frontends do while rendering their screens (documents, folders, topics, shares,
// versions): an empty page, `{ items, page: { limit, returned } }` (DocsPageInfo in api.openapi.yaml).
const LIST_METHODS = new Set(['documents.list', 'folders.list', 'topics.list', 'shares.list', 'documents.versions.list']);

function emptyPage(body) {
  const requested = body && body.page && Number(body.page.limit);
  const page = { limit: requested > 0 ? requested : 50, returned: 0 };
  if (body && body.count === true) page.total = 0;
  return success({ items: [], page });
}

function answerQuery(method, body) {
  if (method === 'shares.resolve') {
    return body && body.token === SHARE_TOKEN ? success(DOCUMENT) : failure('share_not_found', 'Share not found');
  }
  if (method === 'documents.versions.list' && body && body.filter && body.filter.documentId === DIAGRAM_DOCUMENT_ID) {
    return success({ items: DIAGRAM_VERSIONS, page: { limit: 50, returned: DIAGRAM_VERSIONS.length } });
  }
  if (LIST_METHODS.has(method)) return emptyPage(body);
  // No `page` in these two (DocsSearchResponse and the suggested relations).
  if (method === 'documents.search' || method === 'documents.suggest-relations') return success({ items: [] });
  // There is nothing to read: the not-found codes the api maps to 404.
  if (method === 'documents.get' && body && body.id === PUBLIC_DOCUMENT_ID) return success(PUBLIC_DOCUMENT);
  if (method === 'documents.get' && body && body.id === DIAGRAM_DOCUMENT_ID) {
    return success(Number(body.version) === 1 ? DIAGRAM_PREVIOUS_DOCUMENT : DIAGRAM_DOCUMENT);
  }
  if (method === 'documents.get' && body && body.id === DENIED_DOCUMENT_ID) return failure('permission_denied', 'Permission denied');
  if (method === 'documents.get') return failure('document_not_found', 'Document not found');
  if (method === 'folders.get') return failure('folder_not_found', 'Folder not found');
  return failure('internal_error', `fake jiku-docs does not implement ${method}`);
}

function answerCommand(method, body) {
  // The edit lock of the diagram document, so the editor and its preview open (#781).
  if (method === `documents.${DIAGRAM_DOCUMENT_ID}.lock`) {
    const ttl = body && Number(body.ttlSeconds) > 0 ? Number(body.ttlSeconds) : 120;
    return success({
      id: DIAGRAM_DOCUMENT_ID,
      sessionId: body && body.sessionId,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    });
  }
  if (method === `documents.${DIAGRAM_DOCUMENT_ID}.unlock`) return success({ id: DIAGRAM_DOCUMENT_ID });
  if (method === `attachments.${PUBLIC_ATTACHMENT_ID}.request-download`) {
    return success({ id: PUBLIC_ATTACHMENT_ID, downloadUrl: DOWNLOAD_URL, expiresIn: 300 });
  }
  return failure('internal_error', `fake jiku-docs does not implement ${method}`);
}

function serveTestEndpoints() {
  http
    .createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/test/calls') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(calls));
      }
      res.writeHead(404).end();
    })
    .listen(TEST_PORT, () => log(`test endpoints on :${TEST_PORT}`));
}

function addService(nc, kind, answer) {
  return nc.services
    .add({ name: `${SERVICE_NAME}-${kind}`, version: '1.0.0', description: `fake jiku-docs ${kind}` })
    .then((service) => {
      service.addEndpoint('all', {
        subject: `${INSTANCE}.*.${SERVICE_NAME}-${kind}.${PROTOCOL}.>`,
        handler: (error, msg) => {
          if (error) return log(`${kind} endpoint error: ${error.message}`);
          const method = msg.subject.split('.').slice(4).join('.');
          let body = null;
          try {
            body = msg.data.length ? jc.decode(msg.data) : null;
          } catch {
            return msg.respond(jc.encode(failure('invalid_fields', 'Invalid JSON')));
          }
          // The token is never logged, as the real module would not.
          log(`${kind} ${method}`);
          const reply = answer(method, body);
          record(kind, method, body, reply);
          msg.respond(jc.encode(reply));
        },
      });
      return service;
    });
}

async function waitForKey() {
  for (;;) {
    try {
      return JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
    } catch {
      log(`waiting for ${KEY_FILE}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

async function main() {
  serveTestEndpoints();
  const key = await waitForKey();
  let current = await fetchToken(key);
  // fake-idp tokens last hours; renew at half life so a reconnection never presents an expired one.
  setInterval(async () => {
    try {
      current = await fetchToken(key);
    } catch (error) {
      log(`could not renew the token: ${error.message}`);
    }
  }, Math.max(60, current.expiresIn / 2) * 1000).unref();

  const nc = await connect({
    servers: NATS_URL,
    name: 'fake-jiku-docs',
    inboxPrefix: inboxPrefix(key.userId),
    authenticator: [
      ...(NATS_CREDS ? [credsAuthenticator(fs.readFileSync(NATS_CREDS))] : []),
      tokenAuthenticator(() => current.token),
    ],
    maxReconnectAttempts: -1,
  });
  log(`connected to ${NATS_URL} as ${key.userId}`);
  (async () => {
    for await (const status of nc.status()) log(`nats ${status.type}${status.data ? ` ${JSON.stringify(status.data)}` : ''}`);
  })();

  await addService(nc, 'queries', answerQuery);
  await addService(nc, 'commands', answerCommand);

  // Registered AFTER the services exist, so the api's first ping already finds them.
  const kv = await nc.jetstream().views.kv('JIKU_MODULES', { bindOnly: true, allow_direct: true });
  const record = { module: 'docs', serviceName: SERVICE_NAME, protocol: PROTOCOL, registeredAt: new Date().toISOString() };
  await kv.put('docs', JSON.stringify(record));
  log(`registered in JIKU_MODULES: ${JSON.stringify(record)}`);

  const stop = async () => {
    // A normal shutdown does not remove the key (contract): the api sees the module `unavailable`.
    await nc.drain().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  await nc.closed();
}

main().catch((error) => {
  console.error(`fake-docs: ${error.message}`);
  process.exit(1);
});
