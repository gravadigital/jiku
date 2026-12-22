import http from 'node:http';
import { Client } from 'pg';
import { seeAllHref } from '../../src/features/docs/utils/docsCard';
import { addDays, dayIn, mondayOfWeekIn, weekdayOf } from '../../src/shared/utils/team-time-zone';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { clientsNamed, projectsNamed, removeE2eData } = require('../../../../deploy/test/e2e-cleanup.js');

/**
 * The data the screens of the visual reference of requirement 134 need to look like their state:
 * actors with active projects, an active project with requirements in every state, a requirement
 * in «Desarrollo» with tasks, comments and attachments, a task with attachments, worked times of
 * Uriel Usuario inside the load window, the worked times of this week by person and the allocation
 * of the current week. The documents come from the fake docs module of the local stack.
 *
 * Everything carries the run marker in its name (projects, clients, people, files) and goes in
 * `removeSeed` with the shared cleanup (#704). Requirements, tasks, comments, attachments, worked
 * times and allocations hang from the projects and people and go with them.
 */
const API_URL = process.env.API_URL || 'http://localhost:3100';
const IDP_URL = process.env.IDP_URL || 'http://localhost:9400';
const TEAM_TZ = process.env.JIKU_TIME_ZONE || 'America/Argentina/Buenos_Aires';
// The public document (with one attachment) the fake docs module answers to anyone.
const PUBLIC_DOCUMENT_ID = '01KE2E00000000000000000D0C';
const USERS = { admin: '300000000000000001', user: '300000000000000002' };

export interface Seed {
  run: string;
  clientId: number;
  projectId: number;
  requirementId: number;
  taskId: number;
  documentId: string;
  docsOfProjectHref: string;
  personIds: number[];
}

export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USER || 'jiku',
    password: process.env.DATABASE_PASSWORD || 'jiku',
    database: process.env.DATABASE_NAME || 'jiku',
  });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

async function tokenOf(user: string): Promise<string> {
  const response = await fetch(`${IDP_URL}/test/token?user=${user}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function api<T = unknown>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * PUT to the signed upload link, as the browser does. Straight to 127.0.0.1 with the signed host:
 * `storage.localhost` may not resolve inside the Playwright container.
 */
function putSigned(uploadUrl: string, bytes: Buffer, mimeType: string): Promise<number> {
  const url = new URL(uploadUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: Number(url.port || 80),
        path: `${url.pathname}${url.search}`,
        method: 'PUT',
        headers: { Host: url.host, 'Content-Type': mimeType, 'Content-Length': bytes.length },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      }
    );
    req.on('error', reject);
    req.end(bytes);
  });
}

async function upload(token: string, fileName: string, mimeType: string, bytes: Buffer): Promise<number> {
  const ticket = await api<{ fileId: number; uploadUrl: string }>(token, 'POST', '/attachments', {
    fileName,
    mimeType,
    fileSize: bytes.length,
  });
  const status = await putSigned(ticket.uploadUrl, bytes, mimeType);
  if (status !== 200) throw new Error(`upload of ${fileName} answered ${status}`);
  return ticket.fileId;
}

// A 16x16 teal PNG and a one-page PDF: enough for the attachment previews.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHElEQVR4nGOMPLOFgRTARJLqUQ2jGkY1DCUNAEdZAgV7Ad6MAAAAAElFTkSuQmCC',
  'base64'
);
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
);

async function idOf(sql: string, params: unknown[]): Promise<number> {
  const rows = await query<{ id: number }>(sql, params);
  if (!rows[0]) throw new Error(`not found: ${sql} ${JSON.stringify(params)}`);
  return rows[0].id;
}

/** The Persona of a user of the fake identity provider: the existing one, or a new one of this run. */
async function personOf(userId: string, first: string, last: string, created: number[]): Promise<number> {
  const existing = await query<{ id: number }>('SELECT id FROM people WHERE user_id = $1 ORDER BY id LIMIT 1', [userId]);
  if (existing[0]) return existing[0].id;
  const id = await newPerson(first, last, userId);
  created.push(id);
  return id;
}

async function newPerson(first: string, last: string, userId: string | null = null): Promise<number> {
  return idOf(
    `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at, user_id)
     VALUES ($1, $2, true, true, '2026-01-01', now(), now(), $3) RETURNING id`,
    [first, last, userId]
  );
}

/** The last `count` weekdays up to the team's today, inside the load window of 10 days (HOR-03). */
function lastWeekdays(today: string, count: number): string[] {
  const days: string[] = [];
  for (let back = 0; back <= 10 && days.length < count; back++) {
    const day = addDays(today, -back);
    const weekday = weekdayOf(day);
    if (weekday !== 0 && weekday !== 6) days.push(day);
  }
  return days;
}

export async function createSeed(run: string): Promise<Seed> {
  const admin = await tokenOf('admin');
  const today = dayIn(new Date(), TEAM_TZ);
  const monday = mondayOfWeekIn(new Date(), TEAM_TZ);
  const personIds: number[] = [];

  const ana = await personOf(USERS.admin, 'Ana', `Admin ${run}`, personIds);
  const uriel = await personOf(USERS.user, 'Uriel', `Usuario ${run}`, personIds);
  const marina = await newPerson('Marina', `Paz ${run}`);
  const tomas = await newPerson('Tomás', `Ríos ${run}`);
  personIds.push(marina, tomas);

  // Actors.
  const clients = [
    { name: `Cooperativa Andina ${run}`, description: 'Cooperativa de servicios con portal de socios y app de turnos.' },
    { name: `Estudio Delta ${run}`, description: 'Estudio contable: tablero interno y migración de datos.' },
    { name: `Municipio de Tandil ${run}`, description: 'Proyectos de investigación aplicada.' },
  ];
  const clientIds: number[] = [];
  for (const c of clients) {
    await api(admin, 'POST', '/clients', c);
    clientIds.push(await idOf('SELECT id FROM clients WHERE name = $1', [c.name]));
  }

  // Projects: the main one active, the rest in several states.
  const code = (prefix: string) => `${prefix}${run}`.slice(0, 10).toUpperCase();
  const projects = [
    {
      name: `Portal de socios ${run}`, code: code('PS'), status: 'activo', type: 'comercial', clientId: clientIds[0],
      description: 'Portal web para que los socios consulten su cuenta, descarguen comprobantes y pidan turnos.',
      initDate: '2026-03-02',
      keyValuePairs: {
        documentacion: 'https://docs.example.com/portal', diseño: 'https://design.example.com/portal',
        board_de_tareas: 'https://board.example.com/portal', mattermost_group_name: 'portal-socios',
      },
    },
    { name: `App de turnos ${run}`, code: code('AT'), status: 'activo', type: 'comercial', clientId: clientIds[0],
      description: 'App móvil para reservar turnos en las sucursales.', initDate: '2026-05-04' },
    { name: `Tablero interno ${run}`, code: code('TI'), status: 'analisis', type: 'interno', clientId: clientIds[1],
      description: 'Tablero de indicadores para la dirección.', initDate: '2026-09-01' },
    { name: `Migración de datos ${run}`, code: code('MD'), status: 'finalizado', type: 'comercial', clientId: clientIds[1],
      description: 'Migración del sistema contable anterior.', initDate: '2026-01-12', endDate: '2026-06-30' },
    { name: `Sensores urbanos ${run}`, code: code('SU'), status: 'activo', type: 'investigacion', clientId: clientIds[2],
      description: 'Investigación sobre sensores de tránsito.', initDate: '2026-04-06' },
  ];
  const projectIds: number[] = [];
  for (const p of projects) {
    await api(admin, 'POST', '/projects', p);
    projectIds.push(await idOf('SELECT id FROM projects WHERE name = $1', [p.name]));
  }
  const [portal, turnos, , , sensores] = projectIds;

  // Attachments of the main requirement, of a comment and of the task.
  const shot = await upload(admin, `captura-portal-${run}.png`, 'image/png', PNG);
  const spec = await upload(admin, `especificacion-${run}.pdf`, 'application/pdf', PDF);
  const notes = await upload(admin, `notas-reunion-${run}.md`, 'text/markdown', Buffer.from('# Notas\n\n- Exportar a Excel\n'));
  const mock = await upload(admin, `boceto-exportacion-${run}.png`, 'image/png', PNG);
  const log = await upload(admin, `registro-pruebas-${run}.txt`, 'text/plain', Buffer.from('Pruebas OK\n'));
  // The task's own attachments, as «tareas-detalle» shows them (requirement 793).
  const taskShot = await upload(admin, `captura-error-${run}.png`, 'image/png', PNG);
  const taskLog = await upload(admin, `logs-grabacion-${run}.txt`, 'text/plain', Buffer.from('Grabación OK\n'));

  const estimated = addDays(today, 14);
  const requirement = async (projectId: number, title: string, state: string, priority: string, extra: object = {}) => {
    await api(admin, 'POST', '/requirements', {
      title, projectId, state, priority, type: 'funcionalidad',
      description: `${title}: lo pidió el cliente en la última reunión de seguimiento.`,
      responsiblePersonIds: [uriel], ...extra,
    });
    return idOf('SELECT id FROM requirements WHERE project_id = $1 AND title = $2', [projectId, title]);
  };
  const requirementId = await requirement(portal, 'Exportar el estado de cuenta a Excel', 'desarrollo', 'alta', {
    description:
      'Los socios necesitan descargar su estado de cuenta en Excel para conciliarlo con su contabilidad. ' +
      'Hoy solo pueden verlo en pantalla.',
    scope: 'Exportación del estado de cuenta del período elegido, con los mismos filtros de la pantalla.',
    technicalSolution: 'Generar el archivo en el servidor y descargarlo con un enlace firmado.',
    acceptanceCriteria: '- El archivo tiene una fila por movimiento.\n- Respeta el período elegido.',
    estimatedFinishDate: estimated,
    responsiblePersonIds: [uriel, ana],
    tags: [{ key: 'módulo', value: 'cuentas' }, { key: 'sprint', value: '12' }],
    fileIds: [shot, spec],
  });
  await requirement(portal, 'Recuperar la contraseña por correo', 'analisis', 'media');
  await requirement(portal, 'Notificar vencimientos por WhatsApp', 'planificacion', 'baja', { type: 'mejora' });
  await requirement(portal, 'Descargar comprobantes en PDF', 'en_cola', 'media');
  await requirement(portal, 'Error al filtrar movimientos por fecha', 'revision', 'urgente', { type: 'incidencia' });
  await requirement(portal, 'Alta de socios desde el portal', 'resuelto', 'alta');
  await requirement(turnos, 'Reservar turno desde el celular', 'desarrollo', 'alta');
  await requirement(turnos, 'Recordatorio del turno el día anterior', 'analisis', 'sin_prioridad', { type: 'mejora' });
  await requirement(sensores, 'Informe de conteo vehicular', 'desarrollo', 'media', { type: 'otro' });

  // Comments of the main requirement (one with an attachment).
  const comment = (text: string, extra: object = {}) =>
    api(admin, 'POST', `/requirements/${requirementId}/comments`, { comment: text, ...extra });
  await comment('Confirmamos con el cliente que alcanza con el formato .xlsx.', { visibilityLevel: 'public' });
  await comment('Dejo las notas de la reunión de seguimiento.', { fileIds: [notes] });
  await comment('La primera versión ya genera el archivo; falta el filtro por período.');

  // Tasks: of the main requirement in several states, and loose ones of other projects.
  const task = async (projectId: number, title: string, state: string, area: string, priority: number, extra: object = {}) => {
    await api(admin, 'POST', '/objectives', {
      title, projectId, state, area, priority, personIds: [uriel],
      description: `${title}. Detalle acordado en la planificación.`, estimatedFinishDate: estimated, ...extra,
    });
    return idOf('SELECT id FROM objectives WHERE project_id = $1 AND title = $2', [projectId, title]);
  };
  // One responsable and its own attachments, as «tareas-detalle» shows it («Equipo: Solo el
  // responsable», requirement 793); its start is the team's current day, the default of the create.
  const taskId = await task(portal, 'Generar el archivo Excel en el servidor', 'activo', 'desarrollo', 4, {
    requirementId, personIds: [uriel], fileIds: [taskShot, taskLog],
  });
  await task(portal, 'Diseñar el botón de exportación', 'en_revision', 'diseño', 2, { requirementId, personIds: [marina] });
  await task(portal, 'Probar con un estado de cuenta de 5000 movimientos', 'backlog', 'desarrollo', 1, { requirementId });
  await task(portal, 'Relevar el formato que usa el cliente', 'finalizado', 'investigacion', 1, { requirementId, personIds: [tomas] });
  await task(turnos, 'Pantalla de selección de sucursal', 'activo', 'diseño', 3, { personIds: [marina] });
  await task(sensores, 'Revisar bibliografía de conteo', 'activo', 'investigacion', 0, { personIds: [tomas] });
  await api(admin, 'POST', `/objectives/${taskId}/comments`, {
    comment: 'Adjunto el boceto y el registro de las primeras pruebas.',
    fileIds: [mock, log],
  });

  // Worked times of Uriel in the load window (the selector shows complete and partial days), and of
  // the rest of the team this week, for the report.
  const worked = (personId: number, date: string, minutes: number, projectId: number, extra: object = {}) =>
    api(admin, 'POST', '/worked-times', { personId, date, minutes, projectId, ...extra });
  const days = lastWeekdays(today, 8);
  for (const [i, day] of days.entries()) {
    if (i === 2) continue; // one day with nothing loaded
    await worked(uriel, day, 240, portal, { objectiveId: taskId });
    await worked(uriel, day, i === 1 ? 60 : 120, portal, { requirementId });
  }
  for (const day of days.filter((d) => d >= monday)) {
    await worked(ana, day, 180, portal);
    await worked(ana, day, 120, turnos);
    await worked(marina, day, 300, turnos);
    await worked(tomas, day, 240, sensores);
  }

  // Allocation of the current week, merged with what the week already had (saving replaces it).
  const current = await api<{ allocations: Array<{ personId: number; projectId: number; minutes: number }> }>(
    admin, 'GET', `/week-assigned-times?weekStart=${monday}`
  );
  const ours = [
    { personId: ana, projectId: portal, minutes: 900 }, { personId: ana, projectId: turnos, minutes: 900 },
    { personId: uriel, projectId: portal, minutes: 1440 }, { personId: uriel, projectId: sensores, minutes: 360 },
    { personId: marina, projectId: turnos, minutes: 1800 }, { personId: tomas, projectId: sensores, minutes: 1080 },
    { personId: tomas, projectId: portal, minutes: 360 },
  ];
  const keep = current.allocations
    .filter((a) => !ours.some((o) => o.personId === a.personId && o.projectId === a.projectId))
    .map(({ personId, projectId, minutes }) => ({ personId, projectId, minutes }));
  await api(admin, 'PUT', '/week-assigned-times', { weekStart: monday, allocations: [...keep, ...ours] });

  // «Ver todos» of the documents card of the project: /docs with the project's tag.
  const docsOfProjectHref = seeAllHref({ projectId: portal });

  return {
    run, clientId: clientIds[0], projectId: portal, requirementId, taskId,
    documentId: PUBLIC_DOCUMENT_ID, docsOfProjectHref, personIds,
  };
}

const FILES_OF_RUN = 'SELECT id FROM files WHERE strpos(file_name, $1) > 0';
const PEOPLE_OF_RUN = 'SELECT id FROM people WHERE strpos(last_name, $1) > 0';

/** Removes everything with the run marker; resolves to what is still left (it must be nothing). */
export async function removeSeed(run: string): Promise<string[]> {
  const ids = async (sql: string) => (await query<{ id: number }>(sql, [run])).map((r) => r.id);
  await removeE2eData(query, {
    projectIds: await projectsNamed(query, run),
    clientIds: await clientsNamed(query, run),
    personIds: await ids(PEOPLE_OF_RUN),
    fileIds: await ids(FILES_OF_RUN),
  });
  const left: string[] = [];
  if ((await projectsNamed(query, run)).length) left.push('projects');
  if ((await clientsNamed(query, run)).length) left.push('clients');
  if ((await ids(PEOPLE_OF_RUN)).length) left.push('people');
  if ((await ids(FILES_OF_RUN)).length) left.push('files');
  return left;
}
