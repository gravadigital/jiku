export interface WorkedTimeEntry {
  id: number;
  date: string;
  minutes: number;
  projectId: number;
  project?: { id: number; name: string; code: string };
  objectiveId?: number | null;
  objective?: { id: number; title: string } | null;
  requirementId?: number | null;
  requirement?: { id: number; title: string } | null;
  personId: number;
  /** Optional note (HOR-23): null when the load has none. */
  note?: string | null;
  createdAt: string;
}

export interface PersonObjective {
  id: number;
  title: string;
  projectId: number;
  projectName: string;
  requirementId: number | null;
}

export interface PersonRequirement {
  id: number;
  title: string;
  state: string;
  projectId: number;
  projectName: string;
}

/**
 * Estado del selector de destino en árbol Proyecto → Requisito → Objetivo.
 * Los tres niveles pueden coexistir; el destino enviado al backend es el
 * nivel más específico elegido (objetivo > requisito > proyecto).
 */
export interface TargetSelection {
  projectId: number | null;
  projectName?: string;
  requirementId: number | null;
  objectiveId: number | null;
}

export interface CreateWorkedTimePayload {
  date: string;
  minutes: number;
  projectId: number;
  objectiveId?: number;
  requirementId?: number;
  personId?: number;
  /** Optional note, at most 500 characters (HOR-23). */
  note?: string;
}

/**
 * Body of PATCH /worked-times/{id} (HOR-22): the destination is replaced as a whole (an absent
 * task or requirement means none), so at most one of `objectiveId` and `requirementId` is sent.
 */
export interface UpdateWorkedTimePayload {
  projectId: number;
  objectiveId?: number;
  requirementId?: number;
  minutes: number;
  /** `null` clears the note. */
  note: string | null;
}

/**
 * The minutes of one day of the range that has loads (requirement 791, HOR-14, HOR-15): `date` is the stored
 * day, `YYYY-MM-DD`. Every grouped row of both reports carries the list, oldest first.
 */
export interface ReportDayMinutes {
  date: string;
  minutes: number;
}

export interface ReportByPerson {
  personId: number;
  personFirstName: string;
  personLastName: string;
  totalMinutes: number;
  days?: ReportDayMinutes[];
  projects: Array<{
    projectId: number;
    projectName: string;
    projectCode: string;
    totalMinutes: number;
    days?: ReportDayMinutes[];
    objectives: Array<{
      objectiveId: number | null;
      objectiveTitle: string | null;
      requirementId: number | null;
      requirementTitle: string | null;
      objectiveRequirementId: number | null;
      objectiveRequirementTitle: string | null;
      totalMinutes: number;
      days?: ReportDayMinutes[];
    }>;
  }>;
}

export interface ReportPerson {
  personId: number;
  personFirstName: string;
  personLastName: string;
  totalMinutes: number;
  days?: ReportDayMinutes[];
}

export interface ReportByProject {
  projectId: number;
  projectName: string;
  projectCode: string;
  totalMinutes: number;
  days?: ReportDayMinutes[];
  objectives: Array<{
    objectiveId: number | null;
    objectiveTitle: string | null;
    requirementId: number | null;
    requirementTitle: string | null;
    objectiveRequirementId: number | null;
    objectiveRequirementTitle: string | null;
    totalMinutes: number;
    days?: ReportDayMinutes[];
    persons: ReportPerson[];
  }>;
  persons: ReportPerson[];
}
