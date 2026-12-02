import React from 'react';
import { CreateRequirementForm } from '@/features/requirements';
import { teamTimeZone } from '@/lib/team-time-zone';

export default function NewRequirementPage() {
  // REQ-41 (requirement 708): the team time zone, read on the server.
  return <CreateRequirementForm timeZone={teamTimeZone()} />;
}
