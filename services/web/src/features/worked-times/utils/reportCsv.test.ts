import { describe, expect, it } from 'vitest';
import { csvField, csvHours, reportCsvFileName } from './reportCsv';

describe('reportCsv — the format of the file (HOR-32, DEC-43)', () => {
  it('[HOR-32] writes hours with two decimals and a decimal comma, and a day without loads as 0', () => {
    expect(csvHours(450)).toBe('7,50');
    expect(csvHours(20)).toBe('0,33');
    expect(csvHours(0)).toBe('0');
  });

  it('[HOR-32] names the file after the view and the period', () => {
    expect(reportCsvFileName('by-person', '2026-10-01', '2026-10-31')).toBe(
      'reporte-de-horas-por-persona-2026-10-01-2026-10-31.csv'
    );
    expect(reportCsvFileName('by-project', '2026-10-19', '2026-10-25')).toBe(
      'reporte-de-horas-por-proyecto-2026-10-19-2026-10-25.csv'
    );
  });

  it('[HOR-E27] quotes a field with the separator, a quote or a line break', () => {
    expect(csvField('Portal; socios')).toBe('"Portal; socios"');
    expect(csvField('El "nuevo"')).toBe('"El ""nuevo"""');
    expect(csvField('Línea\nnueva')).toBe('"Línea\nnueva"');
    expect(csvField('Núñez')).toBe('Núñez');
  });

  it('[HOR-E27] never lets a name run as a spreadsheet formula', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+54 11')).toBe("'+54 11");
    expect(csvField('@sum')).toBe("'@sum");
    expect(csvField('-2+3')).toBe("'-2+3");
    expect(csvField('\tINT')).toBe("'\tINT");
    expect(csvField('\rX')).toBe(`"'\rX"`);
  });
});
