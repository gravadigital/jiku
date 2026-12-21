'use client';

import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { toast } from 'react-toastify';
import { useRequirements } from '@/features/requirements/hooks/useRequirements';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Icon, type IconName } from '@/shared/components/ui/Icon';
import { Loader } from '@/shared/components/ui/Loader';
import { cn } from '@/shared/utils/cn';
import { useDeleteUnworkedTime } from '../../hooks/useDeleteUnworkedTime';
import { useDeleteWorkedTime } from '../../hooks/useDeleteWorkedTime';
import { usePersonObjectives } from '../../hooks/usePersonObjectives';
import { getUnworkedTimes } from '../../services/unworkedTimesApi';
import { getWorkedTimes } from '../../services/workedTimesApi';
import { formatShortHours } from '../../utils/formatMinutes';
import styles from './DayEntriesList.module.scss';
import type { ApiError } from '@/lib/axios';

interface DayEntriesListProps {
  readonly date: string;
  readonly personId: number;
  /** «horas por día»: the day's total is shown against it (HOR-09). */
  readonly hoursPerDay?: number;
}

const REASON_LABELS: Record<string, string> = {
  tramite: 'Trámite',
  corte_servicios: 'Corte de servicios',
  vacaciones: 'Vacaciones',
  dia_no_laborable: 'Día no laborable',
  personal: 'Personal',
  medico: 'Médico',
  estudio: 'Estudio',
  enfermedad: 'Enfermedad',
  otro: 'Otro',
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** «viernes 23 de octubre»: the calendar day of a `YYYY-MM-DD`, in no time zone. */
const formatDateLabel = (dateStr: string): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[weekday]} ${d} de ${MONTHS[m - 1]}`;
};

export function DayEntriesList({ date, personId, hoursPerDay = 6 }: DayEntriesListProps) {
  const enabled = !!date && !!personId;

  const [workedTimesResult, unworkedTimesResult] = useQueries({
    queries: [
      {
        queryKey: ['worked-times', date, personId],
        queryFn: () => getWorkedTimes(date, personId),
        enabled,
      },
      {
        queryKey: ['unworked-times', date, personId],
        queryFn: () => getUnworkedTimes(date, personId),
        enabled,
      },
    ],
  });

  const isLoading = workedTimesResult.isLoading || unworkedTimesResult.isLoading;
  const workedEntries = useMemo(() => workedTimesResult.data ?? [], [workedTimesResult.data]);
  const unworkedEntries = useMemo(() => unworkedTimesResult.data ?? [], [unworkedTimesResult.data]);

  const { data: personObjectives = [] } = usePersonObjectives(personId);
  const { data: allRequirements = [] } = useRequirements({});

  const deleteWorkedMutation = useDeleteWorkedTime();
  const deleteUnworkedMutation = useDeleteUnworkedTime();

  const [deleteWorkedTargetId, setDeleteWorkedTargetId] = useState<number | null>(null);
  const [deleteUnworkedTargetId, setDeleteUnworkedTargetId] = useState<number | null>(null);

  const totalMinutes = useMemo(
    () =>
      workedEntries.reduce((sum, e) => sum + e.minutes, 0) +
      unworkedEntries.reduce((sum, e) => sum + e.minutes, 0),
    [workedEntries, unworkedEntries]
  );

  const hasEntries = workedEntries.length > 0 || unworkedEntries.length > 0;

  const handleConfirmDeleteWorked = () => {
    if (deleteWorkedTargetId === null) return;
    deleteWorkedMutation.mutate(deleteWorkedTargetId, {
      onSuccess: () => {
        toast.success('Registro eliminado');
        setDeleteWorkedTargetId(null);
      },
      onError: (error) => {
        const apiError = error as unknown as ApiError;
        toast.error(apiError.message || 'Error al eliminar');
        setDeleteWorkedTargetId(null);
      },
    });
  };

  const handleConfirmDeleteUnworked = () => {
    if (deleteUnworkedTargetId === null) return;
    deleteUnworkedMutation.mutate(deleteUnworkedTargetId, {
      onSuccess: () => {
        toast.success('Ausencia eliminada');
        setDeleteUnworkedTargetId(null);
      },
      onError: (error) => {
        const apiError = error as unknown as ApiError;
        toast.error(apiError.message || 'Error al eliminar ausencia');
        setDeleteUnworkedTargetId(null);
      },
    });
  };

  const getWorkedEntryLabel = (entry: (typeof workedEntries)[0]): string => {
    const projectName = entry.project?.name ?? 'Proyecto desconocido';
    const steps = ['Presente', projectName];

    if (entry.requirement) {
      steps.push(entry.requirement.title);
    } else if (entry.objective) {
      const personObjective = personObjectives.find((o) => o.id === entry.objective!.id);
      if (personObjective?.requirementId != null) {
        const requirement = allRequirements.find((r) => r.id === personObjective.requirementId);
        if (requirement) {
          steps.push(requirement.title);
        }
      }
      steps.push(entry.objective.title);
    }

    return steps.join(' → ');
  };

  const getWorkedEntryIcon = (
    entry: (typeof workedEntries)[0]
  ): { name: IconName; alt: string } => {
    if (entry.objective) {
      return { name: 'tasks', alt: 'Tarea' };
    }
    if (entry.requirement) {
      return { name: 'requirements', alt: 'Requisito' };
    }
    return { name: 'projects', alt: 'Proyecto' };
  };

  const isDeleting = deleteWorkedMutation.isPending || deleteUnworkedMutation.isPending;

  const dayMinutes = hoursPerDay * 60;
  const complete = totalMinutes >= dayMinutes;
  const fill = dayMinutes > 0 ? Math.min(100, Math.round((totalMinutes / dayMinutes) * 100)) : 0;

  return (
    <section className={styles.card} aria-label="Cargas del día">
      <div className={styles.header}>
        <h2 className={styles.title}>Cargas del {formatDateLabel(date)}</h2>
        <span className={styles.total}>
          <span className={styles.totalValue}>
            {formatShortHours(totalMinutes)} / {hoursPerDay}h
          </span>
          <span className={styles.meter} aria-hidden="true">
            <i className={cn({ [styles.meterShort]: !complete })} style={{ width: `${fill}%` }} />
          </span>
        </span>
      </div>

      {isLoading && (
        <div className={styles.loading}>
          <Loader />
        </div>
      )}

      {!isLoading && !hasEntries && (
        <div className={styles.empty}>
          <span className={styles.emptyTitle}>No hay cargas para este día</span>
          <span className={styles.emptyHint}>Usá el formulario de la izquierda.</span>
        </div>
      )}

      {!isLoading && hasEntries && (
        <ul className={styles.list}>
          {workedEntries.map((entry) => {
            const icon = getWorkedEntryIcon(entry);
            const label = getWorkedEntryLabel(entry);
            return (
              <li key={`worked-${entry.id}`} className={styles.entry}>
                <Icon name={icon.name} label={icon.alt} className={styles.entryIcon} />
                <span className={styles.entryLabel} title={label}>
                  {label}
                </span>
                <span className={styles.entryMinutes}>{formatShortHours(entry.minutes)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  iconName="trash"
                  onClick={() => setDeleteWorkedTargetId(entry.id)}
                  disabled={isDeleting}
                >
                  Borrar
                </Button>
              </li>
            );
          })}

          {unworkedEntries.map((entry) => (
            <li key={`unworked-${entry.id}`} className={styles.entry}>
              <Icon name="calendar" label="Ausencia" className={styles.entryIcon} />
              <span className={styles.entryLabel}>
                {`Ausente → ${REASON_LABELS[entry.reason] ?? entry.reason}`}
              </span>
              <span className={styles.entryMinutes}>{formatShortHours(entry.minutes)}</span>
              <Button
                variant="ghost"
                size="sm"
                iconName="trash"
                onClick={() => setDeleteUnworkedTargetId(entry.id)}
                disabled={isDeleting}
              >
                Borrar
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteWorkedTargetId !== null}
        title="Eliminar registro"
        body="Se va a eliminar este registro de horas. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDeleteWorked}
        onCancel={() => setDeleteWorkedTargetId(null)}
      />

      <ConfirmDialog
        open={deleteUnworkedTargetId !== null}
        title="Eliminar ausencia"
        body="Se va a eliminar este registro de ausencia. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDeleteUnworked}
        onCancel={() => setDeleteUnworkedTargetId(null)}
      />
    </section>
  );
}
