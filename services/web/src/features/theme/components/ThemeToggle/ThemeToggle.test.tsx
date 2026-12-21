import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../context/ThemeProvider';
import { ThemeToggle } from './ThemeToggle';

function renderWithProvider(initialTheme: 'light' | 'dark' = 'light') {
  return render(
    <ThemeProvider initialTheme={initialTheme}>
      <ThemeToggle />
    </ThemeProvider>
  );
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('[134-AC-01] in light mode offers the switch to dark mode', () => {
    renderWithProvider('light');

    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar a modo claro' })).toBeNull();
  });

  it('[134-AC-01] in dark mode offers the switch to light mode', () => {
    renderWithProvider('dark');

    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeInTheDocument();
  });

  it('[134-AC-01] switching to dark stamps the attribute and persists it', async () => {
    const user = userEvent.setup();
    renderWithProvider('light');

    await user.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('jiku.theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeInTheDocument();
  });

  it('[134-AC-01] switching back to light reverts both', async () => {
    const user = userEvent.setup();
    renderWithProvider('light');

    await user.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar a modo claro' }));

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('jiku.theme')).toBe('light');
  });

  it('[134-AC-01] is operable by keyboard', async () => {
    const user = userEvent.setup();
    renderWithProvider('light');

    screen.getByRole('button', { name: 'Cambiar a modo oscuro' }).focus();
    await user.keyboard('{Enter}');

    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
