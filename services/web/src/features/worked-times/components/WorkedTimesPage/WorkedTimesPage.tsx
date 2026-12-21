'use client';

import { useCallback, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'react-toastify';
import { usePersons } from '@/features/auth/hooks/usePersons';
import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { Segmented } from '@/shared/components/ui/Segmented';
import { Select } from '@/shared/components/ui/Select';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';
import { useCreateUnworkedTime } from '../../hooks/useCreateUnworkedTime';
import { useCreateWorkedTime } from '../../hooks/useCreateWorkedTime';
import { useUnworkedTimesReasons } from '../../hooks/useUnworkedTimesReasons';
import { useUnworkedTimesReport } from '../../hooks/useUnworkedTimesReport';
import { useWorkedTimesRange } from '../../hooks/useWorkedTimesRange';
import { buildWorkedTimePayload } from '../../utils/buildWorkedTimePayload';
import { getLastWeekday, getVisibleDates } from '../../utils/days';
import { ChoiceChips } from '../ChoiceChips';
import { DayEntriesList } from '../DayEntriesList';
import { DaySelector } from '../DaySelector';
import { TargetSelector } from '../TargetSelector';
import { TimeButtons } from '../TimeButtons';
import styles from './WorkedTimesPage.module.scss';
import type { TargetSelection } from '../../types/worked-time.types';
import type { ApiError } from '@/lib/axios';

type AttendanceMode = 'presente' | 'ausente';

const ATTENDANCE_MODE_OPTIONS = [
  { value: 'presente' as AttendanceMode, label: 'Presente' },
  { value: 'ausente' as AttendanceMode, label: 'Ausente' },
] as const;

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

  const [selectedDate, setSelectedDate] = useState(() => getLastWeekday(timeZone));
  const [selectedTarget, setSelectedTarget] = useState<TargetSelection | null>(null);
  const [selectedHours, setSelectedHours] = useState(0);
  const [selectedMinutes, setSelectedMinutes] = useState(0);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [mode, setMode] = useState<AttendanceMode>('presente');
  const [selectedReason, setSelectedReason] = useState('');

  const createMutation = useCreateWorkedTime();
  const createUnworkedMutation = useCreateUnworkedTime();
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

  const visibleDates = useMemo(() => getVisibleDates(timeZone), [timeZone]);
  const { data: hoursPerDayData } = useHoursPerDay();
  const { data: rangeEntries = [] } = useWorkedTimesRange(visibleDates, effectivePersonId);

  const visibleDateFrom = visibleDates[visibleDates.length - 1];
  const visibleDateTo = visibleDates[0];
  const { data: unworkedRangeDays = [] } = useUnworkedTimesReport({
    dateFrom: visibleDateFrom,
    dateTo: visibleDateTo,
    personId: effectivePersonId || undefined,
  });

  const dailyMinutes = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of rangeEntries) {
      const date = entry.date.slice(0, 10);
      map[date] = (map[date] ?? 0) + entry.minutes;
    }
    for (const day of unworkedRangeDays) {
      map[day.date] = (map[day.date] ?? 0) + day.totalMinutes;
    }
    return map;
  }, [rangeEntries, unworkedRangeDays]);

  const hoursPerDay = hoursPerDayData?.hoursPerDay ?? 6;
  const completedThreshold = hoursPerDay * 60;

  const totalMinutes = selectedHours * 60 + selectedMinutes;

  const canSubmit = useMemo(() => {
    if (totalMinutes === 0 || effectivePersonId === 0) return false;
    if (mode === 'presente') return resolvedProjectId != null;
    return !!selectedReason;
  }, [mode, totalMinutes, effectivePersonId, resolvedProjectId, selectedReason]);

  const handleModeChange = useCallback((newMode: AttendanceMode) => {
    setMode(newMode);
    setSelectedReason('');
    setSelectedTarget(null);
  }, []);

  const handleSubmit = useCallback(() => {
    if (totalMinutes === 0 || effectivePersonId === 0) return;

    if (mode === 'presente') {
      const payload = buildWorkedTimePayload(
        selectedTarget,
        selectedDate,
        totalMinutes,
        isAdmin ? effectivePersonId : undefined,
        resolvedProjectId
      );
      if (!payload) return;
      createMutation.mutate(payload, {
        onSuccess: () => {
          toast.success('Horas cargadas exitosamente');
          setSelectedTarget(null);
          setSelectedHours(0);
          setSelectedMinutes(0);
        },
        onError: (error) => {
          const apiError = error as unknown as ApiError;
          toast.error(apiError.message || 'Error al cargar horas');
        },
      });
    } else {
      if (!selectedReason) return;
      createUnworkedMutation.mutate(
        {
          date: selectedDate,
          minutes: totalMinutes,
          reason: selectedReason,
          personId: isAdmin ? effectivePersonId : undefined,
        },
        {
          onSuccess: () => {
            toast.success('Ausencia registrada exitosamente');
            setMode('presente');
            setSelectedReason('');
            setSelectedHours(0);
            setSelectedMinutes(0);
          },
          onError: (error) => {
            const apiError = error as unknown as ApiError;
            toast.error(apiError.message || 'Error al registrar ausencia');
          },
        }
      );
    }
  }, [
    mode,
    selectedTarget,
    resolvedProjectId,
    selectedReason,
    totalMinutes,
    selectedDate,
    effectivePersonId,
    isAdmin,
    createMutation,
    createUnworkedMutation,
  ]);

  const isSubmitting = createMutation.isPending || createUnworkedMutation.isPending;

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
            onChange={(value) => setSelectedPersonId(value)}
            placeholder="Seleccionar persona..."
            searchable
          />
        </div>
      )}

      <DaySelector
        timeZone={timeZone}
        selectedDate={selectedDate}
        onDayChange={setSelectedDate}
        dailyMinutes={dailyMinutes}
        completedThreshold={completedThreshold}
      />

      <div className={styles.columns}>
        <section className={styles.formCard} aria-label="Nueva carga">
          <div className={styles.formHeader}>
            <h2 className={styles.formTitle}>Cargar en el {shortDayLabel(selectedDate)}</h2>
            <Segmented
              label="Modo de asistencia"
              tone="strong"
              options={ATTENDANCE_MODE_OPTIONS}
              value={mode}
              onChange={handleModeChange}
            />
          </div>

          {mode === 'presente' ? (
            <TargetSelector
              personId={effectivePersonId}
              value={selectedTarget}
              onSelect={setSelectedTarget}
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
            onSubmit={handleSubmit}
            canSubmit={canSubmit}
            isSubmitting={isSubmitting}
          />
        </section>

        <DayEntriesList
          date={selectedDate}
          personId={effectivePersonId}
          hoursPerDay={hoursPerDay}
        />
      </div>
    </div>
  );
}

const SHORT_WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «vie 23»: the day being loaded, in the title of the form. */
function shortDayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${SHORT_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}`;
}
