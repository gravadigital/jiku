import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ViewTabs } from './ViewTabs';

describe('ViewTabs', () => {
  it('[CLI-14] shows each option with its count and marks the chosen one', async () => {
    const onChange = vi.fn();
    render(
      <ViewTabs
        label="Estado de los proyectos"
        value="active"
        onChange={onChange}
        options={[
          { value: 'active', label: 'Activos', count: 11 },
          { value: 'all', label: 'Todos' },
        ]}
      />
    );

    const group = screen.getByRole('group', { name: 'Estado de los proyectos' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activos 11' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(screen.getByRole('button', { name: 'Todos' }));
    expect(onChange).toHaveBeenCalledWith('all');
  });
});
