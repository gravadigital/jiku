import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ObjectiveCard } from './ObjectiveCard';

vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/image', () => ({
  default: ({ alt, title }: { alt: string; title?: string }) => <img alt={alt} title={title} />,
}));

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

const baseProps = {
  area: 'desarrollo',
  createdAt: new Date('2026-01-01'),
  description: null,
  estimatedFinishDate: null,
  finishedAt: null,
  id: 1,
  persons: [{ id: 1, userId: 'user-1', firstName: 'Ana', lastName: 'Pérez' }],
  portalContainer: null,
  priority: 0,
  project: { id: 1, name: 'Proyecto Alpha' },
  projectId: 1,
  showProject: false,
  state: 'activo',
  title: 'Tarea de prueba',
  updatedAt: new Date('2026-01-01'),
  workedMinutes: 0,
  workedTime: [],
  visibilityLevel: 'internal',
} as any;

describe('ObjectiveCard', () => {
  it('TS-14 (S-067): tooltip "Soy parte de esta tarea" cuando el usuario actual está entre persons', () => {
    render(<ObjectiveCard {...baseProps} user={{ id: 'user-1', name: 'Ana Pérez' }} />, {
      wrapper: createWrapper(),
    });

    expect(screen.getByTitle('Soy parte de esta tarea')).toBeInTheDocument();
  });

  it('S-056 TS-18: usa Card con un único destino accesible a /objectives/{id}', () => {
    render(<ObjectiveCard {...baseProps} />, { wrapper: createWrapper() });

    const link = screen.getByRole('link', { name: /Tarea de prueba/ });
    expect(link).toHaveAttribute('href', '/objectives/1');
  });

  it('S-056 TS-18: la tarea vencida usa Card variant task-overdue (pie en tono urgente)', () => {
    const { container } = render(
      <ObjectiveCard {...baseProps} estimatedFinishDate={new Date('2020-01-01')} state="backlog" />,
      { wrapper: createWrapper() }
    );

    expect(container.querySelector('[class*="taskOverdue"]')).not.toBeNull();
  });

  it('S-056 TS-18: una tarea no vencida no aplica el tinte de vencido', () => {
    const { container } = render(
      <ObjectiveCard {...baseProps} estimatedFinishDate={new Date('2099-01-01')} />,
      { wrapper: createWrapper() }
    );

    expect(container.querySelector('[class*="taskOverdue"]')).toBeNull();
  });
});

describe('S-092: ObjectiveCard con fecha de cierre', () => {
  afterEach(() => vi.useRealTimers());

  it('TS-24: fecha inválida no tiñe la card', () => {
    const { container } = render(
      <ObjectiveCard {...baseProps} estimatedFinishDate="abc" state="activo" />,
      { wrapper: createWrapper() }
    );
    expect(container.querySelector('[class*="taskOverdue"]')).toBeNull();
  });

  it('TS-25: vencida válida sigue teñida', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 26, 10, 0, 0));
    const { container } = render(
      <ObjectiveCard {...baseProps} estimatedFinishDate="2026-10-21" state="activo" />,
      { wrapper: createWrapper() }
    );
    expect(container.querySelector('[class*="taskOverdue"]')).not.toBeNull();
  });

  it('[TAR-32] [708-AC-01] the card counts the deadline from the day of the time zone it is given', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Thursday 2026-12-03 16:00 UTC = Friday 2026-12-04 01:00 in Tokyo (13:00 in Buenos Aires).
    vi.setSystemTime(new Date('2026-12-03T16:00:00Z'));
    try {
      const { container } = render(
        <ObjectiveCard {...baseProps} estimatedFinishDate="2026-12-04" timeZone="Asia/Tokyo" />,
        { wrapper: createWrapper() }
      );
      const label = container.querySelector('[data-state]');
      expect(label).toHaveAttribute('data-state', 'expiresToday');
      expect(label).toHaveTextContent('HOY');
    } finally {
      vi.useRealTimers();
    }
  });
});
