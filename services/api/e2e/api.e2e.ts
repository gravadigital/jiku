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
import { createHash, randomBytes } from 'crypto';
import path from 'path';
import { Client as PgClient } from 'pg';
import { ZitadelServiceUser } from '@jiku/zitadel-auth';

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
  return ((await response.json()) as { access_token: string }).access_token;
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

describe('api HTTP — end to end against make up', () => {
  const run = Date.now().toString(36);
  let admin: string;
  let user: string;
  let external: string;

  before(async () => {
    [admin, user, external] = await Promise.all([tokenOf('admin'), tokenOf('user'), tokenOf('external')]);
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

  it('[626-AC-02] the machine token of @jiku/zitadel-auth (with the project id) is still accepted with its role', async () => {
    const response = await call(await machineTokenOf('jiku-api'), 'GET', '/requirements?limit=5');
    // Accepted (not 401) with its role `internal-app`, which does not read internal requirements.
    assert.strictEqual(response.status, 403, `answered ${response.status}: ${JSON.stringify(response.body)}`);
    assert.strictEqual((response.body as { code: string }).code, 'access_denied');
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

    it('[ARC-22] [ARC-E13] a client user previews by id a file of a public requirement, not one of a task', async () => {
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
});
