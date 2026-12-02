/**
 * Se carga PRIMERO, vía `require` de .mocharc.json: antes que cualquier test y antes
 * que `lib/`.
 *
 * Por qué no alcanza con un `mochaGlobalSetup`: `lib/models/index.ts` construye el
 * Sequelize en el momento en que se importa el módulo, leyendo `process.env` ahí
 * mismo. El fixture global corre DESPUÉS de que Mocha cargó los archivos de test —y
 * con ellos `lib/`—, así que para entonces la conexión ya quedó apuntando al host de
 * `.env.test` (`database`, que solo resuelve dentro de CI).
 *
 * Acá el entorno se prepara antes de eso:
 *   CI=true      usa la base externa que ya definen las variables de entorno
 *   en local     levanta un PostgreSQL efímero en Docker, de forma síncrona
 *
 * El contenedor se apaga en `mochaGlobalTeardown` (tests/global-setup.ts).
 */
import path from 'path';
import * as dotenv from 'dotenv';
import { setBus } from '../lib/utils/bus';
import { fakeBus } from './mocks/bus';
import { docsModule } from '../lib/modules/registry';
import { startEphemeralDatabase } from './helpers/test-database';

process.env.TZ = 'UTC';
process.env.NODE_ENV = 'testing';

dotenv.config({ path: path.join(process.cwd(), '.env.test') });

// Las rutas de escritura publican comandos a core. En los tests el bus se reemplaza por
// un doble que registra qué se publicó y devuelve la respuesta que cada test indique,
// sin levantar NATS. Ver tests/mocks/bus.ts
setBus(fakeBus);

// El doble es único para toda la corrida, así que un `failWith` o una respuesta fija de
// un archivo se filtraría a los siguientes. Este root hook lo evita: corre antes que el
// `beforeEach` de cada archivo, así que un test que necesite un comportamiento
// particular lo declara en el suyo.
export const mochaHooks = {
  beforeEach() {
    // El registro de módulos es un singleton con temporizador y watch: sin detenerlo, un test
    // le filtra estado al siguiente.
    docsModule.stop();
    fakeBus.reset();
  },
};

export const DB_CONTAINER = 'jiku-api-tests-db';

/**
 * Starts PostgreSQL in Docker, or reuses the container a run with `KEEP_DB=true` left alive. The wait
 * until it accepts a query and the empty database come in the global setup (#665).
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
