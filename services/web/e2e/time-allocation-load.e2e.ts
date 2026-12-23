import { expect, test } from '@playwright/test';
import { Client } from 'pg';
import { collectBrowserErrors } from './browser-errors';
// Plain CommonJS shared by the four end-to-end suites (#704). Required, not imported: the image
// build type-checks this folder without the repository around it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { projectsNamed, removeE2eData } = require('../../../deploy/test/e2e-cleanup.js');

/**
 * #704 · 704-AC-03: «Asignación de Tiempo» shows the complete grid of a week with 1500 active and
 * in-analysis projects in under 5 seconds, for the administrator (every cell an input).
 *
 * Test data, removed at the end with the shared cleanup (704-AC-02): the projects missing to reach
 * 1500 (the local stack may already hold some), half active and half in analysis, commercial and
 * internal, and ten people who must load hours, all straight in the database.
 *
 * The time is the median of three openings after a first one (a just-started server loads the
 * page's code on its first request).
 *
 * Playwright's trace snapshots the whole DOM after each action, which with this grid costs seconds
 * of the page's own main thread: this file runs without it, to measure what a person gets.
 */
test.use({ trace: 'off' });
test.describe.configure({ timeout: 180_000 });

const SHOTS = '../../reports/screenshots/790';
const run = Date.now().toString(36);
const personIds: number[] = [];

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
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

async function activeAndInAnalysis(): Promise<number> {
  const [{ count }] = await query<{ count: string }>("SELECT count(*) FROM projects WHERE status IN ('activo', 'analisis')");
  return Number(count);
}

test.beforeAll(async () => {
  const [creator] = await query<{ id: string }>("SELECT id FROM users ORDER BY (username = 'admin') DESC LIMIT 1");
  await query(
    `INSERT INTO projects (name, code, status, type, description, init_date, created_by, created_at, updated_at)
     SELECT 'Carga 704 ' || $1 || ' ' || n, 'C' || n,
            (CASE WHEN n % 2 = 0 THEN 'activo' ELSE 'analisis' END)::enum_projects_status,
            (CASE WHEN n % 3 = 0 THEN 'interno' ELSE 'comercial' END)::enum_projects_type,
            'e2e #704', '2026-01-01', $2, now(), now()
       FROM generate_series(1, $3::int) AS n`,
    [run, creator.id, Math.max(0, 1500 - (await activeAndInAnalysis()))],
  );
  for (let n = 0; n < 10; n++) {
    const [row] = await query<{ id: number }>(
      `INSERT INTO people (first_name, last_name, enabled, must_charge_worked_time, init_date, created_at, updated_at)
       VALUES ($1, 'Carga', true, true, '2026-01-01', now(), now()) RETURNING id`,
      [`Carga${n}${run}`],
    );
    personIds.push(row.id);
  }
});

// What this file created goes when it ends, and nothing with its run is left behind (704-AC-02).
test.afterAll(async () => {
  await removeE2eData(query, { projectIds: await projectsNamed(query, run), personIds });
  expect(await projectsNamed(query, run)).toEqual([]);
  expect(await query('SELECT id FROM people WHERE id = ANY($1::int[])', [personIds])).toEqual([]);
});

test('[704-AC-03] with 1500 active and in-analysis projects the grid of a week shows complete in under 5 seconds', async ({ page }) => {
  const total = await activeAndInAnalysis();
  expect(total).toBeGreaterThanOrEqual(1500);
  const [{ count: people }] = await query<{ count: string }>(
    'SELECT count(*) FROM people WHERE enabled AND must_charge_worked_time',
  );

  const errors = collectBrowserErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);

  // Complete: a row per project plus the «Total» row, with every cell. Counted with a plain DOM
  // query: a role query over this many nodes would itself slow the page down while it renders.
  // «En análisis» opens folded (ASG-04, #790): the grid opened shows the active projects; the ones
  // in analysis are timed when their group unfolds.
  const [{ count: activeCount }] = await query<{ count: string }>("SELECT count(*) FROM projects WHERE status = 'activo'");
  const active = Number(activeCount);
  const columns = Number(people) + 1;
  async function open(): Promise<number> {
    await page.goto('/time-allocation', { waitUntil: 'commit' });
    const done = await page.waitForFunction(
      ({ rows, n }) => {
        const grid = document.querySelector('[role="table"]');
        // Each project's row header, plus «Total de la semana».
        if (!grid || grid.querySelectorAll('[role="rowheader"]').length < rows) return false;
        return grid.querySelectorAll('[role="row"] > [role="cell"]').length >= n && performance.now();
      },
      { rows: active + 1, n: active * columns },
      { polling: 'raf', timeout: 60_000 },
    );
    return Math.round((await done.jsonValue()) as number);
  }
  await open();
  const times = [await open(), await open(), await open()].sort((a, b) => a - b);
  const elapsed = times[1];
  console.log(`[704-AC-03] ${active} active of ${total} projects × ${people} people: grid complete in ${times.join(' / ')} ms (median ${elapsed})`);

  await expect(page.getByRole('table').getByRole('rowheader')).toHaveCount(active + 1);
  await expect(page.getByRole('button', { name: /^Horas de Carga0/ }).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/web-time-allocation-1500-projects-desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${SHOTS}/web-time-allocation-1500-projects-mobile.png` });
  expect(elapsed).toBeLessThan(5000);

  // Unfolding «En análisis» shows the rest of the 1500 in under 5 seconds too.
  await page.setViewportSize({ width: 1440, height: 900 });
  const unfold = await page.evaluate(
    ({ rows }) =>
      new Promise<number>((resolve) => {
        const start = performance.now();
        const head = [...document.querySelectorAll('button[aria-expanded]')].find((b) =>
          b.textContent?.startsWith('En análisis')
        ) as HTMLButtonElement;
        head.click();
        const check = () => {
          const grid = document.querySelector('[role="table"]');
          if (grid && grid.querySelectorAll('[role="rowheader"]').length >= rows) resolve(performance.now() - start);
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
    { rows: total + 1 },
  );
  console.log(`[704-AC-03] «En análisis» unfolded in ${Math.round(unfold)} ms`);
  await expect(page.getByRole('table').getByRole('rowheader')).toHaveCount(total + 1);
  expect(unfold).toBeLessThan(5000);

  expect(errors, errors.join('\n')).toEqual([]);
});
