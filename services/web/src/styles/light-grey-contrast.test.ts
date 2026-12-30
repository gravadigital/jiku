import fs from 'node:fs';
import path from 'node:path';

// The grey of the secondary texts and of the neutral pill in light mode (requirement 817). The design
// package gives 6D727B, which reaches 4.5:1 on white and stays just under it on the light grey
// surfaces (4.48:1) and on the neutral tint (4.17:1), so the product uses a slightly darker one.
//
// Both colours of every pair are read from the stylesheets, following `var(--…)` from the token a
// component uses to the literal the browser paints.
const read = (file: string): string => fs.readFileSync(path.resolve(__dirname, file), 'utf-8');

/** The tokens a block declares, by name. */
const declarations = (source: string): Map<string, string> =>
  new Map(
    [...source.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map(([, name, value]) => [
      name,
      value.trim(),
    ])
  );

const semantic = read('_semantic.scss');
const [lightBlock, darkBlock] = semantic.split(/^:root\[data-theme='dark'\]\s*\{/m);
const light = new Map([
  ...declarations(read('_reference.scss')),
  ...declarations(lightBlock),
  ...declarations(read('_component.scss').split(/^:root\[data-theme='dark'\]\s*\{/m)[0]),
]);
const dark = new Map([...light, ...declarations(darkBlock)]);

/** The hex colour a token ends in. */
const colourOf = (tokens: Map<string, string>, token: string): string => {
  const value = tokens.get(token);
  if (value === undefined) throw new Error(`${token} is not declared`);
  const next = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (next) return colourOf(tokens, next);
  if (!/^#[0-9a-f]{6}$/i.test(value))
    throw new Error(`${token} ends in «${value}», not in a hex colour`);
  return value.toUpperCase();
};

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const s = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string): number => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};

// Every token that paints a text with this grey, on every neutral surface of the light mode.
const TEXTS = [
  '--muted',
  '--text-secondary',
  '--table-header-text',
  '--st-neu-fg',
  '--state-neutral-text',
];
const SURFACES = ['--surface', '--bg', '--surface-2', '--hover', '--border-subtle', '--st-neu-bg'];

describe('light mode — the grey of the secondary texts reaches AA on the light grey surfaces', () => {
  for (const text of TEXTS) {
    it.each(SURFACES)(`[817-AC-01] ${text} on %s reaches 4.5:1`, (surface) => {
      const ratio = contrast(colourOf(light, text), colourOf(light, surface));
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('[817-AC-01] the surfaces are the ones the reason was measured on', () => {
    expect(SURFACES.map((surface) => colourOf(light, surface))).toEqual([
      '#FFFFFF',
      '#F6F6F9',
      '#F6F6F9',
      '#F6F6F9',
      '#EDEEF1',
      '#EDEEF1',
    ]);
  });

  it('[817-AC-01] the dark mode keeps its own greys', () => {
    expect(colourOf(dark, '--muted')).toBe('#9CA5B4');
    expect(colourOf(dark, '--st-neu-fg')).toBe('#9DA6B5');
  });
});
