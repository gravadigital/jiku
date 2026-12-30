import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from './BrandLogo';

describe('BrandLogo', () => {
  it('[134-AC-01] renders the dark-text logo for light mode and the light-text one for dark mode', () => {
    render(<BrandLogo height={26} />);
    const logos = screen.getAllByRole('img', { name: 'Jiku' });
    expect(logos.map((logo) => logo.getAttribute('src'))).toEqual([
      expect.stringMatching(/jiku-logo\.png/),
      expect.stringMatching(/jiku-logo-oscuro\.png/),
    ]);
    logos.forEach((logo) => expect(logo).toHaveAttribute('height', '26'));
  });

  it('[134-AC-01] the theme hides the one that does not apply', () => {
    const scss = fs.readFileSync(path.resolve(__dirname, './BrandLogo.module.scss'), 'utf8');
    expect(scss).toMatch(/\.onlyDark\s*\{\s*display:\s*none/);
    expect(scss).toMatch(/:root\[data-theme='dark'\]/);
  });
});
