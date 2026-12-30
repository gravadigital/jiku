import { redirect } from 'next/navigation';

/** «Nuevo actor» is a dialog over «Actores» (CLI-06): the old address opens it there. */
export default function NewClient() {
  redirect('/clients?new=1');
}
