import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Login from './page';

vi.mock('next-auth/react', () => ({ signIn: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() })),
}));

// The login of the design package (requirement 134, login.html): logo, title, subtitle and one
// button on the left; the brand panel, half of the window, on the right.
const styles = fs.readFileSync(path.resolve(__dirname, './styles.module.scss'), 'utf8');

describe('login — contenido del handoff de identidad', () => {
  it('muestra el subtítulo de la columna izquierda', () => {
    render(<Login />);
    expect(
      screen.getByText(/Gestión de proyectos, requisitos y horas del equipo/i)
    ).toBeInTheDocument();
  });

  // El handoff dibuja un enlace de soporte y un pie «USO INTERNO · GRAVA» en la columna
  // izquierda. Los dos se dieron de baja por decisión del producto:
  //
  //   - el enlace apuntaba a un mailto inventado (el handoff pide el enlace pero no fija el
  //     destino, y no hay un canal de soporte del producto al que mandar a alguien que no
  //     puede entrar);
  //   - el pie nombra a Grava, que es la marca anterior.
  //
  // Se asertan ausentes, y no simplemente se borran los tests, para que volver a agregarlos
  // sea una decisión y no un descuido.
  it('no ofrece enlace de soporte', () => {
    render(<Login />);
    expect(screen.queryByRole('link', { name: /Problemas para entrar/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/soporte@/i)).not.toBeInTheDocument();
  });

  it('no lleva el pie de uso interno', () => {
    render(<Login />);
    expect(screen.queryByText(/USO INTERNO/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/GRAVA/i)).not.toBeInTheDocument();
  });

  it('el título sigue siendo el único h1 de la pantalla', () => {
    render(<Login />);
    expect(screen.getByRole('heading', { level: 1, name: 'Bienvenido' })).toBeInTheDocument();
  });
});

describe('login/styles.module.scss — brand panel of the design package (requirement 134)', () => {
  it('[134-AC-01] the panel takes half of the window, flush to its edge', () => {
    expect(styles).toMatch(/\.right\s*\{[^}]*flex:\s*0 0 50%/s);
    expect(styles).not.toMatch(/--login-panel-radius|--login-panel-inset/);
  });

  it('[134-AC-01] the dot grid is 20px and the glows come from the brand panel tokens', () => {
    expect(styles).toMatch(/20px\s+20px/);
    expect(styles).toMatch(/var\(--brand-panel-glow\)/);
    expect(styles).toMatch(/var\(--brand-panel-shade\)/);
    expect(styles).toMatch(/var\(--brand-panel-dots\)/);
  });

  it('el panel usa la superficie de marca (azul oscuro fijo), no un hex ni el inverso del tema', () => {
    // --bg-brand-deep, no --bg-inverse: el azul del panel no cambia entre modos.
    expect(styles).toMatch(/background-color:\s*var\(--bg-brand-deep\)/);
  });

  it('[134-AC-01] the claim goes in the panel title colour, the lead in its own', () => {
    expect(styles).toMatch(/\.panelTitle\s*\{[^}]*color:\s*var\(--brand-panel-title\)/s);
    expect(styles).toMatch(/\.panelLead\s*\{[^}]*color:\s*var\(--brand-panel-lead\)/s);
  });
});
