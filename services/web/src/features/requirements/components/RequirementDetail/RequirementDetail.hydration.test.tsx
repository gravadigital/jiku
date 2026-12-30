import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { hydrateAcrossClocks } from '../../../../../tests/hydration';
import * as useRequirementWorkedHoursModule from '../../hooks/useRequirementWorkedHours';
import * as useUpdateRequirementModule from '../../hooks/useUpdateRequirement';
import { RequirementDetail } from './RequirementDetail';
import type { Requirement } from '../../types/requirement.types';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { roles: ['user'] } } }),
}));

vi.mock('@/features/auth', () => ({
  usePersons: () => ({ data: [] }),
}));

vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: [], isLoading: false, isError: false }),
}));

vi.mock('@/features/attachments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/attachments')>();
  return {
    ...actual,
    useAttachToEntity: () => ({
      attach: vi.fn(),
      busy: false,
      currentFileName: '',
      progress: 0,
      messages: [],
      dismiss: vi.fn(),
    }),
    AttachmentsPanel: () => <section aria-label="Adjuntos" />,
    AttachmentsDropArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/requirementsApi', () => ({ updateRequirement: vi.fn() }));
vi.mock('../../hooks/useUpdateRequirement');
vi.mock('../../hooks/useRequirementWorkedHours');
vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock('@/features/docs', () => ({ DocsPanel: () => <section /> }));
vi.mock('../RequirementActivityFeed', () => ({ RequirementActivityFeed: () => <div /> }));
vi.mock('../RequirementActivityForm', () => ({ RequirementActivityForm: () => <div /> }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/requirements/5',
}));

const requirement: Requirement = {
  id: 5,
  title: 'Req test',
  description: 'Descripción',
  type: 'funcionalidad',
  priority: 'alta',
  state: 'analisis',
  visibilityLevel: 'public',
  estimatedFinishDate: '2026-06-30',
  projectId: 1,
  project: { id: 1, name: 'PRJ-1' },
  responsiblePeople: [],
  createdBy: 'ivan@grava.io',
  creator: { id: 'u1', name: 'Iván López', email: 'ivan@grava.io' },
  tags: [],
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T12:00:00Z',
  activity: [],
  resolutionConclusion: null,
  scope: null,
  technicalSolution: null,
  acceptanceCriteria: null,
};

function tree() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queryClient}>
      <RequirementDetail requirement={requirement} />
    </QueryClientProvider>
  );
}

function lastUpdate(container: HTMLElement): string | null | undefined {
  const dt = Array.from(container.querySelectorAll('dt')).find(
    (el) => el.textContent === 'Actualizado'
  );
  return dt?.nextElementSibling?.textContent;
}

describe('RequirementDetail hydration', () => {
  beforeEach(() => {
    vi.mocked(useUpdateRequirementModule.useUpdateRequirement).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any);
    vi.mocked(useRequirementWorkedHoursModule.useRequirementWorkedHours).mockReturnValue({
      data: { requirementId: 5, totalMinutes: 0, byPerson: [] },
      isLoading: false,
      isError: false,
    } as any);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('[668-AC-01] hydrates without a mismatch when the minute of «Actualizado» changes between server and browser', async () => {
    const { errors, container } = await hydrateAcrossClocks(tree, {
      serverTime: new Date('2026-06-01T12:04:59.900Z'),
      clientTime: new Date('2026-06-01T12:05:00.100Z'),
    });

    expect(errors).toEqual([]);
    expect(lastUpdate(container)).toBe('hace 5 min');
  });
});
