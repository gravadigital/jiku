import 'mocha';
import 'should';
import { execFileSync } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * The bus tooling in `deploy/` (bus-inspect.sh and the zitadel-token.sh it calls) must never put a
 * credential on a command line: argv is readable by any user of the machine through `ps` and
 * `/proc/{pid}/cmdline`. The scripts run for real, from a scratch copy (so a local `deploy/.env`
 * does not leak in), with `docker` and `curl` replaced on the PATH by stubs that record their argv,
 * their stdin and the token they received through the environment.
 */

const DEPLOY_DIR = path.join(__dirname, '../../../../deploy');

const b64url = (s: string) => Buffer.from(s).toString('base64url');
// A token shaped like the JWT Zitadel issues: three parts, `exp` in the payload.
const TOKEN = [
  b64url('{"alg":"RS256"}'),
  b64url(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })),
  'token-signature-secret',
].join('.');

const CURL_STUB = `#!/usr/bin/env bash
n=$(ls "$STUB_LOG" | grep -c '^curl-' || true)
printf '%s\\n' "$@" > "$STUB_LOG/curl-$n.argv"
if [[ " $* " == *" @- "* || " $* " == *"@-"* ]]; then cat > "$STUB_LOG/curl-$n.stdin"; fi
case "$*" in
  *oauth/v2/token*) printf '{"access_token":"%s"}' "$STUB_TOKEN" ;;
  *) printf '{"urn:zitadel:iam:org:project:1:roles":{"internal-app":{}}}' ;;
esac
`;

const DOCKER_STUB = `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$STUB_LOG/docker.argv"
printf '%s' "\${NATS_TOKEN:-}" > "$STUB_LOG/docker.nats-token"
`;

interface Sandbox {
  dir: string;
  log: string;
  env: NodeJS.ProcessEnv;
}

function sandbox(): Sandbox {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bus-tools-'));
  const bin = path.join(dir, 'bin');
  const log = path.join(dir, 'log');
  fs.mkdirSync(bin);
  fs.mkdirSync(log);
  for (const script of ['bus-inspect.sh', 'zitadel-token.sh']) {
    fs.copyFileSync(path.join(DEPLOY_DIR, script), path.join(dir, script));
    fs.chmodSync(path.join(dir, script), 0o755);
  }
  fs.writeFileSync(path.join(bin, 'curl'), CURL_STUB, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'docker'), DOCKER_STUB, { mode: 0o755 });

  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = {
    keyId: 'key-1',
    userId: '300000000000000001',
    key: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
  };
  fs.writeFileSync(path.join(dir, 'key.json'), JSON.stringify(key));
  fs.writeFileSync(
    path.join(dir, '.env'),
    `API_SERVICE_USER_KEY_B64=${Buffer.from(JSON.stringify(key)).toString('base64')}\n` +
      'GESTION_ZITADEL_ISSUER_URL=http://idp.invalid\n',
  );

  const env: NodeJS.ProcessEnv = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: dir,
    STUB_LOG: log,
    STUB_TOKEN: TOKEN,
  };
  return { dir, log, env };
}

function argvOf(log: string, file: string): string[] {
  return fs.readFileSync(path.join(log, file), 'utf8').split('\n').filter(Boolean);
}

function curlCalls(log: string): { argv: string[]; stdin: string }[] {
  return fs
    .readdirSync(log)
    .filter((f) => /^curl-\d+\.argv$/.test(f))
    .sort()
    .map((f) => {
      const stdinFile = path.join(log, f.replace('.argv', '.stdin'));
      return {
        argv: argvOf(log, f),
        stdin: fs.existsSync(stdinFile) ? fs.readFileSync(stdinFile, 'utf8') : '',
      };
    });
}

/** No argument may carry a JWT: the assertion, the token and both their headers start with `eyJ`. */
function shouldCarryNoJwt(argv: string[], who: string): void {
  argv.filter((a) => a.includes('eyJ')).should.deepEqual([], `${who} got a JWT on its command line`);
}

describe('bus tooling keeps credentials off the command line', () => {
  let box: Sandbox;
  beforeEach(() => {
    box = sandbox();
  });
  afterEach(() => {
    fs.rmSync(box.dir, { recursive: true, force: true });
  });

  it('[637-AC-01] bus-inspect.sh send hands the token to the NATS client through the environment, not its arguments', () => {
    execFileSync('./bus-inspect.sh', ['send', 'clients.new', '{"name":"X"}'], {
      cwd: box.dir,
      env: box.env,
      stdio: 'pipe',
    });

    const docker = argvOf(box.log, 'docker.argv');
    docker.should.not.containEql(TOKEN);
    shouldCarryNoJwt(docker, 'docker');
    docker.should.containEql('NATS_TOKEN');
    fs.readFileSync(path.join(box.log, 'docker.nats-token'), 'utf8').should.equal(TOKEN);
  });

  it('[637-AC-01] zitadel-token.sh sends the signed assertion to curl through stdin, not its arguments', () => {
    execFileSync('./zitadel-token.sh', ['key.json'], {
      cwd: box.dir,
      env: { ...box.env, ZITADEL_ISSUER_URL: 'http://idp.invalid' },
      stdio: 'pipe',
    })
      .toString()
      .trim()
      .should.equal(TOKEN);

    const [exchange] = curlCalls(box.log);
    shouldCarryNoJwt(exchange.argv, 'curl (token exchange)');
    exchange.stdin.should.match(/^eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+$/);
  });

  it('[637-AC-01] zitadel-token.sh --check sends the bearer token to curl through stdin, not its arguments', () => {
    execFileSync('./zitadel-token.sh', ['--check', 'key.json'], {
      cwd: box.dir,
      env: { ...box.env, ZITADEL_ISSUER_URL: 'http://idp.invalid' },
      stdio: 'pipe',
    })
      .toString()
      .should.match(/roles\s+internal-app/);

    const calls = curlCalls(box.log);
    calls.should.have.length(2);
    for (const call of calls) shouldCarryNoJwt(call.argv, 'curl');
    calls[1].stdin.trim().should.equal(`Authorization: Bearer ${TOKEN}`);
  });
});
