import Link from 'next/link';
import { Badge, Icon, IconButton } from '@/shared/components/ui';
import { CLIENT_STATUS_LABEL, getClientStatus } from '../../utils/clientList';
import styles from './ClientRow.module.scss';
import type { Client } from '../../types/client.types';

interface ClientRowProps {
  readonly client: Client;
  readonly onEdit: (client: Client) => void;
}

/**
 * One actor of «Actores» (CLI-01): a 64px card with its state, its name and the arrow to its detail
 * (the whole row is the link), and the pencil that opens «Editar actor» (CLI-07).
 */
export function ClientRow({ client, onEdit }: ClientRowProps) {
  const status = getClientStatus(client);
  return (
    <div className={styles.row}>
      <Link href={`/clients/${client.id}`} className={styles.link}>
        <Badge
          variant="state"
          family={status === 'activo' ? 'resolved' : 'neutral'}
          label={CLIENT_STATUS_LABEL[status]}
        />
        <h2 className={styles.name}>{client.name}</h2>
        <span className={styles.chevron} aria-hidden="true">
          <Icon name="chevronRight" size={16} />
        </span>
      </Link>
      <IconButton icon="edit" label={`Editar ${client.name}`} onClick={() => onEdit(client)} />
    </div>
  );
}
