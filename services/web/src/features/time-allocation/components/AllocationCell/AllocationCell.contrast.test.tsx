import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { render } from '@testing-library/react';
import { compile } from 'sass';
import { AllocationCell } from './AllocationCell';

// The hours and the percentage of a cell reach AA over its tint at every step, in both modes
// (requirement 816). Nothing is assumed: the tokens and the rules of the cell come from the
// compiled stylesheet, the colour of each text is what the cascade gives the rendered cell, and
// the background is the tint the cell carries, composed on the surface of the matrix.
const SRC = path.resolve(__dirname, '../../../..');
const AA = 4.5;

// The options of the menu of a 30-hour week (ASG-05) and the share of the accent each one mixes.
const TINT_BY_HOURS = [
  [3, 20],
  [6, 30],
  [9, 40],
  [12, 50],
  [15, 60],
  [18, 60],
  [21, 60],
  [24, 60],
  [27, 60],
  [30, 60],
] as const;

type Rgb = [number, number, number];

/** The stylesheet of the cell, with the tokens it brings along, as plain CSS jsdom can apply. */
const cellStylesheet = (): string =>
  compile(path.join(__dirname, 'AllocationCell.module.scss'), {
    charset: false,
    importers: [
      {
        findFileUrl: (url) =>
          url.startsWith('@/') ? pathToFileURL(path.join(SRC, url.slice(2))) : null,
      },
    ],
  }).css.replace(/:global\(((?:[^()]|\([^()]*\))*)\)/g, '$1');

/** The literal a value ends in, following `var(--…)` through the tokens of the current mode. */
const resolveColour = (value: string): Rgb => {
  const token = /^var\((--[\w-]+)\)$/.exec(value.trim())?.[1];
  if (token) {
    return resolveColour(getComputedStyle(document.documentElement).getPropertyValue(token));
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!hex) throw new Error(`«${value}» does not end in a colour of the palette`);
  return [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)) as Rgb;
};

const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb): number => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};

function renderCell(hours: number, editable: boolean) {
  const { container } = render(
    <AllocationCell
      cellId="1-10"
      personName="Ana Gomez"
      projectName="Proyecto X"
      minutes={hours * 60}
      hoursPerDay={6}
      editable={editable}
      open={false}
      onOpen={() => undefined}
      onClose={() => undefined}
      onPick={() => undefined}
    />
  );
  // The names CSS Modules generated (`_cell_ce7214`) back to the ones of the stylesheet.
  for (const element of container.querySelectorAll('[class]')) {
    element.className = element.className.replace(/_(\w+?)_[0-9a-f]+/g, '$1');
  }
  const cell = container.firstElementChild as HTMLElement;
  const [hoursText, percentage] = Array.from(cell.children) as HTMLElement[];
  return { cell, hoursText, percentage };
}

/** The share of the accent in the background of the cell. */
function mixOf(cell: HTMLElement): number {
  const style = cell.getAttribute('style') ?? '';
  const mix = /color-mix\(in srgb, var\(--primary\) (\d+)%, transparent\)/.exec(style)?.[1];
  if (!mix) throw new Error(`the cell carries no tint: «${style}»`);
  return Number(mix);
}

/** The tint on the surface of the matrix (`.matrixCard`), in whole channels as the screen paints. */
function backgroundAt(mix: number): Rgb {
  const accent = resolveColour('var(--primary)');
  const surface = resolveColour('var(--surface)');
  return accent.map((channel, i) =>
    Math.round((channel * mix + surface[i] * (100 - mix)) / 100)
  ) as Rgb;
}

describe('AllocationCell — contrast of the text over the tint of the cell', () => {
  const sheet = document.createElement('style');

  beforeAll(() => {
    sheet.textContent = cellStylesheet();
    document.head.append(sheet);
  });

  afterEach(() => {
    delete document.documentElement.dataset.theme;
  });

  afterAll(() => {
    sheet.remove();
  });

  for (const mode of ['light', 'dark'] as const) {
    for (const editable of [true, false]) {
      it.each(TINT_BY_HOURS)(
        `[816-AC-01] ${mode}, ${editable ? 'editable' : 'read-only'}: %dh at mix %d, hours and percentage reach 4.5:1`,
        (hours, mix) => {
          document.documentElement.dataset.theme = mode;
          const { cell, hoursText, percentage } = renderCell(hours, editable);
          expect(mixOf(cell)).toBe(mix);
          const background = backgroundAt(mix);
          for (const text of [hoursText, percentage]) {
            const colour = resolveColour(getComputedStyle(text).color);
            expect(contrast(colour, background), text.textContent ?? '').toBeGreaterThanOrEqual(AA);
          }
        }
      );
    }
  }
});
