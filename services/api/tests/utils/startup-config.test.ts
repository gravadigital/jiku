import 'mocha';
import 'should';
import { spawnSync } from 'child_process';
import path from 'path';
import { User } from '@jiku/models';

const API_ROOT = path.join(__dirname, '..', '..');

/**
 * Starts the real entry point (`bin/index.ts`) with the test environment minus some variables and
 * returns how it ended. The configuration asserts run before the database, so a refused start
 * ends in a few seconds without touching anything.
 */
function startApi(without: string[], extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra, TS_NODE_TRANSPILE_ONLY: 'true' };
  for (const name of without) delete env[name];
  return spawnSync(process.execPath, ['-r', 'ts-node/register', 'bin/index.ts'], {
    cwd: API_ROOT,
    env,
    encoding: 'utf8',
    timeout: 60000,
  });
}

describe('api startup configuration (#626)', function () {
  this.timeout(120000);

  it('[ACC-E7] does not start without the expected issuer, and the error names IDENTITY_ISSUER', () => {
    const run = startApi(['IDENTITY_ISSUER']);
    (run.status as number).should.equal(1);
    `${run.stderr}${run.stdout}`.should.match(/Falta IDENTITY_ISSUER/);
  });

  it('[ACC-E7] does not start with a blank expected issuer', () => {
    const run = startApi([], { IDENTITY_ISSUER: '   ' });
    (run.status as number).should.equal(1);
    `${run.stderr}${run.stdout}`.should.match(/Falta IDENTITY_ISSUER/);
  });

  it('[ACC-E7] does not start without the project id, and the error names ZITADEL_PROJECT_ID', () => {
    const run = startApi(['ZITADEL_PROJECT_ID']);
    (run.status as number).should.equal(1);
    `${run.stderr}${run.stdout}`.should.match(/Falta ZITADEL_PROJECT_ID/);
  });

  it('[ACC-E7] does not start without the identity provider address, and the error names IDENTITY_URL', () => {
    const run = startApi(['IDENTITY_URL']);
    (run.status as number).should.equal(1);
    `${run.stderr}${run.stdout}`.should.match(/Falta IDENTITY_URL/);
  });
});

/**
 * #665 (DEC-T39): the api has no mode that skips token validation. `AUTH_BYPASS` and `DEV_USER_ID`
 * are ignored when an environment still declares them, outside production too.
 */
describe('api without an authentication bypass (#665)', function () {
  this.timeout(120000);

  const DEV_USER_ID = 'zitadel-sub-665-dev';
  const BYPASS = { AUTH_BYPASS: 'true', DEV_USER_ID, NODE_ENV: 'development' };

  before(() => User.create({ id: DEV_USER_ID, name: 'Dev 665', username: 'dev665', email: 'dev665@mail.com' }));
  after(() => User.destroy({ where: { id: DEV_USER_ID } }));

  it('[665-AC-01] with AUTH_BYPASS and DEV_USER_ID declared, does not start without IDENTITY_URL', () => {
    const run = startApi(['IDENTITY_URL'], BYPASS);
    (run.status as number).should.equal(1);
    `${run.stderr}${run.stdout}`.should.match(/Falta IDENTITY_URL/);
  });

  it('[665-AC-01] with AUTH_BYPASS and DEV_USER_ID declared, an operation without a token answers 401 unauthorized', () => {
    // A fresh process, so the app reads the environment that declares the old mode when it loads.
    const script =
      "const request = require('supertest');" +
      "const { initialize } = require('./app');" +
      "request(initialize()).get('/api/projects').then((r) => {" +
      "  console.log('RESULT ' + JSON.stringify({ status: r.status, body: r.body }));" +
      '  process.exit(0);' +
      '}, (e) => { console.log(String(e)); process.exit(2); });';
    const env: NodeJS.ProcessEnv = { ...process.env, ...BYPASS, TS_NODE_TRANSPILE_ONLY: 'true' };
    const run = spawnSync(process.execPath, ['-r', 'ts-node/register', '-e', script], {
      cwd: API_ROOT,
      env,
      encoding: 'utf8',
      timeout: 60000,
    });
    const line = `${run.stdout}`.split('\n').find((l) => l.startsWith('RESULT '));
    (line === undefined).should.be.false(`no result: ${run.stdout}${run.stderr}`);
    const result = JSON.parse((line as string).slice('RESULT '.length));
    result.status.should.equal(401);
    result.body.should.eql({ code: 'unauthorized', message: 'Unauthorized' });
  });
});
