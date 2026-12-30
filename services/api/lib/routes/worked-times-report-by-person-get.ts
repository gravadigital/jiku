import { Request, Response, Router } from 'express';
import joi from 'joi';
import { Op, fn, col } from 'sequelize';
import validateQueryParams from '../utils/validate-query-params';
import hasAnyRole from '../utils/middlewares/has-any-role';
import logger from '../logger';
import { addDayMinutes, dayList, storedDay, type DayTotals } from '../utils/report-days';
import { Objective, Person, Project, Requirement, UnworkedTime, WorkedTime } from '@jiku/models';

const router: Router = Router();

const querySchema = joi.object({
  dateFrom: joi.date().iso().required(),
  dateTo: joi.date().iso().min(joi.ref('dateFrom')).required()
});

interface AggregatedRow {
  personId: number;
  projectId: number;
  objectiveId: number | null;
  requirementId: number | null;
  date: Date | string;
  totalMinutes: string;
  person: Person;
  projects: Project;
  objective: (Objective & { requirement: Requirement | null }) | null;
  requirement: Requirement | null;
}

interface UnworkedAggregatedRow {
  personId: number;
  date: string;
  totalMinutes: string;
  person: Person;
}

interface ObjectiveEntry {
  objectiveId: number | null;
  objectiveTitle: string | null;
  requirementId: number | null;
  requirementTitle: string | null;
  objectiveRequirementId: number | null;
  objectiveRequirementTitle: string | null;
  totalMinutes: number;
  days: DayTotals;
}

interface ProjectEntry {
  projectId: number;
  projectName: string;
  projectCode: string;
  totalMinutes: number;
  days: DayTotals;
  objectives: Map<string, ObjectiveEntry>;
}

interface PersonEntry {
  personId: number;
  personFirstName: string;
  personLastName: string;
  totalMinutes: number;
  days: DayTotals;
  projects: Map<number, ProjectEntry>;
}

async function getReportByPerson(req: Request, res: Response) {
  const dateFrom = new Date(`${req.query.dateFrom}T00:00:00.000Z`);
  const dateTo = new Date(`${req.query.dateTo}T23:59:59.999Z`);

  try {
    // Grouped by day too (#791, HOR-14): each grouped row carries its minutes of each day.
    const [workedRows, unworkedRows] = await Promise.all([
      WorkedTime.findAll({
        attributes: [
          'personId',
          'projectId',
          'objectiveId',
          'requirementId',
          'date',
          [fn('SUM', col('minutes')), 'totalMinutes']
        ],
        where: {
          date: { [Op.between]: [dateFrom, dateTo] }
        },
        group: ['personId', 'projectId', 'objectiveId', 'requirementId', 'WorkedTime.date', 'person.id', 'projects.id', 'objective.id', 'objective.requirement_id', 'objective->requirement.id', 'requirement.id'],
        include: [
          { model: Person, as: 'person', attributes: ['id', 'firstName', 'lastName'] },
          { model: Project, as: 'projects', attributes: ['id', 'name', 'code'] },
          {
            model: Objective,
            as: 'objective',
            attributes: ['id', 'title', 'requirementId'],
            include: [
              { model: Requirement, as: 'requirement', attributes: ['id', 'title'] }
            ]
          },
          { model: Requirement, as: 'requirement', attributes: ['id', 'title'] }
        ],
        raw: true,
        nest: true
      }),
      UnworkedTime.findAll({
        attributes: [
          'personId',
          'date',
          [fn('SUM', col('minutes')), 'totalMinutes']
        ],
        where: {
          date: { [Op.between]: [dateFrom, dateTo] }
        },
        group: ['personId', 'UnworkedTime.date', 'person.id'],
        include: [
          { model: Person, as: 'person', attributes: ['id', 'firstName', 'lastName'] }
        ],
        raw: true,
        nest: true
      })
    ]);

    const unworkedAdaptedAsWorked = (unworkedRows as unknown as UnworkedAggregatedRow[]).map((row) => ({
      ...row,
      projectId: 0, // Static ID for "Unworked"
      objectiveId: null,
      requirementId: null,
      projects: { id: 0, name: 'Ausencia', code: 'AUS' },
      objective: null,
      requirement: null
    }));

    const allRows = [
      ...workedRows as unknown as AggregatedRow[],
      ...unworkedAdaptedAsWorked
    ];

    const personsMap = new Map<number, PersonEntry>();

    for (const row of allRows) {
      const minutes = Number(row.totalMinutes);
      const day = storedDay(row.date);

      if (!personsMap.has(row.personId)) {
        personsMap.set(row.personId, {
          personId: row.personId,
          personFirstName: row.person.firstName,
          personLastName: row.person.lastName,
          totalMinutes: 0,
          days: new Map(),
          projects: new Map()
        });
      }
      const person = personsMap.get(row.personId)!;

      if (!person.projects.has(row.projectId)) {
        person.projects.set(row.projectId, {
          projectId: row.projectId,
          projectName: row.projects.name,
          projectCode: row.projects.code,
          totalMinutes: 0,
          days: new Map(),
          objectives: new Map()
        });
      }
      const project = person.projects.get(row.projectId)!;

      // One entry per destination: the rows of its different days are summed into it.
      const entryKey = `${row.objectiveId ?? 'none'}-${row.requirementId ?? 'none'}`;
      if (!project.objectives.has(entryKey)) {
        project.objectives.set(entryKey, {
          objectiveId: row.objectiveId ?? null,
          objectiveTitle: row.objective?.title ?? null,
          requirementId: row.requirementId ?? null,
          requirementTitle: row.requirement?.title ?? null,
          objectiveRequirementId: row.objective?.requirementId ?? null,
          objectiveRequirementTitle: row.objective?.requirement?.title ?? null,
          totalMinutes: 0,
          days: new Map()
        });
      }
      const objective = project.objectives.get(entryKey)!;

      objective.totalMinutes += minutes;
      project.totalMinutes += minutes;
      person.totalMinutes += minutes;
      addDayMinutes(objective.days, day, minutes);
      addDayMinutes(project.days, day, minutes);
      addDayMinutes(person.days, day, minutes);
    }

    const result = Array.from(personsMap.values()).map((person) => ({
      personId: person.personId,
      personFirstName: person.personFirstName,
      personLastName: person.personLastName,
      totalMinutes: person.totalMinutes,
      days: dayList(person.days),
      projects: Array.from(person.projects.values()).map((project) => ({
        projectId: project.projectId,
        projectName: project.projectName,
        projectCode: project.projectCode,
        totalMinutes: project.totalMinutes,
        days: dayList(project.days),
        objectives: Array.from(project.objectives.values()).map((objective) => ({
          ...objective,
          days: dayList(objective.days)
        }))
      }))
    }));

    return res.status(200).json(result);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`GET /api/worked-times/report/by-person error: ${errorMessage}`);
    return res.status(500).json({
      code: 'internal_error',
      message: 'Internal error'
    });
  }
}

router.get('/worked-times/report/by-person',
  hasAnyRole(['user', 'admin']),
  validateQueryParams(querySchema),
  getReportByPerson
);

export default router;
