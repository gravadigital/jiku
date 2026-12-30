'use client';

import { useHoursPerDay } from '@/features/time-allocation/hooks/useHoursPerDay';
import { LOAD_WINDOW_DAYS } from '../../utils/days';

/**
 * The subtitle of «Carga de horas» (HOR-08): «Podés cargar hasta 10 días hacia atrás · mínimo
 * {horas por día} h por día hábil». The minimum is said once «horas por día» is known, never a
 * guessed value.
 */
export function LoadWindowSubtitle() {
  const { data } = useHoursPerDay();
  const windowText = `Podés cargar hasta ${LOAD_WINDOW_DAYS} días hacia atrás`;
  return <>{data ? `${windowText} · mínimo ${data.hoursPerDay} h por día hábil` : windowText}</>;
}
