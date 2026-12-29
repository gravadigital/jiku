'use client';

import React, { useMemo } from 'react';
import styles from './SummaryCards.module.scss';
import type { ReportByPerson, ReportByProject } from '../../types/worked-time.types';
import type { ReportView } from '../ViewToggle';

interface SummaryCardsProps {
  readonly dataByPerson?: ReportByPerson[];
  readonly dataByProject?: ReportByProject[];
  readonly activeView: ReportView;
}

function formatHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function SummaryCards({ dataByPerson, dataByProject, activeView }: SummaryCardsProps) {
  const stats = useMemo(() => {
    if (activeView === 'by-person' && dataByPerson && dataByPerson.length > 0) {
      const totalMinutes = dataByPerson.reduce((sum, p) => sum + p.totalMinutes, 0);
      const personCount = dataByPerson.length;
      const projectIds = new Set<number>();
      for (const person of dataByPerson) {
        for (const project of person.projects) {
          projectIds.add(project.projectId);
        }
      }
      const avgMinutes = Math.round(totalMinutes / personCount);
      return { totalMinutes, personCount, projectCount: projectIds.size, avgMinutes };
    }

    if (activeView === 'by-project' && dataByProject && dataByProject.length > 0) {
      const totalMinutes = dataByProject.reduce((sum, p) => sum + p.totalMinutes, 0);
      const projectCount = dataByProject.length;
      const personIds = new Set<number>();
      for (const project of dataByProject) {
        for (const obj of project.objectives) {
          for (const person of obj.persons) {
            personIds.add(person.personId);
          }
        }
        for (const person of project.persons) {
          personIds.add(person.personId);
        }
      }
      const personCount = personIds.size;
      const avgMinutes = personCount > 0 ? Math.round(totalMinutes / personCount) : 0;
      return { totalMinutes, personCount, projectCount, avgMinutes };
    }

    // HOR-16: the four cards are always there; a period with no hours shows them at zero.
    return { totalMinutes: 0, personCount: 0, projectCount: 0, avgMinutes: 0 };
  }, [activeView, dataByPerson, dataByProject]);

  const cards = [
    { label: 'Total horas', value: formatHours(stats.totalMinutes) },
    { label: 'Personas', value: String(stats.personCount) },
    { label: 'Proyectos', value: String(stats.projectCount) },
    { label: 'Promedio / persona', value: formatHours(stats.avgMinutes) },
  ];

  // `.metrics` / `.metric` of the design: four equal cards, the label over the figure.
  return (
    <div className={styles.cards}>
      {cards.map((card) => (
        <div key={card.label} className={styles.metric}>
          <span className={styles.label}>{card.label}</span>
          <span className={styles.figure}>{card.value}</span>
        </div>
      ))}
    </div>
  );
}
