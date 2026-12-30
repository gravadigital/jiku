import { redirect } from 'next/navigation';

/** «Editar actor» is a dialog over «Actores» (CLI-07): the old address opens it there. */
export default async function EditClient({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/clients?edit=${encodeURIComponent(id)}`);
}
