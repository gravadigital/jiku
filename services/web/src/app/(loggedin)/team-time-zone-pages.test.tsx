import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TaskDetailPage from './objectives/[id]/page';
import NewRequirementPage from './requirements/new/page';
import WorkedTimes from './worked-times/page';
import WorkedTimesReport from './worked-times/report/page';

/**
 * Requirement 708 (DEC-31): each page that needs «today» reads «zona horaria del equipo»
 * (`JIKU_TIME_ZONE`) on the server and gives it to its screen. A zone other than the default proves
 * the value travels from the variable, not from a default.
 */
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/features/worked-times', () => ({
  WorkedTimesPage: ({ timeZone }: { timeZone: string }) => (
    <div data-testid="screen">{timeZone}</div>
  ),
  ReportPage: ({ timeZone }: { timeZone: string }) => <div data-testid="screen">{timeZone}</div>,
  LoadWindowSubtitle: () => null,
}));
vi.mock('@/features/objectives', () => ({
  getObjectiveById: vi.fn(async () => ({ id: 1, title: 'Tarea', projectId: 3 })),
  TaskDetail: ({ timeZone }: { timeZone: string }) => <div data-testid="screen">{timeZone}</div>,
}));
vi.mock('@/features/requirements', () => ({
  CreateRequirementForm: ({ timeZone }: { timeZone: string }) => (
    <div data-testid="screen">{timeZone}</div>
  ),
}));

describe('the pages give the team time zone to their screens', () => {
  const original = process.env.JIKU_TIME_ZONE;

  beforeEach(() => {
    process.env.JIKU_TIME_ZONE = 'Asia/Tokyo';
  });

  afterEach(() => {
    if (original === undefined) delete process.env.JIKU_TIME_ZONE;
    else process.env.JIKU_TIME_ZONE = original;
  });

  it('[HOR-08] «Carga de horas» gets JIKU_TIME_ZONE', async () => {
    render(await WorkedTimes());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[HOR-16] «Reporte de horas» gets JIKU_TIME_ZONE', async () => {
    render(await WorkedTimesReport());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[REQ-41] the new requirement form gets JIKU_TIME_ZONE', () => {
    render(<NewRequirementPage />);
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[TAR-32] the task detail gets JIKU_TIME_ZONE for its estimated close', async () => {
    render(await TaskDetailPage({ params: Promise.resolve({ id: '1' }) }));
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });
});
