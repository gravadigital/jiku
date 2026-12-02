import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TasksByProject from './objectives/by-project/page';
import TasksByResponsible from './objectives/by-responsible/page';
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
}));
vi.mock('@/features/projects', () => ({
  getProjectsObjectivesSummary: vi.fn(async () => [
    { project: { id: 1, name: 'Proyecto' }, objectives: [], monthWorkedMinutes: 0 },
  ]),
  ProjectObjectives: ({ timeZone }: { timeZone: string }) => (
    <div data-testid="screen">{timeZone}</div>
  ),
}));
vi.mock('@/features/objectives', () => ({
  getObjectives: vi.fn(async () => [
    {
      id: 1,
      title: 'Tarea',
      persons: [{ id: 7, firstName: 'Ana', lastName: 'Paz' }],
      estimatedFinishDate: null,
    },
  ]),
  ObjectivesGroup: ({ timeZone }: { timeZone: string }) => (
    <div data-testid="screen">{timeZone}</div>
  ),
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

  it('[HOR-08] «Horas Trabajadas» gets JIKU_TIME_ZONE', async () => {
    render(await WorkedTimes());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[HOR-16] «Visualización de Horas» gets JIKU_TIME_ZONE', async () => {
    render(await WorkedTimesReport());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[REQ-41] the new requirement form gets JIKU_TIME_ZONE', () => {
    render(<NewRequirementPage />);
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[TAR-32] «Tareas por proyecto» gives JIKU_TIME_ZONE to the task cards', async () => {
    render(await TasksByProject());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });

  it('[TAR-32] «Tareas por responsable» gives JIKU_TIME_ZONE to the task cards', async () => {
    render(await TasksByResponsible());
    expect(screen.getByTestId('screen')).toHaveTextContent('Asia/Tokyo');
  });
});
