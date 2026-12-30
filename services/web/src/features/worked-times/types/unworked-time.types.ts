export interface UnworkedTimeReason {
  value: string;
  label: string;
}

export interface UnworkedTime {
  id: number;
  date: string;
  minutes: number;
  reason: string;
  personId: number;
  /** Optional note (AUS-12): null when the absence has none. */
  note?: string | null;
  createdAt: string;
}

export interface UnworkedTimeCreate {
  date: string;
  minutes: number;
  reason: string;
  personId?: number;
  /** Optional note, at most 500 characters (AUS-12). */
  note?: string;
}

/** Body of PATCH /unworked-times/{id} (AUS-11): reason, minutes and note; `null` clears the note. */
export interface UnworkedTimeUpdate {
  reason: string;
  minutes: number;
  note: string | null;
}

export interface UnworkedTimeReportEntry {
  id: number;
  minutes: number;
  reason: string;
}

export interface UnworkedTimeReportDay {
  date: string;
  totalMinutes: number;
  entries: UnworkedTimeReportEntry[];
}
