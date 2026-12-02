import 'mocha';
import 'should';
import { execFileSync } from 'child_process';
import path from 'path';
import { Client } from 'pg';
import { startEphemeralDatabase, waitForDatabase } from '../helpers/test-database';

const API_ROOT = path.join(__dirname, '..', '..', '..', 'api');

/** #665 (DEC-T28): core's suite builds the schema only once PostgreSQL accepts a query. */
describe('database of the integration tests (#665)', function () {
  this.timeout(240000);

  const CONTAINER = 'jiku-core-tests-db-probe665';

  before(() => {
    execFileSync('docker', ['rm', '-f', CONTAINER], { stdio: 'ignore' });
  });
  after(() => {
    execFileSync('docker', ['rm', '-f', CONTAINER], { stdio: 'ignore' });
  });

  it('[665-AC-03] builds the schema on a freshly created PostgreSQL once it accepts a query, not when its port opens', async () => {
    const { port, reused } = startEphemeralDatabase(CONTAINER, 'gestionTest');
    reused.should.be.false();
    const conn = { host: '127.0.0.1', port, user: 'test', password: 'testing', database: 'gestionTest' };
    // Right after `docker run`: the image is still initializing behind its published port.
    await waitForDatabase(conn);
    execFileSync('npm', ['run', '--silent', 'upgrade-db'], {
      cwd: API_ROOT,
      env: {
        ...process.env,
        POSTGRESQL_HOST: conn.host,
        POSTGRESQL_PORT: String(port),
        POSTGRESQL_DB: conn.database,
        POSTGRESQL_USER: conn.user,
        POSTGRESQL_PASSWORD: conn.password,
        POSTGRESQL_MIGRATION_USER: conn.user,
        POSTGRESQL_MIGRATION_PASSWORD: conn.password,
      },
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 180000,
    });
    const client = new Client(conn);
    await client.connect();
    try {
      const { rows } = await client.query("SELECT to_regclass('public.users') IS NOT NULL AS present");
      rows[0].present.should.be.true();
    } finally {
      await client.end();
    }
  });
});
