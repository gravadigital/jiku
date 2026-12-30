import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { useReportByPerson } from '../../hooks/useReportByPerson';
import { useReportByProject } from '../../hooks/useReportByProject';
import { useUnworkedTimesReasons } from '../../hooks/useUnworkedTimesReasons';
import { useUnworkedTimesReportByPersons } from '../../hooks/useUnworkedTimesReportByPersons';
import { ReportPage } from './ReportPage';
import type { ReportByPerson, ReportByProject } from '../../types/worked-time.types';

// Requirement 791: the report by days, its search, its filter panel and its CSV.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/worked-times/report',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));
vi.mock('@/features/time-allocation/hooks/useHoursPerDay', () => ({
  useHoursPerDay: () => ({ data: { hoursPerDay: 6 } }),
}));
vi.mock('../../hooks/useReportByPerson', () => ({ useReportByPerson: vi.fn() }));
vi.mock('../../hooks/useReportByProject', () => ({ useReportByProject: vi.fn() }));
vi.mock('@/features/projects/hooks/useProjects', () => ({ useProjects: vi.fn() }));
vi.mock('../../hooks/useUnworkedTimesReasons', () => ({ useUnworkedTimesReasons: vi.fn() }));
vi.mock('../../hooks/useUnworkedTimesReportByPersons', () => ({
  useUnworkedTimesReportByPersons: vi.fn(),
}));

function query(data: unknown) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { data, isLoading: false, isError: false } as any;
}

const day = (date: string, minutes: number) => ({ date, minutes });

const objective = (minutes: number, days: { date: string; minutes: number }[]) => ({
  objectiveId: null,
  objectiveTitle: null,
  requirementId: null,
  requirementTitle: null,
  objectiveRequirementId: null,
  objectiveRequirementTitle: null,
  totalMinutes: minutes,
  days,
});

// The week of Monday 19 to Sunday 25 of October 2026; today is Thursday 22 in the team's zone.
const BY_PERSON: ReportByPerson[] = [
  {
    personId: 1,
    personFirstName: 'José',
    personLastName: 'Núñez',
    totalMinutes: 870,
    days: [day('2026-10-19', 180), day('2026-10-21', 450), day('2026-10-22', 240)],
    projects: [
      {
        projectId: 1,
        projectName: 'Portal de socios',
        projectCode: 'PS',
        totalMinutes: 780,
        days: [day('2026-10-19', 180), day('2026-10-21', 360), day('2026-10-22', 240)],
        objectives: [
          objective(780, [day('2026-10-19', 180), day('2026-10-21', 360), day('2026-10-22', 240)]),
        ],
      },
      {
        projectId: 0,
        projectName: 'Ausencia',
        projectCode: 'AUS',
        totalMinutes: 90,
        days: [day('2026-10-21', 90)],
        objectives: [objective(90, [day('2026-10-21', 90)])],
      },
    ],
  },
  {
    personId: 2,
    personFirstName: 'Uriel',
    personLastName: 'Usuario',
    totalMinutes: 360,
    days: [day('2026-10-20', 360)],
    projects: [
      {
        projectId: 2,
        projectName: 'Mesa interna',
        projectCode: 'INT',
        totalMinutes: 360,
        days: [day('2026-10-20', 360)],
        objectives: [objective(360, [day('2026-10-20', 360)])],
      },
    ],
  },
];

const person = (
  personId: number,
  first: string,
  last: string,
  totalMinutes: number,
  days: { date: string; minutes: number }[]
) => ({ personId, personFirstName: first, personLastName: last, totalMinutes, days });

const BY_PROJECT: ReportByProject[] = [
  {
    projectId: 1,
    projectName: 'Portal de socios',
    projectCode: 'PS',
    totalMinutes: 810,
    days: [day('2026-10-19', 210), day('2026-10-21', 360), day('2026-10-22', 240)],
    objectives: [
      {
        ...objective(450, [day('2026-10-19', 90), day('2026-10-21', 360)]),
        objectiveId: 4,
        objectiveTitle: 'Pantalla de cuenta',
        persons: [
          person(1, 'José', 'Núñez', 420, [day('2026-10-19', 60), day('2026-10-21', 360)]),
          person(2, 'Uriel', 'Usuario', 30, [day('2026-10-19', 30)]),
        ],
      },
    ],
    persons: [person(1, 'José', 'Núñez', 360, [day('2026-10-19', 120), day('2026-10-22', 240)])],
  },
  {
    projectId: 2,
    projectName: 'Mesa interna',
    projectCode: 'INT',
    totalMinutes: 360,
    days: [day('2026-10-20', 360)],
    objectives: [],
    persons: [person(2, 'Uriel', 'Usuario', 360, [day('2026-10-20', 360)])],
  },
];

const TODAY_NOON = new Date('2026-10-22T15:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(TODAY_NOON);
  vi.mocked(useReportByPerson).mockReturnValue(query(BY_PERSON));
  vi.mocked(useReportByProject).mockReturnValue(query(BY_PROJECT));
  vi.mocked(useProjects).mockReturnValue(
    query([
      { id: 1, type: 'comercial' },
      { id: 2, type: 'interno' },
    ])
  );
  vi.mocked(useUnworkedTimesReasons).mockReturnValue(query([{ value: 'medico', label: 'Médico' }]));
  vi.mocked(useUnworkedTimesReportByPersons).mockReturnValue(
    new Map([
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
    ])
  );
});

afterEach(() => {
  vi.useRealTimers();
});

const row = (name: RegExp) => screen.getByRole('button', { name });
const lowDays = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('[data-low="true"]')).length;

async function search(user: ReturnType<typeof userEvent.setup>, text: string) {
  const box = screen.getByRole('searchbox', { name: 'Buscar persona o proyecto' });
  await user.clear(box);
  if (text) await user.type(box, text);
}

async function chooseType(user: ReturnType<typeof userEvent.setup>, label: string) {
  if (!screen.queryByRole('dialog', { name: 'Más filtros' })) {
    await user.click(screen.getByRole('button', { name: /^Filtros/ }));
  }
  await user.click(screen.getByRole('button', { name: label }));
}

/** The text of the file «Exportar CSV» hands to the browser, and its name. */
async function exportCsv(user: ReturnType<typeof userEvent.setup>) {
  let blob: Blob | undefined;
  let fileName = '';
  const createUrl = vi.fn((value: Blob) => {
    blob = value;
    return 'blob:report';
  });
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    fileName = this.download;
  });
  await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
  click.mockRestore();
  // jsdom's Blob has no arrayBuffer(): read it as the browser would, with a FileReader.
  const buffer = await new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(blob!);
  });
  const bytes = new Uint8Array(buffer);
  return {
    fileName,
    bytes,
    text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
    type: blob!.type,
  };
}

describe('ReportPage — the report by days (requirement 791)', () => {
  it('[HOR-16] keeps the summary cards over the table and says the period and the hours the table sums', () => {
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    const header = screen.getByRole('heading', { name: 'Reporte de horas' }).parentElement!
      .parentElement!;
    expect(header).toHaveTextContent('lun 19 al dom 25 de octubre 2026');
    expect(header).toHaveTextContent('20,5h cargadas');
    for (const card of ['Total horas', 'Personas', 'Proyectos', 'Promedio / persona']) {
      expect(screen.getByText(card)).toBeInTheDocument();
    }
  });

  it('[HOR-28] opens on «Esta semana» with a column per day of it and the row of totals', () => {
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    const head = screen.getByRole('group', { name: 'Encabezado' });
    expect(head).toHaveTextContent(
      'PersonaLun 19Mar 20Mié 21Jue 22Vie 23Sáb 24Dom 25Total% período'
    );
    expect(screen.getByRole('group', { name: 'Totales' })).toHaveTextContent('Total · 2 personas');
  });

  it('[HOR-29] marks the short working days already over, with the help and the note under the table', () => {
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    // José: Monday 3h and Tuesday empty are short; Wednesday has 6h worked plus 1h 30m absent;
    // Thursday is today. Uriel: Monday empty is short, Tuesday has 6h, Wednesday empty is short.
    expect(lowDays(row(/José Núñez/))).toBe(2);
    expect(lowDays(row(/Uriel Usuario/))).toBe(2);
    expect(row(/José Núñez/).querySelector('[data-low="true"]')).toHaveAttribute(
      'title',
      'Menos de 6 h cargadas'
    );
    expect(screen.getByText(/días hábiles con menos de 6 h cargadas\./)).toHaveTextContent(
      'En rojo: días hábiles con menos de 6 h cargadas.'
    );
  });

  it('[HOR-29] marks nothing in the view by project nor with the type filter on', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    await chooseType(user, 'Comercial');
    expect(lowDays(row(/José Núñez/))).toBe(0);
    expect(screen.queryByText(/En rojo:/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Quitar filtro Tipo: Comercial/ }));
    expect(lowDays(row(/José Núñez/))).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Por proyecto' }));
    expect(document.querySelectorAll('[data-low="true"]')).toHaveLength(0);
    expect(screen.queryByText(/En rojo:/)).not.toBeInTheDocument();
  });

  it('[HOR-17] filters by type from the panel «Filtros», which counts the group in use and not the types, «Filtrando por» and «Limpiar»', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.queryByText('Filtrando por')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe('Filtros');

    await chooseType(user, 'Comercial');
    await chooseType(user, 'Interno');
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe('Filtros1');
    expect(screen.getByText('Filtrando por')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Quitar filtro Tipo: Comercial' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quitar filtro Tipo: Interno' })).toBeInTheDocument();
    // «Ausencia» is out with the filter: José keeps only his 13h of the project.
    expect(row(/José Núñez/)).toHaveTextContent('13h');

    await user.click(screen.getByRole('button', { name: 'Quitar filtro Tipo: Interno' }));
    expect(screen.queryByRole('button', { name: /Uriel Usuario/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filtros/ })).toHaveTextContent('Filtros1');

    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(screen.queryByText('Filtrando por')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toBe('Filtros');
    expect(row(/Uriel Usuario/)).toBeInTheDocument();
    expect(row(/José Núñez/)).toHaveTextContent('14,5h');
  });

  it('[HOR-31] leaves the persons whose first or last name contains the text, without case or accents, and recomputes the totals', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    await search(user, 'NUNEZ');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Uriel Usuario/ })).not.toBeInTheDocument()
    );
    expect(row(/José Núñez/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Totales' })).toHaveTextContent('Total · 1 persona');
    expect(screen.getByRole('group', { name: 'Totales' })).toHaveTextContent('14,5h');
    expect(screen.getByText('cargadas').parentElement).toHaveTextContent('14,5h cargadas');
    // The summary cards follow the same rows.
    expect(screen.getByText('Personas').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Total horas').nextSibling).toHaveTextContent('14h 30m');

    await search(user, 'jose');
    await waitFor(() => expect(row(/José Núñez/)).toBeInTheDocument());
    // The name and the last name, not the project, in the view by person.
    await search(user, 'Portal');
    expect(await screen.findByText('No hay resultados para «Portal»')).toBeInTheDocument();
  });

  it('[HOR-31] leaves the projects whose name or code contains the text, and keeps the text across view and period', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    await user.click(screen.getByRole('button', { name: 'Por proyecto' }));
    await search(user, 'int');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Portal de socios/ })).not.toBeInTheDocument()
    );
    expect(row(/Mesa interna/)).toBeInTheDocument();
    await search(user, 'ps');
    await waitFor(() => expect(row(/Portal de socios/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Mesa interna/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Por persona' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar persona o proyecto' })).toHaveValue('ps');
    await user.click(screen.getByRole('button', { name: /Esta semana/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Semana pasada' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar persona o proyecto' })).toHaveValue('ps');
  });

  it('[HOR-E26] a search with no rows says so, and «Limpiar búsqueda» empties the search box', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    await search(user, 'zzz');
    expect(await screen.findByText('No hay resultados para «zzz»')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar persona o proyecto' })).toHaveValue('');
    expect(row(/José Núñez/)).toBeInTheDocument();
  });

  it('[HOR-E25] «Exportar CSV» is disabled when the period has no hours', () => {
    vi.mocked(useReportByPerson).mockReturnValue(query([]));
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.getByText('No hay horas registradas para este período')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
  });

  it('[HOR-E25] «Exportar CSV» is disabled when the type filter leaves nothing', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeEnabled();
    await chooseType(user, 'Propuesta');
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
  });

  it('[HOR-32] downloads the view by person: a line per person and project, «Ausencia» included, a column per day', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    const file = await exportCsv(user);
    expect(file.fileName).toBe('reporte-de-horas-por-persona-2026-10-19-2026-10-25.csv');
    expect(file.type).toBe('text/csv;charset=utf-8');
    expect(Array.from(file.bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(file.text.slice(1).split('\r\n')).toEqual([
      'Persona;Proyecto;Código;19/10/2026;20/10/2026;21/10/2026;22/10/2026;23/10/2026;24/10/2026;25/10/2026;Total',
      'José Núñez;Portal de socios;PS;3,00;0;6,00;4,00;0;0;0;13,00',
      'José Núñez;Ausencia;AUS;0;0;1,50;0;0;0;0;1,50',
      'Uriel Usuario;Mesa interna;INT;0;6,00;0;0;0;0;0;6,00',
      '',
    ]);
  });

  it('[HOR-32] downloads the view by project with what the filter and the search leave: a line per project and person', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    await user.click(screen.getByRole('button', { name: 'Por proyecto' }));
    await chooseType(user, 'Comercial');
    await chooseType(user, 'Interno');
    await search(user, 'portal');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Mesa interna/ })).not.toBeInTheDocument()
    );
    const file = await exportCsv(user);
    expect(file.fileName).toBe('reporte-de-horas-por-proyecto-2026-10-19-2026-10-25.csv');
    // José: 420 of the task plus 360 without task or requirement, all his days on one line.
    expect(file.text.slice(1).split('\r\n')).toEqual([
      'Persona;Proyecto;Código;19/10/2026;20/10/2026;21/10/2026;22/10/2026;23/10/2026;24/10/2026;25/10/2026;Total',
      'José Núñez;Portal de socios;PS;3,00;0;6,00;4,00;0;0;0;13,00',
      'Uriel Usuario;Portal de socios;PS;0,50;0;0;0;0;0;0;0,50',
      '',
    ]);
    // No note of the loads in the file (DEC-38).
    expect(file.text).not.toMatch(/nota/i);
  });

  it('[HOR-E27] the exported file never runs a name or a code as a formula, and quotes the separator, quotes and line breaks', async () => {
    const tricky = structuredClone(BY_PERSON);
    tricky[0].personFirstName = '=HYPERLINK("x")';
    tricky[0].personLastName = 'Núñez';
    tricky[0].projects[0].projectName = 'Portal; "socios"\nnuevo';
    tricky[0].projects[0].projectCode = '-PS';
    tricky[1].personFirstName = '@Uriel';
    tricky[1].personLastName = 'Usuario';
    tricky[1].projects[0].projectName = '+Mesa';
    tricky[1].projects[0].projectCode = '\tINT';
    vi.mocked(useReportByPerson).mockReturnValue(query(tricky));
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    const file = await exportCsv(user);
    expect(file.text.slice(1).split('\r\n')).toEqual([
      'Persona;Proyecto;Código;19/10/2026;20/10/2026;21/10/2026;22/10/2026;23/10/2026;24/10/2026;25/10/2026;Total',
      `"'=HYPERLINK(""x"") Núñez";"Portal; ""socios""\nnuevo";'-PS;3,00;0;6,00;4,00;0;0;0;13,00`,
      `"'=HYPERLINK(""x"") Núñez";Ausencia;AUS;0;0;1,50;0;0;0;0;1,50`,
      `'@Uriel Usuario;'+Mesa;'\tINT;0;6,00;0;0;0;0;0;6,00`,
      '',
    ]);
  });

  it('[HOR-32] exports the same lines whether the rows are unfolded or not', async () => {
    const user = userEvent.setup();
    render(<ReportPage timeZone="America/Argentina/Buenos_Aires" />);
    const folded = await exportCsv(user);
    await user.click(row(/José Núñez/));
    await user.click(row(/Portal de socios/));
    const unfolded = await exportCsv(user);
    expect(unfolded.text).toBe(folded.text);
    expect(
      within(screen.getByRole('group', { name: 'Totales' })).getByText('20,5h')
    ).toBeInTheDocument();
  });
});
