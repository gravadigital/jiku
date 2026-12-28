/**
 * End to end of the api's HTTP interface, against the product of `make up`.
 *
 * It enters as each actor does: an HTTP client with a real access token, signed by the fake
 * identity provider of the local stack (deploy/test/fake-idp) with the claims Zitadel puts. The
 * writes go all the way through NATS, the auth-callout and core to PostgreSQL, and are read back.
 *
 * API_URL and IDP_URL point elsewhere when needed (defaults: the ports `make up` publishes).
 */
import assert from 'assert';
import { execFileSync } from 'child_process';
import { createHash, generateKeyPairSync, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import path from 'path';
import { Client as PgClient } from 'pg';
import { ZitadelServiceUser } from '@jiku/zitadel-auth';
import { addDays, dayIn, startOfDayIn } from '../lib/utils/team-time-zone';
// Plain CommonJS shared by the four end-to-end suites (#704); no declarations, hence require.
const { removeE2eData, projectsNamed, clientsNamed } = require('../../../deploy/test/e2e-cleanup.js');

const API_URL = (process.env.API_URL || 'http://localhost:3100').replace(/\/$/, '');
const IDP_URL = (process.env.IDP_URL || 'http://localhost:9400').replace(/\/$/, '');
// The public shared-document pages answer only on the host of the api's JIKU_PUBLIC_URL
// (docker-compose.yml: http://127.0.0.1:3100); on any other host they are the generic 404.
const PUBLIC_URL = (process.env.PUBLIC_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');
// The one link the fake jiku-docs module of the local stack resolves (deploy/test/fake-docs).
const SHARE_TOKEN = process.env.FAKE_DOCS_SHARE_TOKEN || 'jds_e2e-shared-document-00000000000000000000000';

// The OIDC application of both frontends in the local stack (docker-compose.yml) and its project.
const CLIENT_ID = process.env.IDENTITY_CLIENT_ID || 'jiku-web';
const PROJECT_ID = process.env.IDENTITY_PROJECT_ID || 'jiku-project';
const ROOT = path.join(__dirname, '..', '..', '..');

/** `variant`: `other-issuer` or `other-project`, the refused tokens of #626 (deploy/test/fake-idp). */
async function tokenOf(user: string, variant?: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}${variant ? `&variant=${variant}` : ''}`);
  assert.strictEqual(response.status, 200, `fake-idp did not give a token for ${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

/**
 * The access token the frontends get: the authorization code flow with PKCE of their OIDC
 * application, with the scopes they ask for (services/web/src/lib/auth.ts).
 */
async function frontendTokenOf(user: string): Promise<string> {
  return (await frontendTokensOf(user)).access_token;
}

/** Both tokens of the code flow: the access token and the identity token (#688). */
async function frontendTokensOf(user: string): Promise<{ access_token: string; id_token: string }> {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirectUri = 'http://localhost:3000/api/auth/callback/zitadel';
  const authorize = new URL(`${IDP_URL}/oauth/v2/authorize`);
  authorize.search = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `openid profile email urn:zitadel:iam:org:projects:roles urn:zitadel:iam:org:project:id:${PROJECT_ID}:aud`,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    login_hint: user,
  }).toString();
  const redirect = await fetch(authorize, { redirect: 'manual' });
  const code = new URL(redirect.headers.get('location') || '').searchParams.get('code');
  assert.ok(code, 'the fake identity provider gave an authorization code');
  const response = await fetch(`${IDP_URL}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: CLIENT_ID, code_verifier: verifier }),
  });
  assert.strictEqual(response.status, 200);
  return (await response.json()) as { access_token: string; id_token: string };
}

/** The machine token `@jiku/zitadel-auth` gets with the api's key (in the `idp-keys` volume). */
async function machineTokenOf(username: string): Promise<string> {
  const key = execFileSync(
    'docker',
    ['compose', '-f', path.join(ROOT, 'docker-compose.yml'), 'exec', '-T', 'fake-idp', 'cat', `/keys/${username}.json`],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }
  ).toString();
  return new ZitadelServiceUser({ key: JSON.parse(key), issuer: IDP_URL, projectId: PROJECT_ID }).token();
}

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, body: json };
}

/** One statement on the database of `make up`, for the test data the product does not write. */
async function dbQuery<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new PgClient({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

describe('api HTTP — end to end against make up', () => {
  const run = Date.now().toString(36);
  let admin: string;
  let user: string;
  let external: string;

  before(async () => {
    [admin, user, external] = await Promise.all([tokenOf('admin'), tokenOf('user'), tokenOf('external')]);
  });

  // The files of #631 no entity holds, collected as they are created: the projects and clients
  // this suite creates carry the run in their names, and their files go with them.
  const files: number[] = [];

  // What this suite created goes when it ends, and nothing with its run is left behind (704-AC-02).
  after(async function () {
    this.timeout(30000);
    await removeE2eData(dbQuery, {
      projectIds: await projectsNamed(dbQuery, run),
      clientIds: await clientsNamed(dbQuery, run),
      fileIds: files,
    });
    assert.deepStrictEqual(await projectsNamed(dbQuery, run), [], 'projects of this run left behind');
    assert.deepStrictEqual(await clientsNamed(dbQuery, run), [], 'clients of this run left behind');
    assert.deepStrictEqual(await dbQuery('SELECT id FROM files WHERE id = ANY($1::int[])', [files]), [], 'files of this run left behind');
  });

  it('[ACC-E1] [626-AC-01] refuses a token of another issuer, even an admin one, with 401', async () => {
    const foreign = await tokenOf('admin', 'other-issuer');
    for (const [method, route, body] of [['GET', '/projects'], ['POST', '/clients', { name: `Ajeno ${run}`, description: '' }]] as const) {
      const response = await call(foreign, method, route, body);
      assert.strictEqual(response.status, 401, `${method} ${route} answered ${response.status}`);
      assert.deepStrictEqual(response.body, { code: 'unauthorized', message: 'Unauthorized' });
    }
  });

  it('[ACC-E1] [626-AC-01] refuses an admin or user of another project of the instance with 401', async () => {
    for (const who of ['admin', 'user']) {
      const foreign = await tokenOf(who, 'other-project');
      const read = await call(foreign, 'GET', '/projects');
      assert.strictEqual(read.status, 401, `GET /projects as ${who} of another project answered ${read.status}`);
      assert.deepStrictEqual(read.body, { code: 'unauthorized', message: 'Unauthorized' });
      const write = await call(foreign, 'POST', '/clients', { name: `Ajeno ${who} ${run}`, description: '' });
      assert.strictEqual(write.status, 401, `POST /clients as ${who} of another project answered ${write.status}`);
    }
  });

  it('[626-AC-02] the frontends\' token is still accepted with its roles', async () => {
    const asUser = await call(await frontendTokenOf('user'), 'GET', '/requirements?limit=5');
    assert.strictEqual(asUser.status, 200);
    const asExternal = await call(await frontendTokenOf('external'), 'GET', '/requirements?limit=5');
    assert.strictEqual(asExternal.status, 403, 'a client user keeps its role: refused from internal requirements');
  });

  it('[ACC-E1] [688-AC-01] refuses the identity token of an admin, a team member and a client user with 401; their access tokens are accepted', async () => {
    for (const who of ['admin', 'user', 'external']) {
      const tokens = await frontendTokensOf(who);
      for (const [method, route, body] of [['GET', '/projects'], ['POST', '/clients', { name: `Identidad ${who} ${run}`, description: '' }]] as const) {
        const refused = await call(tokens.id_token, method, route, body);
        assert.strictEqual(refused.status, 401, `${method} ${route} with the identity token of ${who} answered ${refused.status}`);
        assert.deepStrictEqual(refused.body, { code: 'unauthorized', message: 'Unauthorized' });
      }
      // The presentation of the identity answers 200 to any authenticated identity (ACC-04).
      const accepted = await call(tokens.access_token, 'POST', '/auth/present');
      assert.strictEqual(accepted.status, 200, `POST /auth/present with the access token of ${who} answered ${accepted.status}`);
      assert.strictEqual((await call(tokens.id_token, 'POST', '/auth/present')).status, 401);
    }
    // The identity token the fake provider gives the tests directly is refused the same way.
    const response = await fetch(`${IDP_URL}/test/token?user=admin&variant=id-token`);
    const { id_token: identity } = (await response.json()) as { id_token: string };
    assert.strictEqual((await call(identity, 'GET', '/projects')).status, 401);
  });

  it('[626-AC-02] [688-AC-01] the machine token of @jiku/zitadel-auth (with the project id) is still accepted with its role', async () => {
    const response = await call(await machineTokenOf('jiku-api'), 'GET', '/requirements?limit=5');
    // Accepted (not 401) with its role `internal-app`, which does not read internal requirements.
    assert.strictEqual(response.status, 403, `answered ${response.status}: ${JSON.stringify(response.body)}`);
    assert.strictEqual((response.body as { code: string }).code, 'access_denied');
  });

  describe('downloads of the identity provider keys (#635)', () => {
    // The issuer the api expects in the local stack (docker-compose.yml: IDENTITY_ISSUER).
    const ISSUER = process.env.IDENTITY_ISSUER || 'http://idp.localhost:9400';
    const unknownKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;

    /** A token of the product, well formed, signed with a key the provider never published. */
    function withUnknownKey(n: number): string {
      return jwt.sign(
        { iss: ISSUER, sub: `635-unknown-${n}`, aud: [CLIENT_ID, PROJECT_ID], [`urn:zitadel:iam:org:project:${PROJECT_ID}:roles`]: { admin: {} } },
        unknownKey,
        { algorithm: 'RS256', keyid: `635-unknown-${run}-${n}`, expiresIn: 600 }
      );
    }

    /** The api's downloads of the keys, as the fake provider counted them (axios is the api's client). */
    async function apiDownloads(): Promise<number> {
      const response = await fetch(`${IDP_URL}/test/key-downloads`);
      assert.strictEqual(response.status, 200);
      return ((await response.json()) as Record<string, number>).axios || 0;
    }

    it('[ACC-16] many tokens with unknown keys at once cause one download per interval, and the published key keeps working', async function () {
      this.timeout(90_000);
      // Whatever the api did before, after the interval it may download once again.
      await new Promise((resolve) => setTimeout(resolve, 31_000));
      const before = await apiDownloads();
      const first = await Promise.all(Array.from({ length: 10 }, (_, n) => call(withUnknownKey(n), 'GET', '/projects')));
      assert.deepStrictEqual(first.map((r) => r.status), Array(10).fill(401));
      assert.deepStrictEqual(first[0].body, { code: 'unauthorized', message: 'Unauthorized' });
      assert.strictEqual(await apiDownloads() - before, 1, 'ten tokens with unknown keys at once: one download');

      const again = await Promise.all(Array.from({ length: 10 }, (_, n) => call(withUnknownKey(10 + n), 'GET', '/projects')));
      assert.deepStrictEqual(again.map((r) => r.status), Array(10).fill(401));
      assert.strictEqual(await apiDownloads() - before, 1, 'within the interval: refused without downloading');

      assert.strictEqual((await call(user, 'GET', '/projects')).status, 200, 'a token of the published key is still accepted');
    });

    it('[635-AC-01] the api of make up runs without KEY_SYNC_ATTEMPS and validates tokens', async () => {
      const env = execFileSync(
        'docker',
        ['compose', '-f', path.join(ROOT, 'docker-compose.yml'), 'exec', '-T', 'api', 'printenv'],
        { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }
      ).toString();
      assert.ok(!/^KEY_SYNC_ATTEMPS=/m.test(env), 'the api container has no KEY_SYNC_ATTEMPS');
      assert.strictEqual((await call(admin, 'GET', '/projects')).status, 200);
    });
  });

  it('rejects a request without a token', async () => {
    const response = await call(null, 'GET', '/projects');
    assert.strictEqual(response.status, 401);
  });

  it('an admin creates a client and a project, and a user reads them back', async () => {
    const client = await call(admin, 'POST', '/clients', { name: `Cliente e2e ${run}`, description: '' });
    assert.ok([200, 201].includes(client.status), `POST /clients answered ${client.status}: ${JSON.stringify(client.body)}`);

    const clients = await call(user, 'GET', '/clients');
    assert.strictEqual(clients.status, 200);
    const created = (clients.body as Array<{ id: number; name: string }>).find((c) => c.name === `Cliente e2e ${run}`);
    assert.ok(created, 'the new client is listed');

    const project = await call(admin, 'POST', '/projects', {
      name: `Proyecto e2e ${run}`,
      code: `E2E${run}`.slice(0, 10).toUpperCase(),
      clientId: created!.id,
      status: 'activo',
      type: 'comercial',
      description: 'Creado por el test end to end',
      initDate: '2026-01-01',
    });
    assert.ok([200, 201].includes(project.status), `POST /projects answered ${project.status}: ${JSON.stringify(project.body)}`);

    const projects = await call(user, 'GET', '/projects');
    assert.strictEqual(projects.status, 200);
    const listed = (projects.body as Array<{ name: string }>).find((p) => p.name === `Proyecto e2e ${run}`);
    assert.ok(listed, 'the new project is listed');
  });

  it('a visitor with an unknown shared-document link gets the generic page, with no token', async () => {
    // Every cause (unknown, expired or revoked link) answers the same generic page. A well-formed
    // token the docs module does not know, on the public host.
    const unknown = `jds_unknown-${run}`.padEnd(47, '0').slice(0, 47);
    const response = await fetch(`${PUBLIC_URL}/p/docs/${unknown}`);
    assert.strictEqual(response.status, 404);
    assert.match(response.headers.get('content-type') || '', /text\/html/);
    assert.match(await response.text(), /Este link no está disponible/);
  });

  it('a visitor opens a valid shared-document link and sees the document, with no token', async function () {
    // The api discovers the module through the JIKU_MODULES watch and checks it with a ping (and
    // re-checks every 30 s): right after `make up` it may still be `not_installed`. Poll, do not
    // sleep blindly. Every attempt counts against the 60/min rate limit of /p/docs, hence 3 s.
    this.timeout(75000);
    const deadline = Date.now() + 60000;
    let status = 0;
    let type = '';
    let page = '';
    for (;;) {
      const response = await fetch(`${PUBLIC_URL}/p/docs/${SHARE_TOKEN}`);
      status = response.status;
      type = response.headers.get('content-type') || '';
      page = await response.text();
      if (status === 200 || Date.now() > deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    assert.strictEqual(status, 200, `GET /p/docs/{token} answered ${status}: ${page.slice(0, 200)}`);
    assert.match(type, /text\/html/);
    assert.match(page, /<title>Documento compartido de prueba<\/title>/);
    assert.match(page, /Contenido servido por el módulo jiku-docs falso/);
  });

  it('an internal user lists requirements; a client user is refused', async () => {
    const asUser = await call(user, 'GET', '/requirements?limit=5');
    assert.strictEqual(asUser.status, 200);
    const asExternal = await call(external, 'GET', '/requirements?limit=5');
    assert.strictEqual(asExternal.status, 403);
  });

  describe('#628 what a client user reaches of files and tasks', () => {
    // The client user `external` of the fake-idp (deploy/test/fake-idp/users.json).
    const EXTERNAL_SUB = '300000000000000003';
    let projectId: number;
    let publicReq: number;
    let internalReq: number;
    let taskId: number;
    let taskCommentId: number;
    let publicFile: number;
    let internalFile: number;
    let taskFile: number;

    async function uploadedFile(): Promise<number> {
      const ticket = await call(admin, 'POST', '/attachments', { fileName: 'e2e.pdf', mimeType: 'application/pdf', fileSize: 10 });
      assert.strictEqual(ticket.status, 201, JSON.stringify(ticket.body));
      return (ticket.body as { fileId: number }).fileId;
    }

    async function created(path: string, body: unknown): Promise<{ id: number }> {
      const response = await call(admin, 'POST', path, body);
      assert.strictEqual(response.status, 201, `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return response.body as { id: number };
    }

    before(async function () {
      this.timeout(30000);
      const code = `C628${run}`.slice(0, 10).toUpperCase();
      await created('/projects', {
        name: `Proyecto 628 ${run}`, code, status: 'activo', type: 'comercial',
        description: 'e2e #628', initDate: '2026-01-01',
      });
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      projectId = projects.find((p) => p.name === `Proyecto 628 ${run}`)!.id;

      publicFile = await uploadedFile();
      internalFile = await uploadedFile();
      taskFile = await uploadedFile();
      publicReq = (await created('/requirements', {
        title: 'Requisito público e2e', description: 'x', projectId, visibilityLevel: 'public', fileIds: [publicFile],
      })).id;
      internalReq = (await created('/requirements', {
        title: 'Requisito interno e2e', description: 'x', projectId, visibilityLevel: 'internal', fileIds: [internalFile],
      })).id;
      taskId = (await created('/objectives', {
        title: 'Tarea pública e2e', state: 'activo', area: 'desarrollo', priority: 1,
        projectId, personIds: [], visibilityLevel: 'public',
      })).id;
      taskCommentId = (await created(`/objectives/${taskId}/comments`, {
        comment: 'comentario público', visibilityLevel: 'public', fileIds: [taskFile],
      })).id;

      // The product does not write the client's permission: the test does, as testing.md says.
      const db = new PgClient({
        host: process.env.DATABASE_HOST || 'localhost',
        port: Number(process.env.DATABASE_PORT || 5432),
        user: process.env.DATABASE_USER || 'jiku',
        password: process.env.DATABASE_PASSWORD || 'jiku',
        database: process.env.DATABASE_NAME || 'jiku',
      });
      await db.connect();
      try {
        await db.query(
          `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
           VALUES ($1, 'Elena Externa', 'external', 'external@jiku.test', '["external-user"]', 'person', now(), now())
           ON CONFLICT (id) DO NOTHING`,
          [EXTERNAL_SUB]
        );
        await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL_SUB, projectId]);
      } finally {
        await db.end();
      }
    });

    it('[ARC-21] a client user lists the attachments of a public requirement of its project', async () => {
      const response = await call(external, 'GET', `/attachments?entityType=requirement&entityId=${publicReq}`);
      assert.strictEqual(response.status, 200, JSON.stringify(response.body));
      assert.ok((response.body as Array<{ fileId: number }>).some((a) => a.fileId === publicFile));
    });

    it('[ARC-E12] a client user is refused the attachments of an internal requirement and of a task comment', async () => {
      for (const query of [`entityType=requirement&entityId=${internalReq}`, `entityType=objective_comment&entityId=${taskCommentId}`]) {
        const response = await call(external, 'GET', `/attachments?${query}`);
        assert.strictEqual(response.status, 403, query);
        assert.strictEqual((response.body as { code: string }).code, 'access_denied');
      }
      // A team member still lists them (ARC-20).
      const asUser = await call(user, 'GET', `/attachments?entityType=objective_comment&entityId=${taskCommentId}`);
      assert.strictEqual(asUser.status, 200);
    });

    it('[ARC-21] [ARC-E12] a client user gets, previews and downloads the attachment of a public requirement, not that of an internal one', async () => {
      const linkOf = async (entityId: number) =>
        ((await call(admin, 'GET', `/attachments?entityType=requirement&entityId=${entityId}`)).body as Array<{ id: number }>)[0].id;
      const publicLink = await linkOf(publicReq);
      const internalLink = await linkOf(internalReq);
      const status = async (path: string) =>
        (await fetch(`${API_URL}/api${path}`, { headers: { Authorization: `Bearer ${external}` }, redirect: 'manual' })).status;
      assert.strictEqual(await status(`/attachments/${publicLink}`), 200);
      for (const suffix of ['/preview', '/download']) {
        assert.strictEqual(await status(`/attachments/${publicLink}${suffix}`), 302, suffix);
      }
      for (const suffix of ['', '/preview', '/download']) {
        assert.strictEqual(await status(`/attachments/${internalLink}${suffix}`), 403, `internal${suffix}`);
      }
    });

    it('[ARC-22] [ARC-E13] [CON-11] [GAR-13] a client user previews by id a file of a public requirement, not one of a task', async () => {
      const preview = (fileId: number, token: string) =>
        fetch(`${API_URL}/api/files/${fileId}/preview`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'manual' });
      assert.strictEqual((await preview(publicFile, external)).status, 302);
      const refused = await preview(taskFile, external);
      assert.strictEqual(refused.status, 403);
      assert.strictEqual(((await refused.json()) as { code: string }).code, 'access_denied');
      assert.strictEqual((await preview(taskFile, user)).status, 302);
    });

    it('[TAR-E15] [TAR-28] a client user cannot read tasks; a team member can', async () => {
      for (const path of [`/objectives?projectId=${projectId}`, `/objectives/${taskId}`, '/projects/objectives-summary']) {
        const asExternal = await call(external, 'GET', path);
        assert.strictEqual(asExternal.status, 403, path);
        assert.deepStrictEqual(asExternal.body, { code: 'access_denied', message: 'Access denied' });
        assert.strictEqual((await call(user, 'GET', path)).status, 200, path);
      }
    });
  });

  describe('#627 team reads need the user or admin role', () => {
    const DAY = '2026-11-02';
    let paths: string[];

    before(async () => {
      const clients = await call(admin, 'GET', '/clients');
      const projects = await call(admin, 'GET', '/projects');
      const persons = await call(admin, 'GET', '/persons');
      const clientId = (clients.body as Array<{ id: number }>)[0]?.id ?? 1;
      const projectId = (projects.body as Array<{ id: number }>)[0]?.id ?? 1;
      const personId = (persons.body as Array<{ id: number }>)[0]?.id ?? 1;
      paths = [
        '/clients', `/clients/${clientId}`, '/projects', `/projects/${projectId}`, '/persons',
        '/unworked-times/reasons', `/unworked-times?date=${DAY}&personId=${personId}`,
        `/unworked-times/report?dateFrom=${DAY}&dateTo=${DAY}&personId=${personId}`,
      ];
    });

    it('[CLI-E15] [PRY-E14] [PER-E5] [AUS-E13] a client user and an identity without user or admin get 403 access_denied', async () => {
      // `jiku-docs` is a real identity of the instance whose only role is `docs`.
      const withoutRole = await machineTokenOf('jiku-docs');
      for (const [who, token] of [['external', external], ['jiku-docs', withoutRole]]) {
        for (const path of [...paths, '/clients/987654321', '/projects/987654321', '/unworked-times']) {
          const response = await call(token, 'GET', path);
          assert.strictEqual(response.status, 403, `${who} ${path}`);
          assert.deepStrictEqual(response.body, { code: 'access_denied', message: 'Access denied' });
        }
      }
    });

    it('[CLI-09] [PRY-05] [PER-01] [AUS-03] [AUS-07] [AUS-08] a team member and an admin read them', async () => {
      for (const [who, token] of [['user', user], ['admin', admin]]) {
        for (const path of paths) {
          const response = await call(token, 'GET', path);
          assert.strictEqual(response.status, 200, `${who} ${path}: ${JSON.stringify(response.body)}`);
        }
      }
    });
  });

  describe('#629 a client user writes only through the portal', () => {
    const EXTERNAL_SUB = '300000000000000003';
    const USER_SUB = '300000000000000002';
    const UNKNOWN = 987654321;
    let projectId: number;
    let publicReq: number;
    let internalReq: number;

    const db = () => new PgClient({
      host: process.env.DATABASE_HOST || 'localhost',
      port: Number(process.env.DATABASE_PORT || 5432),
      user: process.env.DATABASE_USER || 'jiku',
      password: process.env.DATABASE_PASSWORD || 'jiku',
      database: process.env.DATABASE_NAME || 'jiku',
    });

    async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
      const client = db();
      await client.connect();
      try {
        return (await client.query(sql, params)).rows as T[];
      } finally {
        await client.end();
      }
    }

    const requirementsOfProject = async () =>
      Number((await query<{ n: string }>('SELECT count(*) AS n FROM requirements WHERE project_id = $1', [projectId]))[0].n);
    const commentsOf = async (requirementId: number) =>
      Number((await query<{ n: string }>('SELECT count(*) AS n FROM requirement_activity WHERE requirement_id = $1', [requirementId]))[0].n);

    async function created(token: string, path: string, body: unknown): Promise<{ id: number }> {
      const response = await call(token, 'POST', path, body);
      assert.ok([200, 201].includes(response.status), `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return response.body as { id: number };
    }

    before(async function () {
      this.timeout(30000);
      const code = `C629${run}`.slice(0, 10).toUpperCase();
      await created(admin, '/projects', {
        name: `Proyecto 629 ${run}`, code, status: 'activo', type: 'comercial',
        description: 'e2e #629', initDate: '2026-01-01',
      });
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      projectId = projects.find((p) => p.name === `Proyecto 629 ${run}`)!.id;
      publicReq = (await created(admin, '/requirements', {
        title: 'Requisito público 629', description: 'x', projectId, visibilityLevel: 'public',
      })).id;
      internalReq = (await created(admin, '/requirements', {
        title: 'Requisito interno 629', description: 'x', projectId, visibilityLevel: 'internal',
      })).id;
      // The product does not write the client's permission: the test does, as testing.md says.
      // The team member exists as a user (the subscriber without permission on the project).
      for (const [id, name, username, roles] of [
        [EXTERNAL_SUB, 'Elena Externa', 'external', '["external-user"]'],
        [USER_SUB, 'Uriel Usuario', 'user', '["user"]'],
      ]) {
        await query(
          `INSERT INTO users (id, name, username, email, roles, identity_type, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'person', now(), now()) ON CONFLICT (id) DO NOTHING`,
          [id, name, username, `${username}@jiku.test`, roles]
        );
      }
      await query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [EXTERNAL_SUB, projectId]);
    });

    const WRITES: Array<[string, string]> = [
      ['POST', '/clients'], ['PATCH', `/clients/${UNKNOWN}`],
      ['POST', '/projects'], ['PATCH', `/projects/${UNKNOWN}`],
      ['POST', '/requirements'], ['PATCH', `/requirements/${UNKNOWN}`],
      ['POST', `/requirements/${UNKNOWN}/comments`], ['PATCH', `/requirements/${UNKNOWN}/comments/${UNKNOWN}`],
      ['POST', '/objectives'], ['PATCH', `/objectives/${UNKNOWN}`],
      ['POST', `/objectives/${UNKNOWN}/comments`], ['PATCH', `/objectives/${UNKNOWN}/comment/${UNKNOWN}`],
      ['POST', '/attachments'], ['DELETE', `/attachments/${UNKNOWN}`],
      ['POST', '/worked-times'], ['DELETE', `/worked-times/${UNKNOWN}`],
      ['POST', '/unworked-times'], ['DELETE', `/unworked-times/${UNKNOWN}`],
      ['PUT', '/week-assigned-times'],
    ];

    it('[CLI-E7] [PRY-E9] [REQ-E11] [TAR-E11] [ARC-E17] [HOR-E22] [AUS-E14] [ASG-E1] a client user and an identity without user or admin get 403 access_denied on every team write, before validating or looking up', async () => {
      const withoutRole = await machineTokenOf('jiku-docs');
      for (const [who, token] of [['external', external], ['jiku-docs', withoutRole]]) {
        for (const [method, path] of WRITES) {
          const response = await call(token, method, path, { invalid: true });
          assert.strictEqual(response.status, 403, `${who} ${method} ${path}`);
          assert.deepStrictEqual(response.body, { code: 'access_denied', message: 'Access denied' });
        }
      }
    });

    it('[REQ-E11] [REQ-34] a client user with permission cannot create an internal requirement nor comment an internal one through the team routes', async () => {
      const before = await requirementsOfProject();
      const create = await call(external, 'POST', '/requirements', {
        title: 'Por la ruta del gestor', description: 'x', projectId, state: 'desarrollo', visibilityLevel: 'internal',
      });
      assert.strictEqual(create.status, 403);
      assert.strictEqual(await requirementsOfProject(), before);

      const comments = await commentsOf(internalReq);
      const comment = await call(external, 'POST', `/requirements/${internalReq}/comments`, { comment: 'x', visibilityLevel: 'internal' });
      assert.strictEqual(comment.status, 403);
      assert.strictEqual(await commentsOf(internalReq), comments);
    });

    it('[POR-E21] [POR-12] a client user creating from the portal with a subscriber without permission gets 403 no_permission and nothing is created', async () => {
      const before = await requirementsOfProject();
      const response = await call(external, 'POST', '/opus/requirements', {
        title: 'Con suscriptor ajeno', description: 'x', projectId, subscriberUserIds: [USER_SUB],
      });
      assert.strictEqual(response.status, 403, JSON.stringify(response.body));
      assert.deepStrictEqual(response.body, { code: 'no_permission', message: 'User does not have permission for this project' });
      assert.strictEqual(await requirementsOfProject(), before);
    });

    it('[629-AC-01] [POR-17] the portal still creates and comments for a client user, as a public requirement in analysis', async () => {
      const req = await created(external, '/opus/requirements', {
        title: 'Desde el portal 629', description: 'x', projectId, type: 'incidencia', subscriberUserIds: [],
      });
      const [row] = await query<{ state: string; visibility_level: string }>(
        'SELECT state, visibility_level FROM requirements WHERE id = $1', [req.id]
      );
      assert.deepStrictEqual(row, { state: 'analisis', visibility_level: 'public' });
      const comment = await created(external, `/opus/requirements/${publicReq}/comments`, { comment: 'desde el portal' });
      const [activity] = await query<{ visibility_level: string }>(
        'SELECT visibility_level FROM requirement_activity WHERE id = $1', [comment.id]
      );
      assert.strictEqual(activity.visibility_level, 'public');
    });

    it('[629-AC-01] [CLI-11] [PRY-14] [REQ-34] [TAR-28] a team member and an admin still create, edit and comment through the team routes', async () => {
      for (const [who, token] of [['user', user], ['admin', admin]]) {
        const req = await created(token, '/requirements', {
          title: `Del equipo 629 ${who}`, description: 'x', projectId, state: 'desarrollo', visibilityLevel: 'internal',
        });
        const edit = await call(token, 'PATCH', `/requirements/${req.id}`, { title: `Editado 629 ${who}` });
        assert.strictEqual(edit.status, 200, `${who}: ${JSON.stringify(edit.body)}`);
        await created(token, `/requirements/${internalReq}/comments`, { comment: `interno de ${who}`, visibilityLevel: 'internal' });
        await created(token, '/clients', { name: `Cliente 629 ${who} ${run}` });
      }
    });

    it('[ASG-E1] [ACC-E6] a team member without admin reaches core, which refuses the weekly assignment with caller_not_authorized', async () => {
      const response = await call(user, 'PUT', '/week-assigned-times', { weekStart: '2099-01-05', allocations: [] });
      assert.strictEqual(response.status, 403, JSON.stringify(response.body));
      assert.strictEqual((response.body as { code: string }).code, 'caller_not_authorized');
    });
  });

  describe('#632 the requirements tag filter is compared as literal text', () => {
    // A key unique to this run, so requirements of earlier runs never match.
    const key = `e2e632-${run}`;
    const quoted = 'x\' OR \'1\'=\'1';
    let projectId: number;
    let withQuote: number;
    let withUrl: number;
    let withPrefix: number;

    async function created(path: string, body: unknown): Promise<{ id: number }> {
      const response = await call(admin, 'POST', path, body);
      assert.ok([200, 201].includes(response.status), `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return response.body as { id: number };
    }

    const listIds = async (tag: string) => {
      const response = await call(user, 'GET', `/requirements?limit=100&tag=${encodeURIComponent(tag)}`);
      assert.strictEqual(response.status, 200, `${tag}: ${JSON.stringify(response.body)}`);
      return (response.body as Array<{ id: number }>).map((r) => r.id).sort((a, b) => a - b);
    };
    const count = async (tag: string) => {
      const response = await call(user, 'GET', `/requirements?count=true&tag=${encodeURIComponent(tag)}`);
      assert.strictEqual(response.status, 200, `${tag}: ${JSON.stringify(response.body)}`);
      return response.body as number;
    };

    before(async function () {
      this.timeout(30000);
      await created('/projects', {
        name: `Proyecto 632 ${run}`, code: `C632${run}`.slice(0, 10).toUpperCase(), status: 'activo', type: 'comercial',
        description: 'e2e #632', initDate: '2026-01-01',
      });
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      projectId = projects.find((p) => p.name === `Proyecto 632 ${run}`)!.id;
      withQuote = (await created('/requirements', {
        title: 'Etiqueta con comillas 632', description: 'x', projectId, tags: [{ key, value: quoted }],
      })).id;
      withUrl = (await created('/requirements', {
        title: 'Etiqueta url 632', description: 'x', projectId, tags: [{ key: `${key}-url`, value: 'http://x' }],
      })).id;
      withPrefix = (await created('/requirements', {
        title: 'Etiqueta url cortada 632', description: 'x', projectId, tags: [{ key: `${key}-url`, value: 'http' }],
      })).id;
    });

    it('[632-AC-01] a tag with quotes or SQL text returns only the requirements with exactly that tag, in the list and the count', async () => {
      assert.deepStrictEqual(await listIds(`${key}:${quoted}`), [withQuote]);
      assert.strictEqual(await count(`${key}:${quoted}`), 1);
      for (const tag of [`${key}:x' OR '1'='1' --`, `${key}:' OR tags IS NULL OR '`, `${key}:\\'"`, `x' OR 1=1 --:${key}`]) {
        assert.deepStrictEqual(await listIds(tag), [], tag);
        assert.strictEqual(await count(tag), 0, tag);
      }
    });

    it('[632-AC-02] [REQ-22] url:http://x is key url and value http://x, not value http', async () => {
      assert.deepStrictEqual(await listIds(`${key}-url:http://x`), [withUrl]);
      assert.deepStrictEqual(await listIds(`${key}-url:http`), [withPrefix]);
    });

    it('[REQ-E19] a tag without a colon or with an empty key is 400 invalid_fields, also with count', async () => {
      for (const tag of [key, `:${key}`]) {
        for (const extra of ['', '&count=true']) {
          const response = await call(user, 'GET', `/requirements?tag=${encodeURIComponent(tag)}${extra}`);
          assert.strictEqual(response.status, 400, `${tag}${extra}`);
          assert.strictEqual(response.body.code, 'invalid_fields');
          assert.ok(String(response.body.message).startsWith('Invalid field - '));
        }
      }
    });
  });

  describe('#134 requirements by client, and files linked to a project', () => {
    let clientId: number;
    let projectId: number;
    let requirementId: number;

    async function created(path: string, body: unknown): Promise<any> {
      const response = await call(admin, 'POST', path, body);
      assert.ok([200, 201].includes(response.status), `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return response.body;
    }

    async function uploadedBy(token: string): Promise<number> {
      const ticket = await call(token, 'POST', '/attachments', { fileName: `plano-${run}.pdf`, mimeType: 'application/pdf', fileSize: 10 });
      assert.strictEqual(ticket.status, 201, JSON.stringify(ticket.body));
      const fileId = (ticket.body as { fileId: number }).fileId;
      files.push(fileId);
      return fileId;
    }

    before(async function () {
      this.timeout(30000);
      await created('/clients', { name: `Cliente 134 ${run}`, description: '' });
      clientId = ((await call(admin, 'GET', '/clients')).body as Array<{ id: number; name: string }>)
        .find((c) => c.name === `Cliente 134 ${run}`)!.id;
      await created('/projects', {
        name: `Proyecto 134 ${run}`, code: `C134${run}`.slice(0, 10).toUpperCase(), clientId, status: 'activo',
        type: 'comercial', description: 'e2e #134', initDate: '2026-01-01',
      });
      projectId = ((await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto 134 ${run}`)!.id;
      requirementId = (await created('/requirements', { title: `Requisito 134 ${run}`, description: 'x', projectId })).id;
    });

    it('[REQ-22] [REQ-23] the requirements list filters by client, in the list and the count', async () => {
      const list = await call(user, 'GET', `/requirements?clientId=${clientId}`);
      assert.strictEqual(list.status, 200, JSON.stringify(list.body));
      assert.deepStrictEqual((list.body as Array<{ id: number }>).map((r) => r.id), [requirementId]);
      const count = await call(user, 'GET', `/requirements?clientId=${clientId}&count=true`);
      assert.strictEqual(count.status, 200);
      assert.strictEqual(count.body, 1);
    });

    it('[REQ-E21] a client that is not an integer is 400 invalid_fields, also with count', async () => {
      for (const extra of ['', '&count=true']) {
        const response = await call(user, 'GET', `/requirements?clientId=acme${extra}`);
        assert.strictEqual(response.status, 400, extra);
        assert.strictEqual(response.body.code, 'invalid_fields');
        assert.ok(String(response.body.message).startsWith('Invalid field - '));
      }
    });

    it('[ARC-35] [ARC-13] a team member links files they uploaded to a project, once, and the project lists them', async () => {
      const first = await uploadedBy(user);
      const second = await uploadedBy(user);

      const linked = await call(user, 'POST', `/projects/${projectId}/attachments`, { fileIds: [first] });
      assert.strictEqual(linked.status, 201, JSON.stringify(linked.body));
      assert.deepStrictEqual((linked.body as Array<{ fileId: number }>).map((a) => a.fileId), [first]);
      assert.strictEqual(linked.body[0].entityType, 'project');
      assert.strictEqual(linked.body[0].entityId, projectId);

      const again = await call(user, 'POST', `/projects/${projectId}/attachments`, { fileIds: [first, second] });
      assert.strictEqual(again.status, 201, JSON.stringify(again.body));
      assert.deepStrictEqual((again.body as Array<{ fileId: number }>).map((a) => a.fileId), [second]);

      const list = await call(user, 'GET', `/attachments?entityType=project&entityId=${projectId}`);
      assert.strictEqual(list.status, 200);
      assert.deepStrictEqual((list.body as Array<{ fileId: number }>).map((a) => a.fileId).sort((a, b) => a - b), [first, second].sort((a, b) => a - b));
    });

    it('[ARC-35] [ARC-E7] [ARC-E5] a file of someone else or one that does not exist is refused, and nothing is linked', async () => {
      const ofUser = await uploadedBy(user);
      const foreign = await call(admin, 'POST', `/projects/${projectId}/attachments`, { fileIds: [ofUser] });
      assert.strictEqual(foreign.status, 403);
      assert.deepStrictEqual(foreign.body, { code: 'file_not_owned', message: 'Solo se pueden vincular archivos subidos por uno mismo' });

      const missing = await call(user, 'POST', `/projects/${projectId}/attachments`, { fileIds: [ofUser, 2147483000] });
      assert.strictEqual(missing.status, 400);
      assert.deepStrictEqual(missing.body, { code: 'invalid_fields', message: 'Alguno de los archivos no existe' });

      const list = await call(user, 'GET', `/attachments?entityType=project&entityId=${projectId}`);
      assert.ok(!(list.body as Array<{ fileId: number }>).some((a) => a.fileId === ofUser));
    });

    it('[ARC-E19] a project that does not exist is 400 project_not_found; a client user is 403 before validating', async () => {
      const fileId = await uploadedBy(user);
      const missing = await call(user, 'POST', '/projects/2147483000/attachments', { fileIds: [fileId] });
      assert.strictEqual(missing.status, 400);
      assert.deepStrictEqual(missing.body, { code: 'project_not_found', message: 'Proyecto no encontrado' });

      const withoutRole = await machineTokenOf('jiku-docs');
      for (const token of [external, withoutRole]) {
        const refused = await call(token, 'POST', `/projects/${projectId}/attachments`, { invalid: true });
        assert.strictEqual(refused.status, 403);
        assert.deepStrictEqual(refused.body, { code: 'access_denied', message: 'Access denied' });
      }
    });
  });

  describe('#631 the real size of an upload, SVG out and what opens in the browser', () => {
    const ADMIN_SUB = '300000000000000001';
    const MARKDOWN = '# Notas\n\nÑandú, acción y café ✓\n';

    async function ticketFor(fileName: string, mimeType: string, fileSize: number) {
      const ticket = await call(admin, 'POST', '/attachments', { fileName, mimeType, fileSize });
      if (ticket.status === 201) files.push((ticket.body as { fileId: number }).fileId);
      return ticket;
    }

    /** PUT to the signed link as a browser or a connector does, straight to the storage. */
    function put(uploadUrl: string, body: Uint8Array | string, contentType: string) {
      return fetch(uploadUrl, { method: 'PUT', body: body as BodyInit, headers: { 'Content-Type': contentType } });
    }

    /** Whether the storage keeps the file's object: the signed read link of a team member. */
    async function storedBody(fileId: number): Promise<Response> {
      const redirect = await fetch(`${API_URL}/api/files/${fileId}/preview`, {
        headers: { Authorization: `Bearer ${user}` },
        redirect: 'manual',
      });
      assert.strictEqual(redirect.status, 302);
      return fetch(redirect.headers.get('location')!);
    }

    it('[ARC-05] [GAR-37] the storage accepts a PUT of exactly the declared bytes and keeps it', async () => {
      const bytes = new TextEncoder().encode(MARKDOWN);
      const ticket = await ticketFor('exacto.md', 'text/markdown', bytes.length);
      assert.strictEqual(ticket.status, 201, JSON.stringify(ticket.body));
      const { uploadUrl, fileId } = ticket.body as { uploadUrl: string; fileId: number };

      assert.strictEqual((await put(uploadUrl, bytes, 'text/markdown')).status, 200);
      assert.strictEqual((await storedBody(fileId)).status, 200);
    });

    it('[ARC-E18] [GAR-37] a PUT of another size gets 403, one without a size 411, and nothing is stored', async () => {
      for (const [label, body] of [['smaller', 'x'.repeat(10)], ['larger', 'x'.repeat(5000)]] as const) {
        const ticket = await ticketFor(`tamano-${label}.txt`, 'text/plain', 1000);
        assert.strictEqual(ticket.status, 201, JSON.stringify(ticket.body));
        const { uploadUrl, fileId } = ticket.body as { uploadUrl: string; fileId: number };

        assert.strictEqual((await put(uploadUrl, body, 'text/plain')).status, 403, label);
        assert.strictEqual((await storedBody(fileId)).status, 404, `${label}: nothing stored`);
      }

      // Chunked: a stream body travels without Content-Length.
      const ticket = await ticketFor('por-partes.txt', 'text/plain', 10);
      const { uploadUrl, fileId } = ticket.body as { uploadUrl: string; fileId: number };
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('0123456789'));
          controller.close();
        },
      });
      const chunked = await fetch(uploadUrl, {
        method: 'PUT',
        body: stream,
        headers: { 'Content-Type': 'text/plain' },
        duplex: 'half',
      } as RequestInit);
      assert.strictEqual(chunked.status, 411);
      assert.strictEqual((await storedBody(fileId)).status, 404, 'chunked: nothing stored');
    });

    it('[ARC-05] [GAR-37] a PUT of the declared size but another type gets 403', async () => {
      const ticket = await ticketFor('tipo.txt', 'text/plain', 10);
      const { uploadUrl, fileId } = ticket.body as { uploadUrl: string; fileId: number };

      assert.strictEqual((await put(uploadUrl, '0123456789', 'image/png')).status, 403);
      assert.strictEqual((await storedBody(fileId)).status, 404);
    });

    it('[ARC-06] an installation of make up refuses SVG and accepts Markdown', async () => {
      const svg = await ticketFor('logo.svg', 'image/svg+xml', 100);
      assert.strictEqual(svg.status, 400, JSON.stringify(svg.body));
      assert.strictEqual((svg.body as { code: string }).code, 'file_type_not_allowed');

      assert.strictEqual((await ticketFor('notas.md', 'text/markdown', 100)).status, 201);
    });

    it('[ARC-18] [ARC-32] a Markdown attachment opens in the browser as UTF-8 text, and its download is a download', async () => {
      const bytes = new TextEncoder().encode(MARKDOWN);
      const ticket = await ticketFor('notas.md', 'text/markdown', bytes.length);
      const { uploadUrl, fileId } = ticket.body as { uploadUrl: string; fileId: number };
      assert.strictEqual((await put(uploadUrl, bytes, 'text/markdown')).status, 200);

      const projectCode = `M631${run}`.slice(0, 10).toUpperCase();
      await call(admin, 'POST', '/projects', {
        name: `Proyecto 631 ${run}`, code: projectCode, status: 'activo', type: 'comercial',
        description: 'e2e #631', initDate: '2026-01-01',
      });
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      const projectId = projects.find((p) => p.name === `Proyecto 631 ${run}`)!.id;
      const requirement = await call(admin, 'POST', '/requirements', {
        title: 'Requisito con notas', description: 'x', projectId, visibilityLevel: 'internal', fileIds: [fileId],
      });
      assert.strictEqual(requirement.status, 201, JSON.stringify(requirement.body));
      const link = ((await call(user, 'GET', `/attachments?entityType=requirement&entityId=${(requirement.body as { id: number }).id}`))
        .body as Array<{ id: number }>)[0].id;

      const preview = await fetch(`${API_URL}/api/attachments/${link}/preview`, {
        headers: { Authorization: `Bearer ${user}` },
        redirect: 'manual',
      });
      assert.strictEqual(preview.status, 302);
      assert.strictEqual(preview.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(preview.headers.get('content-disposition')!.startsWith('inline;'));
      const shown = await fetch(preview.headers.get('location')!);
      assert.strictEqual(shown.status, 200);
      assert.strictEqual(shown.headers.get('content-type'), 'text/plain; charset=utf-8');
      assert.ok(shown.headers.get('content-disposition')!.startsWith('inline;'));
      assert.strictEqual(await shown.text(), MARKDOWN);

      const download = await fetch(`${API_URL}/api/attachments/${link}/download`, {
        headers: { Authorization: `Bearer ${user}` },
        redirect: 'manual',
      });
      const downloaded = await fetch(download.headers.get('location')!);
      assert.ok(downloaded.headers.get('content-disposition')!.startsWith('attachment;'));
      assert.strictEqual(downloaded.headers.get('content-type'), 'text/markdown; charset=utf-8');
    });

    it('[ARC-18] [ARC-31] an SVG uploaded before the change is never opened in the browser: its view is a download', async () => {
      // The product no longer creates an SVG: the row of one of before the change goes to the base.
      const db = new PgClient({
        host: process.env.DATABASE_HOST || 'localhost',
        port: Number(process.env.DATABASE_PORT || 5432),
        user: process.env.DATABASE_USER || 'jiku',
        password: process.env.DATABASE_PASSWORD || 'jiku',
        database: process.env.DATABASE_NAME || 'jiku',
      });
      await db.connect();
      let fileId: number;
      try {
        const inserted = await db.query(
          `INSERT INTO files (file_name, file_size, mime_type, storage_key, storage_bucket, storage_region,
                              byte_status, uploaded_by, retention_status, created_at, updated_at)
           VALUES ('logo.svg', 120, 'image/svg+xml', $1, 'jiku', 'us-east-1', 'uploaded', $2, 'active', now(), now())
           RETURNING id`,
          [`grava-gestion/f/e2e-631-${run}.svg`, ADMIN_SUB]
        );
        fileId = inserted.rows[0].id;
        files.push(fileId);
      } finally {
        await db.end();
      }

      const preview = await fetch(`${API_URL}/api/files/${fileId}/preview`, {
        headers: { Authorization: `Bearer ${user}` },
        redirect: 'manual',
      });
      assert.strictEqual(preview.status, 302);
      assert.ok(preview.headers.get('content-disposition')!.startsWith('attachment;'));
      const signed = new URL(preview.headers.get('location')!);
      assert.ok(signed.searchParams.get('response-content-disposition')!.startsWith('attachment;'));
    });
  });

  describe('#357 open tasks of a resolved or cancelled requirement', () => {
    let projectId: number;

    async function created(token: string, path: string, body: unknown): Promise<number> {
      const response = await call(token, 'POST', path, body);
      assert.ok([200, 201].includes(response.status), `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return (response.body as { id: number }).id;
    }

    const requirement = (title: string) =>
      created(user, '/requirements', { title, description: 'x', projectId, state: 'desarrollo', visibilityLevel: 'public' });
    const task = (requirementId: number, state: string) =>
      created(user, '/objectives', {
        title: `Tarea ${state} 357`, state, area: 'desarrollo', priority: 1, projectId, personIds: [], requirementId,
      });
    const stateOf = async (table: 'requirements' | 'objectives', id: number) =>
      (await dbQuery<{ state: string }>(`SELECT state FROM ${table} WHERE id = $1`, [id]))[0].state;

    before(async function () {
      this.timeout(30000);
      await created(admin, '/projects', {
        name: `Proyecto 357 ${run}`, code: `C357${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #357', initDate: '2026-01-01',
      });
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      projectId = projects.find((p) => p.name === `Proyecto 357 ${run}`)!.id;
    });

    it('[REQ-E20] [REQ-39] the team resolves with open tasks only confirming, and the tasks finish with it', async () => {
      const req = await requirement('Requisito 357 gestor');
      const active = await task(req, 'activo');
      const backlog = await task(req, 'backlog');
      const done = await task(req, 'finalizado');

      const refused = await call(user, 'PATCH', `/requirements/${req}`, { state: 'resuelto' });
      assert.strictEqual(refused.status, 409);
      assert.deepStrictEqual(refused.body, {
        code: 'requirement_has_open_tasks',
        message: 'El requisito tiene 2 tareas abiertas: confirmá cerrarlas para continuar',
        openTasks: 2,
      });
      assert.strictEqual(await stateOf('requirements', req), 'desarrollo');
      assert.strictEqual(await stateOf('objectives', active), 'activo');

      const resolved = await call(user, 'PATCH', `/requirements/${req}`, { state: 'resuelto', closeOpenTasks: true });
      assert.strictEqual(resolved.status, 200, JSON.stringify(resolved.body));
      assert.strictEqual(await stateOf('requirements', req), 'resuelto');
      for (const id of [active, backlog, done]) assert.strictEqual(await stateOf('objectives', id), 'finalizado');
      const activity = await dbQuery<{ type_of_activity: string; new_value: string; changed_by: string }>(
        'SELECT type_of_activity, new_value, changed_by FROM objective_activity WHERE objective_id = $1', [active]
      );
      assert.deepStrictEqual(activity.map((a) => [a.type_of_activity, a.new_value]), [['state', 'finalizado']]);
    });

    it('[TAR-E16] [TAR-31] a task is not created in, nor moved to, a resolved requirement', async () => {
      const closed = await requirement('Requisito 357 cerrado');
      assert.strictEqual((await call(user, 'PATCH', `/requirements/${closed}`, { state: 'resuelto' })).status, 200);

      const refused = await call(user, 'POST', '/objectives', {
        title: 'No entra', state: 'backlog', area: 'desarrollo', priority: 1, projectId, personIds: [], requirementId: closed,
      });
      assert.strictEqual(refused.status, 409);
      assert.deepStrictEqual(refused.body, {
        code: 'requirement_closed', message: 'No se pueden agregar tareas a un requisito resuelto o cancelado',
      });

      const open = await requirement('Requisito 357 abierto');
      const movable = await task(open, 'activo');
      const moved = await call(user, 'PATCH', `/objectives/${movable}`, {
        title: 'Tarea activo 357', state: 'activo', area: 'desarrollo', priority: 1, personIds: [], requirementId: closed,
      });
      assert.strictEqual(moved.status, 409);
      assert.strictEqual(moved.body.code, 'requirement_closed');
    });

    it('[REQ-E20] [POR-18] the portal cancels for a team member only confirming, and cancels the tasks', async () => {
      const req = await requirement('Requisito 357 portal');
      const active = await task(req, 'en_revision');

      const refused = await call(user, 'PATCH', `/opus/requirements/${req}`, { state: 'cancelado' });
      assert.strictEqual(refused.status, 409);
      assert.strictEqual(refused.body.openTasks, 1);

      const cancelled = await call(user, 'PATCH', `/opus/requirements/${req}`, { state: 'cancelado', closeOpenTasks: true });
      assert.strictEqual(cancelled.status, 200, JSON.stringify(cancelled.body));
      assert.strictEqual(await stateOf('requirements', req), 'cancelado');
      assert.strictEqual(await stateOf('objectives', active), 'cancelado');
    });
  });

  describe('#793 the start date of a task', () => {
    let projectId: number;
    const START_AFTER_FINISH = 'La fecha estimada de finalización no puede ser anterior al inicio';
    const base = { state: 'backlog', area: 'desarrollo', priority: 1, personIds: [] as number[] };

    before(async function () {
      this.timeout(30000);
      const response = await call(admin, 'POST', '/projects', {
        name: `Proyecto 793 ${run}`, code: `C793${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e requirement 793', initDate: '2026-01-01',
      });
      assert.ok([200, 201].includes(response.status), JSON.stringify(response.body));
      const projects = (await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>;
      projectId = projects.find((p) => p.name === `Proyecto 793 ${run}`)!.id;
    });

    it('[TAR-37] [TAR-07] [TAR-E19] creates with the date given, reads it back, empties it with null and refuses a finish before it', async () => {
      const created = await call(user, 'POST', '/objectives', {
        ...base, title: 'Inicio 793', projectId, startDate: '2026-03-02', estimatedFinishDate: '2026-03-20',
      });
      assert.strictEqual(created.status, 201, JSON.stringify(created.body));
      const id = (created.body as { id: number }).id;
      assert.strictEqual((await call(user, 'GET', `/objectives/${id}`)).body.startDate, '2026-03-02');
      const listed = (await call(user, 'GET', `/objectives?projectId=${projectId}`)).body as Array<{ id: number; startDate: string | null }>;
      assert.strictEqual(listed.find((task) => task.id === id)!.startDate, '2026-03-02');

      const refused = await call(user, 'PATCH', `/objectives/${id}`, {
        ...base, title: 'Inicio 793', startDate: '2026-03-25', estimatedFinishDate: '2026-03-20',
      });
      assert.strictEqual(refused.status, 400);
      assert.strictEqual(refused.body.code, 'invalid_fields');
      assert.strictEqual(refused.body.message, START_AFTER_FINISH);
      assert.strictEqual((await call(user, 'GET', `/objectives/${id}`)).body.startDate, '2026-03-02');

      const emptied = await call(user, 'PATCH', `/objectives/${id}`, { ...base, title: 'Inicio 793', startDate: null });
      assert.strictEqual(emptied.status, 200, JSON.stringify(emptied.body));
      assert.strictEqual((await call(user, 'GET', `/objectives/${id}`)).body.startDate, null);
    });
  });

  describe('#798 the dates of a project are calendar days', () => {
    it('[PRY-20] [PRY-12] a team member and an admin create and edit with a day or a date with time, and read back the UTC day at 00:00', async () => {
      for (const [who, token] of [['user', user], ['admin', admin]]) {
        const base = {
          name: `Proyecto 798 ${who} ${run}`, code: `D798${who}`, status: 'activo', type: 'comercial', description: 'e2e requirement 798',
        };
        const created = await call(token, 'POST', '/projects', { ...base, initDate: '2026-03-02', endDate: '2026-05-31T22:30:00-03:00' });
        assert.strictEqual(created.status, 201, JSON.stringify(created.body));
        const id = (created.body as { id: number }).id;
        const dates = async () => {
          const { body } = await call(token, 'GET', `/projects/${id}`);
          return [body.initDate, body.endDate];
        };
        assert.deepStrictEqual(await dates(), ['2026-03-02T00:00:00.000Z', '2026-06-01T00:00:00.000Z']);

        const listed = (await call(token, 'GET', `/projects?search=${encodeURIComponent(base.name)}`)).body as Array<{ id: number; initDate: string }>;
        assert.strictEqual(listed.find((project) => project.id === id)!.initDate, '2026-03-02T00:00:00.000Z');

        const edited = await call(token, 'PATCH', `/projects/${id}`, { ...base, initDate: '2026-04-01T03:00:00.000Z' });
        assert.strictEqual(edited.status, 200, JSON.stringify(edited.body));
        assert.deepStrictEqual(await dates(), ['2026-04-01T00:00:00.000Z', null]);
      }
    });
  });

  describe('#636 the portal reads documents in the name of the person', () => {
    // The fixed public document of the fake jiku-docs module, and the log of its calls
    // (deploy/test/fake-docs: GET /test/calls).
    const DOCS_TEST_URL = (process.env.FAKE_DOCS_TEST_URL || 'http://localhost:9500').replace(/\/$/, '');
    const DOC = process.env.FAKE_DOCS_PUBLIC_DOCUMENT_ID || '01KE2E00000000000000000D0C';
    const ATT = process.env.FAKE_DOCS_PUBLIC_ATTACHMENT_ID || '01KE2E00000000000000000A77';
    const MISSING = '01KE2E00000000000000000000';
    const DENIED = process.env.FAKE_DOCS_DENIED_DOCUMENT_ID || '01KE2E0000000000000000DENY';
    const PEOPLE = [
      { name: 'external', sub: '300000000000000003', roles: ['external-user'], token: () => external },
      { name: 'user', sub: '300000000000000002', roles: ['user'], token: () => user },
      { name: 'admin', sub: '300000000000000001', roles: ['admin'], token: () => admin },
    ];

    type ModuleCall = { seq: number; kind: string; method: string; actor: { id: string; roles: string[] } | null; answered: string };
    async function moduleCalls() {
      const response = await fetch(`${DOCS_TEST_URL}/test/calls`);
      assert.strictEqual(response.status, 200, 'the fake jiku-docs module lists its calls');
      return (await response.json()) as ModuleCall[];
    }
    // The calls a test made are the ones numbered after the last one it saw: the list keeps only
    // the module's last calls, so its length stops growing once it is full (#687).
    const lastCallSeq = async () => {
      const calls = await moduleCalls();
      return calls.length ? calls[calls.length - 1].seq : 0;
    };
    const callsSince = async (seq: number) => (await moduleCalls()).filter((c) => c.seq > seq);

    for (const person of PEOPLE) {
      it(`[636-AC-01] [DOC-19] ${person.name} opens a public document and downloads its attachment; the module is called with its identity`, async () => {
        const before = await lastCallSeq();
        const opened = await call(person.token(), 'GET', `/opus/docs/documents/${DOC}`);
        assert.strictEqual(opened.status, 200);
        assert.strictEqual(opened.body.id, DOC);
        assert.strictEqual(opened.body.visibility, 'public');

        const download = await fetch(`${API_URL}/api/opus/docs/documents/${DOC}/attachments/${ATT}`, {
          headers: { Authorization: `Bearer ${person.token()}` },
          redirect: 'manual',
        });
        assert.strictEqual(download.status, 302);
        assert.ok(download.headers.get('location'));

        const made = await callsSince(before);
        assert.deepStrictEqual(made.map((c) => c.method), ['documents.get', 'documents.get', `attachments.${ATT}.request-download`]);
        for (const made1 of made) {
          assert.ok(made1.actor, `${made1.method} carried an identity, not the service's`);
          assert.strictEqual(made1.actor!.id, person.sub);
          assert.deepStrictEqual(made1.actor!.roles, person.roles);
        }
      });
    }

    it('[687-AC-01] once the module\'s list of calls is full, a test still finds the calls it made, newest last', async function () {
      this.timeout(120000);
      // More calls than the module keeps (CALLS_KEPT, 200): from here on the list drops its oldest.
      for (let i = 0; i < 205; i += 1) {
        const opened = await call(admin, 'GET', `/opus/docs/documents/${DOC}`);
        assert.strictEqual(opened.status, 200);
      }
      const full = await moduleCalls();
      assert.strictEqual(full.length, 200, 'the module keeps its last 200 calls');
      full.forEach((c, i) => i > 0 && assert.strictEqual(c.seq, full[i - 1].seq + 1, 'consecutive, newest last'));

      const before = await lastCallSeq();
      const opened = await call(external, 'GET', `/opus/docs/documents/${DOC}`);
      assert.strictEqual(opened.status, 200);

      const after = await moduleCalls();
      assert.strictEqual(after.length, 200, 'the length no longer tells the new calls apart');
      const made = await callsSince(before);
      assert.deepStrictEqual(
        made.map((c) => [c.method, c.actor]),
        [['documents.get', { id: '300000000000000003', roles: ['external-user'] }]]
      );
      assert.strictEqual(made[0].seq, before + 1);
    });

    it('[DOC-E19] a document the module does not return, or an attachment that is not of the document, answers 404 with the fixed text', async () => {
      const missing = await call(external, 'GET', `/opus/docs/documents/${MISSING}`);
      assert.strictEqual(missing.status, 404);
      assert.deepStrictEqual(missing.body, { code: 'document_not_found', message: 'Documento no encontrado' });

      const otherAttachment = await call(external, 'GET', `/opus/docs/documents/${DOC}/attachments/${MISSING}`);
      assert.strictEqual(otherAttachment.status, 404);
      assert.deepStrictEqual(otherAttachment.body, { code: 'attachment_not_found', message: 'Adjunto no encontrado' });
    });

    for (const person of PEOPLE) {
      it(`[DOC-E19] ${person.name}: a document the module refuses with «permission denied» answers exactly as one that does not exist, and so does its attachment`, async () => {
        const before = await lastCallSeq();
        const missing = await call(person.token(), 'GET', `/opus/docs/documents/${MISSING}`);
        const denied = await call(person.token(), 'GET', `/opus/docs/documents/${DENIED}`);
        assert.strictEqual(denied.status, 404);
        assert.deepStrictEqual(denied.body, { code: 'document_not_found', message: 'Documento no encontrado' });
        assert.strictEqual(missing.status, denied.status);
        assert.deepStrictEqual(missing.body, denied.body);

        const deniedAttachment = await fetch(`${API_URL}/api/opus/docs/documents/${DENIED}/attachments/${ATT}`, {
          headers: { Authorization: `Bearer ${person.token()}` },
          redirect: 'manual',
        });
        assert.strictEqual(deniedAttachment.status, 404);
        assert.deepStrictEqual(await deniedAttachment.json(), { code: 'document_not_found', message: 'Documento no encontrado' });

        // The module really refused it, in the person's name: the 404 is the api's translation.
        const made = await callsSince(before);
        assert.deepStrictEqual(
          made.map((c) => [c.method, c.answered]),
          [['documents.get', 'document_not_found'], ['documents.get', 'permission_denied'], ['documents.get', 'permission_denied']]
        );
        assert.ok(made.every((c) => c.actor && c.actor.id === person.sub));
      });
    }
  });

  describe('#792 removing a document attachment goes to the module in the name of the person', () => {
    const DOCS_TEST_URL = (process.env.FAKE_DOCS_TEST_URL || 'http://localhost:9500').replace(/\/$/, '');
    // The fake module answers success for its fixed attachment (and keeps it, so other tests still
    // find it), `permission_denied` for this one and `attachment_not_found` for any other.
    const ATT = process.env.FAKE_DOCS_PUBLIC_ATTACHMENT_ID || '01KE2E00000000000000000A77';
    const DENIED = process.env.FAKE_DOCS_DENIED_ATTACHMENT_ID || '01KE2E00000000000000DENYA7';
    const MISSING = '01KE2E00000000000000000000';
    type ModuleCall = { seq: number; method: string; actor: { id: string; roles: string[] } | null; answered: string };
    const moduleCalls = async () => (await (await fetch(`${DOCS_TEST_URL}/test/calls`)).json()) as ModuleCall[];
    const lastSeq = async () => {
      const calls = await moduleCalls();
      return calls.length ? calls[calls.length - 1].seq : 0;
    };

    for (const person of [
      { name: 'user', sub: '300000000000000002', roles: ['user'], token: () => user },
      { name: 'admin', sub: '300000000000000001', roles: ['admin'], token: () => admin },
    ]) {
      it(`[DOC-26] ${person.name} removes an attachment: the api publishes attachments.{id}.delete with its identity`, async () => {
        const before = await lastSeq();
        const removed = await call(person.token(), 'DELETE', `/docs/attachments/${ATT}`);
        assert.strictEqual(removed.status, 200);
        assert.deepStrictEqual(removed.body, { id: ATT });
        const made = (await moduleCalls()).filter((c) => c.seq > before);
        assert.deepStrictEqual(made.map((c) => [c.method, c.answered]), [[`attachments.${ATT}.delete`, 'success']]);
        assert.deepStrictEqual(made[0].actor, { id: person.sub, roles: person.roles });
      });
    }

    it('[DOC-E29] the module refuses it: 403 permission_denied; an attachment that no longer exists: 404', async () => {
      const denied = await call(user, 'DELETE', `/docs/attachments/${DENIED}`);
      assert.strictEqual(denied.status, 403);
      assert.strictEqual(denied.body.code, 'permission_denied');
      const missing = await call(user, 'DELETE', `/docs/attachments/${MISSING}`);
      assert.strictEqual(missing.status, 404);
      assert.strictEqual(missing.body.code, 'attachment_not_found');
    });

    it('[DOC-E3] a client user gets 403 and the module is not called', async () => {
      const before = await lastSeq();
      const refused = await call(external, 'DELETE', `/docs/attachments/${ATT}`);
      assert.strictEqual(refused.status, 403);
      assert.deepStrictEqual(refused.body, { code: 'access_denied', message: 'Access denied' });
      assert.deepStrictEqual((await moduleCalls()).filter((c) => c.seq > before), []);
    });
  });

  describe('#808 who uploaded a document attachment: to the manager, never to the portal', () => {
    // The fixed public document of the fake jiku-docs module: its attachment carries
    // `uploadedByName`, as the module answers since DEC-60.
    const DOC = process.env.FAKE_DOCS_PUBLIC_DOCUMENT_ID || '01KE2E00000000000000000D0C';

    for (const person of [
      { name: 'user', token: () => user },
      { name: 'admin', token: () => admin },
    ]) {
      it(`[DOC-29] ${person.name} reads the document in the manager with the uploader name of each attachment`, async () => {
        const opened = await call(person.token(), 'GET', `/docs/documents/${DOC}`);
        assert.strictEqual(opened.status, 200);
        assert.ok(opened.body.attachments.length > 0);
        assert.strictEqual(opened.body.attachments[0].uploadedByName, 'Ana Admin');
      });
    }

    for (const person of [
      { name: 'external', token: () => external },
      { name: 'user', token: () => user },
      { name: 'admin', token: () => admin },
    ]) {
      it(`[DOC-30] ${person.name} reads it through the portal: no attachment carries who uploaded it`, async () => {
        const opened = await call(person.token(), 'GET', `/opus/docs/documents/${DOC}`);
        assert.strictEqual(opened.status, 200);
        assert.ok(opened.body.attachments.length > 0);
        for (const attachment of opened.body.attachments) {
          assert.ok(!('uploadedByName' in attachment), 'the portal answer has no uploader name');
        }
        assert.ok(!JSON.stringify(opened.body).includes('Ana Admin'));
      });
    }
  });

  describe('#708 the api counts days in the team time zone', () => {
    // `make up` runs with the default «zona horaria del equipo» (docker-compose.yml).
    const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
    let personId = 0;

    before(async () => {
      [{ id: personId }] = await dbQuery<{ id: number }>(
        `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
         VALUES ('E2E 708', $1, true, true, '2026-01-01', now(), now()) RETURNING id`,
        [run],
      );
    });

    after(async () => {
      await dbQuery('DELETE FROM unworked_times WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM worked_times WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM people_requirements WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM people_objectives WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM people WHERE id = $1', [personId]);
    });

    /** A project of this run (removed by the suite's cleanup), through the api as the team does. */
    async function projectOfRun(): Promise<number> {
      const name = `Proyecto 708 ${run}`;
      const made = await call(admin, 'POST', '/projects', {
        name, code: `Z708${run}`.slice(0, 10).toUpperCase(), status: 'activo', type: 'comercial',
        description: 'e2e #708', initDate: '2026-01-01',
      });
      assert.ok(made.status < 300, JSON.stringify(made.body));
      return ((await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>).find((p) => p.name === name)!.id;
    }

    async function createdId(path: string, body: unknown): Promise<number> {
      const response = await call(admin, 'POST', path, body);
      assert.strictEqual(response.status, 201, `POST ${path} answered ${response.status}: ${JSON.stringify(response.body)}`);
      return (response.body as { id: number }).id;
    }

    it('[HOR-10] [708-AC-01] the time-entry targets offer what was finished on today − 7 of the team time zone, not what was finished a minute earlier', async () => {
      const projectId = await projectOfRun();
      const today = dayIn(new Date(), TEAM_TZ);
      const edge = startOfDayIn(addDays(today, -7), TEAM_TZ);
      const before = new Date(edge.getTime() - 60_000);

      const reqIn = await createdId('/requirements', { title: 'Resuelto hoy − 7 (708)', description: 'x', projectId });
      const reqOut = await createdId('/requirements', { title: 'Resuelto hoy − 8 (708)', description: 'x', projectId });
      const taskIn = await createdId('/objectives', { title: 'Finalizada hoy − 7 (708)', state: 'activo', area: 'desarrollo', priority: 1, projectId, personIds: [personId] });
      const taskOut = await createdId('/objectives', { title: 'Finalizada hoy − 8 (708)', state: 'activo', area: 'desarrollo', priority: 1, projectId, personIds: [personId] });
      // What the product does not write directly (a finish date in the past) is set in the database.
      for (const [id, at] of [[reqIn, edge], [reqOut, before]] as const) {
        await dbQuery('UPDATE requirements SET state = \'resuelto\', finished_at = $1 WHERE id = $2', [at, id]);
        await dbQuery('INSERT INTO people_requirements (person_id, requirement_id, is_leader) VALUES ($1, $2, true)', [personId, id]);
      }
      for (const [id, at] of [[taskIn, edge], [taskOut, before]] as const) {
        await dbQuery('UPDATE objectives SET state = \'finalizado\', finished_at = $1 WHERE id = $2', [at, id]);
      }

      const requirements = await call(user, 'GET', `/worked-times/person-requirements?personId=${personId}`);
      assert.strictEqual(requirements.status, 200);
      const reqIds = (requirements.body as Array<{ id: number }>).map((r) => r.id);
      assert.ok(reqIds.includes(reqIn), `resolved at 00:00 of today − 7 is offered: ${JSON.stringify(reqIds)}`);
      assert.ok(!reqIds.includes(reqOut), 'resolved at 23:59 of today − 8 is not offered');

      const tasks = await call(user, 'GET', `/worked-times/person-objectives?personId=${personId}`);
      assert.strictEqual(tasks.status, 200);
      const taskIds = (tasks.body as Array<{ id: number }>).map((t) => t.id);
      assert.ok(taskIds.includes(taskIn), `finished at 00:00 of today − 7 is offered: ${JSON.stringify(taskIds)}`);
      assert.ok(!taskIds.includes(taskOut), 'finished at 23:59 of today − 8 is not offered');
    });

    it('[TAR-23] [708-AC-01] «Tareas por proyecto» sums the hours of the current month of the team time zone', async () => {
      const projectId = ((await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto 708 ${run}`)?.id ?? await projectOfRun();
      const task = await createdId('/objectives', { title: 'Activa (708)', state: 'activo', area: 'desarrollo', priority: 1, projectId, personIds: [personId] });
      const [year, month] = dayIn(new Date(), TEAM_TZ).split('-').map(Number);
      const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
      const lastOfPrevious = new Date(Date.UTC(year, month - 1, 0));
      for (const [date, minutes] of [[firstOfMonth, 25], [lastOfPrevious, 5]] as const) {
        await dbQuery(
          'INSERT INTO worked_times (date, minutes, project_id, person_id, objective_id, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, now(), now())',
          [date, minutes, projectId, personId, task],
        );
      }

      const summary = await call(user, 'GET', '/projects/objectives-summary');
      assert.strictEqual(summary.status, 200);
      const row = (summary.body as Array<{ project: { id: number }; monthWorkedMinutes: number; totalWorkedMinutes: number }>)
        .find((r) => r.project.id === projectId);
      assert.ok(row, 'the project is listed');
      assert.strictEqual(row!.monthWorkedMinutes, 25);
      assert.strictEqual(row!.totalWorkedMinutes, 30);
    });

    it('[AUS-06] [AUS-E7] [708-AC-01] an absence created on today − 10 of the team time zone is deleted, one created a minute earlier is refused', async () => {
      const today = dayIn(new Date(), TEAM_TZ);
      const edge = startOfDayIn(addDays(today, -10), TEAM_TZ);
      const ids: number[] = [];
      for (let i = 0; i < 2; i += 1) {
        const created = await call(admin, 'POST', '/unworked-times', { date: today, minutes: 30, reason: 'medico', personId });
        assert.strictEqual(created.status, 201, JSON.stringify(created.body));
        ids.push((created.body as { id: number }).id);
      }
      // 00:00 of today − 10 in the team time zone: inside, though more than 10 × 24 hours ago.
      await dbQuery('UPDATE unworked_times SET created_at = $1 WHERE id = $2', [edge, ids[0]]);
      // 23:59 of today − 11: outside.
      await dbQuery('UPDATE unworked_times SET created_at = $1 WHERE id = $2', [new Date(edge.getTime() - 60_000), ids[1]]);

      const refused = await call(user, 'DELETE', `/unworked-times/${ids[1]}`);
      assert.strictEqual(refused.status, 400);
      assert.strictEqual((refused.body as { code: string }).code, 'deadline_exceeded');
      assert.strictEqual((refused.body as { message: string }).message, 'Solo se pueden eliminar registros creados en los últimos 10 días');

      const deleted = await call(admin, 'DELETE', `/unworked-times/${ids[0]}`);
      assert.strictEqual(deleted.status, 200, JSON.stringify(deleted.body));
    });
  });
  describe('#789 editing a load and an absence, with a note', () => {
    const USER_SUB = '300000000000000002';
    let personId = 0;
    let createdPerson = false;
    let projectId = 0;
    const worked: number[] = [];
    const absences: number[] = [];

    before(async () => {
      // The presentation mirrors the identity in `users`, which a Person links to.
      assert.strictEqual((await call(user, 'POST', '/auth/present')).status, 200);
      const linked = await dbQuery<{ id: number }>('SELECT id FROM people WHERE user_id = $1', [USER_SUB]);
      if (linked.length) {
        personId = linked[0].id;
      } else {
        [{ id: personId }] = await dbQuery<{ id: number }>(
          `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, user_id, created_at, updated_at)
           VALUES ('E2E 789', $1, true, true, '2026-01-01', $2, now(), now()) RETURNING id`,
          [run, USER_SUB],
        );
        createdPerson = true;
      }
      const name = `Proyecto 789 ${run}`;
      const made = await call(admin, 'POST', '/projects', {
        name, code: `Z789${run}`.slice(0, 10).toUpperCase(), status: 'activo', type: 'comercial',
        description: 'e2e #789', initDate: '2026-01-01',
      });
      assert.ok(made.status < 300, JSON.stringify(made.body));
      projectId = ((await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>).find((p) => p.name === name)!.id;
    });

    after(async () => {
      await dbQuery('DELETE FROM worked_times WHERE id = ANY($1::int[])', [worked]);
      await dbQuery('DELETE FROM unworked_times WHERE id = ANY($1::int[])', [absences]);
      if (createdPerson) await dbQuery('DELETE FROM people WHERE id = $1', [personId]);
    });

    it('[HOR-22] [HOR-23] [AUS-11] [AUS-12] a team member edits their own load and absence, with a note', async () => {
      const today = dayIn(new Date(), process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires');

      const load = await call(user, 'POST', '/worked-times', { date: today, minutes: 30, projectId, note: '  Primera nota  ' });
      assert.strictEqual(load.status, 201, JSON.stringify(load.body));
      worked.push(load.body.id);
      assert.strictEqual(load.body.note, 'Primera nota');
      assert.strictEqual(load.body.personId, personId);

      const edited = await call(user, 'PATCH', `/worked-times/${load.body.id}`, { minutes: 45, note: 'Nota editada' });
      assert.strictEqual(edited.status, 200, JSON.stringify(edited.body));
      assert.strictEqual(edited.body.minutes, 45);
      assert.strictEqual(edited.body.note, 'Nota editada');
      assert.strictEqual(edited.body.project.id, projectId);
      const listed = await call(user, 'GET', `/worked-times?date=${today}&personId=${personId}`);
      assert.strictEqual(listed.body.find((w: { id: number }) => w.id === load.body.id).note, 'Nota editada');

      const absence = await call(user, 'POST', '/unworked-times', { date: today, minutes: 15, reason: 'tramite', note: 'Banco' });
      assert.strictEqual(absence.status, 201, JSON.stringify(absence.body));
      absences.push(absence.body.id);
      assert.strictEqual(absence.body.note, 'Banco');

      const changed = await call(user, 'PATCH', `/unworked-times/${absence.body.id}`, { reason: 'medico', note: '' });
      assert.strictEqual(changed.status, 200, JSON.stringify(changed.body));
      assert.strictEqual(changed.body.reason, 'medico');
      assert.strictEqual(changed.body.note, null);
    });

    it('[HOR-22] [AUS-11] [HOR-E12] [AUS-E8] [INV-05] an admin edits another person\'s load and absence; a team member editing them gets 403', async () => {
      const today = dayIn(new Date(), process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires');
      const [{ id: otherId }] = await dbQuery<{ id: number }>(
        `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
         VALUES ('E2E 789 otra', $1, true, true, '2026-01-01', now(), now()) RETURNING id`,
        [run],
      );
      try {
        const load = await call(admin, 'POST', '/worked-times', { date: today, minutes: 30, projectId, personId: otherId });
        assert.strictEqual(load.status, 201, JSON.stringify(load.body));
        worked.push(load.body.id);
        const absence = await call(admin, 'POST', '/unworked-times', { date: today, minutes: 15, reason: 'tramite', personId: otherId });
        assert.strictEqual(absence.status, 201, JSON.stringify(absence.body));
        absences.push(absence.body.id);

        for (const path of [`/worked-times/${load.body.id}`, `/unworked-times/${absence.body.id}`]) {
          const refused = await call(user, 'PATCH', path, { minutes: 20, note: 'ajena' });
          assert.strictEqual(refused.status, 403, `PATCH ${path} answered ${refused.status}`);
          assert.deepStrictEqual(refused.body, { code: 'access_denied', message: 'Solo podés editar tus propios registros' });
        }

        const edited = await call(admin, 'PATCH', `/worked-times/${load.body.id}`, { minutes: 50, note: 'Corregida por admin' });
        assert.strictEqual(edited.status, 200, JSON.stringify(edited.body));
        assert.strictEqual(edited.body.minutes, 50);
        assert.strictEqual(edited.body.note, 'Corregida por admin');
        assert.strictEqual(edited.body.personId, otherId);

        const changed = await call(admin, 'PATCH', `/unworked-times/${absence.body.id}`, { reason: 'medico', minutes: 25 });
        assert.strictEqual(changed.status, 200, JSON.stringify(changed.body));
        assert.strictEqual(changed.body.reason, 'medico');
        assert.strictEqual(changed.body.minutes, 25);
      } finally {
        await dbQuery('DELETE FROM worked_times WHERE person_id = $1', [otherId]);
        await dbQuery('DELETE FROM unworked_times WHERE person_id = $1', [otherId]);
        await dbQuery('DELETE FROM people WHERE id = $1', [otherId]);
      }
    });

    it('[HOR-E22] [AUS-E14] a client user cannot edit a load or an absence: 403 «Access denied»', async () => {
      for (const path of [`/worked-times/${worked[0] ?? 987654321}`, `/unworked-times/${absences[0] ?? 987654321}`]) {
        const refused = await call(external, 'PATCH', path, { minutes: 10 });
        assert.strictEqual(refused.status, 403, `PATCH ${path} answered ${refused.status}`);
        assert.deepStrictEqual(refused.body, { code: 'access_denied', message: 'Access denied' });
      }
    });
  });
  describe('#791 the hours reports give the minutes of each day', () => {
    // A week of 2020 no other load reaches: the reports of the range hold only this run's.
    const MONDAY = '2020-03-02';
    let personId = 0;
    let projectId = 0;

    before(async () => {
      [{ id: personId }] = await dbQuery<{ id: number }>(
        `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
         VALUES ('E2E 791', $1, true, true, '2020-01-01', now(), now()) RETURNING id`,
        [run],
      );
      const name = `Proyecto 791 ${run}`;
      const made = await call(admin, 'POST', '/projects', {
        name, code: `Z791${run}`.slice(0, 10).toUpperCase(), status: 'activo', type: 'comercial',
        description: 'e2e #791', initDate: '2020-01-01',
      });
      assert.ok(made.status < 300, JSON.stringify(made.body));
      projectId = ((await call(admin, 'GET', '/projects')).body as Array<{ id: number; name: string }>).find((p) => p.name === name)!.id;
      // The days as core stores them: midnight UTC of the day for a load, a date for an absence.
      for (const [date, minutes] of [['2020-03-02', 120], ['2020-03-02', 60], ['2020-03-04', 300]] as const) {
        await dbQuery(
          'INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at) VALUES ($1::date, $2, $3, $4, now(), now())',
          [date, minutes, projectId, personId],
        );
      }
      await dbQuery(
        `INSERT INTO unworked_times (date, minutes, reason, person_id, created_at, updated_at) VALUES ('2020-03-03', 360, 'vacaciones', $1, now(), now())`,
        [personId],
      );
    });

    after(async () => {
      await dbQuery('DELETE FROM unworked_times WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM worked_times WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM people WHERE id = $1', [personId]);
    });

    const range = `dateFrom=${MONDAY}&dateTo=2020-03-08`;

    it('[HOR-14] a team member reads the report by person with the minutes of each day, absences included', async () => {
      const response = await call(user, 'GET', `/worked-times/report/by-person?${range}`);
      assert.strictEqual(response.status, 200, JSON.stringify(response.body));
      const person = (response.body as Array<any>).find((p) => p.personId === personId);
      assert.ok(person, 'the person of the run is in the report');
      assert.strictEqual(person.totalMinutes, 840);
      assert.deepStrictEqual(person.days, [
        { date: '2020-03-02', minutes: 180 },
        { date: '2020-03-03', minutes: 360 },
        { date: '2020-03-04', minutes: 300 },
      ]);
      const project = person.projects.find((p: any) => p.projectId === projectId);
      assert.deepStrictEqual(project.days, [
        { date: '2020-03-02', minutes: 180 },
        { date: '2020-03-04', minutes: 300 },
      ]);
      assert.deepStrictEqual(project.objectives[0].days, project.days);
      const absence = person.projects.find((p: any) => p.projectCode === 'AUS');
      assert.deepStrictEqual(absence.days, [{ date: '2020-03-03', minutes: 360 }]);
    });

    it('[HOR-15] an admin reads the report by project with the minutes of each day, per person', async () => {
      const response = await call(admin, 'GET', `/worked-times/report/by-project?${range}`);
      assert.strictEqual(response.status, 200, JSON.stringify(response.body));
      const project = (response.body as Array<any>).find((p) => p.projectId === projectId);
      assert.ok(project, 'the project of the run is in the report');
      assert.strictEqual(project.totalMinutes, 480);
      assert.deepStrictEqual(project.days, [
        { date: '2020-03-02', minutes: 180 },
        { date: '2020-03-04', minutes: 300 },
      ]);
      assert.deepStrictEqual(project.persons, [{
        personId, personFirstName: 'E2E 791', personLastName: run, totalMinutes: 480,
        days: [{ date: '2020-03-02', minutes: 180 }, { date: '2020-03-04', minutes: 300 }],
      }]);
      assert.ok(!(response.body as Array<any>).some((p) => p.projectCode === 'AUS'), 'no absences by project');
    });

    it('[HOR-E14] a client user cannot read the reports', async () => {
      for (const path of ['/worked-times/report/by-person', '/worked-times/report/by-project']) {
        const refused = await call(external, 'GET', `${path}?${range}`);
        assert.strictEqual(refused.status, 403, `${path} answered ${refused.status}`);
      }
    });
  });

  // #786 · the filters, orders and counts of the manager's listings, through the real stack.
  describe('[PRY-18] [REQ-42] [TAR-34] listing counts', () => {
    let clientId: number;
    let activeId: number;
    let analysisId: number;

    before(async function () {
      this.timeout(30000);
      const client = await call(admin, 'POST', '/clients', { name: `Actor 786 ${run}`, description: '' });
      assert.ok([200, 201].includes(client.status), JSON.stringify(client.body));
      clientId = ((await call(user, 'GET', '/clients')).body as Array<{ id: number; name: string }>)
        .find((c) => c.name === `Actor 786 ${run}`)!.id;
      for (const [name, status, type] of [
        [`Listado 786 activo ${run}`, 'activo', 'interno'],
        [`Listado 786 analisis ${run}`, 'analisis', 'comercial'],
      ]) {
        const created = await call(admin, 'POST', '/projects', {
          name, code: `L${status[0]}${run}`.slice(0, 10).toUpperCase(), clientId, status, type,
          description: 'e2e #786', initDate: '2026-01-01',
        });
        assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
      }
      const mine = (await call(user, 'GET', `/projects?search=${run}&state=activo,analisis&clientId=${clientId}`))
        .body as Array<{ id: number; status: string }>;
      activeId = mine.find((p) => p.status === 'activo')!.id;
      analysisId = mine.find((p) => p.status === 'analisis')!.id;
      for (const [title, projectId, state, priority, type] of [
        [`R786 urgente ${run}`, activeId, 'desarrollo', 'urgente', 'mejora'],
        [`R786 alta ${run}`, activeId, 'revision', 'alta', null],
        [`R786 baja ${run}`, analysisId, 'analisis', 'baja', 'incidencia'],
      ]) {
        const created = await call(admin, 'POST', '/requirements', {
          title, description: 'x', projectId, state, priority, visibilityLevel: 'internal', ...(type ? { type } : {}),
        });
        assert.strictEqual(created.status, 201, JSON.stringify(created.body));
      }
      const today = dayIn(new Date(), process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires');
      for (const [title, finish] of [
        [`T786 vencida ${run}`, addDays(today, -3)],
        [`T786 semana ${run}`, addDays(today, 2)],
        [`T786 sin fecha ${run}`, null],
      ]) {
        const created = await call(admin, 'POST', '/objectives', {
          title, state: 'activo', area: 'desarrollo', priority: 1, projectId: activeId, personIds: [],
          ...(finish ? { estimatedFinishDate: finish } : {}),
        });
        assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
      }
    });

    it('[PRY-03] [PRY-18] the projects list counts and pages; its counts answer every state and type with the other filters', async () => {
      const count = await call(user, 'GET', `/projects?search=${run}&clientId=${clientId}&count=true`);
      assert.deepStrictEqual([count.status, count.body], [200, 2]);
      const page = await call(user, 'GET', `/projects?search=${run}&clientId=${clientId}&sort=name&page=2&limit=1`);
      assert.deepStrictEqual((page.body as Array<{ id: number }>).map((p) => p.id), [analysisId]);
      const counts = await call(user, 'GET', `/projects/counts?search=${run}&clientId=${clientId}&type=interno`);
      assert.strictEqual(counts.status, 200);
      assert.deepStrictEqual(counts.body.state, { analisis: 0, activo: 1, inactivo: 0, finalizado: 0, cancelado: 0 });
      // The type group is counted without the type filter.
      assert.deepStrictEqual(counts.body.type, { interno: 1, comercial: 1, investigacion: 0, propuesta: 0 });
    });

    it('[REQ-22] [REQ-42] requirements filter by several priorities, sort by priority and count each option', async () => {
      const list = await call(user, 'GET', `/requirements?clientId=${clientId}&priority=urgente,alta&sort=priority`);
      assert.deepStrictEqual((list.body as Array<{ title: string }>).map((r) => r.title), [`R786 urgente ${run}`, `R786 alta ${run}`]);
      const counts = await call(user, 'GET', `/requirements/counts?clientId=${clientId}&state=desarrollo,revision,analisis`);
      assert.strictEqual(counts.status, 200);
      assert.strictEqual(counts.body.priority.urgente, 1);
      assert.strictEqual(counts.body.priority.baja, 1);
      assert.strictEqual(counts.body.type.sin_tipo, 1);
      assert.strictEqual(counts.body.state.analisis, 1);
      const bad = await call(user, 'GET', '/requirements/counts?priority=altisima');
      assert.deepStrictEqual([bad.status, bad.body.code], [400, 'invalid_fields']);
    });

    it('[TAR-16] [TAR-34] tasks filter by finish in the team day and count each finish', async () => {
      const overdue = await call(user, 'GET', `/objectives?projectId=${activeId}&finish=vencida`);
      assert.deepStrictEqual((overdue.body as Array<{ title: string }>).map((t) => t.title), [`T786 vencida ${run}`]);
      const counts = await call(user, 'GET', `/objectives/counts?projectId=${activeId}`);
      assert.strictEqual(counts.status, 200);
      assert.deepStrictEqual(counts.body.finish, { vencida: 1, proximos_7_dias: 1, mas_adelante: 0, sin_fecha: 1 });
      assert.strictEqual(counts.body.state.activo, 3);
      const bad = await call(user, 'GET', '/objectives/counts?finish=ayer');
      assert.deepStrictEqual([bad.status, bad.body.code], [400, 'invalid_fields']);
    });

    it('[PRY-E14] [REQ-E11] [TAR-E15] a client user gets 403 on the three counts', async () => {
      for (const path of ['/projects/counts', '/requirements/counts', '/objectives/counts']) {
        const refused = await call(external, 'GET', path);
        assert.strictEqual(refused.status, 403, `${path} answered ${refused.status}`);
      }
    });
  });

  // #787 · the global search of the manager, through the real stack: the api reads with its
  // read-only role and compares with the `unaccent` the migrations create.
  describe('[BSQ-10] the global search', () => {
    let projectId: number;
    let clientId: number;
    let requirementId: number;
    let taskId: number;

    before(async function () {
      this.timeout(30000);
      const client = await call(admin, 'POST', '/clients', { name: `Estudio diseño ${run}`, description: '' });
      assert.ok([200, 201].includes(client.status), JSON.stringify(client.body));
      clientId = ((await call(user, 'GET', '/clients')).body as Array<{ id: number; name: string }>)
        .find((c) => c.name === `Estudio diseño ${run}`)!.id;
      const project = await call(admin, 'POST', '/projects', {
        name: `Rediseño ${run}`, code: `B${run}`.slice(0, 10).toUpperCase(), clientId, status: 'finalizado',
        type: 'comercial', description: 'e2e #787', initDate: '2026-01-01',
      });
      assert.ok([200, 201].includes(project.status), JSON.stringify(project.body));
      projectId = ((await call(user, 'GET', `/projects?search=${run}&clientId=${clientId}&state=finalizado`)).body as Array<{ id: number }>)[0].id;
      const requirement = await call(admin, 'POST', '/requirements', {
        title: `Cotización de diseño ${run}`, description: 'x', projectId, state: 'cancelado', priority: 'media', visibilityLevel: 'internal',
      });
      assert.strictEqual(requirement.status, 201, JSON.stringify(requirement.body));
      requirementId = requirement.body.id;
      const task = await call(admin, 'POST', '/objectives', {
        title: `Maquetar diseño ${run}`, state: 'activo', area: 'diseño', priority: 1, projectId, personIds: [],
      });
      assert.ok([200, 201].includes(task.status), JSON.stringify(task.body));
      taskId = ((await call(user, 'GET', `/objectives?projectId=${projectId}`)).body as Array<{ id: number }>)[0].id;
    });

    it('[BSQ-03] [BSQ-04] [BSQ-05] [BSQ-11] [BSQ-12] a team member and an administrator find without case or accents, closed ones too', async () => {
      for (const token of [user, admin]) {
        const found = await call(token, 'GET', `/search?q=${encodeURIComponent(`DISENO ${run}`)}`);
        assert.strictEqual(found.status, 200, JSON.stringify(found.body));
        assert.deepStrictEqual(found.body.projects.items.map((p: { id: number }) => p.id), [projectId]);
        assert.strictEqual(found.body.projects.items[0].client.id, clientId);
        assert.deepStrictEqual(found.body.requirements.items.map((r: { id: number }) => r.id), [requirementId]);
        assert.deepStrictEqual(found.body.tasks.items.map((t: { id: number }) => t.id), [taskId]);
        assert.deepStrictEqual(found.body.clients.items, [{ id: clientId, name: `Estudio diseño ${run}`, projectCount: 1 }]);
      }
      const byNumber = await call(user, 'GET', `/search?q=${encodeURIComponent(`#${requirementId}`)}`);
      assert.strictEqual(byNumber.body.requirements.items[0].id, requirementId);
    });

    it('[BSQ-E1] a client user and an identity without user or admin get 403 before the parameters are checked', async () => {
      for (const token of [external, await machineTokenOf('jiku-docs')]) {
        const refused = await call(token, 'GET', '/search');
        assert.deepStrictEqual([refused.status, refused.body], [403, { code: 'access_denied', message: 'Access denied' }]);
      }
    });

    it('[BSQ-E2] a text of less than 2 characters is a 400', async () => {
      const refused = await call(user, 'GET', '/search?q=%20a%20');
      assert.deepStrictEqual([refused.status, refused.body.code], [400, 'invalid_fields']);
    });
  });
});
