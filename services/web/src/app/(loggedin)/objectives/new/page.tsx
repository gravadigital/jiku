import React from 'react';
import { NewTaskForm } from '@/features/objectives';
import { teamTimeZone } from '@/lib/team-time-zone';

export default function NewObjectivePage() {
  // TAR-06, TAR-37 (requirement 793): «Inicio» proposes the team's current day, read on the server.
  return <NewTaskForm timeZone={teamTimeZone()} />;
}
