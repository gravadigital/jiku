import { describe, expect, it } from 'vitest';
import {
  formatTaskMinutes,
  nextTaskState,
  taskEditPayload,
  taskFinishInfo,
  taskPriorityName,
  TASK_PRIORITY_OPTIONS,
  taskStateLabel,
} from './taskDisplay';
import type { Objective } from '../types/objective.types';

const objective = (overrides: Partial<Objective> = {}): Objective =>
  ({
    id: 9,
    title: 'Ajustar login',
    state: 'activo',
    area: 'desarrollo',
    priority: 2,
    description: 'Texto',
    estimatedFinishDate: '2026-05-10T00:00:00.000Z',
    visibilityLevel: 'internal',
    requirementId: 54,
    persons: [
      { id: 3, firstName: 'Uriel', lastName: 'Usuario', PersonObjective: { isLeader: false } },
      { id: 1, firstName: 'Ana', lastName: 'Admin', PersonObjective: { isLeader: true } },
    ],
    ...overrides,
  }) as unknown as Objective;

describe('taskDisplay', () => {
  it('[TAR-33] «Pasar a» follows Backlog, Activa, En revisión, Finalizada and stops there', () => {
    expect(nextTaskState('backlog')).toBe('activo');
    expect(nextTaskState('activo')).toBe('en_revision');
    expect(nextTaskState('en_revision')).toBe('finalizado');
    expect(nextTaskState('finalizado')).toBeNull();
    expect(nextTaskState('cancelado')).toBeNull();
  });

  it('[TAR-33] names the states in feminine as the redesign does', () => {
    expect(taskStateLabel('activo')).toBe('Activa');
    expect(taskStateLabel('finalizado')).toBe('Finalizada');
    expect(taskStateLabel('cancelado')).toBe('Cancelada');
  });

  it('[TAR-05] names priorities 0 to 5 and keeps 4 and 5 apart in the options', () => {
    expect([0, 1, 2, 3, 4, 5].map(taskPriorityName)).toEqual([
      'Sin prioridad',
      'Baja',
      'Media',
      'Alta',
      'Urgente',
      'Urgente',
    ]);
    expect(TASK_PRIORITY_OPTIONS.map((option) => option.label)).toEqual([
      'Sin prioridad (0)',
      'Baja (1)',
      'Media (2)',
      'Alta (3)',
      'Urgente (4)',
      'Urgente (5)',
    ]);
  });

  it('[TAR-07] [TAR-08] sends the whole task with the change, leader first', () => {
    expect(taskEditPayload(objective(), { state: 'en_revision' })).toEqual({
      title: 'Ajustar login',
      state: 'en_revision',
      area: 'desarrollo',
      priority: 2,
      personIds: [1, 3],
      requirementId: 54,
      visibilityLevel: 'internal',
      description: 'Texto',
      estimatedFinishDate: '2026-05-10T00:00:00.000Z',
    });
  });

  it('[TAR-08] leaves out a blank description or date, which empties them', () => {
    const payload = taskEditPayload(objective(), { description: '  ', estimatedFinishDate: null });
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('estimatedFinishDate');
  });

  it('[TAR-27] sends fileIds only when given', () => {
    expect(taskEditPayload(objective())).not.toHaveProperty('fileIds');
    expect(taskEditPayload(objective(), { fileIds: [4, 5] }).fileIds).toEqual([4, 5]);
  });

  it('[TAR-32] counts the estimated close from today in the team time zone', () => {
    const now = new Date('2026-05-12T15:00:00Z');
    const overdue = taskFinishInfo('activo', '2026-05-08', 'America/Argentina/Buenos_Aires', now);
    expect(overdue).toEqual({ label: '08/05/2026', overdue: true, title: 'Vencida hace 2 días' });
    const ahead = taskFinishInfo('activo', '2026-05-14', 'America/Argentina/Buenos_Aires', now);
    expect(ahead).toEqual({ label: '14/05/2026', overdue: false, title: 'Faltan 2 días' });
    const closed = taskFinishInfo(
      'finalizado',
      '2026-05-08',
      'America/Argentina/Buenos_Aires',
      now
    );
    expect(closed.overdue).toBe(false);
    expect(taskFinishInfo('activo', null, 'UTC', now).label).toBeNull();
  });

  it('formats minutes as hours and minutes', () => {
    expect(formatTaskMinutes(180)).toBe('3h 0m');
    expect(formatTaskMinutes(95)).toBe('1h 35m');
  });
});
