import 'mocha';
import 'should';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import {
  DbConnection,
  recreateDatabase,
  startEphemeralDatabase,
  suiteConnection,
  waitForDatabase,
} from '../helpers/test-database';

const API_ROOT = path.join(__dirname, '..', '..');
const MIGRATIONS = fs.readdirSync(path.join(API_ROOT, 'db-upgrade', 'migrations')).filter((f) => f.endsWith('.js'));

/** Builds the schema on `conn` the way the suite and an installation do: baseline, then migrations. */
function migrate(conn: DbConnection): void {
  execFileSync('npm', ['run', '--silent', 'upgrade-db'], {
    cwd: API_ROOT,
    env: {
      ...process.env,
      POSTGRESQL_HOST: conn.host,
      POSTGRESQL_PORT: String(conn.port),
      POSTGRESQL_DB: conn.database,
      POSTGRESQL_USER: conn.user,
      POSTGRESQL_PASSWORD: conn.password,
      POSTGRESQL_MIGRATION_USER: conn.user,
      POSTGRESQL_MIGRATION_PASSWORD: conn.password,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
    timeout: 180000,
  });
}

async function scalar(conn: DbConnection, sql: string): Promise<unknown> {
  const client = new Client(conn);
  await client.connect();
  try {
    const { rows } = await client.query(sql);
    return rows[0] ? Object.values(rows[0])[0] : undefined;
  } finally {
    await client.end();
  }
}

async function hasTable(conn: DbConnection, table: string): Promise<boolean> {
  return (await scalar(conn, `SELECT to_regclass('public.${table}') IS NOT NULL`)) === true;
}

/**
 * #665: the integration tests start only when PostgreSQL accepts a query (DEC-T28), on a database
 * that is empty on every run, so the migrations build the schema from scratch (DEC-T40).
 */
describe('database of the integration tests (#665)', function () {
  this.timeout(240000);

  describe('ephemeral container', () => {
    const CONTAINER = 'jiku-api-tests-db-probe665';
    let conn: DbConnection;

    before(() => {
      execFileSync('docker', ['rm', '-f', CONTAINER], { stdio: 'ignore' });
    });
    after(() => {
      execFileSync('docker', ['rm', '-f', CONTAINER], { stdio: 'ignore' });
    });

    it('[665-AC-03] builds the schema on a freshly created PostgreSQL once it accepts a query, not when its port opens', async () => {
      const { port, reused } = startEphemeralDatabase(CONTAINER, 'gestionTest');
      reused.should.be.false();
      conn = { host: '127.0.0.1', port, user: 'test', password: 'testing', database: 'gestionTest' };
      // Right after `docker run`: the image is still initializing behind its published port.
      await waitForDatabase(conn);
      migrate(conn);
      (await hasTable(conn, 'users')).should.be.true();
    });

    it('[665-AC-05] with KEEP_DB=true reuses the container a previous run left alive, and starts with the database empty', async () => {
      await scalar(conn, "INSERT INTO users (id, name, username, email, created_at, updated_at) VALUES ('left-665', 'Left', 'left665', 'left665@mail.com', now(), now())");
      const id = execFileSync('docker', ['ps', '-q', '-f', `name=^${CONTAINER}$`], { encoding: 'utf8' }).trim();

      const again = startEphemeralDatabase(CONTAINER, 'gestionTest');
      again.reused.should.be.true();
      again.port.should.equal(conn.port);
      execFileSync('docker', ['ps', '-q', '-f', `name=^${CONTAINER}$`], { encoding: 'utf8' }).trim().should.equal(id);

      await recreateDatabase(conn);
      (await hasTable(conn, 'users')).should.be.false();
      migrate(conn);
      Number(await scalar(conn, 'SELECT count(*) FROM users')).should.equal(0);
    });
  });

  describe('database of the suite run', () => {
    let probe: DbConnection;

    before(() => {
      probe = { ...suiteConnection(), database: `${suiteConnection().database}_probe665` };
    });
    after(async () => {
      const maintenance = { ...probe, database: 'postgres' };
      await scalar(maintenance, `DROP DATABASE IF EXISTS "${probe.database}" WITH (FORCE)`);
    });

    it('[665-AC-04] each run recreates the database empty and the migrations build the schema from scratch', async () => {
      // A previous run: schema built and data left behind.
      await recreateDatabase(probe);
      migrate(probe);
      await scalar(probe, "INSERT INTO users (id, name, username, email, created_at, updated_at) VALUES ('left-665', 'Left', 'left665', 'left665@mail.com', now(), now())");

      // The next run, as the global setup prepares it.
      await recreateDatabase(probe);
      (await hasTable(probe, 'users')).should.be.false();
      (await hasTable(probe, 'sequelize_meta')).should.be.false();
      migrate(probe);
      Number(await scalar(probe, 'SELECT count(*) FROM users')).should.equal(0);
      Number(await scalar(probe, 'SELECT count(*) FROM sequelize_meta')).should.equal(MIGRATIONS.length);
    });
  });
});
