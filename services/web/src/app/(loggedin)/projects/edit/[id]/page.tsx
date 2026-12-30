import React from 'react';
import { ProjectForm } from '@/features/projects/components/ProjectForm';

/** «Editar» a project (PRY-11): the same form as «Nuevo proyecto», with its values. */
export default async function EditProject({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectForm mode="edit" projectId={Number(id)} />;
}
