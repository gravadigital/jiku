export { FileUploader } from './components/FileUploader';
export { AttachmentsList } from './components/AttachmentsList';
export type {
  Attachment,
  EntityType,
  UploadTicket,
  UploadTicketRequest,
} from './types/attachment.types';
export { requestUploadTicket } from './services/attachmentsApi';
export { AttachmentsPanel, AttachmentsDropArea } from './components/AttachmentsPanel';
export { useAttachToEntity } from './hooks/useAttachToEntity';
export type { AttachToEntity } from './hooks/useAttachToEntity';
export { entityFileIds, hasNewFiles } from './utils/entityFileIds';
