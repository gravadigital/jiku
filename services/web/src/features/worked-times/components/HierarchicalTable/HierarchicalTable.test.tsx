import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { reportColumns } from '../../utils/reportColumns';
import { personRows, projectRows } from '../../utils/reportRows';
import { HierarchicalTable } from './HierarchicalTable';
import type { ShortDays } from './HierarchicalTable';
import type { UnworkedTimeReportDay } from '../../types/unworked-time.types';
import type { ReportByPerson, ReportByProject } from '../../types/worked-time.types';

const WEEK = reportColumns('2026-10-19', '2026-10-25');

function ByPerson({
  data,
  absences,
  labels = {},
  shortDays,
}: {
  readonly data: ReportByPerson[];
  readonly absences?: Map<number, UnworkedTimeReportDay[]>;
  readonly labels?: Record<string, string>;
  readonly shortDays?: ShortDays;
}) {
  return (
    <HierarchicalTable
      rows={personRows(data, absences, labels)}
      columns={WEEK}
      first="Persona"
      footLabel={`Total · ${data.length} personas`}
      shortDays={shortDays}
    />
  );
}

function ByProject({ data }: { readonly data: ReportByProject[] }) {
  return (
    <HierarchicalTable
      rows={projectRows(data)}
      columns={WEEK}
      first="Proyecto"
      footLabel={`Total · ${data.length} proyectos`}
    />
  );
}

vi.mock('@/shared/utils/cn', () => ({
  cn: (...args: unknown[]) =>
    args
      .flatMap((a) =>
        typeof a === 'object' && a !== null
          ? Object.entries(a)
              .filter(([, v]) => v)
              .map(([k]) => k)
          : [a]
      )
      .filter(Boolean)
      .join(' '),
}));

// Objetivo X (id 1) está vinculado al requisito 5 (Login SSO) via objectiveRequirementId.
// El requisito 5 tiene además horas directas (90min).
const byPerson: ReportByPerson[] = [
  {
    personId: 1,
    personFirstName: 'Ivan',
    personLastName: 'Maldonado',
    totalMinutes: 170,
    projects: [
      {
        projectId: 1,
        projectName: 'Verifarma - CheckList',
        projectCode: 'CL',
        totalMinutes: 170,
        objectives: [
          {
            objectiveId: 1,
            objectiveTitle: 'Objetivo X',
            requirementId: null,
            requirementTitle: null,
            objectiveRequirementId: 5,
            objectiveRequirementTitle: 'Login SSO',
            totalMinutes: 60,
          },
          {
            objectiveId: null,
            objectiveTitle: null,
            requirementId: 5,
            requirementTitle: 'Login SSO',
            objectiveRequirementId: null,
            objectiveRequirementTitle: null,
            totalMinutes: 90,
          },
          {
            objectiveId: null,
            objectiveTitle: null,
            requirementId: null,
            requirementTitle: null,
            objectiveRequirementId: null,
            objectiveRequirementTitle: null,
            totalMinutes: 20,
          },
        ],
      },
    ],
  },
];

const byProject: ReportByProject[] = [
  {
    projectId: 1,
    projectName: 'Verifarma - CheckList',
    projectCode: 'CL',
    totalMinutes: 150,
    objectives: [
      {
        objectiveId: 1,
        objectiveTitle: 'Objetivo X',
        requirementId: null,
        requirementTitle: null,
        objectiveRequirementId: 5,
        objectiveRequirementTitle: 'Login SSO',
        totalMinutes: 60,
        persons: [],
      },
      {
        objectiveId: null,
        objectiveTitle: null,
        requirementId: 5,
        requirementTitle: 'Login SSO',
        objectiveRequirementId: null,
        objectiveRequirementTitle: null,
        totalMinutes: 90,
        persons: [
          { personId: 2, personFirstName: 'Ana', personLastName: 'Gomez', totalMinutes: 90 },
        ],
      },
    ],
    persons: [
      { personId: 1, personFirstName: 'Ivan', personLastName: 'Maldonado', totalMinutes: 20 },
    ],
  },
];

describe('HierarchicalTable — agrupación jerárquica por requisito (S-070)', () => {
  it('CA-1/TS-1 (by-person): el nodo "Login SSO" agrupa "Sin tarea" (90min) y "Objetivo X" (60min)', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    await user.click(screen.getByText('Ivan Maldonado'));
    await user.click(screen.getByText(/Verifarma - CheckList/));

    const reqNode = screen.getByText('Login SSO');
    expect(reqNode).toBeInTheDocument();
    // Total del nodo: 90 (directas) + 60 (tarea) = 150min = 2h 30m
    expect(reqNode.closest('button')).toHaveTextContent('2,5h');

    await user.click(reqNode);

    expect(screen.getByText('Sin tarea')).toBeInTheDocument();
    expect(screen.getByText('Objetivo X')).toBeInTheDocument();
  });

  it('"Sin tarea" se renderiza al final del desplegable de requisito, después de las tareas (by-person)', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    await user.click(screen.getByText('Ivan Maldonado'));
    await user.click(screen.getByText(/Verifarma - CheckList/));
    await user.click(screen.getByText('Login SSO'));

    const names = screen.getAllByText(/^(Sin tarea|Objetivo X)$/).map((el) => el.textContent);
    expect(names).toEqual(['Objetivo X', 'Sin tarea']);
  });

  it('CA-4/TS-4 (by-person): las horas solo-proyecto siguen mostrando "Sin requisito/tarea" fuera de cualquier nodo de requisito', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    await user.click(screen.getByText('Ivan Maldonado'));
    await user.click(screen.getByText(/Verifarma - CheckList/));

    expect(screen.getByText('Sin requisito/tarea')).toBeInTheDocument();
  });

  it('CA-1/TS-1 (by-project): el nodo "Login SSO" agrupa "Sin tarea" y "Objetivo X"', async () => {
    const user = userEvent.setup();
    render(<ByProject data={byProject} />);

    await user.click(screen.getByText(/Verifarma - CheckList/));

    const reqNode = screen.getByText('Login SSO');
    expect(reqNode).toBeInTheDocument();

    await user.click(reqNode);

    expect(screen.getByText('Sin tarea')).toBeInTheDocument();
    expect(screen.getByText('Objetivo X')).toBeInTheDocument();
  });

  it('CA-5/TS-6: la agrupación jerárquica es consistente entre by-person y by-project para el mismo requisito y tarea', async () => {
    const user = userEvent.setup();

    const { unmount } = render(<ByPerson data={byPerson} />);
    await user.click(screen.getByText('Ivan Maldonado'));
    await user.click(screen.getByText(/Verifarma - CheckList/));
    const reqNodePerson = screen.getByText('Login SSO');
    await user.click(reqNodePerson);
    expect(screen.getByText('Sin tarea')).toBeInTheDocument();
    expect(screen.getByText('Objetivo X')).toBeInTheDocument();
    unmount();

    render(<ByProject data={byProject} />);
    await user.click(screen.getByText(/Verifarma - CheckList/));
    const reqNodeProject = screen.getByText('Login SSO');
    await user.click(reqNodeProject);
    expect(screen.getByText('Sin tarea')).toBeInTheDocument();
    expect(screen.getByText('Objetivo X')).toBeInTheDocument();
  });

  it('CA-4/TS-5 (by-project): el nodo "Sin requisito/tarea" (persons[]) sigue intacto, con desglose por persona', async () => {
    const user = userEvent.setup();
    render(<ByProject data={byProject} />);

    await user.click(screen.getByText(/Verifarma - CheckList/));

    const noTaskNode = screen.getByText('Sin requisito/tarea');
    expect(noTaskNode).toBeInTheDocument();

    await user.click(noTaskNode);

    expect(screen.getByText('Ivan Maldonado')).toBeInTheDocument();
  });

  it('CA-3/TS-3: una tarea sin objectiveRequirementId aparece bajo el nodo "Tareas sin requisito"', async () => {
    const user = userEvent.setup();
    const dataByPerson: ReportByPerson[] = [
      {
        personId: 1,
        personFirstName: 'Ana',
        personLastName: 'Perez',
        totalMinutes: 30,
        projects: [
          {
            projectId: 2,
            projectName: 'Proyecto suelto',
            projectCode: 'PS',
            totalMinutes: 30,
            objectives: [
              {
                objectiveId: 9,
                objectiveTitle: 'Suelta',
                requirementId: null,
                requirementTitle: null,
                objectiveRequirementId: null,
                objectiveRequirementTitle: null,
                totalMinutes: 30,
              },
            ],
          },
        ],
      },
    ];
    render(<ByPerson data={dataByPerson} />);

    await user.click(screen.getByText('Ana Perez'));
    await user.click(screen.getByText('Proyecto suelto'));

    const noReqNode = screen.getByText('Tareas sin requisito');
    expect(noReqNode).toBeInTheDocument();

    await user.click(noReqNode);

    expect(screen.getByText('Suelta')).toBeInTheDocument();
  });

  it('CA-2/TS-2: un requisito sin horas directas no muestra el hijo "Sin tarea", y usa el título real vía objectiveRequirementTitle', async () => {
    const user = userEvent.setup();
    const dataByPerson: ReportByPerson[] = [
      {
        personId: 1,
        personFirstName: 'Ana',
        personLastName: 'Perez',
        totalMinutes: 40,
        projects: [
          {
            projectId: 2,
            projectName: 'Proyecto B',
            projectCode: 'PB',
            totalMinutes: 40,
            objectives: [
              {
                objectiveId: 9,
                objectiveTitle: 'Fix bug',
                requirementId: null,
                requirementTitle: null,
                objectiveRequirementId: 7,
                objectiveRequirementTitle: 'Requisito 6',
                totalMinutes: 40,
              },
            ],
          },
        ],
      },
    ];
    render(<ByPerson data={dataByPerson} />);

    await user.click(screen.getByText('Ana Perez'));
    await user.click(screen.getByText('Proyecto B'));
    await user.click(screen.getByText('Requisito 6'));

    expect(screen.queryByText('Sin tarea')).not.toBeInTheDocument();
    expect(screen.getByText('Fix bug')).toBeInTheDocument();
  });

  it('sin título disponible en ninguna fuente, usa el fallback "Requisito #{id}"', async () => {
    const user = userEvent.setup();
    const dataByPerson: ReportByPerson[] = [
      {
        personId: 1,
        personFirstName: 'Ana',
        personLastName: 'Perez',
        totalMinutes: 40,
        projects: [
          {
            projectId: 2,
            projectName: 'Proyecto B',
            projectCode: 'PB',
            totalMinutes: 40,
            objectives: [
              {
                objectiveId: 9,
                objectiveTitle: 'Fix bug',
                requirementId: null,
                requirementTitle: null,
                objectiveRequirementId: 7,
                objectiveRequirementTitle: null,
                totalMinutes: 40,
              },
            ],
          },
        ],
      },
    ];
    render(<ByPerson data={dataByPerson} />);

    await user.click(screen.getByText('Ana Perez'));
    await user.click(screen.getByText('Proyecto B'));

    expect(screen.getByText('Requisito #7')).toBeInTheDocument();
  });

  it('CA-7/TS-8: un requisito sin ninguna hora no genera ningún nodo', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    await user.click(screen.getByText('Ivan Maldonado'));
    await user.click(screen.getByText(/Verifarma - CheckList/));

    expect(screen.queryByText(/Requisito #9/)).not.toBeInTheDocument();
  });

  it('no muestra ícono de Proyecto en la fila de proyecto (by-person)', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    await user.click(screen.getByText('Ivan Maldonado'));

    expect(screen.queryByRole('img', { name: 'Proyecto' })).not.toBeInTheDocument();
  });

  it('muestra ícono de Requisito en el nodo de requisito y de Tarea en su hijo, sin ícono de Proyecto (by-project)', async () => {
    const user = userEvent.setup();
    render(<ByProject data={byProject} />);

    await user.click(screen.getByText(/Verifarma - CheckList/));
    expect(screen.queryByRole('img', { name: 'Proyecto' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Requisito' })).toBeInTheDocument();

    await user.click(screen.getByText('Login SSO'));
    expect(screen.getByRole('img', { name: 'Tarea' })).toBeInTheDocument();
  });

  it('muestra ícono de Tarea al comienzo del nodo "Tareas sin requisito" (by-person)', async () => {
    const user = userEvent.setup();
    const dataByPerson: ReportByPerson[] = [
      {
        personId: 1,
        personFirstName: 'Ana',
        personLastName: 'Perez',
        totalMinutes: 30,
        projects: [
          {
            projectId: 2,
            projectName: 'Proyecto suelto',
            projectCode: 'PS',
            totalMinutes: 30,
            objectives: [
              {
                objectiveId: 9,
                objectiveTitle: 'Suelta',
                requirementId: null,
                requirementTitle: null,
                objectiveRequirementId: null,
                objectiveRequirementTitle: null,
                totalMinutes: 30,
              },
            ],
          },
        ],
      },
    ];
    render(<ByPerson data={dataByPerson} />);

    await user.click(screen.getByText('Ana Perez'));
    await user.click(screen.getByText('Proyecto suelto'));

    expect(screen.getByText('Tareas sin requisito')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Tarea' })).toBeInTheDocument();
  });

  it('"Sin tarea" es desplegable en by-project y muestra el desglose por persona', async () => {
    const user = userEvent.setup();
    render(<ByProject data={byProject} />);

    await user.click(screen.getByText(/Verifarma - CheckList/));
    await user.click(screen.getByText('Login SSO'));

    const sinTareaNode = screen.getByText('Sin tarea');
    expect(sinTareaNode.closest('button')).not.toBeNull();

    await user.click(sinTareaNode);

    expect(screen.getByText('Ana Gomez')).toBeInTheDocument();
  });
});

describe('HierarchicalTable — rows that unfold (S-058, HOR-30)', () => {
  it('TS-90: la fila de nivel 1 expone aria-expanded que pasa de false a true al operarla por teclado', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={byPerson} />);

    const header = screen.getByRole('button', { name: /Ivan Maldonado/ });
    expect(header).toHaveAttribute('aria-expanded', 'false');

    header.focus();
    await user.keyboard('{Enter}');

    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('no hay hexadecimales hardcodeados en el componente ni en su módulo scss', () => {
    const tsxContent = fs.readFileSync(path.resolve(__dirname, './HierarchicalTable.tsx'), 'utf8');
    const scssContent = fs.readFileSync(
      path.resolve(__dirname, './HierarchicalTable.module.scss'),
      'utf8'
    );
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/g;
    expect(tsxContent.match(hexPattern)).toBeNull();
    expect(scssContent.match(hexPattern)).toBeNull();
  });
});

describe('HierarchicalTable — the per-person view of «Reporte de horas» (requirement 134)', () => {
  const withAbsences: ReportByPerson[] = [
    {
      ...byPerson[0]!,
      totalMinutes: 470,
      projects: [
        ...byPerson[0]!.projects,
        {
          projectId: 99,
          projectName: 'Ausencias',
          projectCode: 'AUS',
          totalMinutes: 300,
          objectives: [],
        },
      ],
    },
  ];
  const absences = new Map([
    [
      1,
      [
        {
          date: '2026-10-19',
          totalMinutes: 300,
          entries: [
            { reason: 'vacaciones', minutes: 240 },
            { reason: 'tramite', minutes: 60 },
          ],
        },
      ],
    ],
  ]) as never;

  it('[HOR-16] shows the absences of each person grouped by reason, with their share of the period', async () => {
    const user = userEvent.setup();
    render(
      <ByPerson
        data={withAbsences}
        absences={absences}
        labels={{ vacaciones: 'Vacaciones', tramite: 'Trámite' }}
      />
    );
    await user.click(screen.getByRole('button', { name: /Ivan Maldonado/ }));
    await user.click(screen.getByRole('button', { name: /Ausencias/ }));

    expect(screen.getByText('Vacaciones').closest('[role="group"]')).toHaveTextContent(
      /Vacaciones.*4h/
    );
    expect(screen.getByText('Trámite').closest('[role="group"]')).toHaveTextContent(/Trámite.*1h/);
    // «% período»: the absences are 300 of the person's 470 minutes.
    expect(
      within(screen.getByRole('button', { name: /Ausencias/ })).getByText('64%')
    ).toBeInTheDocument();
  });
});

describe('HierarchicalTable — columns by day, short days and unfolded rows (requirement 791)', () => {
  // Ana: Monday 19 with 3h, Tuesday 20 with nothing, Wednesday 21 with 7h 30m (6h of work and 1h 30m
  // of absence), Thursday 22 with 4h; the week of Monday 19 to Sunday 25.
  const ana: ReportByPerson[] = [
    {
      personId: 1,
      personFirstName: 'Ana',
      personLastName: 'Admin',
      totalMinutes: 870,
      days: [
        { date: '2026-10-19', minutes: 180 },
        { date: '2026-10-21', minutes: 450 },
        { date: '2026-10-22', minutes: 240 },
      ],
      projects: [
        {
          projectId: 1,
          projectName: 'Portal de socios',
          projectCode: 'PS',
          totalMinutes: 780,
          days: [
            { date: '2026-10-19', minutes: 180 },
            { date: '2026-10-21', minutes: 360 },
            { date: '2026-10-22', minutes: 240 },
          ],
          objectives: [
            {
              objectiveId: 3,
              objectiveTitle: 'Pantalla de cuenta',
              requirementId: null,
              requirementTitle: null,
              objectiveRequirementId: 8,
              objectiveRequirementTitle: 'Consulta de cuenta',
              totalMinutes: 780,
              days: [
                { date: '2026-10-19', minutes: 180 },
                { date: '2026-10-21', minutes: 360 },
                { date: '2026-10-22', minutes: 240 },
              ],
            },
          ],
        },
        {
          projectId: 0,
          projectName: 'Ausencia',
          projectCode: 'AUS',
          totalMinutes: 90,
          days: [{ date: '2026-10-21', minutes: 90 }],
          objectives: [],
        },
      ],
    },
  ];
  const absences = new Map([
    [
      1,
      [
        {
          date: '2026-10-21',
          totalMinutes: 90,
          entries: [{ id: 1, reason: 'medico', minutes: 90 }],
        },
      ],
    ],
  ]) as Map<number, UnworkedTimeReportDay[]>;
  // Thursday 22 is the team's current day.
  const shortDays: ShortDays = { minimumMinutes: 360, today: '2026-10-22', hoursLabel: '6' };

  const cellsOf = (row: HTMLElement) =>
    Array.from(row.children)
      .slice(1)
      .map((cell) => cell.textContent);

  it('[HOR-28] has a column per day, weekend attenuated, then «Total» and «% período», and the row of totals', () => {
    render(<ByPerson data={ana} absences={absences} />);
    const header = screen.getByRole('group', { name: 'Encabezado' });
    expect(cellsOf(header)).toEqual([
      'Lun 19',
      'Mar 20',
      'Mié 21',
      'Jue 22',
      'Vie 23',
      'Sáb 24',
      'Dom 25',
      'Total',
      '% período',
    ]);
    expect(within(header).getByText('Sáb 24')).toHaveAttribute('data-weekend', 'true');
    expect(within(header).getByText('Vie 23')).not.toHaveAttribute('data-weekend');

    const row = screen.getByRole('button', { name: /Ana Admin/ });
    expect(cellsOf(row)).toEqual(['3h', '—', '7,5h', '4h', '—', '—', '—', '14,5h', '100%']);
    expect(within(row).getAllByText('—')[0]).toHaveAttribute('data-zero', 'true');

    const totals = screen.getByRole('group', { name: 'Totales' });
    expect(totals).toHaveTextContent('Total · 1 personas');
    expect(cellsOf(totals).slice(0, 8)).toEqual(['3h', '—', '7,5h', '4h', '—', '—', '—', '14,5h']);
  });

  it('[HOR-28] has one column per week, Monday to Sunday, cut to the period, when it is longer than 14 days', () => {
    const month = reportColumns('2026-10-01', '2026-10-31');
    expect(month.map((c) => c.label)).toEqual([
      'Sem 1/10',
      'Sem 5/10',
      'Sem 12/10',
      'Sem 19/10',
      'Sem 26/10',
    ]);
    expect(month[0].dates).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
    expect(month[4].dates).toHaveLength(6);
    expect(reportColumns('2026-10-01', '2026-10-14')).toHaveLength(14);

    render(
      <HierarchicalTable
        rows={personRows(ana, absences, {})}
        columns={month}
        first="Persona"
        footLabel="Total · 1 personas"
        shortDays={shortDays}
      />
    );
    const row = screen.getByRole('button', { name: /Ana Admin/ });
    // The week of the 19th sums its days; no week is ever red.
    expect(cellsOf(row).slice(0, 5)).toEqual(['—', '—', '—', '14,5h', '—']);
    expect(row.querySelector('[data-low]')).toBeNull();
  });

  it('[HOR-29] marks in red the working days already over below «horas por día», never today nor the weekend', () => {
    render(<ByPerson data={ana} absences={absences} shortDays={shortDays} />);
    const row = screen.getByRole('button', { name: /Ana Admin/ });
    const cells = Array.from(row.children).slice(1, 8);
    const low = cells.map((cell) => cell.getAttribute('data-low') === 'true');
    // Monday 3h and Tuesday empty are short; Wednesday's 6h worked plus 1h 30m absent reach it;
    // Thursday 4h is today, Friday is after it, Saturday and Sunday are not working days.
    expect(low).toEqual([true, true, false, false, false, false, false]);
    expect(cells[0]).toHaveAttribute('title', 'Menos de 6 h cargadas');
    expect(cells[1]).toHaveTextContent('—');
  });

  it('[HOR-29] does not mark the unfolded rows', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={ana} absences={absences} shortDays={shortDays} />);
    await user.click(screen.getByRole('button', { name: /Ana Admin/ }));
    const project = screen.getByRole('button', { name: /Portal de socios/ });
    expect(project.querySelector('[data-low]')).toBeNull();
  });

  it('[HOR-30] unfolds a person into projects and «Ausencias», down to tasks and reasons, each with its days, total and share', async () => {
    const user = userEvent.setup();
    render(<ByPerson data={ana} absences={absences} labels={{ medico: 'Médico' }} />);
    await user.click(screen.getByRole('button', { name: /Ana Admin/ }));

    const project = screen.getByRole('button', { name: /Portal de socios/ });
    expect(cellsOf(project)).toEqual(['3h', '—', '6h', '4h', '—', '—', '—', '13h', '90%']);
    const absencesRow = screen.getByRole('button', { name: /Ausencias/ });
    expect(cellsOf(absencesRow)).toEqual(['—', '—', '1,5h', '—', '—', '—', '—', '1,5h', '10%']);

    await user.click(project);
    const requirement = screen.getByRole('button', { name: /Consulta de cuenta/ });
    expect(cellsOf(requirement)).toEqual(['3h', '—', '6h', '4h', '—', '—', '—', '13h', '100%']);
    await user.click(requirement);
    const task = screen.getByText('Pantalla de cuenta').closest('[role="group"]') as HTMLElement;
    expect(cellsOf(task)).toEqual(['3h', '—', '6h', '4h', '—', '—', '—', '13h', '100%']);

    await user.click(absencesRow);
    const reason = screen.getByText('Médico').closest('[role="group"]') as HTMLElement;
    expect(cellsOf(reason)).toEqual(['—', '—', '1,5h', '—', '—', '—', '—', '1,5h', '100%']);
  });

  it('[HOR-30] unfolds a project into its requirements or tasks and each into its persons, with their days', async () => {
    const user = userEvent.setup();
    const project: ReportByProject[] = [
      {
        ...byProject[0]!,
        days: [
          { date: '2026-10-19', minutes: 100 },
          { date: '2026-10-20', minutes: 50 },
        ],
        objectives: [
          {
            ...byProject[0]!.objectives[1]!,
            days: [{ date: '2026-10-19', minutes: 90 }],
            persons: [
              {
                personId: 2,
                personFirstName: 'Ana',
                personLastName: 'Gomez',
                totalMinutes: 90,
                days: [{ date: '2026-10-19', minutes: 90 }],
              },
            ],
          },
        ],
        persons: [],
        totalMinutes: 90,
      },
    ];
    render(<ByProject data={project} />);
    await user.click(screen.getByRole('button', { name: /Verifarma - CheckList/ }));
    await user.click(screen.getByRole('button', { name: /Login SSO/ }));
    await user.click(screen.getByRole('button', { name: /Sin tarea/ }));
    const person = screen.getByText('Ana Gomez').closest('[role="group"]') as HTMLElement;
    expect(cellsOf(person)).toEqual(['1,5h', '—', '—', '—', '—', '—', '—', '1,5h', '100%']);
  });
});
