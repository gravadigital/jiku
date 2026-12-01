import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { hydrateAcrossClocks } from '../../../../../tests/hydration';
import { ObjectiveComment } from './ObjectiveComment';

vi.mock('@root/assets/edit.svg', () => ({ default: 'edit-icon.svg' }));
vi.mock('@/lib/auth', () => ({ auth: () => Promise.resolve(null) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/features/objectives/services/commentsApi', () => ({ updateComment: vi.fn() }));
vi.mock('@/features/attachments/components/MarkdownViewer', () => ({
  MarkdownViewer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock('@/features/attachments/hooks/useAttachments', () => ({
  useAttachments: () => ({ data: [], isLoading: false }),
}));

function tree() {
  return (
    <ObjectiveComment
      authorName="Agustin Nava"
      authorId="u-1"
      date="2026-04-24T10:00:00Z"
      content="hola"
      objectiveId={42}
      commentId={100}
      editedAt={null}
      editedBy={null}
      editedByName={null}
      visibilityLevel="public"
    />
  );
}

describe('ObjectiveComment hydration', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('[668-AC-01] hydrates without a mismatch when the minute of «Hace …» changes between server and browser', async () => {
    const { errors, container } = await hydrateAcrossClocks(tree, {
      serverTime: new Date('2026-04-24T10:00:59.900Z'),
      clientTime: new Date('2026-04-24T10:01:00.100Z'),
    });

    expect(errors).toEqual([]);
    expect(container.textContent).toContain('Hace 1 minuto');
  });
});
