import React from 'react';
import { notFound } from 'next/navigation';
import { ProjectDetail } from '@/features/projects/components/ProjectDetail';
import { teamTimeZone } from '@/lib/team-time-zone';

/** The detail of a project (PRY-13). */
export default async function ProjectDetailPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Not a project id: an address that does not exist (ACC-21).
  if (!/^\d+$/.test(id) || Number(id) > 2147483647) notFound();
  return <ProjectDetail projectId={Number(id)} timeZone={teamTimeZone()} />;
}
