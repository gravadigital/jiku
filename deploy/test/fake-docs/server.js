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
 *   - the list and search queries the frontends make while rendering: an empty, valid reply, except
 *     `documents.list` while a test has put documents with `PUT /test/documents` (below);
 *   - `documents.get` of FAKE_DOCS_PUBLIC_DOCUMENT_ID: one fixed `public` document with one attachment,
 *     to any identity (the real module also checks the project of a client user: #636 leaves that
 *     rule to jiku-docs), and `attachments.{its attachment}.request-download`: a download ticket; the
 *     attachment carries `uploadedByName` (#808), which the portal must not pass on;
 *   - `documents.get` of FAKE_DOCS_DIAGRAM_DOCUMENT_ID: one fixed `public` document whose content has
 *     `mermaid` code blocks (a flowchart, a sequence diagram and one with a syntax error) and a
 *     plain code block, with every field the internal app reads, to any identity; its version 1
 *     (`documents.get` with `version: 1`, and both in `documents.versions.list`) has another diagram
 *     (#781);
 *   - `documents.get` of FAKE_DOCS_DENIED_DOCUMENT_ID: `permission_denied`, to any identity (how the
 *     real module could refuse a document the person may not read; the portal answers it as one that
 *     does not exist, #683);
 *   - `documents.get` of any other id / `folders.get`: `document_not_found` / `folder_not_found`;
 *   - `documents.{id}.lock` / `.unlock` of FAKE_DOCS_PUBLIC_DOCUMENT_ID and FAKE_DOCS_DIAGRAM_DOCUMENT_ID:
 *     the edit reservation, always granted (`{ id, sessionId, expiresAt }` / `{ id }`), so the web can
 *     open the editor; for any other id, `document_not_found`;
 *   - every other method, and every other command (writes, saving included): `internal_error` (the
 *     api answers it as a module error; nothing crashes).
 *
 * For the end-to-end tests it also serves HTTP on FAKE_DOCS_TEST_PORT: `GET /test/calls` lists the
 * last CALLS_KEPT calls it received, `{ seq, kind, method, actor: { id, roles } | null, answered }`,
 * newest last — how the tests see in whose name the api called the module (#636); `answered` is
 * `success` or the error code it replied (#683). `seq` numbers every call
 * since the module started (1, 2, …) and never repeats: a test takes the last `seq` before acting and
 * keeps the calls above it, which still works once the list is full and drops its oldest calls
 * (#687; its length stops growing then). No content, token or other claim is kept.
 * `PUT /test/documents` (a JSON array of documents, `DocsDocument` of api.openapi.yaml) makes
 * `documents.list` answer them, whatever its filters, the first `page.limit` of them and `total` when it
 * asks for the count, until `DELETE /test/documents` empties the list again: how the visual
 * reference of «Documentación» shows rows (#786); while they are there, `documents.search` answers
 * those whose title contains the query (ignoring case), the first `limit` of them, as search hits:
 * how the global search of the manager finds documents (#787). The end-to-end tests run one at a time (one
 * Playwright worker), so the documents a test puts are seen only by it while it runs.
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
    // With who uploaded it, as the real module answers since #808 (DEC-60): the portal must not
    // pass the name on (DOC-30).
    { id: PUBLIC_ATTACHMENT_ID, documentId: PUBLIC_DOCUMENT_ID, fileName: 'prueba.txt', mimeType: 'text/plain', sizeBytes: 5, uploadedBy: '300000000000000001', uploadedByName: 'Ana Admin' },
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

// Documents a test put with `PUT /test/documents` (#786); empty otherwise.
let testDocuments = [];

function documentsPage(body) {
  const requested = body && body.page && Number(body.page.limit);
  const limit = requested > 0 ? requested : 50;
  const items = testDocuments.slice(0, limit);
  const page = { limit, returned: items.length };
  if (body && body.count === true) page.total = testDocuments.length;
  return success({ items, page });
}

// `documents.search` over the documents a test put (#787): `DocsSearchHit` of api.openapi.yaml.
function searchHits(body) {
  const query = String((body && body.query) || '').toLowerCase();
  const requested = body && Number(body.limit);
  const limit = requested > 0 ? requested : 20;
  const items = testDocuments
    .filter((doc) => String(doc.title || '').toLowerCase().includes(query))
    .slice(0, limit)
    .map((doc) => ({
      documentId: doc.id,
      version: doc.version || 1,
      title: doc.title,
      path: doc.path || '/',
      headingPath: [],
      snippet: '',
      score: 1,
      updatedAt: doc.updatedAt,
      updatedBy: doc.updatedBy,
      clients: doc.clients || [],
      projects: doc.projects || [],
    }));
  return success({ items });
}

function emptyPage(body) {
  const requested = body && body.page && Number(body.page.limit);
  const page = { limit: requested > 0 ? requested : 50, returned: 0 };
  if (body && body.count === true) page.total = 0;
  return success({ items: [], page });
}


// ---- Documents that live (#792) --------------------------------------------------------------
const PUBLIC_TEST_URL = (process.env.FAKE_DOCS_PUBLIC_URL || `http://localhost:${TEST_PORT}`).replace(/\/$/, '');
const WEB_URL = (process.env.JIKU_WEB_URL || 'http://localhost:3000').replace(/\/$/, '');
const DENIED_ATTACHMENT_ID = process.env.FAKE_DOCS_DENIED_ATTACHMENT_ID || '01KE2E00000000000000DENYA7';
let store = new Map();
const pendingUploads = new Map();
const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const newUlid = () => Array.from({ length: 26 }, (_, i) => (i === 0 ? '0' : ULID_ALPHABET[crypto.randomInt(32)])).join('');
const RELATION_KEYS = ['clients', 'projects', 'requirements', 'tasks'];
const flowList = (values) => `[${values.map((v) => (typeof v === 'string' ? JSON.stringify(v) : v)).join(', ')}]`;

function frontmatterOf(doc) {
  const lines = [`title: ${JSON.stringify(doc.title)}`, `visibility: ${doc.visibility}`];
  if (doc.topics.length > 0) lines.push(`topics: ${flowList(doc.topics)}`);
  const jiku = RELATION_KEYS.filter((key) => doc[key].length > 0);
  if (jiku.length > 0) {
    lines.push('jiku:');
    for (const key of jiku) lines.push(`  ${key}: ${flowList(doc[key])}`);
  }
  return `---\n${lines.join('\n')}\n---\n`;
}

/** What the web writes: `key: value` and flow lists, `jiku:` with its lists indented under it. */
function readFrontmatter(content) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) return { values: {}, body: content };
  const values = {};
  let listKey = null;
  for (const line of match[1].split(/\r?\n/)) {
    const item = /^\s*-\s*(.+)$/.exec(line);
    if (item && listKey) {
      const value = item[1].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '');
      values[listKey].push(RELATION_KEYS.includes(listKey) ? Number(value) : value);
      continue;
    }
    const pair = /^\s*([a-z]+):\s*(.*)$/.exec(line.replace(/\s+#.*$/, ''));
    listKey = null;
    if (!pair) continue;
    if (pair[2] === '') {
      // A block list follows (`projects:` and `- 12` lines), or a map (`jiku:`).
      listKey = pair[1];
      values[listKey] = [];
      continue;
    }
    const [, key, raw] = pair;
    if (raw.startsWith('[')) {
      const inner = raw.replace(/^\[|\]$/g, '').trim();
      const items = inner === '' ? [] : inner.split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
      values[key] = RELATION_KEYS.includes(key) ? items.map(Number) : items;
    } else {
      values[key] = raw.replace(/^["']|["']$/g, '');
    }
  }
  return { values, body: content.slice(match[0].length) };
}

function normalizeStored(input) {
  const now = new Date().toISOString();
  const doc = {
    id: input.id,
    title: input.title || 'Documento de prueba',
    version: input.version || 1,
    visibility: input.visibility || 'internal',
    topics: input.topics || [],
    body: input.body !== undefined ? input.body : `# ${input.title || 'Documento de prueba'}\n`,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    updatedBy: input.updatedBy,
    updatedByName: input.updatedByName,
    lockedBy: input.lockedBy || null,
    deny: Boolean(input.deny),
    attachments: (input.attachments || []).map((a) => ({
      id: a.id,
      documentId: input.id,
      fileName: a.fileName,
      mimeType: a.mimeType || 'application/octet-stream',
      sizeBytes: a.sizeBytes || 1,
      link: `${WEB_URL}/docs/attachments/${a.id}`,
      uploadedBy: a.uploadedBy || 'fake',
      // Who uploaded it, by name (#808, DEC-60): what a test puts, or the uploader's name, resolved
      // like `updatedByName`. A test that leaves it out (the key absent) gets an attachment without
      // it, as a module older than the field answers; `null` is a name the module cannot resolve.
      ...('uploadedByName' in a ? { uploadedByName: a.uploadedByName } : {}),
      createdAt: a.createdAt || now,
      deny: Boolean(a.deny),
    })),
  };
  for (const key of RELATION_KEYS) doc[key] = (input[key] || []).map(Number);
  return doc;
}

const publicAttachment = ({ deny, ...attachment }) => attachment;

function detailOf(doc) {
  const lock = doc.lockedBy
    ? { sessionId: '01KE2E000000000000000LOCK0', holder: doc.lockedBy.holder || 'someone', holderName: doc.lockedBy.holderName, via: 'human', expiresAt: new Date(Date.now() + 120000).toISOString() }
    : null;
  return {
    id: doc.id,
    title: doc.title,
    version: doc.version,
    visibility: doc.visibility,
    path: '/',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy,
    updatedByName: doc.updatedByName,
    content: frontmatterOf(doc) + doc.body,
    topics: doc.topics,
    clients: doc.clients,
    projects: doc.projects,
    relations: { clients: doc.clients, projects: doc.projects, requirements: doc.requirements, tasks: doc.tasks },
    lock,
    attachments: doc.attachments.map(publicAttachment),
  };
}

const listItemOf = (doc) => {
  const { content, lock, attachments, relations, ...item } = detailOf(doc);
  return item;
};

const asList = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]).map(Number);

function matchesFilters(doc, body) {
  const filters = (body && (body.filter || body.filters)) || {};
  const checks = [
    ['projectId', 'projects'], ['projects', 'projects'], ['clientId', 'clients'], ['clients', 'clients'],
    ['requirementId', 'requirements'], ['requirements', 'requirements'], ['taskId', 'tasks'], ['tasks', 'tasks'],
  ];
  for (const [field, key] of checks) {
    const wanted = asList(filters[field]);
    if (wanted.length > 0 && !wanted.some((id) => doc[key].includes(id))) return false;
  }
  return true;
}

function storedPage(body) {
  const requested = body && body.page && Number(body.page.limit);
  const limit = requested > 0 ? requested : 50;
  const all = [...store.values()].filter((doc) => matchesFilters(doc, body)).map(listItemOf);
  const items = all.slice(0, limit);
  const page = { limit, returned: items.length };
  if (body && body.count === true) page.total = all.length;
  return success({ items, page });
}

function storedHits(body) {
  const query = String((body && body.query) || '').toLowerCase();
  const requested = body && Number(body.limit);
  const limit = requested > 0 ? requested : 20;
  const items = [...store.values()]
    .filter((doc) => doc.title.toLowerCase().includes(query))
    .slice(0, limit)
    .map((doc) => ({
      documentId: doc.id, version: doc.version, title: doc.title, path: '/', headingPath: [], snippet: '',
      score: 1, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy, clients: doc.clients, projects: doc.projects,
    }));
  return success({ items });
}

/** The checks every write of a stored document makes, in the module's order. */
function writeRefusal(doc, baseVersion, { checkVersion = true } = {}) {
  if (doc.deny) return failure('permission_denied', 'Permission denied');
  if (doc.lockedBy) {
    return { ...failure('document_locked', 'Document locked'), errorDetails: { holder: doc.lockedBy.holder || 'someone', holderName: doc.lockedBy.holderName, via: 'human', expiresAt: new Date(Date.now() + 120000).toISOString() } };
  }
  if (checkVersion && baseVersion !== doc.version) {
    return { ...failure('version_conflict', 'Version conflict'), errorDetails: { currentVersion: doc.version } };
  }
  return null;
}

function saved(doc, actor) {
  doc.version += 1;
  doc.updatedAt = new Date().toISOString();
  doc.updatedBy = actor && actor.id;
  doc.updatedByName = actor && (actor.name || actor.username);
}

function answerStoredCommand(method, body) {
  const actor = body && body.actor;
  const docMatch = /^documents\.([0-9A-Z]{26})\.(lock|unlock|update|relations\.update)$/.exec(method);
  if (docMatch && store.has(docMatch[1])) {
    const doc = store.get(docMatch[1]);
    const action = docMatch[2];
    if (action === 'lock') {
      const refused = writeRefusal(doc, null, { checkVersion: false });
      if (refused) return refused;
      return success({ id: doc.id, sessionId: body.sessionId, expiresAt: new Date(Date.now() + 120000).toISOString() });
    }
    if (action === 'unlock') return success({ id: doc.id });
    const refused = writeRefusal(doc, body && body.baseVersion);
    if (refused) return refused;
    if (action === 'update') {
      const { values, body: text } = readFrontmatter(String(body.content || ''));
      if (values.title) doc.title = values.title;
      if (values.visibility) doc.visibility = values.visibility;
      doc.topics = values.topics || [];
      for (const key of RELATION_KEYS) doc[key] = values[key] || [];
      doc.body = text;
      saved(doc, actor);
      return success({ id: doc.id, version: doc.version });
    }
    for (const key of RELATION_KEYS) {
      const add = (body.add && body.add[key]) || [];
      const remove = (body.remove && body.remove[key]) || [];
      doc[key] = [...doc[key].filter((id) => !remove.includes(id)), ...add.filter((id) => !doc[key].includes(id))];
    }
    saved(doc, actor);
    return success({ id: doc.id, version: doc.version, relations: { clients: doc.clients, projects: doc.projects, requirements: doc.requirements, tasks: doc.tasks } });
  }
  if (method === 'attachments.request-upload' && body && store.has(body.documentId)) {
    const doc = store.get(body.documentId);
    if (doc.deny) return failure('permission_denied', 'Permission denied');
    const id = body.id || newUlid();
    pendingUploads.set(id, { documentId: doc.id, fileName: body.fileName, mimeType: body.mimeType, sizeBytes: body.fileSize, received: false, uploadedBy: actor && actor.id, uploadedByName: actor ? actor.name || actor.username || null : null });
    return success({ id, uploadUrl: `${PUBLIC_TEST_URL}/test/uploads/${id}`, expiresIn: 300, link: `${WEB_URL}/docs/attachments/${id}` });
  }
  const attachment = /^attachments\.([0-9A-Z]{26})\.(confirm|request-download|delete)$/.exec(method);
  if (attachment) {
    const [, id, action] = attachment;
    if (action === 'confirm' && pendingUploads.has(id)) {
      const upload = pendingUploads.get(id);
      if (!upload.received) return failure('upload_not_found', 'Upload not found');
      pendingUploads.delete(id);
      const doc = store.get(upload.documentId);
      if (doc) doc.attachments.push(normalizeStored({ id: doc.id, attachments: [{ id, ...upload, createdAt: new Date().toISOString() }] }).attachments[0]);
      return success({ id, status: 'ready' });
    }
    if (action === 'delete' && id === PUBLIC_ATTACHMENT_ID) return success({ id });
    if (action === 'delete' && id === DENIED_ATTACHMENT_ID) return failure('permission_denied', 'Permission denied');
    for (const doc of store.values()) {
      const index = doc.attachments.findIndex((a) => a.id === id);
      if (index === -1) continue;
      if (action === 'request-download') return success({ id, downloadUrl: DOWNLOAD_URL, expiresIn: 300 });
      if (action === 'delete') {
        if (doc.attachments[index].deny || doc.deny) return failure('permission_denied', 'Permission denied');
        doc.attachments.splice(index, 1);
        return success({ id });
      }
    }
    if (action === 'delete') return failure('attachment_not_found', 'Attachment not found');
  }
  return null;
}

function answerStoredQuery(method, body) {
  if (method === 'documents.get' && body && store.has(body.id)) return success(detailOf(store.get(body.id)));
  if (method === 'documents.list' && store.size > 0 && testDocuments.length === 0) return storedPage(body);
  if (method === 'documents.search' && store.size > 0 && testDocuments.length === 0) return storedHits(body);
  return null;
}

function answerQuery(method, body) {
  const stored = answerStoredQuery(method, body);
  if (stored) return stored;
  if (method === 'shares.resolve') {
    return body && body.token === SHARE_TOKEN ? success(DOCUMENT) : failure('share_not_found', 'Share not found');
  }
  if (method === 'documents.versions.list' && body && body.filter && body.filter.documentId === DIAGRAM_DOCUMENT_ID) {
    return success({ items: DIAGRAM_VERSIONS, page: { limit: 50, returned: DIAGRAM_VERSIONS.length } });
  }
  if (method === 'documents.list' && testDocuments.length > 0) return documentsPage(body);
  if (method === 'documents.search' && testDocuments.length > 0) return searchHits(body);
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

// The edit reservation of the two fixed documents (`DocsLock` and the unlock reply of
// api.openapi.yaml): it is always granted, for `ttlSeconds` (30..300, 120 when absent), and no
// state is kept, so taking it again renews it, as the real module does for the same `sessionId`.
// Without it the web could never open the editor in the local stack (requirement 134).
const DEFAULT_LOCK_TTL_SECONDS = 120;

// The public document and the one with diagrams, whose editor preview draws them (#781).
const LOCKABLE_DOCUMENT_IDS = new Set([PUBLIC_DOCUMENT_ID, DIAGRAM_DOCUMENT_ID]);

function answerLock(id, body) {
  if (!LOCKABLE_DOCUMENT_IDS.has(id)) return failure('document_not_found', 'Document not found');
  const sessionId = body && typeof body.sessionId === 'string' ? body.sessionId : null;
  if (!sessionId) return failure('invalid_fields', 'sessionId is required');
  const ttl = body && Number.isInteger(body.ttlSeconds) ? body.ttlSeconds : DEFAULT_LOCK_TTL_SECONDS;
  return success({ id, sessionId, expiresAt: new Date(Date.now() + ttl * 1000).toISOString() });
}

function answerUnlock(id) {
  if (!LOCKABLE_DOCUMENT_IDS.has(id)) return failure('document_not_found', 'Document not found');
  return success({ id });
}

function answerCommand(method, body) {
  const stored = answerStoredCommand(method, body);
  if (stored) return stored;
  if (method === `attachments.${PUBLIC_ATTACHMENT_ID}.request-download`) {
    return success({ id: PUBLIC_ATTACHMENT_ID, downloadUrl: DOWNLOAD_URL, expiresIn: 300 });
  }
  const lock = /^documents\.([0-9A-Z]{26})\.(lock|unlock)$/.exec(method);
  if (lock) return lock[2] === 'lock' ? answerLock(lock[1], body) : answerUnlock(lock[1]);
  return failure('internal_error', `fake jiku-docs does not implement ${method}`);
}

function serveTestEndpoints() {
  http
    .createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/test/calls') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(calls));
      }
      if (req.url === '/test/documents' && req.method === 'DELETE') {
        testDocuments = [];
        return res.writeHead(204).end();
      }
      if (req.url === '/test/documents' && req.method === 'PUT') {
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        return req.on('end', () => {
          try {
            const documents = JSON.parse(raw);
            if (!Array.isArray(documents)) throw new Error('not an array');
            testDocuments = documents;
            res.writeHead(204).end();
          } catch (error) {
            res.writeHead(400, { 'Content-Type': 'text/plain' }).end(String(error.message));
          }
        });
      }
      // CORS for the browser's PUT of an upload (the web runs on another origin).
      const uploadMatch = /^\/test\/uploads\/([0-9A-Z]{26})$/.exec(req.url);
      if (uploadMatch) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'PUT, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', '*');
        if (req.method === 'OPTIONS') return res.writeHead(204).end();
        if (req.method === 'PUT') {
          req.resume();
          return req.on('end', () => {
            const upload = pendingUploads.get(uploadMatch[1]);
            if (!upload) return res.writeHead(403).end();
            upload.received = true;
            res.writeHead(200).end();
          });
        }
      }
      if (req.url === '/test/store' && req.method === 'DELETE') {
        store = new Map();
        pendingUploads.clear();
        return res.writeHead(204).end();
      }
      if (req.url === '/test/store' && req.method === 'PUT') {
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        return req.on('end', () => {
          try {
            const documents = JSON.parse(raw);
            if (!Array.isArray(documents)) throw new Error('not an array');
            store = new Map(documents.map((doc) => [doc.id, normalizeStored(doc)]));
            res.writeHead(204).end();
          } catch (error) {
            res.writeHead(400, { 'Content-Type': 'text/plain' }).end(String(error.message));
          }
        });
      }
      const storeMatch = /^\/test\/store\/([0-9A-Z]{26})(\/bump|\/attachments\/([0-9A-Z]{26}))?$/.exec(req.url);
      if (storeMatch && store.has(storeMatch[1])) {
        const doc = store.get(storeMatch[1]);
        if (req.method === 'GET' && !storeMatch[2]) {
          const { lockedBy, deny, ...state } = doc;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ...state, content: frontmatterOf(doc) + doc.body }));
        }
        if (req.method === 'POST' && storeMatch[2] === '/bump') {
          saved(doc, { id: 'someone-else', name: 'Otra persona' });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ version: doc.version }));
        }
        if (req.method === 'DELETE' && storeMatch[3]) {
          doc.attachments = doc.attachments.filter((a) => a.id !== storeMatch[3]);
          return res.writeHead(204).end();
        }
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
