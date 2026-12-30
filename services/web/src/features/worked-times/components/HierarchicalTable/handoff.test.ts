import fs from 'node:fs';
import path from 'node:path';

// Requirement 134: «% período» of the design is a thin meter (`.meter`, 4px, the brand green on
// the subtle border), beside its number; the old proportion bar behind the row is gone.
const MODULE = fs.readFileSync(path.resolve(__dirname, './HierarchicalTable.module.scss'), 'utf8');
const SEMANTIC = fs.readFileSync(
  path.resolve(__dirname, '../../../../styles/_semantic.scss'),
  'utf8'
);

describe('HierarchicalTable — «% período»', () => {
  it('is the design meter: 4px on the subtle border, filled in the brand green', () => {
    expect(MODULE).toMatch(
      /\.meter\s*\{[^}]*height:\s*4px[^}]*background:\s*var\(--border-subtle\)/s
    );
    expect(MODULE).toMatch(/\.meter\s*\{[\s\S]*?i\s*\{[^}]*background:\s*var\(--primary\)/);
  });

  it('no longer draws a proportion bar behind the row', () => {
    expect(MODULE).not.toMatch(/\.barBg/);
  });
});

// --accent-soft del handoff es un token PROPIO, no el --bg-active-subtle que ya existía: ese
// está al 8% y lo consumen doce hovers y skeletons donde ser apenas perceptible es el punto.
// Subirlo al 14% para la barra habría oscurecido todos esos estados de paso.
describe('--bg-accent-soft es el acento suave del handoff', () => {
  it('en modo claro es el verde agua al 14%', () => {
    expect(SEMANTIC).toMatch(/--bg-accent-soft:\s*rgba\(97,\s*204,\s*185,\s*\.14\)/);
  });

  it('en modo oscuro sube al 16%, como fija el handoff', () => {
    const darkBlock = /:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/.exec(SEMANTIC)?.[1] ?? '';
    expect(darkBlock).toMatch(/--bg-accent-soft:\s*rgba\(97,\s*204,\s*185,\s*\.16\)/);
  });

  it('--bg-active-subtle sigue al 8%: es otro rol y no se toca', () => {
    expect(SEMANTIC).toMatch(/--bg-active-subtle:\s*rgba\(97,\s*204,\s*185,\s*\.08\)/);
  });
});

describe('el subítem activo del sidebar usa el acento suave', () => {
  const COMPONENT = fs.readFileSync(
    path.resolve(__dirname, '../../../../styles/_component.scss'),
    'utf8'
  );

  it('--nav-subitem-active-bg resuelve al acento suave del handoff', () => {
    // Handoff § Sidebar: "Subítem activo: fondo --accent-soft".
    expect(COMPONENT).toMatch(/--nav-subitem-active-bg:\s*var\(--bg-accent-soft\)/);
  });
});
