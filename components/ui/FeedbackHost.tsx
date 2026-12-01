'use client';

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/react/alert-dialog';
import { Toast, ToastClose, ToastDescription, ToastRegion, ToastTitle } from '@ui-sdk/react/toast';
import { AlertTriangle, CheckCircle2, Info, Loader2, OctagonX, ShieldQuestion } from 'lucide-react';
import { askConfirm, type ConfirmRequest } from '@/lib/ui/feedback';

export function FeedbackHost() {
  return (
    <>
      <ToastRegion side="bottom" align="end">
        {() => (
          <Toast>
            <CheckCircle2 data-show="success" aria-hidden="true" />
            <Info data-show="info" aria-hidden="true" />
            <AlertTriangle data-show="warning" aria-hidden="true" />
            <OctagonX data-show="error" aria-hidden="true" />
            <Loader2 data-show="loading" aria-hidden="true" />
            <ToastTitle />
            <ToastDescription />
            <ToastClose aria-label="Dismiss notification" />
          </Toast>
        )}
      </ToastRegion>

      <AlertDialog controller={askConfirm.controller}>
        <AlertDialogBackdrop data-tone="app" />
        <AlertDialogContent<ConfirmRequest> data-tone="app">
          {(state) => {
            const request = state.payload;
            const danger = request?.tone !== 'default';
            return (
              <>
                <div data-slot="confirm-body">
                  <span data-slot="confirm-icon" data-danger={danger || undefined} aria-hidden="true">
                    {danger ? <AlertTriangle /> : <ShieldQuestion />}
                  </span>
                  <div>
                    <AlertDialogTitle>{request?.title}</AlertDialogTitle>
                    {request?.description && <AlertDialogDescription>{request.description}</AlertDialogDescription>}
                  </div>
                </div>
                <div data-slot="confirm-actions">
                  <AlertDialogClose>{request?.cancelLabel || 'Cancel'}</AlertDialogClose>
                  <AlertDialogClose value="confirm" data-variant="solid" data-danger={danger || undefined}>
                    {request?.confirmLabel || 'Confirm'}
                  </AlertDialogClose>
                </div>
              </>
            );
          }}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
