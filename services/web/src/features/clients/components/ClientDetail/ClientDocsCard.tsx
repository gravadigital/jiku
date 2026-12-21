'use client';

import React, { useState } from 'react';
import { NewDocumentDialog, useDocsCard, useModule } from '@/features/docs';
import { DocsNotice } from '@/features/docs/components/DocsNotice';
import { DocumentRowCompact } from '@/features/docs/components/DocumentRowCompact';
import { CARD_LIMIT, countLabel } from '@/features/docs/utils/docsCard';
import { DOCS_UNAVAILABLE_MESSAGE } from '@/features/docs/utils/docsErrors';
import { serializeDocsSearch } from '@/features/docs/utils/docsSearchParams';
import { ButtonLink, IconButton, Loader } from '@/shared/components/ui';
import styles from './ClientDetail.module.scss';

/** «Documentación» filtered by this client (CLI-14: «Ver todos»). */
export function clientDocsHref(clientId: number): string {
  return `/docs?${serializeDocsSearch({
    tokens: [{ kind: 'cliente', id: clientId }],
    publico: false,
    orden: 'recientes',
    pagina: 1,
    origen: null,
  })}`;
}

interface ClientDocsCardProps {
  readonly clientId: number;
  readonly clientName: string;
}

/**
 * The documents of an actor (CLI-14), only when the docs module is installed: the latest ones,
 * «Ver todos» to «Documentación» filtered by the client, and a new document for it.
 */
export function ClientDocsCard({ clientId, clientName }: ClientDocsCardProps) {
  const { status } = useModule('docs');
  const available = status === 'available';
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError } = useDocsCard({
    filters: { clientId: [clientId], count: true, sort: '-updatedAt', limit: CARD_LIMIT },
    enabled: available,
  });

  if (status === 'not_installed') return null;

  const failed = !available || isError;
  const items = data?.items ?? [];

  return (
    <section className={styles.docsCard} aria-labelledby="client-docs-title">
      <div className={styles.docsHead}>
        <h2 id="client-docs-title" className={styles.cardTitle}>
          Documentación
          {!failed && data && <span className={styles.count}>{countLabel(data.page)}</span>}
        </h2>
        <div className={styles.docsActions}>
          <IconButton
            icon="plus"
            tone="bare"
            size="md"
            label={`Nuevo documento para ${clientName}`}
            disabled={failed}
            onClick={() => setOpen(true)}
          />
          <ButtonLink href={clientDocsHref(clientId)} variant="ghost" size="sm" iconName="arrowRight" iconTrailing>
            Ver todos
          </ButtonLink>
        </div>
      </div>
      <div className={styles.docsBody}>
        {failed ? (
          <DocsNotice intent="warning">{DOCS_UNAVAILABLE_MESSAGE}</DocsNotice>
        ) : isLoading ? (
          <Loader variant="inline" />
        ) : items.length === 0 ? (
          <p className={styles.empty}>No hay documentos de este actor.</p>
        ) : (
          <ul className={styles.docsList} aria-label="Documentos del actor">
            {items.map((doc) => (
              <DocumentRowCompact key={doc.id} doc={doc} />
            ))}
          </ul>
        )}
      </div>
      {available && (
        <NewDocumentDialog open={open} initial={{ clientId }} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}
