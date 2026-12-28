import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TagsField } from './RequirementFormLayout';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: () => null,
}));

const renderTags = (over: Partial<React.ComponentProps<typeof TagsField>> = {}) => {
  const props: React.ComponentProps<typeof TagsField> = {
    tags: [{ key: 'sprint', value: '12' }],
    suggestions: [
      { key: 'sprint', values: ['12', '13'] },
      { key: 'módulo', values: ['cuentas'] },
    ],
    tagKey: '',
    tagValue: '',
    onKeyChange: vi.fn(),
    onValueChange: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    ...over,
  };
  render(<TagsField {...props} />);
  return props;
};

describe('TagsField', () => {
  it('[REQ-18] (requirement 134) offers the project tags not yet applied, under «Etiquetas sugeridas»', () => {
    renderTags();

    const suggested = screen.getByRole('group', { name: 'Etiquetas sugeridas' });
    expect(
      within(suggested)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual(['sprint: 13', 'módulo: cuentas']);
  });

  it('[REQ-18] choosing a suggested tag fills Clave and Valor', async () => {
    const props = renderTags();

    await userEvent.setup().click(screen.getByRole('button', { name: 'módulo: cuentas' }));

    expect(props.onKeyChange).toHaveBeenCalledWith('módulo');
    expect(props.onValueChange).toHaveBeenCalledWith('cuentas');
  });

  it('[REQ-18] with every suggestion applied there is no suggestion row', () => {
    renderTags({ suggestions: [{ key: 'sprint', values: ['12'] }] });

    expect(screen.queryByRole('group', { name: 'Etiquetas sugeridas' })).not.toBeInTheDocument();
  });
});
