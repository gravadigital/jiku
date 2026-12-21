import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REQUIREMENTS_DIR = path.resolve(__dirname);
const FEATURE_DIR = path.resolve(__dirname, '../../../features/requirements');

describe('removed requirements report screen', () => {
  it('[134-AC-02] [REQ-30] /requirements/report no longer has a page, so it answers «No encontramos esta página»', () => {
    expect(fs.existsSync(path.join(REQUIREMENTS_DIR, 'report'))).toBe(false);
  });

  it('[REQ-30] the manager no longer calls the api report: nothing used it but the removed screen', () => {
    const api = fs.readFileSync(path.join(FEATURE_DIR, 'services/requirementsApi.ts'), 'utf8');
    expect(api).not.toMatch(/requirements\/report/);
    expect(fs.existsSync(path.join(FEATURE_DIR, 'components/RequirementsReportPage'))).toBe(false);
  });
});
