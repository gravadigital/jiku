'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'react-toastify';
import { usePersons } from '@/features/auth/hooks/usePersons';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/Input';
import { Segmented } from '@/shared/components/ui/Segmented';
import { Select } from '@/shared/components/ui/Select';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { useCreateUnworkedTime } from '../../hooks/useCreateUnworkedTime';
import { useCreateWorkedTime } from '../../hooks/useCreateWorkedTime';
import { useUnworkedTimesReasons } from '../../hooks/useUnworkedTimesReasons';
import { useUnworkedTimesReport } from '../../hooks/useUnworkedTimesReport';
import { useUpdateUnworkedTime } from '../../hooks/useUpdateUnworkedTime';
import { useUpdateWorkedTime } from '../../hooks/useUpdateWorkedTime';
import { useWorkedTimesRange } from '../../hooks/useWorkedTimesRange';
import { buildWorkedTimePayload } from '../../utils/buildWorkedTimePayload';
import { getWindowDates, missingDays, shortDayLabel, teamToday } from '../../utils/days';
import { formatShortHours } from '../../utils/formatMinutes';
import { OPEN_WORKED_TIMES_EVENT } from '../../utils/openWorkedTimes';
import { ChoiceChips } from '../ChoiceChips';
import { DayEntriesList, type DayEntry } from '../DayEntriesList';
import { DaySelector } from '../DaySelector';
import { MissingHoursAlert } from '../MissingHoursAlert';
import { TargetSelector } from '../TargetSelector';
import { TimeButtons } from '../TimeButtons';
import styles from './WorkedTimesPage.module.scss';
import type {
  TargetSelection,
  UpdateWorkedTimePayload,
  WorkedTimeEntry,
} from '../../types/worked-time.types';
import type { ApiError } from '@/lib/axios';

type AttendanceMode = 'presente' | 'ausente';

const ATTENDANCE_MODE_OPTIONS = [
  { value: 'presente' as AttendanceMode, label: 'Presente' },
  { value: 'ausente' as AttendanceMode, label: 'Ausente' },
] as const;

/** The most characters of a note (HOR-23, AUS-12). */
const NOTE_MAX_LENGTH = 500;

/** The record the form is editing (HOR-22, AUS-11), or none for a new load. */
type Editing = { readonly kind: DayEntry['kind']; readonly id: number } | null;

/** The destination of a worked time as the form's selector shows it. */
function editedTarget(entry: WorkedTimeEntry): { selection: TargetSelection; label: string } {
  const projectName = entry.project?.name;
  const selection: TargetSelection = {
    projectId: entry.projectId,
    projectName,
    requirementId: entry.objective ? null : (entry.requirementId ?? null),
    objectiveId: entry.objectiveId ?? null,
  };
  const project = projectName ?? 'Proyecto';
  let label = entry.project ? `Proyectos — ${entry.project.name} (${entry.project.code})` : project;
  if (entry.objective) label = `Tareas — ${entry.objective.title} → ${project}`;
  else if (entry.requirement) label = `Requisitos — ${entry.requirement.title} — ${project}`;
  return { selection, label };
}

/** Toasts the message the api answered (HOR-22, AUS-11: the form keeps what it had). */
const showError = (fallback: string) => (error: unknown) => {
  const apiError = error as ApiError | undefined;
  toast.error(apiError?.message || fallback);
};

/** `timeZone`: «zona horaria del equipo», given by the server page (HOR-08, requirement 708). */
export function WorkedTimesPage({ timeZone = DEFAULT_TIME_ZONE }: { readonly timeZone?: string }) {
  const { data: session } = useSession();
  const userRoles = session?.user?.roles ?? [];
  const isAdmin = userRoles.includes('admin');
  const zitadelId = session?.user?.zitadelId;

  const { data: persons = [] } = usePersons();

  const currentPerson = useMemo(() => {
    if (!zitadelId || persons.length === 0) return null;
    return persons.find((p) => p.userId === zitadelId) ?? null;
  }, [zitadelId, persons]);

  // HOR-08: the team's current day is chosen by default.
  const [selectedDate, setSelectedDate] = useState(() => teamToday(timeZone));
  const [selectedTarget, setSelectedTarget] = useState<TargetSelection | null>(null);
  const [currentTarget, setCurrentTarget] = useState<{
    selection: TargetSelection;
    label: string;
  } | null>(null);
  const [selectedHours, setSelectedHours] = useState(0);
  const [selectedMinutes, setSelectedMinutes] = useState(0);
  const [note, setNote] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [mode, setMode] = useState<AttendanceMode>('presente');
  const [selectedReason, setSelectedReason] = useState('');
  const [editing, setEditing] = useState<Editing>(null);

  const createMutation = useCreateWorkedTime();
  const createUnworkedMutation = useCreateUnworkedTime();
  const updateMutation = useUpdateWorkedTime();
  const updateUnworkedMutation = useUpdateUnworkedTime();
  const { data: reasons = [], isLoading: isLoadingReasons } = useUnworkedTimesReasons();

  const reasonOptions = useMemo(
    () => reasons.map((r) => ({ value: r.value, label: r.label })),
    [reasons]
  );

  const effectivePersonId = useMemo(() => {
    if (isAdmin && selectedPersonId) {
      return parseInt(selectedPersonId, 10);
    }
    return currentPerson?.id ?? 0;
  }, [isAdmin, selectedPersonId, currentPerson]);

  // projectId efectivo: TargetSelector siempre lo resuelve directamente
  // (proyecto/requisito/tarea), sin necesidad de derivarlo de otras queries.
  const resolvedProjectId = useMemo<number | null>(
    () => selectedTarget?.projectId ?? null,
    [selectedTarget]
  );

  const personOptions = useMemo(() => {
    return persons
      .filter((p) => p.enabled)
      .map((p) => ({
        label: `${p.firstName} ${p.lastName}`,
        value: String(p.id),
      }));
  }, [persons]);

  const displayPersonId = selectedPersonId ?? (currentPerson ? String(currentPerson.id) : '');

  const windowDates = useMemo(() => getWindowDates(timeZone), [timeZone]);
  const { data: hoursPerDayData } = useHoursPerDay();
  const rangeQuery = useWorkedTimesRange(windowDates, effectivePersonId);
  const unworkedRangeQuery = useUnworkedTimesReport({
    dateFrom: windowDates[0],
    dateTo: windowDates[windowDates.length - 1],
    personId: effectivePersonId || undefined,
  });

  const dailyMinutes = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of rangeQuery.data ?? []) {
      const date = entry.date.slice(0, 10);
      map[date] = (map[date] ?? 0) + entry.minutes;
    }
    for (const day of unworkedRangeQuery.data ?? []) {
      map[day.date] = (map[day.date] ?? 0) + day.totalMinutes;
    }
    return map;
  }, [rangeQuery.data, unworkedRangeQuery.data]);

  const hoursPerDay = hoursPerDayData?.hoursPerDay ?? 6;
  const completedThreshold = hoursPerDay * 60;

  // HOR-21: only once the minimum and the loads of the window are known, so the alert never
  // flashes every day as short while they arrive.
  const loadsKnown =
    hoursPerDayData != null && !rangeQuery.isPending && !unworkedRangeQuery.isPending;
  const shortDays = useMemo(
    () => (loadsKnown ? missingDays(windowDates, dailyMinutes, completedThreshold) : []),
    [loadsKnown, windowDates, dailyMinutes, completedThreshold]
  );

  const totalMinutes = selectedHours * 60 + selectedMinutes;

  const canSubmit = useMemo(() => {
    if (totalMinutes === 0 || effectivePersonId === 0) return false;
    if (mode === 'presente') return resolvedProjectId != null;
    return !!selectedReason;
  }, [mode, totalMinutes, effectivePersonId, resolvedProjectId, selectedReason]);

  /** Back to a new load (HOR-22, AUS-11): nothing chosen, in «Presente». */
  const resetForm = useCallback(() => {
    setEditing(null);
    setCurrentTarget(null);
    setSelectedTarget(null);
    setSelectedReason('');
    setSelectedHours(0);
    setSelectedMinutes(0);
    setNote('');
    setMode('presente');
  }, []);

  // HOR-25: the sidebar's alert opens the screen on its default day — today, as a new load of the
  // own Persona — also when the screen is already open.
  useEffect(() => {
    const openDefault = () => {
      resetForm();
      setSelectedPersonId(null);
      setSelectedDate(teamToday(timeZone));
    };
    window.addEventListener(OPEN_WORKED_TIMES_EVENT, openDefault);
    return () => window.removeEventListener(OPEN_WORKED_TIMES_EVENT, openDefault);
  }, [resetForm, timeZone]);

  const handleModeChange = useCallback((newMode: AttendanceMode) => {
    setMode(newMode);
    setSelectedReason('');
    setSelectedTarget(null);
  }, []);

  // Choosing another day or another person leaves an edit without saving (HOR-22, AUS-11).
  const handleDayChange = useCallback(
    (date: string) => {
      if (editing) resetForm();
      setSelectedDate(date);
    },
    [editing, resetForm]
  );

  const handlePersonChange = useCallback(
    (value: string) => {
      if (editing) resetForm();
      setSelectedPersonId(value);
    },
    [editing, resetForm]
  );

  const handleEdit = useCallback((record: DayEntry) => {
    setEditing({ kind: record.kind, id: record.entry.id });
    setSelectedHours(Math.floor(record.entry.minutes / 60));
    setSelectedMinutes(record.entry.minutes % 60);
    setNote(record.entry.note ?? '');
    if (record.kind === 'worked') {
      const target = editedTarget(record.entry);
      setMode('presente');
      setSelectedReason('');
      setCurrentTarget(target);
      setSelectedTarget(target.selection);
    } else {
      setMode('ausente');
      setCurrentTarget(null);
      setSelectedTarget(null);
      setSelectedReason(record.entry.reason);
    }
  }, []);

  const handleDeleted = useCallback(
    (kind: DayEntry['kind'], id: number) => {
      if (editing?.kind === kind && editing.id === id) resetForm();
    },
    [editing, resetForm]
  );

  const handleSubmit = useCallback(() => {
    if (totalMinutes === 0 || effectivePersonId === 0) return;
    const trimmedNote = note.trim();

    if (editing?.kind === 'worked') {
      if (resolvedProjectId == null || !selectedTarget) return;
      const payload: UpdateWorkedTimePayload = {
        projectId: resolvedProjectId,
        minutes: totalMinutes,
        note: trimmedNote || null,
      };
      if (selectedTarget.objectiveId != null) payload.objectiveId = selectedTarget.objectiveId;
      else if (selectedTarget.requirementId != null)
        payload.requirementId = selectedTarget.requirementId;
      updateMutation.mutate(
        { id: editing.id, payload },
        {
          onSuccess: () => {
            toast.success('Carga actualizada');
            resetForm();
          },
          // The form stays in edit mode (HOR-22).
          onError: showError('Error al actualizar la carga'),
        }
      );
      return;
    }

    if (editing?.kind === 'unworked') {
      if (!selectedReason) return;
      updateUnworkedMutation.mutate(
        {
          id: editing.id,
          payload: { reason: selectedReason, minutes: totalMinutes, note: trimmedNote || null },
        },
        {
          onSuccess: () => {
            toast.success('Ausencia actualizada');
            resetForm();
          },
          onError: showError('Error al actualizar la ausencia'),
        }
      );
      return;
    }

    if (mode === 'presente') {
      const payload = buildWorkedTimePayload(
        selectedTarget,
        selectedDate,
        totalMinutes,
        isAdmin ? effectivePersonId : undefined,
        resolvedProjectId
      );
      if (!payload) return;
      if (trimmedNote) payload.note = trimmedNote;
      createMutation.mutate(payload, {
        onSuccess: () => {
          toast.success('Horas cargadas exitosamente');
          setSelectedTarget(null);
          setSelectedHours(0);
          setSelectedMinutes(0);
          setNote('');
        },
        onError: showError('Error al cargar horas'),
      });
    } else {
      if (!selectedReason) return;
      createUnworkedMutation.mutate(
        {
          date: selectedDate,
          minutes: totalMinutes,
          reason: selectedReason,
          personId: isAdmin ? effectivePersonId : undefined,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        },
        {
          onSuccess: () => {
            toast.success('Ausencia registrada exitosamente');
            resetForm();
          },
          onError: showError('Error al registrar ausencia'),
        }
      );
    }
  }, [
    editing,
    mode,
    note,
    selectedTarget,
    resolvedProjectId,
    selectedReason,
    totalMinutes,
    selectedDate,
    effectivePersonId,
    isAdmin,
    createMutation,
    createUnworkedMutation,
    updateMutation,
    updateUnworkedMutation,
    resetForm,
  ]);

  const isSubmitting =
    createMutation.isPending ||
    createUnworkedMutation.isPending ||
    updateMutation.isPending ||
    updateUnworkedMutation.isPending;

  const dayLabel = shortDayLabel(selectedDate);

  return (
    <div className={styles.container}>
      {isAdmin && (
        <div className={styles.personBar}>
          {/* Buscador: el admin carga horas en nombre de cualquiera del equipo, y la
              lista de personas es larga (HOR-02, AUS-02). */}
          <Select
            label="Persona"
            value={displayPersonId}
            options={personOptions}
            onChange={handlePersonChange}
            placeholder="Seleccionar persona..."
            searchable
          />
        </div>
      )}

      <DaySelector
        timeZone={timeZone}
        selectedDate={selectedDate}
        onDayChange={handleDayChange}
        dailyMinutes={dailyMinutes}
        completedThreshold={completedThreshold}
      />

      <MissingHoursAlert days={shortDays} hoursPerDay={hoursPerDay} />

      <div className={styles.columns}>
        <section
          className={styles.formCard}
          aria-label={editing ? 'Editar carga' : 'Nueva carga'}
        >
          <div className={styles.formHeader}>
            <h2 className={styles.formTitle}>
              {editing ? `Editar carga del ${dayLabel}` : `Cargar en el ${dayLabel}`}
            </h2>
            <Segmented
              label="Modo de asistencia"
              tone="strong"
              options={ATTENDANCE_MODE_OPTIONS}
              value={mode}
              onChange={handleModeChange}
              // The mode of a load is not edited: it is deleted and loaded again (DEC-37).
              disabled={editing != null}
            />
          </div>

          {mode === 'presente' ? (
            <TargetSelector
              personId={effectivePersonId}
              value={selectedTarget}
              onSelect={setSelectedTarget}
              current={currentTarget}
            />
          ) : (
            <div className={styles.field}>
              <span className={styles.fieldLabel} aria-hidden="true">
                Motivo de ausencia
              </span>
              {isLoadingReasons ? (
                <span className={styles.hint}>Cargando motivos...</span>
              ) : (
                <ChoiceChips
                  label="Motivo de ausencia"
                  options={reasonOptions}
                  value={selectedReason || null}
                  onChange={setSelectedReason}
                />
              )}
            </div>
          )}

          <TimeButtons
            selectedHours={selectedHours}
            selectedMinutes={selectedMinutes}
            onHoursChange={setSelectedHours}
            onMinutesChange={setSelectedMinutes}
            hoursPerDay={hoursPerDay}
          />

          <Input
            label="Nota"
            labelHint="· opcional"
            placeholder="Qué hiciste"
            maxLength={NOTE_MAX_LENGTH}
            value={note}
            onChange={setNote}
          />

          <div className={styles.footer}>
            <span className={styles.figure}>
              {formatShortHours(totalMinutes)}
            </span>
            {editing && (
              <Button variant="tertiary" onClick={resetForm} disabled={isSubmitting}>
                Cancelar
              </Button>
            )}
            <Button onClick={handleSubmit} disabled={!canSubmit} loading={isSubmitting}>
              {editing ? 'Guardar cambios' : 'Cargar'}
            </Button>
          </div>
        </section>

        <DayEntriesList
          date={selectedDate}
          personId={effectivePersonId}
          hoursPerDay={hoursPerDay}
          onEdit={handleEdit}
          onDeleted={handleDeleted}
          editing={editing}
        />
      </div>
    </div>
  );
}
