import fs from 'node:fs';
import path from 'node:path';

// The dark mode has its own palette (requirement 134, `local/jiku-redesign/styles/jiku.css`,
// `.jk.dark`): it does not invert the light one. These tests pin it down:
//
//   1. The primitives hold the values of the design package, literally.
//   2. The TEXT of every state family is redeclared in dark: keeping the light deep text over a
//      dark tint is what made the six families fail AA before (the violet gave 1.38:1).
//   3. Every family's text reaches AA over its own tint. The dark tints are translucent, so the
//      contrast is computed over the tint composed on the surfaces it sits on, not assumed.
const REFERENCE_PATH = path.resolve(__dirname, '_reference.scss');
const SEMANTIC_PATH = path.resolve(__dirname, '_semantic.scss');

type Rgb = [number, number, number];

const hexToRgb = (hex: string): Rgb =>
  [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)) as Rgb;

const parseRgba = (value: string): { rgb: Rgb; alpha: number } => {
  const [r, g, b, a] = /rgba\(([^)]+)\)/
    .exec(value)![1]
    .split(',')
    .map((part) => Number(part.trim()));
  return { rgb: [r, g, b], alpha: a };
};

const compose = (tint: string, backdropHex: string): Rgb => {
  const { rgb, alpha } = parseRgba(tint);
  const backdrop = hexToRgb(backdropHex);
  return rgb.map((channel, i) => channel * alpha + backdrop[i] * (1 - alpha)) as Rgb;
};

const relativeLuminance = ([r, g, b]: Rgb): number => {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrastRatio = (foreground: Rgb, background: Rgb): number => {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a
  );
  return (lighter + 0.05) / (darker + 0.05);
};

// Dark tints of the design package: background / border / text, per family.
const DARK_TINTS = {
  green: { bg: 'rgba(79, 191, 134, .16)', border: 'rgba(79, 191, 134, .32)', text: '#4FBF86' },
  aqua: { bg: 'rgba(97, 204, 185, .16)', border: 'rgba(97, 204, 185, .32)', text: '#7FDCC9' },
  amber: { bg: 'rgba(229, 166, 60, .16)', border: 'rgba(229, 166, 60, .32)', text: '#E5A63C' },
  red: { bg: 'rgba(244, 115, 107, .16)', border: 'rgba(244, 115, 107, .32)', text: '#F4736B' },
  violet: { bg: 'rgba(140, 128, 240, .18)', border: 'rgba(140, 128, 240, .36)', text: '#ABA2F5' },
  graphite: {
    bg: 'rgba(156, 165, 180, .14)',
    border: 'rgba(156, 165, 180, .26)',
    text: '#9CA5B4',
  },
} as const;

// The surfaces a pill sits on in dark mode: the card/table surface and the sunken surface (table
// headers, support blocks). Over the raised surface of the menus the red (4.03:1) and the neutral
// (4.47:1) of the design package stay under AA: pills do not go in menus (menus use .opt-b rows).
const DARK_SURFACES = { surface: '#1B202C', 'surface-2': '#161B25' } as const;

describe('dark mode — palette of the design package', () => {
  const reference = fs.readFileSync(REFERENCE_PATH, 'utf-8');
  const semantic = fs.readFileSync(SEMANTIC_PATH, 'utf-8');
  // The whole :root[data-theme='dark'] block, so the light :root above never matches.
  const darkBlock = /:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/.exec(semantic)?.[1] ?? '';

  const declaredValue = (source: string, token: string): string | null => {
    const match = new RegExp(`${token}\\s*:\\s*([^;]+);`).exec(source);
    return match ? match[1].trim() : null;
  };

  describe('tier 1 — the primitives declare the values of the design package', () => {
    for (const [family, trio] of Object.entries(DARK_TINTS)) {
      it(`--color-dark-tint-${family} is ${trio.bg}`, () => {
        expect(declaredValue(reference, `--color-dark-tint-${family}`)).toBe(trio.bg);
      });

      it(`--color-dark-tint-border-${family} is ${trio.border}`, () => {
        expect(declaredValue(reference, `--color-dark-tint-border-${family}`)).toBe(trio.border);
      });

      it(`--color-dark-deep-${family} is ${trio.text} (the text does change in dark)`, () => {
        expect(declaredValue(reference, `--color-dark-deep-${family}`)?.toUpperCase()).toBe(
          trio.text
        );
      });
    }
  });

  describe('tier 2 — the text of every family is redeclared in dark', () => {
    const FAMILY_BY_TOKEN = {
      'st-ok-fg': 'green',
      'st-dev-fg': 'aqua',
      'st-rev-fg': 'amber',
      'st-alta-fg': 'red',
      'st-plan-fg': 'violet',
      'st-neu-fg': 'graphite',
    } as const;

    for (const [token, family] of Object.entries(FAMILY_BY_TOKEN)) {
      it(`--${token} points to --color-dark-deep-${family}`, () => {
        expect(darkBlock).toMatch(
          new RegExp(`--${token}\\s*:\\s*var\\(--color-dark-deep-${family}\\)`)
        );
      });
    }

    it('the role tokens of the families follow the design families (no second source)', () => {
      expect(semantic).toMatch(/--state-review-text:\s*var\(--st-rev-fg\)/);
      expect(semantic).toMatch(/--state-analysis-text:\s*var\(--st-plan-fg\)/);
    });
  });

  describe('AA contrast of the text over its tint', () => {
    for (const [family, trio] of Object.entries(DARK_TINTS)) {
      for (const [surfaceName, surface] of Object.entries(DARK_SURFACES)) {
        it(`${family}: ${trio.text} over its tint on ${surfaceName} reaches 4.5:1`, () => {
          expect(
            contrastRatio(hexToRgb(trio.text), compose(trio.bg, surface))
          ).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  });

  describe('surfaces of the dark mode', () => {
    it('--color-dark-sidebar is #121721 — the sidebar sits between the canvas and the card', () => {
      expect(declaredValue(reference, '--color-dark-sidebar')?.toUpperCase()).toBe('#121721');
    });

    it('--color-dark-border is #2C3442, not the surface', () => {
      expect(declaredValue(reference, '--color-dark-border')?.toUpperCase()).toBe('#2C3442');
    });

    it('--color-dark-row-alt (surface-2) is #161B25, different from the canvas', () => {
      expect(declaredValue(reference, '--color-dark-row-alt')?.toUpperCase()).toBe('#161B25');
    });

    it('--color-dark-input-bg is #141A25', () => {
      expect(declaredValue(reference, '--color-dark-input-bg')?.toUpperCase()).toBe('#141A25');
    });

    it('--color-dark-body is #EDEFF4 — the body is not the same white as the title', () => {
      expect(declaredValue(reference, '--color-dark-body')?.toUpperCase()).toBe('#EDEFF4');
      expect(declaredValue(reference, '--color-dark-text')?.toUpperCase()).toBe('#F6F6F9');
    });

    it('--border in dark resolves to its own border, not to the surface', () => {
      expect(darkBlock).toMatch(/--border\s*:\s*var\(--color-dark-border\)/);
      expect(darkBlock).not.toMatch(/--border\s*:\s*var\(--color-dark-surface\)/);
    });

    it('--primary-ink is redeclared in dark to the light green (the green TEXT does change)', () => {
      expect(darkBlock).toMatch(/--primary-ink\s*:\s*var\(--color-dark-aqua-ink\)/);
      expect(semantic).toMatch(/--text-link:\s*var\(--primary-ink\)/);
    });

    it('the green text of the dark mode reaches AA on the card surface', () => {
      expect(contrastRatio(hexToRgb('#7FDCC9'), hexToRgb('#1B202C'))).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe('the accent does not change between modes', () => {
    // --primary-hover and --primary-ink do change (the design declares both per mode); the fill
    // of the accent itself does not.
    for (const token of [
      'primary',
      'bg-action-primary',
      'bg-active',
      'border-action',
      'border-focus',
      'border-required',
      'text-on-action',
      'on-primary',
    ]) {
      it(`--${token} is not redeclared in dark`, () => {
        expect(darkBlock).not.toMatch(new RegExp(`--${token}\\s*:`));
      });
    }
  });
});
