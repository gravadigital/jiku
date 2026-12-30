import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { SummaryCards } from './SummaryCards';

// Requirement 134: the four metrics are the design's `.metric` cards, all alike: the emphasised
// first card of the previous handoff is gone.
const MODULE = fs.readFileSync(path.resolve(__dirname, './SummaryCards.module.scss'), 'utf8');

const DATA_BY_PERSON = [
  {
    personId: 1,
    personName: 'Agustín Nava',
    totalMinutes: 4050,
    projects: [{ projectId: 1, projectName: 'EXO', projectCode: 'EXO', totalMinutes: 4050 }],
  },
  {
    personId: 2,
    personName: 'Lucía Ríos',
    totalMinutes: 1800,
    projects: [{ projectId: 2, projectName: 'Bill', projectCode: 'BIL', totalMinutes: 1800 }],
  },
];

describe('SummaryCards — the design metrics', () => {
  it('las cuatro métricas se siguen mostrando (el contenido no cambia)', () => {
    render(<SummaryCards dataByPerson={DATA_BY_PERSON as never} activeView="by-person" />);
    for (const label of [/total horas/i, /personas/i, /proyectos/i, /promedio/i]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('[HOR-16] no card is emphasised: the four are the same `.metric`', () => {
    const source = fs.readFileSync(path.resolve(__dirname, './SummaryCards.tsx'), 'utf8');
    expect(source).not.toMatch(/emphasis/);
    expect(MODULE).toMatch(/\.metric\s*\{[^}]*background:\s*var\(--surface\)/s);
    expect(MODULE).toMatch(/grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
  });
});

// The shared Card keeps its emphasised metric variant for other screens.
const CARD_MODULE = fs.readFileSync(
  path.resolve(__dirname, '../../../../shared/components/ui/Card/Card.module.scss'),
  'utf8'
);

describe('Card — variante destacada de métrica', () => {
  it('la card destacada se apoya en el fondo inverso y pierde el borde', () => {
    expect(CARD_MODULE).toMatch(
      /\.metricEmphasis\s*\{[^}]*background-color:\s*var\(--card-metric-emphasis-bg\)/s
    );
  });

  it('la cifra destacada va en verde agua', () => {
    expect(CARD_MODULE).toMatch(
      /\.metricEmphasis\s+\.metricValue\s*\{[^}]*color:\s*var\(--card-metric-emphasis-value\)/s
    );
  });

  it('el label de la card destacada usa el gris de modo oscuro, no el secundario claro', () => {
    expect(CARD_MODULE).toMatch(
      /\.metricEmphasis\s+\.metricLabel\s*\{[^}]*color:\s*var\(--card-metric-emphasis-label\)/s
    );
  });
});
