import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LinkRowsTable } from './LinkRowsTable';

describe('LinkRowsTable', () => {
  it('[134-AC-01] the header and the rows share one set of column tracks, so a content-sized column lines up', () => {
    render(
      <LinkRowsTable
        ariaLabel="Requisitos"
        density="table"
        columns={[
          { key: 'title', label: 'Título', track: 'minmax(64px, 1fr)' },
          { key: 'state', label: 'Estado', track: 'max-content' },
        ]}
        rows={[
          { key: 1, href: '/requirements/1', cells: { title: 'Uno', state: 'Análisis' } },
          { key: 2, href: '/requirements/2', cells: { title: 'Dos', state: 'Planificación' } },
        ]}
      />
    );

    const table = screen.getByRole('table', { name: 'Requisitos' });
    expect(table.style.gridTemplateColumns).toBe('minmax(64px, 1fr) max-content');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.style.gridTemplateColumns).toBe('');
    }
    expect(rows[2]).toHaveAttribute('href', '/requirements/2');
  });
});
