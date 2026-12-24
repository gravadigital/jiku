'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { notFound, useSearchParams } from 'next/navigation';
import { toast } from 'react-toastify';
import { useCurrentUser } from '@/hooks/use-current-user';
import { PageCrumbs } from '@/shared/components/layout';
import { Button, IconButton, Loader, ViewHeader } from '@/shared/components/ui';
import { useDocument } from '../../hooks/useDocument';
import { useEditSession } from '../../hooks/useEditSession';
import { useModule } from '../../hooks/useModules';
import { formatDateTime } from '../../utils/dates';
import {
  codeOf,
  PERMISSION_DENIED_MESSAGE,
  START_EDIT_FAILED_MESSAGE,
} from '../../utils/docsErrors';
import { metaVersionParts, titleOf, visibilityLabel } from '../../utils/documentLabels';
import { editorLabel } from '../../utils/editorLabel';
import { isLockActive, lockedMessage } from '../../utils/lockState';
import { parseVersionParam, prunedDetailsOf } from '../../utils/versionErrors';
import { DocsNotice } from '../DocsNotice';
import { DocumentAttachments } from '../DocumentAttachments';
import { DocumentContent, useDocumentHeadings } from '../DocumentContent';
import { DocumentEditor } from '../DocumentEditor';
import { DocumentLinkedTo } from '../DocumentLinkedTo';
import { DocumentProperties } from '../DocumentProperties';
import { DocumentToc } from '../DocumentToc';
import { ShareDocumentDialog } from '../ShareDocumentDialog';
import { TopicPills } from '../TopicPills';
import { VersionHistoryPanel } from '../VersionHistoryPanel';
import { ClientProjectLine } from './ClientProjectLine';
import styles from './DocumentView.module.scss';

interface DocumentViewProps {
  readonly id: string;
}

const UNAVAILABLE_MESSAGE =
  'La documentación no está disponible en este momento. Probá de nuevo en unos minutos.';
const NOT_FOUND_MESSAGE = 'Este documento no existe o no tenés permiso para verlo.';

const UNAVAILABLE_CODES = [
  'module_unavailable',
  'upstream_unavailable',
  'content_unavailable',
  'gateway_timeout',
  'query_timeout',
];

interface ErrorLike {
  code?: string;
  status?: number;
}

const LOCK_POLL_MS = 60_000;
const MAX_TIMER_MS = 2_147_483_647;
const LARGE_MESSAGE =
  'Este documento es demasiado grande para editarlo desde acá. Podés leerlo y editarlo con jiku-go.';

const SHARE_NOTE = 'Los documentos restringidos no se pueden compartir por link.';
const HISTORY_LABEL = 'Historial de versiones';

// The crumbs of the topbar (requirement 134): Conectores / Documentación / the document, and
// «Editar» while editing. Without a document (loading does not show them) they are the only way
// out.
const CONECTORES = { label: 'Conectores' };
const DOCS_CRUMB = { label: 'Documentación', href: '/docs' };

const RouteNav = () => <PageCrumbs crumbs={[CONECTORES, DOCS_CRUMB, { label: 'Documento' }]} />;

const ReadingRouteNav = ({ title }: { readonly title: string }) => (
  <PageCrumbs crumbs={[CONECTORES, DOCS_CRUMB, { label: title }]} />
);

/** «Versión 6 · actualizado 24/10/2026 14:30 por Ana», the date in mono as `documento.html`. */
const VersionMeta = ({
  doc,
  currentUserSub,
}: {
  readonly doc: Parameters<typeof metaVersionParts>[0];
  readonly currentUserSub: string | null;
}) => {
  const { lead, date, tail } = metaVersionParts(doc, currentUserSub);
  return (
    <span className={styles.meta}>
      {lead}
      <span className={styles.metaDate}>{date}</span>
      {tail}
    </span>
  );
};

const EditingRouteNav = ({ id, title }: { readonly id: string; readonly title: string }) => (
  <PageCrumbs
    crumbs={[CONECTORES, DOCS_CRUMB, { label: title, href: `/docs/${id}` }, { label: 'Editar' }]}
  />
);

export function DocumentView({ id }: DocumentViewProps) {
  const searchParams = useSearchParams();
  const { status, isKnown, sharing } = useModule('docs');
  // Con un bloqueo vigente se revisa cada 60 s si venció (CA-S12); el flag es estado porque
  // se deriva del propio documento que esta consulta trae.
  const [polling, setPolling] = useState(false);
  const currentUser = useCurrentUser();
  const {
    data: doc,
    isError,
    error,
  } = useDocument({
    id,
    enabled: status !== 'not_installed',
    refetchInterval: polling ? LOCK_POLL_MS : false,
  });
  // La versión que se lee va en la URL. Siempre se pide además el vigente: de él salen la
  // cabecera, los permisos y la base de la restauración.
  const requested = parseVersionParam(searchParams.get('version'));
  const wantVersioned =
    requested !== null &&
    doc !== undefined &&
    requested !== doc.version &&
    status !== 'not_installed';
  const versioned = useDocument({
    id,
    version: requested ?? undefined,
    enabled: wantVersioned,
  });
  const versionedDoc = wantVersioned ? versioned.data : undefined;
  const versionedError = wantVersioned && versioned.isError ? versioned.error : null;
  const prunedDetails = prunedDetailsOf(versionedError);
  const shown = versionedDoc ?? doc;
  const headings = useDocumentHeadings(prunedDetails ? '' : (shown?.content ?? ''));
  const session = useEditSession({ documentId: id });
  const [now, setNow] = useState(() => new Date());
  const editWrapRef = useRef<HTMLSpanElement>(null);
  const [focusEdit, setFocusEdit] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const shareNoteId = useId();
  const editParamHandled = useRef(false);

  const lockedByOther = isLockActive(doc?.lock, now, session.sessionId);
  const blockedBy =
    session.blockedBy && new Date(session.blockedBy.expiresAt) > now ? session.blockedBy : null;
  const blocked = lockedByOther || Boolean(blockedBy);
  const editing = session.phase === 'editing' || session.phase === 'lost';
  // La interfaz es una ayuda: la autoridad es jiku-docs (`permission_denied`, `sharing_blocked`).
  const canEdit = Boolean(doc) && !doc?.contentUrl && !wantVersioned;
  // El botón se renderiza con la función de compartir configurada; se deshabilita en `restricted`.
  const canShare = sharing;
  const restricted = doc?.visibility === 'restricted';

  useEffect(() => {
    setPolling(lockedByOther);
  }, [lockedByOther]);

  // Cuando el bloqueo vence se vuelve a renderizar solo, sin recargar.
  const lockExpiry = doc?.lock?.expiresAt;
  const blockerExpiry = session.blockedBy?.expiresAt;
  useEffect(() => {
    const targets = [lockExpiry, blockerExpiry]
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value).getTime())
      .filter((time) => time > Date.now());
    if (targets.length === 0) return undefined;
    const delay = Math.min(Math.max(...targets) - Date.now() + 100, MAX_TIMER_MS);
    const timer = setTimeout(() => setNow(new Date()), delay);
    return () => clearTimeout(timer);
  }, [lockExpiry, blockerExpiry]);

  const startEditing = useCallback(async () => {
    const outcome = await session.start();
    if (outcome === 'ok' || outcome === 'locked') return;
    toast.error(
      codeOf(outcome) === 'permission_denied'
        ? PERMISSION_DENIED_MESSAGE
        : START_EDIT_FAILED_MESSAGE
    );
  }, [session]);

  // P-10: tras crear un documento se entra directo en edición (`?editar=1`). La reserva se toma
  // primero y el parámetro se limpia después, con `history.replaceState` (sin navegación de Next,
  // que re-renderiza el segmento en pleno `lock`).
  const editParam = searchParams.get('editar') === '1';
  useEffect(() => {
    if (!editParam || !doc || editParamHandled.current) return;
    editParamHandled.current = true;
    const clean = () => window.history.replaceState(null, '', `/docs/${id}`);
    if (canEdit && !lockedByOther) void startEditing().finally(clean);
    else clean();
  }, [editParam, doc, canEdit, lockedByOther, id, startEditing]);

  // Al volver a la lectura (guardar o cancelar) el foco va a "Editar".
  useEffect(() => {
    if (!focusEdit || editing) return;
    editWrapRef.current?.querySelector('button')?.focus();
    setFocusEdit(false);
  }, [focusEdit, editing]);

  // El módulo se dio de baja con la página abierta (CA-S11): la ruta deja de existir.
  if (isKnown && status === 'not_installed') {
    notFound();
  }

  const err = (isError ? error : null) as ErrorLike | null;
  const moduleDown =
    status === 'unavailable' || Boolean(err?.code && UNAVAILABLE_CODES.includes(err.code));
  const isNotFoundError = err?.code === 'document_not_found' || err?.status === 404;

  if (!doc) {
    let body: React.ReactNode;
    let loading = false;
    if (moduleDown) {
      body = <DocsNotice intent="warning">{UNAVAILABLE_MESSAGE}</DocsNotice>;
    } else if (err && isNotFoundError) {
      body = <DocsNotice intent="error">{NOT_FOUND_MESSAGE}</DocsNotice>;
    } else if (err) {
      // Otro fallo: nunca se muestra como "no existe" ni como vacío.
      body = <DocsNotice intent="warning">{UNAVAILABLE_MESSAGE}</DocsNotice>;
    } else {
      body = <Loader variant="block" label="Cargando documento…" />;
      loading = true;
    }

    return (
      <div className={styles.page}>
        {!loading && <RouteNav />}
        {body}
      </div>
    );
  }

  const isPruned = prunedDetails !== null;
  const versionedFailed = versionedError !== null && !isPruned;
  const versionedLoading = wantVersioned && !versionedDoc && !versionedError;
  const title = titleOf(doc);
  const shownDoc = shown ?? doc;

  // Un solo aviso a la vez. Prioridad (los de conflicto y reserva perdida viven en el editor):
  // no disponible > compactada > versión anterior > bloqueado > documento grande.
  const renderNotice = () => {
    if (moduleDown || versionedFailed) {
      return <DocsNotice intent="warning">{UNAVAILABLE_MESSAGE}</DocsNotice>;
    }
    if (editing) return null;
    if (prunedDetails) {
      const { requestedVersion, previousAvailable, nextAvailable } = prunedDetails;
      const nearest = [previousAvailable, nextAvailable].filter(
        (value): value is number => typeof value === 'number'
      );
      return (
        <DocsNotice intent="warning">
          {`La versión ${requestedVersion} ya no se conserva: se compactó al limpiar el historial.`}
          {nearest.length > 0 && (
            <>
              {' Versiones más cercanas: '}
              {nearest.map((version, index) => (
                <React.Fragment key={version}>
                  {index > 0 && ' · '}
                  <Link href={`/docs/${id}?version=${version}`} className={styles.noticeLinks}>
                    {`Versión ${version}`}
                  </Link>
                </React.Fragment>
              ))}
            </>
          )}
        </DocsNotice>
      );
    }
    if (versionedDoc) {
      const who = editorLabel({
        name: versionedDoc.updatedByName,
        sub: versionedDoc.updatedBy,
        currentUserSub: currentUser?.zitadelId ?? null,
      });
      return (
        <DocsNotice intent="info" role="status">
          {`Estás viendo la versión ${versionedDoc.version}, guardada el ${formatDateTime(versionedDoc.updatedAt)}${who === '—' ? '' : ` por ${who}`}. `}
          <Link href={`/docs/${id}`} className={styles.noticeLinks}>
            Ver la versión actual
          </Link>
        </DocsNotice>
      );
    }
    if (blockedBy) {
      return (
        <DocsNotice intent="info">
          {lockedMessage(blockedBy, currentUser?.zitadelId ?? null)}
        </DocsNotice>
      );
    }
    if (lockedByOther && doc.lock) {
      return (
        <DocsNotice intent="info" role="none">
          {lockedMessage(doc.lock, currentUser?.zitadelId ?? null)}
        </DocsNotice>
      );
    }
    if (doc.contentUrl) return <DocsNotice intent="info">{LARGE_MESSAGE}</DocsNotice>;
    return null;
  };

  return (
    <div className={styles.page}>
      {editing ? <EditingRouteNav id={id} title={title} /> : <ReadingRouteNav title={title} />}
      {!editing && (
        <>
          {/* The reading header of the design keeps its actions at the top (`.vh` flex-start). */}
          <div className={styles.readingHeader}>
            <ViewHeader
              variant="detail"
              title={title}
              badges={[
                {
                  variant: 'state',
                  family: doc.visibility === 'public' ? 'in-progress' : 'neutral',
                  label: visibilityLabel(doc.visibility),
                },
              ]}
              subtitle={
                <span className={styles.identity}>
                  <ClientProjectLine
                    clientRefs={doc.clientRefs ?? []}
                    projectRefs={doc.projectRefs ?? []}
                  />
                  {!editing && doc.topics && doc.topics.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <TopicPills
                        topics={doc.topics}
                        max={Infinity}
                        hrefOf={(topic) => `/docs?tema=${encodeURIComponent(topic)}`}
                      />
                    </>
                  )}
                  <span className={styles.break} aria-hidden="true" />
                  <VersionMeta doc={shownDoc} currentUserSub={currentUser?.zitadelId ?? null} />
                </span>
              }
              actions={
                <span className={styles.actionsColumn}>
                  <span className={styles.actions}>
                    {!editing && (
                      <IconButton
                        icon="history"
                        size="lg"
                        label={HISTORY_LABEL}
                        disabled={moduleDown}
                        onClick={() => setHistoryOpen(true)}
                      />
                    )}
                    {canShare && !editing && (
                      <Button
                        variant="tertiary"
                        iconName="link"
                        disabled={moduleDown || restricted}
                        ariaDescribedBy={restricted ? shareNoteId : undefined}
                        onClick={() => setShareOpen(true)}
                      >
                        Compartir
                      </Button>
                    )}
                    {canEdit && !editing && (
                      <span ref={editWrapRef}>
                        <Button
                          variant="primary"
                          iconName="edit"
                          disabled={moduleDown || blocked || session.phase === 'acquiring'}
                          loading={session.phase === 'acquiring'}
                          onClick={() => void startEditing()}
                        >
                          Editar
                        </Button>
                      </span>
                    )}
                  </span>
                  {canShare && !editing && restricted && (
                    <span id={shareNoteId} className={styles.shareNote}>
                      {SHARE_NOTE}
                    </span>
                  )}
                </span>
              }
            />
          </div>

          {renderNotice()}
        </>
      )}

      {canShare && (
        <ShareDocumentDialog open={shareOpen} doc={doc} onClose={() => setShareOpen(false)} />
      )}
      {!editing && (
        <VersionHistoryPanel
          open={historyOpen}
          doc={doc}
          viewingVersion={wantVersioned ? requested : null}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {editing ? (
        <DocumentEditor
          doc={doc}
          session={session}
          suppressNotices={moduleDown}
          onDone={() => setFocusEdit(true)}
          header={{
            title,
            subtitle: (
              <VersionMeta doc={shownDoc} currentUserSub={currentUser?.zitadelId ?? null} />
            ),
          }}
          pageNotice={renderNotice()}
        />
      ) : (
        <div className={styles.reading}>
          {!isPruned && (
            <div className={styles.main}>
              {versionedLoading ? (
                <Loader variant="block" label="Cargando documento…" />
              ) : (
                <article className={styles.article}>
                  <DocumentContent content={shownDoc.content ?? ''} />
                </article>
              )}
            </div>
          )}
          <aside className={styles.side} aria-label="Información del documento">
            {!isPruned && <DocumentToc headings={headings} />}
            <DocumentLinkedTo
              clientRefs={doc.clientRefs ?? []}
              projectRefs={doc.projectRefs ?? []}
              requirementRefs={doc.requirementRefs ?? []}
              taskRefs={doc.taskRefs ?? []}
            />
            <DocumentProperties visibility={doc.visibility} version={shownDoc.version} />
            <DocumentAttachments
              attachments={doc.attachments ?? []}
              documentId={wantVersioned ? undefined : doc.id}
              content={shownDoc.content ?? ''}
              currentUserSub={currentUser?.zitadelId ?? null}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
