import joi from 'joi';
import { Objective, Project, Requirement, UnworkedTime, WorkedTime } from '@jiku/models';

/**
 * #789 (HOR-23, AUS-12): the optional note of a worked time or an absence, as the api accepts it.
 *
 * At most 500 characters AFTER TRIMMING: Joi measures `max` on the trimmed value. `''` and `null`
 * are allowed and mean «sin nota». The api passes the value as it came and core trims it and stores
 * a blank one as NULL: core validates the same rule, because the bus is an entry of its own.
 */
export const noteSchema = joi.string().trim().max(500).allow(null, '');

/** The relations a worked time is answered with (HOR-07): the same in the list, the creation and the edit. */
export const WORKED_TIME_INCLUDE = [
  { model: Project, as: 'projects', attributes: ['id', 'name', 'code'] },
  { model: Objective, as: 'objective', attributes: ['id', 'title'] },
  { model: Requirement, as: 'requirement', attributes: ['id', 'title'] },
];

/** A worked time as the api answers it: `GET`, `POST` and `PATCH /api/worked-times` share it. */
export function workedTimeBody(wt: WorkedTime) {
  return {
    id: wt.id,
    date: wt.date,
    minutes: wt.minutes,
    projectId: wt.projectId,
    project: wt.projects ? {
      id: wt.projects.id,
      name: wt.projects.name,
      code: wt.projects.code
    } : null,
    objectiveId: wt.objectiveId,
    objective: wt.objective ? {
      id: wt.objective.id,
      title: wt.objective.title
    } : null,
    requirementId: wt.requirementId,
    requirement: wt.requirement ? {
      id: wt.requirement.id,
      title: wt.requirement.title
    } : null,
    note: wt.note ?? null,
    personId: wt.personId,
    createdAt: wt.createdAt
  };
}

/** An absence as the api answers it: `GET`, `POST` and `PATCH /api/unworked-times` share it. */
export function unworkedTimeBody(item: UnworkedTime) {
  return {
    id: item.id,
    date: item.date,
    minutes: item.minutes,
    reason: item.reason,
    note: item.note ?? null,
    personId: item.personId,
    createdAt: item.createdAt,
  };
}
