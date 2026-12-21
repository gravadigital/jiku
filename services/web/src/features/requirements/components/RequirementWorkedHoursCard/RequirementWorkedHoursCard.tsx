'use client';

import React from 'react';
import { Loader } from '@/shared/components/ui';
import { formatMinutes } from '@/shared/utils/format-minutes';
import { useRequirementWorkedHours } from '../../hooks/useRequirementWorkedHours';
import { HoursFigure, HoursRow, SideCard, workKitStyles } from '../WorkKit';
import styles from './RequirementWorkedHoursCard.module.scss';

interface RequirementWorkedHoursCardProps {
  readonly reqid: number;
}

/**
 * The «Horas trabajadas» card of the requirement detail (requisitos-detalle.html, requirement
 * 134): the total as the figure of the head and a row per person, in the order the api sends.
 * Its own TanStack query, independent of the requirement's (S-045): a failure or a load
 * degrades only this card (CA-8).
 */
export function RequirementWorkedHoursCard({ reqid }: RequirementWorkedHoursCardProps) {
  const { data, isLoading, isError } = useRequirementWorkedHours(reqid);
  const hasRows = Boolean(data) && !isError && (data?.byPerson.length ?? 0) > 0;

  return (
    <SideCard
      title="Horas trabajadas"
      action={hasRows && data ? <HoursFigure text={formatMinutes(data.totalMinutes)} /> : undefined}
    >
      {isLoading ? (
        <Loader label="Cargando horas..." />
      ) : // isError before the empty case: a failure must not read as «Sin horas cargadas».
      isError || !data ? (
        <p className={styles.caption}>No se pudieron cargar las horas</p>
      ) : data.byPerson.length === 0 ? (
        <p className={styles.caption}>Sin horas cargadas</p>
      ) : (
        <dl className={workKitStyles.hoursList}>
          {data.byPerson.map((person) => (
            <HoursRow
              key={person.personId}
              name={`${person.firstName} ${person.lastName}`.trim()}
              hours={formatMinutes(person.minutes)}
            />
          ))}
        </dl>
      )}
    </SideCard>
  );
}
