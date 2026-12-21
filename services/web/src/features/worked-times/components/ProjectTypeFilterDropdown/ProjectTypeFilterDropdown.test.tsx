import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ProjectTypeFilterDropdown } from './ProjectTypeFilterDropdown';

const trigger = () => screen.getByRole('button', { name: /^Tipo de proyecto/ });

describe('ProjectTypeFilterDropdown — the chip of the report bar (requirement 134)', () => {
  it('TS-88: a chip that opens a menu whose options are menuitemcheckbox with aria-checked', async () => {
    const user = userEvent.setup();
    render(<ProjectTypeFilterDropdown value={[]} onChange={vi.fn()} />);

    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveTextContent('Todos');

    await user.click(trigger());

    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Comercial', 'Interno', 'Investigación', 'Propuesta']) {
      expect(screen.getByRole('menuitemcheckbox', { name })).toHaveAttribute(
        'aria-checked',
        'false'
      );
    }
  });

  it('TS-88: checking «Comercial» calls onChange and the menu stays open', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProjectTypeFilterDropdown value={[]} onChange={onChange} />);

    await user.click(trigger());
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Comercial' }));

    expect(onChange).toHaveBeenCalledWith(['comercial']);
    expect(screen.getByRole('menuitemcheckbox', { name: 'Interno' })).toBeInTheDocument();
  });

  it('TS-88: unchecking a chosen type calls onChange without it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProjectTypeFilterDropdown value={['comercial', 'interno']} onChange={onChange} />);

    expect(trigger()).toHaveTextContent('Comercial, Interno');
    await user.click(trigger());
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Comercial' }));

    expect(onChange).toHaveBeenCalledWith(['interno']);
  });

  it('TS-88: Escape closes the menu and gives the focus back to the chip', async () => {
    const user = userEvent.setup();
    render(<ProjectTypeFilterDropdown value={[]} onChange={vi.fn()} />);

    await user.click(trigger());
    expect(screen.getByRole('menuitemcheckbox', { name: 'Comercial' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menuitemcheckbox', { name: 'Comercial' })).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('no hand-made checkboxes: the control is the ChipButton of the DS', () => {
    const { container } = render(<ProjectTypeFilterDropdown value={[]} onChange={vi.fn()} />);
    expect(container.querySelector('input[type="checkbox"]')).not.toBeInTheDocument();
  });
});
