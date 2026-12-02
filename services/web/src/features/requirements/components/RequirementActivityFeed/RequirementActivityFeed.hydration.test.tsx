import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { hydrateAcrossClocks } from '../../../../../tests/hydration';
import { RequirementActivityFeed } from './RequirementActivityFeed';
import type { RequirementActivity } from '../../types/requirement.types';

vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../services/requirementsApi', () => ({ updateRequirementComment: vi.fn() }));
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/lib/auth', () => ({ auth: () => Promise.resolve(null) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));

const comment: RequirementActivity = {
  id: 1,
  typeOfActivity: 'comment',
  previousValue: null,
  newValue: 'hola',
  visibilityLevel: 'public',
  changedBy: 'u-ivan',
  changedByUser: { id: 'u-ivan', name: 'Iván Rodríguez', email: 'ivan@grava.io' },
  createdAt: '2026-06-01T10:00:00Z',
  editedAt: null,
  editedBy: null,
};

function tree() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queryClient}>
      <RequirementActivityFeed activity={[comment]} reqid={5} />
    </QueryClientProvider>
  );
}

describe('RequirementActivityFeed hydration', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('[668-AC-01] hydrates without a mismatch when the minute of a «hace …» changes between server and browser', async () => {
    const { errors, container } = await hydrateAcrossClocks(tree, {
      serverTime: new Date('2026-06-01T10:00:59.900Z'),
      clientTime: new Date('2026-06-01T10:01:00.100Z'),
    });

    expect(errors).toEqual([]);
    expect(container.textContent).toContain('hace 1 minuto');
  });
});
