'use client';

import { createConfirm } from '@ui-sdk/react/alert-dialog';
import { toast } from '@ui-sdk/react/toast';

export interface ConfirmRequest {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" paints the confirm button red, for deletes and other changes that can't be undone. */
  tone?: 'danger' | 'default';
}

/** Resolves true when the person confirms. Needs <FeedbackHost /> on the page. */
export const askConfirm = createConfirm<ConfirmRequest>();

export { toast };
