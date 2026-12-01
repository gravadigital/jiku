import 'mocha';
import 'should';
import fs from 'fs';
import path from 'path';

const REPO = path.join(__dirname, '..', '..', '..', '..');

/**
 * #665 (DEC-T39): the authentication bypass no longer exists, so no guide or variable template may
 * still offer it. The CHANGELOG keeps it: published entries are never rewritten.
 */
const GUIDES = [
  'docs/operacion.md', // operations guide
  'documentation/configuration.md', // configuration
  'SECURITY.md', // security
  'services/api/README.md', // the api guide
  '.env.example', // variable templates
  'services/api/.env.dist',
  'deploy/.env.dist',
];

describe('guides without the authentication bypass (#665)', () => {
  for (const file of GUIDES) {
    it(`[665-AC-02] ${file} does not mention AUTH_BYPASS or DEV_USER_ID`, () => {
      const text = fs.readFileSync(path.join(REPO, file), 'utf8');
      text.should.not.match(/AUTH_BYPASS|DEV_USER_ID/);
    });
  }
});
