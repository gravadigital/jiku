import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ObjectiveDetail from './page';

const getObjectiveById = vi.fn();

vi.mock('@/features/objectives', () => ({
  getObjectiveById: (id: number) => getObjectiveById(id),
  TaskDetail: ({ objectiveId, initialObjective, timeZone }: Record<string, unknown>) => (
    <div
      data-testid="task-detail"
      data-id={String(objectiveId)}
      data-title={(initialObjective as { title: string }).title}
      data-time-zone={String(timeZone)}
    />
  ),
}));

describe('ObjectiveDetail page', () => {
  it('[TAR-33] reads the task on the server and hands it to the detail with the team time zone', async () => {
    const original = process.env.JIKU_TIME_ZONE;
    process.env.JIKU_TIME_ZONE = 'Asia/Tokyo';
    getObjectiveById.mockResolvedValue({ id: 42, title: 'Migrar el header', projectId: 7 });
    try {
      render(await ObjectiveDetail({ params: Promise.resolve({ id: '42' }) }));
    } finally {
      if (original === undefined) delete process.env.JIKU_TIME_ZONE;
      else process.env.JIKU_TIME_ZONE = original;
    }

    expect(getObjectiveById).toHaveBeenCalledWith(42);
    const detail = screen.getByTestId('task-detail');
    expect(detail).toHaveAttribute('data-id', '42');
    expect(detail).toHaveAttribute('data-title', 'Migrar el header');
    expect(detail).toHaveAttribute('data-time-zone', 'Asia/Tokyo');
  });
});
