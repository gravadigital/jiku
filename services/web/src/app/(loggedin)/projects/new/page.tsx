import React from 'react';
import { ProjectForm } from '@/features/projects/components/ProjectForm';

/**
 * «Nuevo proyecto» (PRY-06). `?clientId={id}` arrives from the detail of an actor (CLI-14) and
 * chooses that client.
 */
export default async function NewProject({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { clientId } = await searchParams;
  const initialClientId = clientId && /^\d+$/.test(clientId) ? Number(clientId) : null;
  return <ProjectForm mode="create" initialClientId={initialClientId} />;
}
