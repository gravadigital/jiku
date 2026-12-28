import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const scssPath = path.resolve(__dirname, './styles.module.scss');
const content = fs.readFileSync(scssPath, 'utf8');
const SEMANTIC = fs.readFileSync(path.resolve(__dirname, '../../styles/_semantic.scss'), 'utf8');

describe('(loggedin)/styles.module.scss', () => {
  it('[134-AC-01] the content has padding 24 and gap 16 through tokens', () => {
    expect(content).toMatch(/\.mainContainer\s*\{[^}]*padding:\s*var\(--content-padding\)/s);
    expect(content).toMatch(/\.mainContainer\s*\{[^}]*gap:\s*var\(--content-gap\)/s);
    expect(SEMANTIC).toMatch(/--content-padding:\s*var\(--space-6\)/);
    expect(SEMANTIC).toMatch(/--content-gap:\s*var\(--space-4\)/);
  });

  it('[ACC-14] the sidebar takes the 240px of the navigation width', () => {
    expect(content).toMatch(/\.sidebarContainer\s*\{[^}]*width:\s*var\(--nav-width\)/s);
  });

  it('no contiene tokens del sistema viejo (--color-surface-light, --color-general-background)', () => {
    expect(content).not.toMatch(/--color-surface-light\b/);
    expect(content).not.toMatch(/--color-general-background\b/);
  });

  it('no declara anchos literales del sidebar', () => {
    expect(content).not.toMatch(/(290|300|240)px/);
  });
});
