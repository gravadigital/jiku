import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import UnauthorizedPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));

describe('UnauthorizedPage (sin-permisos)', () => {
  it('[ACC-07] TS-4: explains the cut by role, what the person can do, and the ways out', () => {
    render(<UnauthorizedPage />);

    expect(screen.getByText('Acceso no autorizado')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Tu cuenta no tiene permisos para esta aplicación' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Iniciaste sesión con una cuenta de usuario externo/)).toBeInTheDocument();
    expect(screen.getByText('Qué podés hacer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar de cuenta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('TS-74: no contiene ningún atributo style={{ en el fuente; importa un módulo scss', () => {
    const content = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
    expect(content).not.toMatch(/style=\{\{/);
    expect(content).toMatch(/styles\.module\.scss/);

    const scssExists = fs.existsSync(path.resolve(__dirname, './styles.module.scss'));
    expect(scssExists).toBe(true);
  });

  it('TS-75: no aparecen los hex hardcodeados #666, #e91e8c ni #fff', () => {
    const tsxContent = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
    const scssContent = fs.readFileSync(
      path.resolve(__dirname, './styles.module.scss'),
      'utf8'
    );
    for (const hex of ['#666', '#e91e8c', '#fff']) {
      expect(tsxContent).not.toContain(hex);
      expect(scssContent).not.toContain(hex);
    }
  });

  it('[ACC-07] TS-76: the support copy tells an internal account apart from asking for access', () => {
    render(<UnauthorizedPage />);

    expect(
      screen.getByText(
        'Entrá con tu cuenta interna, o pedí acceso a quien administra Jiku en tu organización.'
      )
    ).toBeInTheDocument();
  });

  it('TS-77: los botones son el Button del DS, sin <button crudo', () => {
    render(<UnauthorizedPage />);
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();

    const pageContent = fs.readFileSync(path.resolve(__dirname, './page.tsx'), 'utf8');
    const buttonContent = fs.readFileSync(
      path.resolve(__dirname, './SignOutButton.tsx'),
      'utf8'
    );
    expect(pageContent).not.toMatch(/<button/);
    expect(buttonContent).not.toMatch(/<button/);
  });

  it.each(['Cambiar de cuenta', 'Cerrar sesión'])(
    '[ACC-13] "%s" posts to the logout route, which also ends the provider session',
    (name) => {
      render(<UnauthorizedPage />);

      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('type', 'submit');
      const form = button.closest('form');
      expect(form?.getAttribute('method')).toBe('post');
      expect(form?.getAttribute('action')).toBe('/api/logout');
    }
  );

  // TS-33 (S-059): las rutas públicas no montan el selector de tema (vive en el shell de (loggedin)).
  it('S-059 TS-33: no monta el selector de tema (no hay sidebar en esta ruta)', () => {
    render(<UnauthorizedPage />);
    expect(screen.queryByRole('radiogroup', { name: 'Tema' })).not.toBeInTheDocument();
  });

  it('[134-AC-01] the page sits on the canvas: the card has the surface, the page sets no background of its own', () => {
    const styleContent = fs.readFileSync(path.resolve(__dirname, './styles.module.scss'), 'utf8');
    expect(styleContent).toMatch(/\.card\s*\{[^}]*background:\s*var\(--surface\)/s);
    expect(styleContent).not.toMatch(/\.container/);
  });
});
