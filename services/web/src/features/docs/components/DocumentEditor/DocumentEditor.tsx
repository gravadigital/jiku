'use client';

import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-toastify';
import { isMacPlatform } from '@/features/search/components/GlobalSearch/GlobalSearch';
import { useCurrentUser } from '@/hooks/use-current-user';
import { Button, ConfirmDialog, Icon, Input, ViewHeader } from '@/shared/components/ui';
import { useCanRestrictDocs } from '../../hooks/useCanRestrictDocs';
import { useDocAttachmentUploads } from '../../hooks/useDocAttachmentUploads';
import { useSaveDocument } from '../../hooks/useSaveDocument';
import { getDocument } from '../../services/docsApi';
import { attachmentMarkdown } from '../../utils/attachmentMarkdown';
import { codeOf } from '../../utils/docsErrors';
import {
  CURRENT_VERSION_FAILED_MESSAGE,
  PERMISSION_DENIED_MESSAGE,
  RESTRICT_DENIED_MESSAGE,
  SAVE_FAILED_MESSAGE,
  TITLE_REQUIRED_MESSAGE,
  saveValidationMessage,
  savedMessage,
} from '../../utils/docsErrors';
import { unwrap } from '../../utils/docsResult';
import {
  composeContent,
  parseContent,
  type EditableProperties,
  type ReadableContent,
} from '../../utils/frontmatterDocument';
import { lockedMessage } from '../../utils/lockState';
import { applyFormat, type MarkdownFormat } from '../../utils/markdownFormat';
import { DocsNotice } from '../DocsNotice';
import { DocumentAttachZone } from '../DocumentAttachZone';
import { DocumentContent } from '../DocumentContent';
import { RelationsField, type RelationNames } from '../RelationsField';
import { TopicsInput } from '../TopicsInput';
import { VisibilityField } from '../VisibilityField';
import styles from './DocumentEditor.module.scss';
import type { EditSession, LockBlocker } from '../../hooks/useEditSession';
import type { DocsDocumentDetail } from '../../types/docs.types';

const PREVIEW_DEBOUNCE_MS = 300;

interface Conflict {
  /** Versión de la que parte el próximo guardado (la actual del documento). */
  version: number;
  /** La versión ajena, para mostrarla al lado; `null` si no se pudo cargar. */
  current: DocsDocumentDetail | null;
}

interface DocumentEditorProps {
  readonly doc: DocsDocumentDetail;
  readonly session: EditSession;
  /** Hay un aviso de nivel superior (módulo caído) que tiene prioridad sobre los del editor. */
  readonly suppressNotices?: boolean;
  /** Se guardó o se descartó: vuelve a la lectura. */
  readonly onDone: () => void;
  /**
   * The header of the screen while editing (requirement 134): the title and the version line, with
   * «Cancelar» and «Guardar» on the right, as the design's `.vh` of «documento-editar».
   */
  readonly header?: { readonly title: string; readonly subtitle?: React.ReactNode };
  /** A notice of the page (the module is down) shown under the header, before the editor's own. */
  readonly pageNotice?: React.ReactNode;
}

const sameList = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const sameProps = (a: EditableProperties, b: EditableProperties) =>
  a.title === b.title &&
  a.visibility === b.visibility &&
  sameList(a.topics, b.topics) &&
  sameList(a.clients, b.clients) &&
  sameList(a.projects, b.projects) &&
  sameList(a.requirements, b.requirements) &&
  sameList(a.tasks, b.tasks);

/** The buttons of the toolbar (DOC-25), as `documento-editar.html` draws them. */
const TOOLBAR: ReadonlyArray<{ format: MarkdownFormat; label: string; glyph: string }> = [
  { format: 'bold', label: 'Negrita', glyph: 'B' },
  { format: 'italic', label: 'Itálica', glyph: 'I' },
  { format: 'heading', label: 'Título', glyph: 'H' },
  { format: 'list', label: 'Lista', glyph: '•' },
  { format: 'numbered', label: 'Lista numerada', glyph: '1.' },
  { format: 'code', label: 'Código', glyph: '<>' },
  { format: 'link', label: 'Enlace', glyph: '↗' },
];

const noSubscription = () => () => {};

/** The names of the related records, from the document's refs (the api resolves them). */
function namesOf(doc: DocsDocumentDetail): RelationNames {
  const byId = <T extends { id: number }>(refs: readonly T[] | undefined, name: (ref: T) => string | null) =>
    Object.fromEntries((refs ?? []).map((ref) => [ref.id, name(ref)]));
  return {
    clients: byId(doc.clientRefs, (r) => r.name),
    projects: byId(doc.projectRefs, (r) => r.name),
    requirements: byId(doc.requirementRefs, (r) => r.title),
    tasks: byId(doc.taskRefs, (r) => r.title),
  };
}

const LockIcon = () => <Icon name="lock" size={16} />;

export function DocumentEditor({
  doc,
  session,
  suppressNotices = false,
  onDone,
  header,
  pageNotice,
}: DocumentEditorProps) {
  const previewTitleId = useId();
  const conflictTitleId = useId();
  const queryClient = useQueryClient();
  const save = useSaveDocument(doc.id);
  const currentUser = useCurrentUser();

  // ADR-011: borrador y versión base son estado de interfaz. NO se derivan del query del
  // documento: ese query se refresca (foco, invalidaciones) y cambiaría la base en plena edición.
  // La edición es por campos (propiedades) más el cuerpo; si el frontmatter no se puede leer, se
  // edita el contenido completo (REQ-021).
  const [parsed] = useState(() => parseContent(doc.content ?? ''));
  const readable: ReadableContent | null = parsed.readable ? parsed : null;
  const [initialProps] = useState<EditableProperties>(() => ({
    title: readable?.values.title ?? doc.title ?? '',
    visibility: readable?.values.visibility ?? doc.visibility,
    topics: readable?.values.topics ?? [],
    clients: readable?.values.clients ?? [],
    projects: readable?.values.projects ?? [],
    requirements: readable?.values.requirements ?? [],
    tasks: readable?.values.tasks ?? [],
  }));
  const [names, setNames] = useState<RelationNames>(() => namesOf(doc));
  const uploads = useDocAttachmentUploads(doc.id);
  const attachInputId = useId();
  const isMac = useSyncExternalStore(noSubscription, isMacPlatform, () => false);
  const [fields, setFields] = useState<EditableProperties>(initialProps);
  const [titleError, setTitleError] = useState(false);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);
  const canRestrict = useCanRestrictDocs();
  const [initialContent] = useState(readable ? readable.body : (doc.content ?? ''));
  const [draft, setDraft] = useState(initialContent);
  const [baseVersion, setBaseVersion] = useState(doc.version);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [resolving, setResolving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [preview, setPreview] = useState(initialContent);

  const containerRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const pendingCursor = useRef<number | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);

  const textarea = useCallback(() => containerRef.current?.querySelector('textarea') ?? null, []);

  const dirty = draft !== initialContent || (readable !== null && !sameProps(fields, initialProps));

  const updateFields = (patch: Partial<EditableProperties>) => {
    setFields((prev) => ({ ...prev, ...patch }));
    setTitleError(false);
    setVisibilityError(null);
    if (validationError) setValidationError(null);
  };

  // Foco al editor al entrar, con el cursor al final (así un adjunto sin posición previa va al final).
  useEffect(() => {
    const el = textarea();
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [textarea]);

  // Vista previa con debounce (300 ms).
  useEffect(() => {
    const timer = setTimeout(() => setPreview(draft), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  // Dejar el cursor justo detrás del enlace insertado.
  useEffect(() => {
    const selection = pendingSelection.current;
    if (selection) {
      const el = textarea();
      if (el) {
        el.focus();
        el.setSelectionRange(selection.start, selection.end);
        selectionRef.current = selection;
      }
      pendingSelection.current = null;
    }
    if (pendingCursor.current === null) return;
    const el = textarea();
    if (el) {
      el.focus();
      el.setSelectionRange(pendingCursor.current, pendingCursor.current);
      selectionRef.current = { start: pendingCursor.current, end: pendingCursor.current };
    }
    pendingCursor.current = null;
  }, [draft, textarea]);

  // Salir de la página con cambios sin guardar pide confirmación al navegador.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const rememberSelection = () => {
    const el = textarea();
    if (el) selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
  };

  const handleDraft = (value: string) => {
    setDraft(value);
    if (validationError) setValidationError(null);
  };

  const insertAtCursor = (markdown: string) => {
    setDraft((prev) => {
      const known = selectionRef.current;
      const start = Math.min(known?.start ?? prev.length, prev.length);
      const end = Math.min(known?.end ?? prev.length, prev.length);
      pendingCursor.current = start + markdown.length;
      return prev.slice(0, start) + markdown + prev.slice(end);
    });
  };

  /** A button of the toolbar: the format on the selection, or at the cursor (DOC-25). */
  const format = (kind: MarkdownFormat) => {
    const el = textarea();
    const known = el
      ? { start: el.selectionStart, end: el.selectionEnd }
      : (selectionRef.current ?? { start: draft.length, end: draft.length });
    const edit = applyFormat(draft, known.start, known.end, kind);
    pendingSelection.current = { start: edit.selectionStart, end: edit.selectionEnd };
    handleDraft(edit.text);
  };

  /** Chosen with «Adjuntar» or dropped on the editor: each one goes in at the cursor (DOC-25). */
  const attach = (files: File[]) => {
    void uploads.upload(files, (attachment) => insertAtCursor(attachmentMarkdown(attachment)));
  };

  const handleConflict = async (currentVersion: number) => {
    setResolving(true);
    let current: DocsDocumentDetail | null = null;
    try {
      current = await queryClient.fetchQuery({
        queryKey: ['docs-document', doc.id],
        queryFn: async () => unwrap(await getDocument(doc.id)),
        staleTime: 0,
      });
    } catch {
      // No se pudo traer la versión ajena: el panel lo dice y el conflicto sigue siendo explícito.
    }
    setBaseVersion(current?.version ?? currentVersion);
    setConflict({ version: current?.version ?? currentVersion, current });
    setResolving(false);
  };

  const buildContent = (): string => {
    if (!readable) return draft;
    // Tras un conflicto se compone sobre el frontmatter de la versión ajena (solo con lo que la
    // persona tocó), para no revertir en silencio cambios ajenos de propiedades.
    const theirs = conflict?.current?.content;
    const parsedTheirs = theirs === undefined ? null : parseContent(theirs);
    const base = parsedTheirs?.readable ? parsedTheirs : readable;
    return composeContent(base, initialProps, { ...fields, title: fields.title.trim() }, draft);
  };

  const handleSave = () => {
    setValidationError(null);
    setVisibilityError(null);
    if (readable && fields.title.trim() === '') {
      setTitleError(true);
      return;
    }
    const messageText = message.trim();
    save.mutate(
      {
        baseVersion,
        content: buildContent(),
        ...(session.sessionId ? { sessionId: session.sessionId } : {}),
        ...(message.trim() ? { message } : {}),
      },
      {
        onSuccess: (result) => {
          void session.release();
          const text = savedMessage(result.version, result.warnings, messageText !== '');
          if (result.warnings?.includes('possible_secret_detected')) toast.warning(text);
          else toast.success(text);
          onDone();
        },
        onError: (error) => {
          const code = codeOf(error);
          const details = (error as { details?: Record<string, unknown> }).details;
          if (code === 'version_conflict') {
            // Nunca se reintenta solo: la persona decide guardar sobre la versión actual (CA-30).
            const n = Number(details?.currentVersion);
            void handleConflict(Number.isFinite(n) ? n : baseVersion);
            return;
          }
          if (code === 'document_locked') {
            session.markBlocked((details ?? null) as LockBlocker | null);
            return;
          }
          const validation = saveValidationMessage(error);
          if (validation) {
            setValidationError(validation);
            return;
          }
          if (
            code === 'permission_denied' &&
            readable &&
            fields.visibility !== initialProps.visibility &&
            (fields.visibility === 'restricted' || initialProps.visibility === 'restricted')
          ) {
            // Un `user` no puede poner ni quitar "Restringido": se queda editando para corregirlo.
            toast.error(RESTRICT_DENIED_MESSAGE);
            setVisibilityError(RESTRICT_DENIED_MESSAGE);
            return;
          }
          if (code === 'permission_denied') {
            toast.error(PERMISSION_DENIED_MESSAGE);
            setReadOnly(true);
            return;
          }
          toast.error(SAVE_FAILED_MESSAGE);
        },
      }
    );
  };

  // ⌘S or Ctrl+S saves as «Guardar» does, wherever the focus is in the page (DOC-25).
  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  });
  const canSave = !readOnly && !save.isPending && !resolving;
  useEffect(() => {
    if (!canSave) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSave]);

  const discard = async () => {
    setConfirmOpen(false);
    await session.release();
    onDone();
  };

  const handleCancel = () => {
    if (dirty) setConfirmOpen(true);
    else void discard();
  };

  // El nombre lo manda el servicio; "Otra persona" solo si no lo resuelve.
  const author = conflict?.current?.updatedByName?.trim() || 'Otra persona';

  const renderNotice = () => {
    if (suppressNotices) return null;
    if (conflict) {
      return (
        <DocsNotice intent="warning">
          {`${author} guardó la versión ${conflict.version} mientras editabas. Tu texto sigue acá: compará con la versión actual y guardá cuando estés listo.`}
        </DocsNotice>
      );
    }
    if (session.blockedBy) {
      return (
        <DocsNotice intent="info">
          {lockedMessage(session.blockedBy, currentUser?.zitadelId ?? null)}
        </DocsNotice>
      );
    }
    if (session.phase === 'lost') {
      return (
        <DocsNotice intent="warning">
          Se perdió la reserva de edición. Tu texto sigue acá; si nadie más lo tomó, vas a poder
          guardar igual.
        </DocsNotice>
      );
    }
    return null;
  };

  const saveLabel = conflict ? `Guardar sobre la versión ${conflict.version}` : 'Guardar';

  const lines = draft === '' ? 0 : draft.split('\n').length;

  const markdownArea = (
    <div
      ref={containerRef}
      className={styles.textarea}
      onSelect={rememberSelection}
      onKeyUp={rememberSelection}
      onClick={rememberSelection}
      onBlur={rememberSelection}
      onInput={rememberSelection}
    >
      <Input
        variant="textarea"
        label="Markdown"
        hideLabel
        value={draft}
        disabled={readOnly}
        error={validationError ?? undefined}
        onChange={handleDraft}
      />
    </div>
  );

  return (
    <div className={styles.editor}>
      <ViewHeader
        variant="detail"
        title={header?.title ?? doc.title ?? ''}
        subtitle={header?.subtitle}
        actions={
          <span className={styles.buttons}>
            <Button variant="ghost" onClick={handleCancel}>
              Cancelar
            </Button>
            {!readOnly && (
              <Button
                variant="primary"
                iconName="check"
                onClick={handleSave}
                loading={save.isPending || resolving}
                disabled={save.isPending || resolving}
              >
                {saveLabel}
                <kbd className={styles.kbd} aria-hidden="true">
                  {isMac ? '⌘S' : 'Ctrl S'}
                </kbd>
              </Button>
            )}
          </span>
        }
      />
      {pageNotice}
      {session.phase === 'editing' && !session.blockedBy && (
        <p className={styles.indicator}>
          <LockIcon />
          <b>Estás editando.</b>
          <span>Nadie más puede guardar este documento hasta que guardes o canceles.</span>
        </p>
      )}
      {renderNotice()}

      {readable ? (
        <section className={styles.propertiesCard} aria-label="Propiedades del documento">
          <div className={styles.properties}>
            <div className={styles.propTitle}>
              <Input
                label="Título"
                required
                value={fields.title}
                disabled={readOnly}
                error={titleError ? TITLE_REQUIRED_MESSAGE : undefined}
                onChange={(title) => updateFields({ title })}
              />
            </div>
            <div className={styles.propVisibility}>
              <VisibilityField
                value={fields.visibility}
                initialValue={initialProps.visibility}
                canRestrict={canRestrict}
                warnOnRestrict
                size="sm"
                error={visibilityError ?? undefined}
                onChange={(visibility) => updateFields({ visibility })}
              />
            </div>
            <div className={styles.propTopics}>
              <TopicsInput
                value={fields.topics}
                disabled={readOnly}
                onChange={(topics) => updateFields({ topics })}
              />
            </div>
            <div className={styles.propLinks}>
              <RelationsField
                disabled={readOnly}
                value={{
                  clients: fields.clients,
                  projects: fields.projects,
                  requirements: fields.requirements,
                  tasks: fields.tasks,
                }}
                names={names}
                onChange={(next, nextNames) => {
                  setNames(nextNames);
                  updateFields(next);
                }}
              />
            </div>
          </div>
        </section>
      ) : (
        <DocsNotice intent="warning">
          No pudimos leer las propiedades de este documento. Editá el texto completo, propiedades
          incluidas, y al guardar el módulo te va a decir si algo no es válido.
        </DocsNotice>
      )}

      <div className={styles.editRow}>
        <section className={styles.pane} aria-label="Editor markdown">
          <div className={`${styles.paneHead} ${styles.editHead}`}>
            <span className={styles.paneLabel} aria-hidden="true">
              Markdown
            </span>
            {!conflict && !readOnly && (
              <>
                <div className={styles.toolbar} role="toolbar" aria-label="Formato">
                  {TOOLBAR.map((tool) => (
                    <button
                      key={tool.format}
                      type="button"
                      className={styles.tool}
                      aria-label={tool.label}
                      title={tool.label}
                      // Keeps the selection of the markdown: the button never takes the focus.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => format(tool.format)}
                    >
                      <span aria-hidden="true">{tool.glyph}</span>
                    </button>
                  ))}
                </div>
                <label htmlFor={attachInputId} className={styles.attach}>
                  <Icon name="attach" size={14} />
                  Adjuntar
                </label>
              </>
            )}
          </div>
          {/* Los eventos de selección burbujean: se recuerda la última posición del cursor porque
              al soltar un archivo en la zona de adjuntos el textarea pierde el foco. */}
          {conflict ? (
            markdownArea
          ) : (
            <DocumentAttachZone
              inputId={attachInputId}
              onFiles={attach}
              uploading={uploads.uploading}
              problems={uploads.problems}
              trailing={
                <span className={styles.count}>
                  {`${lines} ${lines === 1 ? 'línea' : 'líneas'} · ${draft.length} caracteres`}
                </span>
              }
            >
              {markdownArea}
            </DocumentAttachZone>
          )}
        </section>

        {conflict ? (
          <section className={styles.pane} aria-labelledby={conflictTitleId}>
            <div className={styles.paneHead}>
              <h2 id={conflictTitleId} className={styles.paneLabel}>
                {`Versión ${conflict.version}, guardada por ${author}`}
              </h2>
            </div>
            <div className={styles.paneBody}>
              {conflict.current ? (
                <pre className={styles.plain}>{conflict.current.content ?? ''}</pre>
              ) : (
                <p className={styles.muted}>{CURRENT_VERSION_FAILED_MESSAGE}</p>
              )}
            </div>
          </section>
        ) : (
          <section className={styles.pane} aria-labelledby={previewTitleId}>
            <div className={styles.paneHead}>
              <h2 id={previewTitleId} className={styles.paneLabel}>
                Vista previa
              </h2>
              <span className={styles.paneCaption}>Se actualiza mientras escribís</span>
            </div>
            <div className={`${styles.paneBody} ${styles.previewBody}`}>
              <DocumentContent content={preview} />
            </div>
          </section>
        )}
      </div>

      <div className={styles.actionsRow}>
        <div className={styles.message}>
          <Input
            label="Mensaje de la versión (opcional)"
            placeholder="Ej.: cierre de sprint"
            value={message}
            onChange={setMessage}
          />
          <p className={styles.messageHelp}>
            Con mensaje, esta versión queda protegida: no se borra al compactar el historial.
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Descartar cambios"
        body="Vas a perder lo que escribiste desde la última vez que guardaste."
        confirmLabel="Descartar"
        cancelLabel="Seguir editando"
        onConfirm={() => void discard()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
