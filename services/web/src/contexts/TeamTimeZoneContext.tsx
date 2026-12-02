'use client';

import React, { createContext, useContext } from 'react';
import { DEFAULT_TIME_ZONE } from '@/shared/utils/team-time-zone';

/**
 * «zona horaria del equipo» for every client component of the authenticated screens (requirement
 * 708, DEC-31). The server reads `JIKU_TIME_ZONE` (`src/lib/team-time-zone.ts`) and the
 * authenticated layout provides it here: there are no `NEXT_PUBLIC_*` variables, and the browser's
 * own zone never decides which day is today.
 */
const TeamTimeZoneContext = createContext<string>(DEFAULT_TIME_ZONE);

export function TeamTimeZoneProvider({
  timeZone,
  children,
}: {
  readonly timeZone: string;
  readonly children: React.ReactNode;
}) {
  return <TeamTimeZoneContext.Provider value={timeZone}>{children}</TeamTimeZoneContext.Provider>;
}

/** The team time zone the server gave; the default outside the provider (only in isolated tests). */
export function useTeamTimeZone(): string {
  return useContext(TeamTimeZoneContext);
}
