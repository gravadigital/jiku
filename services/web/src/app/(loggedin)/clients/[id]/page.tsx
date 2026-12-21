import React from 'react';
import { notFound } from 'next/navigation';
import { ClientDetail } from '@/features/clients';
import { getClientById } from '@/features/clients/services/clientsApi';
import { teamTimeZone } from '@/lib/team-time-zone';
import type { Client } from '@/features/clients/types/client.types';

export const dynamic = 'force-dynamic';

const MAX_ID = 2147483647;
const NOT_FOUND_CODES = new Set(['client_not_found', 'not_found']);

/**
 * The detail of an actor (CLI-14). An actor that does not exist, or an address that is not an
 * actor's id, shows the page of an address that does not exist (CLI-E16, ACC-21).
 */
export default async function ClientDetailPage({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Not an id the database can hold (int4): no actor has it.
  if (!/^\d+$/.test(id) || Number(id) > MAX_ID) notFound();

  let client: Client;
  try {
    client = await getClientById(Number(id));
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code && NOT_FOUND_CODES.has(code)) notFound();
    throw error;
  }
  if (!client) notFound();

  return <ClientDetail client={client} timeZone={teamTimeZone()} />;
}
