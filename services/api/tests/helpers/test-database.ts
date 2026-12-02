/**
 * The PostgreSQL the integration tests run on (#665, DEC-T28, DEC-T40).
 *
 * Without `make`, `tests/setup-env.ts` starts (or reuses) an ephemeral container; with
 * `make test-integration` the database comes from the `postgres-test` service. Either way the global
 * setup (`tests/global-setup.ts`) waits until the server accepts a query and recreates the api's
 * database empty, so the migrations build the schema from scratch on every run.
 *
 * Not a `.test.ts` file: mocha does not load it as a suite.
 */
import { execFileSync } from 'child_process';
import { Client } from 'pg';

export const DB_IMAGE = 'postgres:15.4-alpine3.18';

export interface DbConnection {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

function docker(args: string[], timeout = 180000): string {
  return execFileSync('docker', args, { encoding: 'utf8', timeout }).trim();
}

function publishedPort(container: string): number {
  return Number(docker(['port', container, '5432/tcp']).split('\n')[0].split(':').pop());
}

/**
 * Starts the ephemeral PostgreSQL container, or reuses it when a previous run left it alive
 * (`KEEP_DB=true`). Returns the host port. Synchronous on purpose: it runs before `lib/` is imported,
 * because the models build their connection from `process.env` on import.
 *
 * It does not wait for the server: the port Docker publishes accepts connections before PostgreSQL
 * finishes initializing. `waitForDatabase` does.
 */
export function startEphemeralDatabase(container: string, database: string): { port: number; reused: boolean } {
  try {
    if (docker(['ps', '-q', '-f', `name=^${container}$`])) {
      return { port: publishedPort(container), reused: true };
    }
    docker(['rm', '-f', container]);
  } catch {
    // it does not exist: created below
  }
  docker([
    'run', '-d', '--rm',
    '--name', container,
    '-e', `POSTGRES_DB=${database}`,
    '-e', 'POSTGRES_USER=test',
    '-e', 'POSTGRES_PASSWORD=testing',
    '-P',
    DB_IMAGE,
  ]);
  return { port: publishedPort(container), reused: false };
}

async function query(conn: DbConnection, sql: string): Promise<void> {
  const client = new Client({ ...conn, connectionTimeoutMillis: 2000 });
  client.on('error', () => undefined);
  try {
    await client.connect();
    await client.query(sql);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/**
 * Waits until PostgreSQL answers a query on `conn.database`, not only until its port opens. While the
 * official image initializes, its temporary server listens only on the socket inside the container,
 * so a query that succeeds over TCP comes from the server that stays up.
 */
export async function waitForDatabase(conn: DbConnection, timeoutMs = 60000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      await query(conn, 'SELECT 1');
      return;
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw new Error(`PostgreSQL did not accept a query within ${timeoutMs}ms: ${String(last)}`);
}

/**
 * Drops and creates `conn.database` (DEC-T40), from the `postgres` maintenance database. The name
 * comes from the test environment, never from user input; it is quoted because it has capitals.
 */
export async function recreateDatabase(conn: DbConnection): Promise<void> {
  const maintenance = { ...conn, database: 'postgres' };
  await waitForDatabase(maintenance);
  const name = `"${conn.database.replace(/"/g, '""')}"`;
  await query(maintenance, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await query(maintenance, `CREATE DATABASE ${name}`);
}

/** The connection the suite uses, from the variables `setup-env.ts` (or the Makefile) set. */
export function suiteConnection(): DbConnection {
  return {
    host: process.env.POSTGRESQL_HOST as string,
    port: Number(process.env.POSTGRESQL_PORT),
    user: process.env.POSTGRESQL_USER as string,
    password: process.env.POSTGRESQL_PASSWORD as string,
    database: process.env.POSTGRESQL_DB as string,
  };
}
