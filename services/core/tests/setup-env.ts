/**
 * Se carga PRIMERO, vía `require` de .mocharc.json: antes que cualquier test y antes
 * que `src/`.
 *
 * `src/models/index.ts` construye el Sequelize al importarse, leyendo `process.env` en
 * ese momento. Por eso el contenedor tiene que estar listo acá y no en un
 * `mochaGlobalSetup`, que corre después de que Mocha ya cargó los tests.
 *
 *   CI=true    usa la base externa de las variables de entorno
 *   en local   levanta un PostgreSQL efímero en Docker
 */
import path from 'path';
import * as dotenv from 'dotenv';
import { startEphemeralDatabase } from './helpers/test-database';

process.env.TZ = 'UTC';
process.env.NODE_ENV = 'testing';

dotenv.config({ path: path.join(__dirname, '..', '.env.test') });

export const DB_CONTAINER = 'jiku-core-tests-db';
/**
 * Starts PostgreSQL in Docker, or reuses the container a run with `KEEP_DB=true` left alive. The wait
 * until it accepts a query comes in the global setup (#665).
 */
function startDatabase(): void {
  console.log('[tests] levantando PostgreSQL...');
  const { port, reused } = startEphemeralDatabase(DB_CONTAINER, 'gestionTest');
  process.env.POSTGRESQL_PORT = String(port);
  console.log(`[tests] ${reused ? 'reusando ' : ''}PostgreSQL en localhost:${port}`);
}

// The database is given from outside in CI and when `make test-integration` brings up the
// `postgres-test` service of the root docker-compose.yml (TEST_DATABASE=external).
if (process.env.CI !== 'true' && process.env.TEST_DATABASE !== 'external') {
  startDatabase();
  process.env.POSTGRESQL_HOST = '127.0.0.1';
  process.env.POSTGRESQL_DB = 'gestionTest';
  process.env.POSTGRESQL_USER = 'test';
  process.env.POSTGRESQL_PASSWORD = 'testing';
} else {
  console.log(`[tests] base externa: ${process.env.POSTGRESQL_HOST}:${process.env.POSTGRESQL_PORT}`);
}

// La conexión de lectura de `src/models/read.ts` se construye AL IMPORTARSE, igual que la de
// escritura. Estas variables tienen que estar puestas ANTES de que cualquier test importe `src/`,
// y este archivo es el único punto que corre antes (.mocharc.json lo mete en `require`).
// El rol lo crea `global-setup.ts`: los GRANT necesitan las tablas del sync.
//
// Va DESPUÉS del `if (CI)` para que valga en las dos ramas, y con `||` para no pisar lo que ya
// trajo dotenv de `.env.test` ni lo que el pipeline inyecte por entorno.
process.env.POSTGRESQL_READ_USER = process.env.POSTGRESQL_READ_USER || 'jiku_test_readonly';
process.env.POSTGRESQL_READ_PASSWORD = process.env.POSTGRESQL_READ_PASSWORD || 'readonly';
process.env.POSTGRESQL_READ_POOL_MAX = process.env.POSTGRESQL_READ_POOL_MAX || '10';
process.env.POSTGRESQL_STATEMENT_TIMEOUT_MS =
  process.env.POSTGRESQL_STATEMENT_TIMEOUT_MS || '8000';
