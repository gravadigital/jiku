/**
 * End to end of core's NATS interface, against the broker of `make up`.
 *
 * It enters as a client of the bus does: it connects with the sentinel credentials plus the
 * actor's access token (signed by the fake identity provider), the auth-callout validates the
 * token and grants the subjects of the actor's role, and core answers the request.
 *
 * NATS_URL, IDP_URL and NATS_INSTANCE point elsewhere when needed (defaults: `make up`).
 */
import assert from 'assert';
import { execFileSync } from 'child_process';
import path from 'path';
import { AckPolicy, DeliverPolicy, connect, credsAuthenticator, nanos, tokenAuthenticator, NatsConnection } from 'nats';
import { Client as PgClient } from 'pg';
import { inboxPrefix } from '@jiku/nats-protocol';
import { dayIn } from '../src/commands/times/week';
// Plain CommonJS shared by the four end-to-end suites (#704); no declarations, hence require.
const { removeE2eData, projectsNamed, clientsNamed } = require('../../../deploy/test/e2e-cleanup.js');

const NATS_URL = process.env.NATS_URL || 'nats://localhost:4222';
const IDP_URL = (process.env.IDP_URL || 'http://localhost:9400').replace(/\/$/, '');
const INSTANCE = process.env.NATS_INSTANCE || 'local';
const ROOT = path.join(__dirname, '..', '..', '..');
const API_URL = (process.env.API_URL || 'http://localhost:3100').replace(/\/$/, '');

/** The sentinel credentials live in the `nats-creds` volume of the local stack. */
function sentinelCreds(): Uint8Array {
  const out = execFileSync(
    'docker',
    ['compose', '-f', path.join(ROOT, 'docker-compose.yml'), 'run', '--rm', '--no-deps', '-T',
      '--entrypoint', 'cat', 'nats-identity', '/nats/creds/sentinel-client.creds'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }
  );
  return new Uint8Array(out);
}

/** `variant`: `other-issuer` or `other-project`, the refused tokens of #626 (deploy/test/fake-idp). */
async function tokenOf(user: string, variant?: string): Promise<{ token: string; sub: string }> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}${variant ? `&variant=${variant}` : ''}`);
  assert.strictEqual(response.status, 200);
  const body = (await response.json()) as { access_token: string; sub: string };
  return { token: body.access_token, sub: body.sub };
}

async function connectAs(user: string, variant?: string): Promise<{ nc: NatsConnection; sub: string }> {
  const { token, sub } = await tokenOf(user, variant);
  const nc = await connect({
    servers: NATS_URL,
    authenticator: [credsAuthenticator(sentinelCreds()), tokenAuthenticator(token)],
    // The callout only lets each identity subscribe to its own inbox (a hash of its user id).
    inboxPrefix: inboxPrefix(sub),
  });
  return { nc, sub };
}

/**
 * Core learns a direct caller's roles from the authentication event the callout publishes when
 * the caller connects, so the first request may arrive before that: it is retried briefly.
 */
async function query(nc: NatsConnection, sub: string, name: string, payload: unknown) {
  const subject = `${INSTANCE}.${sub}.jiku-queries.v1.${name}`;
  let last: any;
  for (let attempt = 0; attempt < 20; attempt++) {
    const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
    last = JSON.parse(new TextDecoder().decode(message.data));
    if (last.errorCode !== 'unknown_caller') return last;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return last;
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

describe('core NATS — end to end against make up', () => {
  // The project this suite creates carries the run in its name; the files of #631 no entity holds
  // are collected as they are created.
  const run = Date.now().toString(36);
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

  it('an internal user, authenticated by the auth-callout, queries the projects', async () => {
    const { nc, sub } = await connectAs('user');
    try {
      const reply = await query(nc, sub, 'projects.list', {});
      assert.strictEqual(reply.status, 'success', JSON.stringify(reply));
    } finally {
      await nc.close();
    }
  });

  for (const variant of ['other-issuer', 'other-project']) {
    for (const who of ['admin', 'user']) {
      it(`[CON-E16] [626-AC-01] refuses the connection of ${who} with a token of ${variant}`, async () => {
        // The roles carry the product's names (admin, user): only the issuer or the audience differ.
        await assert.rejects(
          async () => {
            const { nc } = await connectAs(who, variant);
            await nc.close();
          },
          /authorization|authentication/i,
          'the auth-callout refuses the connection'
        );
      });
    }
  }

  describe('#628 attachments and files a client user reaches over the bus', () => {
    let publicReq: number;
    let taskComment: number;
    let publicFile: number;
    let taskFile: number;

    /** Test data through the api as the admin, like any other actor would create it. */
    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 628 ${run}`, code: `B628${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #628', initDate: '2026-01-01',
      });
      const projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 628 ${run}`)!.id;
      const upload = async () =>
        ((await asAdmin('POST', '/attachments', { fileName: 'e2e.pdf', mimeType: 'application/pdf', fileSize: 10 })) as { fileId: number }).fileId;
      publicFile = await upload();
      taskFile = await upload();
      publicReq = (await asAdmin('POST', '/requirements', {
        title: 'Requisito público bus', description: 'x', projectId, visibilityLevel: 'public', fileIds: [publicFile],
      })).id;
      const task = (await asAdmin('POST', '/objectives', {
        title: 'Tarea pública bus', state: 'activo', area: 'desarrollo', priority: 1,
        projectId, personIds: [], visibilityLevel: 'public',
      })).id;
      taskComment = (await asAdmin('POST', `/objectives/${task}/comments`, {
        comment: 'comentario público', visibilityLevel: 'public', fileIds: [taskFile],
      })).id;

      // The product does not write the client's permission: the test does (testing.md).
      const { sub } = await tokenOf('external');
      const db = new PgClient({
        host: process.env.DATABASE_HOST || 'localhost',
        port: Number(process.env.DATABASE_PORT || 5432),
        user: process.env.DATABASE_USER || 'jiku',
        password: process.env.DATABASE_PASSWORD || 'jiku',
        database: process.env.DATABASE_NAME || 'jiku',
      });
      await db.connect();
      try {
        await db.query('INSERT INTO user_project_permissions (user_id, project_id) VALUES ($1, $2)', [sub, projectId]);
      } finally {
        await db.end();
      }
    });

    it('[CON-12] [GAR-14] a client user gets the attachments of a public requirement, not those of a public task comment', async () => {
      const { nc, sub } = await connectAs('external');
      try {
        const ofRequirement = await query(nc, sub, 'attachments.list', { filter: { entityType: 'requirement', entityId: publicReq } });
        assert.strictEqual(ofRequirement.status, 'success', JSON.stringify(ofRequirement));
        assert.ok(ofRequirement.data.items.some((a: { fileId: number }) => a.fileId === publicFile));

        const ofTaskComment = await query(nc, sub, 'attachments.list', { filter: { entityType: 'task_comment', entityId: taskComment } });
        assert.strictEqual(ofTaskComment.status, 'success', JSON.stringify(ofTaskComment));
        assert.deepStrictEqual(ofTaskComment.data.items, []);
      } finally {
        await nc.close();
      }
    });

    it('[CON-12] a client user gets a file of a public requirement by id, not one of a public task comment', async () => {
      const { nc, sub } = await connectAs('external');
      try {
        assert.strictEqual((await query(nc, sub, 'files.get', { id: publicFile })).status, 'success');
        const refused = await query(nc, sub, 'files.get', { id: taskFile });
        assert.strictEqual(refused.errorCode, 'file_not_found', JSON.stringify(refused));
      } finally {
        await nc.close();
      }
      const team = await connectAs('user');
      try {
        assert.strictEqual((await query(team.nc, team.sub, 'files.get', { id: taskFile })).status, 'success');
      } finally {
        await team.nc.close();
      }
    });
  });

  describe('#631 over the bus: the real size of an upload and what opens in the browser', () => {
    /** Like `query`, on the commands plane: retried while core has not mirrored the caller yet. */
    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    it('[ARC-05] [ARC-E18] [GAR-37] the link a caller of the bus gets takes only the declared bytes', async () => {
      const { nc, sub } = await connectAs('user');
      try {
        const asked = async () => {
          const reply = await command(nc, sub, 'files.request-upload', { fileName: 'bus.txt', mimeType: 'text/plain', fileSize: 10 });
          assert.strictEqual(reply.status, 'success', JSON.stringify(reply));
          files.push(reply.data.id);
          return reply.data.uploadUrl as string;
        };
        const put = (url: string, body: string) =>
          fetch(url, { method: 'PUT', body, headers: { 'Content-Type': 'text/plain' } });

        assert.strictEqual((await put(await asked(), '0123456789abcdef')).status, 403);
        assert.strictEqual((await put(await asked(), '01234')).status, 403);
        assert.strictEqual((await put(await asked(), '0123456789')).status, 200);
      } finally {
        await nc.close();
      }
    });

    it('[ARC-31] an inline read of an SVG uploaded before the change is signed attachment, without an error', async () => {
      const { nc, sub } = await connectAs('user');
      const db = new PgClient({
        host: process.env.DATABASE_HOST || 'localhost',
        port: Number(process.env.DATABASE_PORT || 5432),
        user: process.env.DATABASE_USER || 'jiku',
        password: process.env.DATABASE_PASSWORD || 'jiku',
        database: process.env.DATABASE_NAME || 'jiku',
      });
      await db.connect();
      try {
        // Uploaded by the caller itself, so its row exists in `users` (core mirrors it).
        const warm = await command(nc, sub, 'files.request-upload', { fileName: 'warm.txt', mimeType: 'text/plain', fileSize: 1 });
        if (warm.status === 'success') files.push(warm.data.id);
        const inserted = await db.query(
          `INSERT INTO files (file_name, file_size, mime_type, storage_key, storage_bucket, storage_region,
                              byte_status, uploaded_by, retention_status, created_at, updated_at)
           VALUES ('logo.svg', 120, 'image/svg+xml', $1, 'jiku', 'us-east-1', 'uploaded', $2, 'active', now(), now())
           RETURNING id`,
          [`grava-gestion/f/e2e-631-bus-${Date.now().toString(36)}.svg`, sub]
        );
        files.push(inserted.rows[0].id);
        const reply = await command(nc, sub, `files.${inserted.rows[0].id}.request-download`, { disposition: 'inline' });

        assert.strictEqual(reply.status, 'success', JSON.stringify(reply));
        const signed = new URL(reply.data.downloadUrl);
        assert.ok(signed.searchParams.get('response-content-disposition')!.startsWith('attachment;'));
      } finally {
        await db.end();
        await nc.close();
      }
    });
  });

  describe('#357 over the bus: open tasks of a resolved or cancelled requirement', () => {
    let projectId: number;

    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    /** A command published directly, as a connector does: retried while core mirrors the caller. */
    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    const stateOf = async (table: 'requirements' | 'objectives', id: number) =>
      (await dbQuery<{ state: string }>(`SELECT state FROM ${table} WHERE id = $1`, [id]))[0].state;

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 357 ${run}`, code: `B357${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #357', initDate: '2026-01-01',
      });
      projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 357 ${run}`)!.id;
    });

    it('[REQ-E20] [REQ-39] [TAR-E16] a caller of the bus resolves only confirming, and then cannot add tasks', async () => {
      const req = (await asAdmin('POST', '/requirements', {
        title: 'Requisito bus 357', description: 'x', projectId, state: 'desarrollo',
      })).id as number;
      const task = (await asAdmin('POST', '/objectives', {
        title: 'Tarea bus 357', state: 'activo', area: 'desarrollo', priority: 1, projectId, personIds: [], requirementId: req,
      })).id as number;

      const { nc, sub } = await connectAs('user');
      try {
        const refused = await command(nc, sub, `requirements.${req}.edit`, { state: 'resuelto' });
        assert.strictEqual(refused.status, 'failure');
        assert.strictEqual(refused.errorCode, 'requirement_has_open_tasks');
        assert.deepStrictEqual(refused.errorDetails, { openTasks: 1 });
        assert.strictEqual(await stateOf('requirements', req), 'desarrollo');

        const resolved = await command(nc, sub, `requirements.${req}.edit`, { state: 'resuelto', closeOpenTasks: true });
        assert.strictEqual(resolved.status, 'success', JSON.stringify(resolved));
        assert.strictEqual(await stateOf('requirements', req), 'resuelto');
        assert.strictEqual(await stateOf('objectives', task), 'finalizado');

        const added = await command(nc, sub, 'tasks.new', {
          title: 'No entra', responsiblePersonIds: [], projectId, requirementId: req,
        });
        assert.strictEqual(added.status, 'failure');
        assert.strictEqual(added.errorCode, 'requirement_closed');
      } finally {
        await nc.close();
      }
    });
  });

  describe('#793 over the bus: the start date of a task', () => {
    let projectId: number;
    const START_AFTER_FINISH = 'La fecha estimada de finalización no puede ser anterior al inicio';
    const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';

    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    /** A command published directly, as a connector does: retried while core mirrors the caller. */
    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    const startOf = async (id: number) =>
      (await dbQuery<{ start_date: string | null }>('SELECT start_date FROM objectives WHERE id = $1', [id]))[0].start_date;

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 793 ${run}`, code: `B793${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e requirement 793', initDate: '2026-01-01',
      });
      projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 793 ${run}`)!.id;
    });

    it('[TAR-37] [TAR-E19] tasks.new takes the team day by default or the date given, and refuses a finish before the start', async function () {
      this.timeout(30000);
      const { nc, sub } = await connectAs('user');
      try {
        const byDefault = await command(nc, sub, 'tasks.new', {
          title: 'Sin inicio 793', responsiblePersonIds: [], projectId,
        });
        assert.strictEqual(byDefault.status, 'success', JSON.stringify(byDefault));
        assert.strictEqual(await startOf(byDefault.data.id), dayIn(new Date(), TEAM_TZ));

        const given = await command(nc, sub, 'tasks.new', {
          title: 'Con inicio 793', responsiblePersonIds: [], projectId,
          startDate: '2026-02-01', estimatedFinishDate: '2026-02-10',
        });
        assert.strictEqual(given.status, 'success', JSON.stringify(given));
        assert.strictEqual(await startOf(given.data.id), '2026-02-01');

        const refused = await command(nc, sub, 'tasks.new', {
          title: 'Al revés 793', responsiblePersonIds: [], projectId,
          startDate: '2026-02-10', estimatedFinishDate: '2026-02-01',
        });
        assert.strictEqual(refused.status, 'failure');
        assert.strictEqual(refused.errorCode, 'invalid_fields');
        assert.strictEqual(refused.errorMessage, START_AFTER_FINISH);
        assert.deepStrictEqual(
          await dbQuery('SELECT id FROM objectives WHERE project_id = $1 AND title = $2', [projectId, 'Al revés 793']),
          []
        );
      } finally {
        await nc.close();
      }
    });
  });

  describe('#798 the dates of a project are calendar days, over the bus', () => {
    const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';

    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    it('[PRY-20] [PRY-08] projects.new and projects.{id}.edit store the UTC day, the team day by default, and projects.get answers it at 00:00 UTC', async function () {
      this.timeout(30000);
      const { nc, sub } = await connectAs('user');
      const datesOf = async (id: number) => {
        const reply = await query(nc, sub, 'projects.get', { id, include: ['initDate', 'endDate'] });
        assert.strictEqual(reply.status, 'success', JSON.stringify(reply));
        return [reply.data.initDate, reply.data.endDate];
      };
      try {
        const before = dayIn(new Date(), TEAM_TZ);
        const byDefault = await command(nc, sub, 'projects.new', { name: `Proyecto bus 798 a ${run}`, code: 'B798A' });
        const after = dayIn(new Date(), TEAM_TZ);
        assert.strictEqual(byDefault.status, 'success', JSON.stringify(byDefault));
        const [start, close] = await datesOf(byDefault.data.id);
        assert.ok([before, after].map((day) => `${day}T00:00:00.000Z`).includes(start), start);
        assert.strictEqual(close, null);

        const given = await command(nc, sub, 'projects.new', {
          name: `Proyecto bus 798 b ${run}`, code: 'B798B', initDate: '2026-03-02', endDate: '2026-05-31T22:30:00-03:00',
        });
        assert.strictEqual(given.status, 'success', JSON.stringify(given));
        assert.deepStrictEqual(await datesOf(given.data.id), ['2026-03-02T00:00:00.000Z', '2026-06-01T00:00:00.000Z']);

        const edited = await command(nc, sub, `projects.${given.data.id}.edit`, { endDate: '2026-07-15T03:00:00.000Z' });
        assert.strictEqual(edited.status, 'success', JSON.stringify(edited));
        assert.deepStrictEqual(await datesOf(given.data.id), ['2026-03-02T00:00:00.000Z', '2026-07-15T00:00:00.000Z']);
      } finally {
        await nc.close();
      }
    });
  });

  describe('#134 over the bus: requirements by client, and files linked to a project', () => {
    let clientId: number;
    let projectId: number;
    let requirementId: number;

    async function asPerson(person: string, method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf(person);
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    /** A command published directly, as a connector does: retried while core mirrors the caller. */
    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    before(async function () {
      this.timeout(30000);
      await asPerson('admin', 'POST', '/clients', { name: `Cliente bus 134 ${run}`, description: '' });
      clientId = ((await asPerson('admin', 'GET', '/clients')) as Array<{ id: number; name: string }>)
        .find((c) => c.name === `Cliente bus 134 ${run}`)!.id;
      await asPerson('admin', 'POST', '/projects', {
        name: `Proyecto bus 134 ${run}`, code: `B134${run}`.slice(0, 10).toUpperCase(), clientId, status: 'activo',
        type: 'comercial', description: 'e2e #134', initDate: '2026-01-01',
      });
      projectId = ((await asPerson('admin', 'GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 134 ${run}`)!.id;
      requirementId = (await asPerson('admin', 'POST', '/requirements', {
        title: `Requisito bus 134 ${run}`, description: 'x', projectId,
      })).id as number;
    });

    it('[REQ-22] [REQ-23] a caller of the bus lists and counts the requirements of a client', async () => {
      const { nc, sub } = await connectAs('user');
      try {
        const list = await query(nc, sub, 'requirements.list', { filter: { clientId }, count: true });
        assert.strictEqual(list.status, 'success', JSON.stringify(list));
        assert.deepStrictEqual(list.data.items.map((item: { id: number }) => item.id), [requirementId]);
        assert.strictEqual(list.data.page.total, 1);

        const refused = await query(nc, sub, 'requirements.list', { filter: { clientId: 'acme' } });
        assert.strictEqual(refused.status, 'failure');
        assert.strictEqual(refused.errorCode, 'invalid_fields');
      } finally {
        await nc.close();
      }
    });

    it('[ARC-35] [ARC-E19] a team member links over the bus a file they uploaded to a project, once', async () => {
      const ticket = await asPerson('user', 'POST', '/attachments', { fileName: 'bus-134.pdf', mimeType: 'application/pdf', fileSize: 10 });
      files.push(ticket.fileId);

      const { nc, sub } = await connectAs('user');
      try {
        const linked = await command(nc, sub, `projects.${projectId}.attachments.new`, { fileIds: [ticket.fileId] });
        assert.strictEqual(linked.status, 'success', JSON.stringify(linked));
        assert.deepStrictEqual(linked.data.attachments.map((a: { fileId: number }) => a.fileId), [ticket.fileId]);

        const again = await command(nc, sub, `projects.${projectId}.attachments.new`, { fileIds: [ticket.fileId] });
        assert.strictEqual(again.status, 'success', JSON.stringify(again));
        assert.deepStrictEqual(again.data.attachments, []);

        const missing = await command(nc, sub, 'projects.2147483000.attachments.new', { fileIds: [ticket.fileId] });
        assert.strictEqual(missing.status, 'failure');
        assert.strictEqual(missing.errorCode, 'project_not_found');
      } finally {
        await nc.close();
      }
      const links = await dbQuery("SELECT id FROM attachments WHERE entity_type = 'project' AND entity_id = $1", [projectId]);
      assert.strictEqual(links.length, 1);
    });
  });

  describe('#708 over the bus: the load window counts today in the team time zone', () => {
    // `make up` runs core with the default «zona horaria del equipo» (docker-compose.yml).
    const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
    let projectId: number;
    let personId: number;

    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    const shift = (day: string, days: number) => {
      const [y, m, d] = day.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
    };

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 708 ${run}`, code: `B708${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #708', initDate: '2026-01-01',
      });
      projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 708 ${run}`)!.id;
      [{ id: personId }] = await dbQuery<{ id: number }>(
        `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
         VALUES ('E2E bus 708', $1, true, true, '2026-01-01', now(), now()) RETURNING id`,
        [run],
      );
    });

    after(async () => {
      await dbQuery('DELETE FROM worked_times WHERE person_id = $1', [personId]);
      await dbQuery('DELETE FROM people WHERE id = $1', [personId]);
    });

    it('[HOR-03] [708-AC-01] today and today − 10 of the team time zone are accepted; its tomorrow and today − 11 are refused', async () => {
      const today = dayIn(new Date(), TEAM_TZ);
      const { nc, sub } = await connectAs('admin');
      try {
        for (const date of [today, shift(today, -10)]) {
          const reply = await command(nc, sub, 'worked-times.new', { date, minutes: 15, projectId, personId });
          assert.strictEqual(reply.status, 'success', `${date}: ${JSON.stringify(reply)}`);
        }
        for (const date of [shift(today, 1), shift(today, -11)]) {
          const reply = await command(nc, sub, 'worked-times.new', { date, minutes: 15, projectId, personId });
          assert.strictEqual(reply.status, 'failure', date);
          assert.strictEqual(reply.errorCode, 'invalid_date_range', date);
        }
      } finally {
        await nc.close();
      }
    });
  });

  describe('#789 over the bus: a person edits their own load, never another person\'s', () => {
    const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
    let projectId: number;
    let ownPerson: number;
    let createdOwnPerson = false;
    let otherPerson: number;
    const loads: number[] = [];
    const absences: number[] = [];

    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    async function command(nc: NatsConnection, sub: string, name: string, payload: unknown) {
      const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
      let last: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        const message = await nc.request(subject, new TextEncoder().encode(JSON.stringify(payload)), { timeout: 5000 });
        last = JSON.parse(new TextDecoder().decode(message.data));
        if (last.errorCode !== 'unknown_caller' && last.errorCode !== 'caller_not_authorized') return last;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return last;
    }

    async function loadOf(personId: number): Promise<number> {
      const [{ id }] = await dbQuery<{ id: number }>(
        `INSERT INTO worked_times (date, minutes, project_id, person_id, created_at, updated_at)
         VALUES ($1, 30, $2, $3, now(), now()) RETURNING id`,
        [dayIn(new Date(), TEAM_TZ), projectId, personId],
      );
      loads.push(id);
      return id;
    }

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 789 ${run}`, code: `B789${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #789', initDate: '2026-01-01',
      });
      projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 789 ${run}`)!.id;
      [{ id: otherPerson }] = await dbQuery<{ id: number }>(
        `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
         VALUES ('E2E bus 789', $1, true, true, '2026-01-01', now(), now()) RETURNING id`,
        [run],
      );
    });

    after(async () => {
      await dbQuery('DELETE FROM worked_times WHERE id = ANY($1::int[])', [loads]);
      await dbQuery('DELETE FROM unworked_times WHERE id = ANY($1::int[])', [absences]);
      await dbQuery('DELETE FROM people WHERE id = $1', [otherPerson]);
      if (createdOwnPerson) await dbQuery('DELETE FROM people WHERE id = $1', [ownPerson]);
    });

    it('[HOR-22] [CON-18] [INV-05] a person token edits its own load with success, and another person\'s with access_denied', async () => {
      const { nc, sub } = await connectAs('user');
      try {
        // A query first: core knows the caller once the callout's authentication event arrived.
        assert.strictEqual((await query(nc, sub, 'projects.list', {})).status, 'success');
        const linked = await dbQuery<{ id: number }>('SELECT id FROM people WHERE user_id = $1', [sub]);
        if (linked.length) {
          ownPerson = linked[0].id;
        } else {
          [{ id: ownPerson }] = await dbQuery<{ id: number }>(
            `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, user_id, created_at, updated_at)
             VALUES ('E2E bus 789 own', $1, true, true, '2026-01-01', $2, now(), now()) RETURNING id`,
            [run, sub],
          );
          createdOwnPerson = true;
        }

        const own = await loadOf(ownPerson);
        const edited = await command(nc, sub, `worked-times.${own}.edit`, { minutes: 45, note: 'Desde un conector' });
        assert.strictEqual(edited.status, 'success', JSON.stringify(edited));
        const [row] = await dbQuery<{ minutes: number; note: string }>('SELECT minutes, note FROM worked_times WHERE id = $1', [own]);
        assert.deepStrictEqual(row, { minutes: 45, note: 'Desde un conector' });

        const other = await loadOf(otherPerson);
        const refused = await command(nc, sub, `worked-times.${other}.edit`, { minutes: 45 });
        assert.strictEqual(refused.status, 'failure');
        assert.strictEqual(refused.errorCode, 'access_denied');
        assert.strictEqual(refused.errorMessage, 'Solo podés editar tus propios registros');
        const [untouched] = await dbQuery<{ minutes: number }>('SELECT minutes FROM worked_times WHERE id = $1', [other]);
        assert.strictEqual(untouched.minutes, 30);
      } finally {
        await nc.close();
      }
    });
    async function absenceOf(personId: number): Promise<number> {
      const [{ id }] = await dbQuery<{ id: number }>(
        `INSERT INTO unworked_times (date, minutes, reason, person_id, created_at, updated_at)
         VALUES ($1, 30, 'tramite', $2, now(), now()) RETURNING id`,
        [dayIn(new Date(), TEAM_TZ), personId],
      );
      absences.push(id);
      return id;
    }

    it('[AUS-11] [CON-18] [INV-05] a person token edits its own absence with success, and another person\'s with access_denied', async () => {
      const { nc, sub } = await connectAs('user');
      try {
        assert.strictEqual((await query(nc, sub, 'projects.list', {})).status, 'success');
        const own = await absenceOf(ownPerson);
        const edited = await command(nc, sub, `unworked-times.${own}.edit`, { reason: 'medico', note: 'Turno' });
        assert.strictEqual(edited.status, 'success', JSON.stringify(edited));
        const [row] = await dbQuery<{ reason: string; note: string }>('SELECT reason, note FROM unworked_times WHERE id = $1', [own]);
        assert.deepStrictEqual(row, { reason: 'medico', note: 'Turno' });

        const other = await absenceOf(otherPerson);
        const refused = await command(nc, sub, `unworked-times.${other}.edit`, { minutes: 45 });
        assert.strictEqual(refused.errorCode, 'access_denied', JSON.stringify(refused));
        assert.strictEqual(refused.errorMessage, 'Solo podés editar tus propios registros');
        const [untouched] = await dbQuery<{ minutes: number }>('SELECT minutes FROM unworked_times WHERE id = $1', [other]);
        assert.strictEqual(untouched.minutes, 30);
      } finally {
        await nc.close();
      }
    });

    it('[HOR-22] [AUS-11] [CON-05] [CON-E10] an admin token edits another person\'s load and absence', async () => {
      const { nc, sub } = await connectAs('admin');
      try {
        assert.strictEqual((await query(nc, sub, 'projects.list', {})).status, 'success');
        const load = await loadOf(otherPerson);
        const absence = await absenceOf(otherPerson);
        assert.strictEqual((await command(nc, sub, `worked-times.${load}.edit`, { minutes: 50, note: 'admin' })).status, 'success');
        assert.strictEqual((await command(nc, sub, `unworked-times.${absence}.edit`, { minutes: 40 })).status, 'success');
        const [w] = await dbQuery<{ minutes: number; note: string }>('SELECT minutes, note FROM worked_times WHERE id = $1', [load]);
        assert.deepStrictEqual(w, { minutes: 50, note: 'admin' });
        const [u] = await dbQuery<{ minutes: number }>('SELECT minutes FROM unworked_times WHERE id = $1', [absence]);
        assert.strictEqual(u.minutes, 40);
      } finally {
        await nc.close();
      }
    });

    it('[CON-05] a client user cannot edit a load or an absence over the bus', async function () {
      this.timeout(30000);
      const load = await loadOf(otherPerson);
      const absence = await absenceOf(otherPerson);
      const { nc, sub } = await connectAs('external');
      try {
        for (const name of [`worked-times.${load}.edit`, `unworked-times.${absence}.edit`]) {
          const subject = `${INSTANCE}.${sub}.jiku-commands.v1.${name}`;
          // Either the bus does not deliver it or core refuses the caller: never a success.
          const reply = await nc
            .request(subject, new TextEncoder().encode(JSON.stringify({ minutes: 1 })), { timeout: 3000 })
            .then((m) => JSON.parse(new TextDecoder().decode(m.data)))
            .catch(() => null);
          if (reply) assert.notStrictEqual(reply.status, 'success', JSON.stringify(reply));
        }
      } finally {
        await nc.close();
      }
      const [w] = await dbQuery<{ minutes: number }>('SELECT minutes FROM worked_times WHERE id = $1', [load]);
      const [u] = await dbQuery<{ minutes: number }>('SELECT minutes FROM unworked_times WHERE id = $1', [absence]);
      assert.deepStrictEqual([w.minutes, u.minutes], [30, 30]);
    });
  });

  describe('#775 over the bus: a connector acks the domain events of its durable consumer', () => {
    let projectId: number;

    async function asAdmin(method: string, route: string, body?: unknown): Promise<any> {
      const { token } = await tokenOf('admin');
      const response = await fetch(`${API_URL}/api${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.ok(response.status < 300, `${method} ${route} answered ${response.status}`);
      return response.json();
    }

    before(async function () {
      this.timeout(30000);
      await asAdmin('POST', '/projects', {
        name: `Proyecto bus 775 ${run}`, code: `B775${run}`.slice(0, 10).toUpperCase(), status: 'activo',
        type: 'comercial', description: 'e2e #775', initDate: '2026-01-01',
      });
      projectId = ((await asAdmin('GET', '/projects')) as Array<{ id: number; name: string }>)
        .find((p) => p.name === `Proyecto bus 775 ${run}`)!.id;
    });

    it('[CON-15] [775-AC-02] an acked event is not redelivered to the connector', async function () {
      this.timeout(60000);
      // `jiku-api` is a connector like any other: role internal-app, template connector.yaml.
      const { nc } = await connectAs('jiku-api');
      const violations: string[] = [];
      (async () => {
        for await (const s of nc.status()) if (s.type === 'error' || /permission/i.test(String(s.data))) violations.push(String(s.data));
      })();
      try {
        const jsm = await nc.jetstreamManager();
        const durable = `e2e-775-${run}`;
        await jsm.consumers.add('JIKU_EVENTS', {
          durable_name: durable,
          filter_subject: `${INSTANCE}.events.v1.requirement.>`,
          ack_policy: AckPolicy.Explicit,
          deliver_policy: DeliverPolicy.New,
          ack_wait: nanos(2000),
          // The product cannot delete consumers a connector creates: the server removes it.
          inactive_threshold: nanos(30000),
        });
        const consumer = await nc.jetstream().consumers.get('JIKU_EVENTS', durable);

        const req = (await asAdmin('POST', '/requirements', {
          title: 'Requisito bus 775', description: 'x', projectId, state: 'analisis',
        })).id as number;

        // Other suites may emit requirement events meanwhile: every one received is acked.
        let ours = false;
        for (let i = 0; i < 20 && !ours; i++) {
          const msg = await consumer.next({ expires: 3000 });
          if (!msg) continue;
          ours = (msg.json() as { entity: { id: number } }).entity.id === req;
          msg.ack();
        }
        assert.ok(ours, `the requirement.created of ${req} was not delivered`);
        await nc.flush();

        // Past ack_wait: an ack the bus refused would be pending and redelivered by now.
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const info = await consumer.info();
        assert.deepStrictEqual(violations, [], 'the bus refused the ack');
        assert.strictEqual(info.num_ack_pending, 0, 'acked events still pending');
        assert.strictEqual(info.num_redelivered, 0, 'acked events were redelivered');
      } finally {
        await nc.close();
      }
    });
  });

  it('a caller cannot publish under another identity', async () => {
    const { nc } = await connectAs('external');
    try {
      const other = `${INSTANCE}.300000000000000001.jiku-queries.v1.projects.list`;
      await assert.rejects(
        nc.request(other, new TextEncoder().encode('{}'), { timeout: 3000 }),
        'a request on a subject of another user is not delivered'
      );
    } finally {
      await nc.close();
    }
  });
});
