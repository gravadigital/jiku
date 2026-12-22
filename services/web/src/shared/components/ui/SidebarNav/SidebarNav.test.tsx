import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SidebarNav, type SidebarNavGroup } from './SidebarNav';

const USER = { name: 'Andrés Vandoni' };

const GROUPS: SidebarNavGroup[] = [
  {
    key: 'trabajo',
    label: 'Trabajo',
    items: [
      { key: 'clients', label: 'Actores', icon: 'actors', href: '/clients' },
      { key: 'projects', label: 'Proyectos', icon: 'projects', href: '/projects' },
    ],
  },
  {
    key: 'tiempo',
    label: 'Tiempo',
    items: [{ key: 'worked-times', label: 'Carga de horas', icon: 'clock', href: '/worked-times' }],
  },
  { key: 'conectores', label: 'Conectores', items: [] },
];

function renderNav(props: Partial<React.ComponentProps<typeof SidebarNav>> = {}) {
  return render(
    <SidebarNav groups={GROUPS} activeKey="projects" user={USER} onLogout={vi.fn()} {...props} />
  );
}

describe('SidebarNav', () => {
  it('TS-31: is a nav with an accessible name and real lists', () => {
    renderNav();
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Trabajo' })).toBeInTheDocument();
  });

  it('[ACC-14] draws each group with its label and its items, and skips an empty group', () => {
    renderNav();
    expect(within(screen.getByRole('list', { name: 'Trabajo' })).getAllByRole('link')).toHaveLength(2);
    expect(within(screen.getByRole('list', { name: 'Tiempo' })).getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByText('Conectores')).toBeNull();
  });

  it('TS-32: marks the active item with aria-current="page", only that one', () => {
    renderNav();
    expect(screen.getByRole('link', { name: 'Proyectos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Actores' })).not.toHaveAttribute('aria-current');
  });

  it('TS-37: the icons are decorative because the label is visible', () => {
    renderNav();
    const link = screen.getByRole('link', { name: 'Proyectos' });
    link.querySelectorAll('svg').forEach((svg) => {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    });
  });

  it('TS-38: does not trap the focus', async () => {
    const user = userEvent.setup();
    renderNav();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Actores' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Proyectos' })).toHaveFocus();
  });

  it('TS-39: gets the active item by prop and does not read the route', () => {
    const source = fs.readFileSync(path.resolve(__dirname, './SidebarNav.tsx'), 'utf-8');
    expect(source).not.toMatch(/usePathname/);
    expect(source).not.toMatch(/useSession/);
  });

  it('[134-AC-01] the sidebar is dark in both modes, so its logo is always the light-text one', () => {
    renderNav();
    const logos = screen.getAllByRole('img', { name: 'Jiku' });
    expect(logos).toHaveLength(1);
    expect(logos[0]).toHaveAttribute('height', '26');
    expect(logos[0].getAttribute('src')).toMatch(/jiku-logo-oscuro/);
    const source = fs.readFileSync(path.resolve(__dirname, './SidebarNav.tsx'), 'utf-8');
    expect(source).not.toMatch(/useTheme|jikuLogoDark|jikuLogo\.svg/);
  });

  it('[ACC-12] shows the initials and the name of the person in the footer', () => {
    renderNav();
    expect(screen.getByText('Andrés Vandoni')).toBeInTheDocument();
    expect(screen.getByText('AV')).toBeInTheDocument();
  });

  it('[ACC-12] without a name shows no identity', () => {
    renderNav({ user: { name: '  ' } });
    expect(screen.queryByText('AV')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('TS-36: calls onLogout from the «Cerrar sesión» icon button', async () => {
    const onLogout = vi.fn();
    const user = userEvent.setup();
    renderNav({ onLogout });
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('S-059: the footer slot (the theme switch) goes between the identity and «Cerrar sesión»', () => {
    renderNav({ footerSlot: <button type="button">Cambiar a modo oscuro</button> });
    const buttons = screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(buttons).toEqual(['Cambiar a modo oscuro', 'Cerrar sesión']);
  });

  it('[HOR-24] an item can carry a red counter with its legend on hover', () => {
    const groups: SidebarNavGroup[] = [
      {
        key: 'tiempo',
        label: 'Tiempo',
        items: [
          {
            key: 'worked-times',
            label: 'Carga de horas',
            icon: 'clock',
            href: '/worked-times',
            badge: { count: 3, title: 'Días con horas faltantes' },
          },
        ],
      },
    ];
    renderNav({ groups });
    const link = screen.getByRole('link', { name: /Carga de horas/ });
    const badge = within(link).getByTitle('Días con horas faltantes');
    expect(badge).toHaveTextContent('3');
  });

  it('[HOR-24] without a counter the item shows none', () => {
    renderNav();
    expect(screen.queryByTitle('Días con horas faltantes')).toBeNull();
  });

  it('[ACC-14] the footer puts the hours above the identity, the theme and «Cerrar sesión»', () => {
    renderNav({ footerTop: <div role="group" aria-label="Horas de hoy" /> });
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    const hours = within(nav).getByRole('group', { name: 'Horas de hoy' });
    const logout = within(nav).getByRole('button', { name: 'Cerrar sesión' });
    expect(hours.compareDocumentPosition(logout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
