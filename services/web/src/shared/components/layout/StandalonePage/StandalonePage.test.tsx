import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StandalonePage } from './StandalonePage';

describe('StandalonePage', () => {
  it('[134-AC-01] frames the content under a header with the Jiku logo', () => {
    render(
      <StandalonePage>
        <p>contenido</p>
      </StandalonePage>
    );
    expect(screen.getByRole('banner')).toContainElement(screen.getAllByRole('img', { name: 'Jiku' })[0]);
    expect(screen.getByRole('main')).toHaveTextContent('contenido');
  });
});
