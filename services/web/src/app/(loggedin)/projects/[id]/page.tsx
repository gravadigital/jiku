import React from 'react';
import { ProjectDetail } from '@/features/projects/components/ProjectDetail';
import { teamTimeZone } from '@/lib/team-time-zone';

/** The detail of a project (PRY-13). */
export default async function ProjectDetailPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectDetail projectId={Number(id)} timeZone={teamTimeZone()} />;
}
