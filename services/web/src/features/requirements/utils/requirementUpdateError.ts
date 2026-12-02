/**
 * The api's error, with its `code` and, for `requirement_has_open_tasks` (#357, REQ-E20), how many
 * open tasks the requirement has: what the confirmation dialog shows.
 */
export class RequirementUpdateError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly openTasks?: number
  ) {
    super(message);
    this.name = 'RequirementUpdateError';
  }
}

/** #357 · The update was refused because the requirement has open tasks (REQ-E20). */
export function openTasksOf(error: unknown): number | null {
  if (
    error instanceof RequirementUpdateError &&
    error.code === 'requirement_has_open_tasks' &&
    typeof error.openTasks === 'number'
  ) {
    return error.openTasks;
  }
  return null;
}
