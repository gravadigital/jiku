/**
 * The ephemeral PostgreSQL of the integration tests run without `make` (#665, DEC-T28). The api's
 * suite has the same helper (`services/api/tests/helpers/test-database.ts`), which also recreates its
 * database; core empties its tables in the global setup instead.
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
 * (`KEEP_DB=true`). Returns the host port. Synchronous on purpose: it runs before `src/` is imported.
 * It does not wait for the server: `waitForDatabase` does.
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

/**
 * Waits until PostgreSQL answers a query on `conn.database`, not only until its port opens: the port
 * Docker publishes accepts connections before PostgreSQL finishes initializing, and while the official
 * image initializes its temporary server listens only on the socket inside the container.
 */
export async function waitForDatabase(conn: DbConnection, timeoutMs = 60000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    const client = new Client({ ...conn, connectionTimeoutMillis: 2000 });
    client.on('error', () => undefined);
    try {
      await client.connect();
      await client.query('SELECT 1');
      return;
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  throw new Error(`PostgreSQL did not accept a query within ${timeoutMs}ms: ${String(last)}`);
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
