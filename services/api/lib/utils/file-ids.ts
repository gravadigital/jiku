import joi from 'joi';

/**
 * The input bound of a `fileIds` array: an engineering default (#134), not a product rule. It only
 * keeps an absurd payload from costing a bus round-trip. It is generous because an edit sends the
 * COMPLETE set of files that must stay linked, which may hold many files already linked.
 *
 * The product rule — at most «máximo de archivos por operación» files NEW to the entity or comment
 * (ARC-08, REQ-E10) — is core's: only core, inside its transaction, knows which files are already
 * linked. Same value as core's `FILE_IDS_INPUT_MAX`.
 */
export const FILE_IDS_INPUT_MAX = 200;

/**
 * Ids of `files` already uploaded, never of `attachments`: core creates the link when it saves the
 * entity. Optional; required routes add `.required()` / `.min(1)` on top.
 */
export const fileIdsSchema = joi
  .array()
  .items(joi.number().integer().min(1))
  .max(FILE_IDS_INPUT_MAX);
