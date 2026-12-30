/**
 * The portal does not show who uploaded an attachment (DOC-30, DEC-61): clients do not see names
 * of the team. jiku-docs resolves `uploadedByName` on every attachment it returns (DEC-60); the
 * portal routes drop it from each one before answering. Everything else passes through untouched.
 */
function withoutUploaderName(attachment: unknown): unknown {
  if (!attachment || typeof attachment !== 'object') return attachment;
  const rest = { ...(attachment as Record<string, unknown>) };
  delete rest.uploadedByName;
  return rest;
}

/** A document of the portal, without the uploader name of any of its attachments. */
export function portalDocument<T>(document: T): T {
  if (!document || typeof document !== 'object') return document;
  const attachments = (document as { attachments?: unknown }).attachments;
  if (!Array.isArray(attachments)) return document;
  return { ...document, attachments: attachments.map(withoutUploaderName) };
}

/** A page of portal documents (`documents.list`), each one through `portalDocument`. */
export function portalDocumentPage<T>(page: T): T {
  const items = (page as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return page;
  return { ...page, items: items.map(portalDocument) };
}
