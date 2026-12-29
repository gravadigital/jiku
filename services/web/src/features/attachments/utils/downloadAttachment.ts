import { toast } from 'react-toastify';
import { getDownloadUrl } from '../services/attachmentsClientApi';
import type { Attachment } from '../types/attachment.types';

/**
 * Downloads a linked file through the web's own route (which follows the api's 302 to the signed
 * link) and saves it with its name. Errors are told with a toast.
 */
export async function downloadAttachment(attachment: Pick<Attachment, 'id' | 'fileName'>): Promise<void> {
  try {
    const response = await fetch(getDownloadUrl(attachment.id));
    if (response.status === 403) {
      toast.error('No tenés permisos para descargar este archivo');
      return;
    }
    if (!response.ok) {
      toast.error('Error al descargar el archivo');
      return;
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = attachment.fileName;
    link.click();
    URL.revokeObjectURL(objectUrl);
  } catch {
    toast.error('Error al descargar el archivo');
  }
}
