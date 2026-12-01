'use client';

import React from 'react';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@ui-sdk/react/alert-dialog';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useOpener } from '@/components/ui/useOpener';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Runs when the user confirms. Throw an Error to keep the dialog open and show its message. */
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

/** Confirmation for destructive actions, built on ui-sdk's alert dialog (focus trap, Escape, pending state). */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const finalFocus = useOpener(isOpen);
  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      pendingAnnouncement={`${confirmLabel} in progress`}
    >
      <AlertDialogBackdrop data-tone="app" />
      <AlertDialogContent data-tone="app" finalFocus={finalFocus}>
        <div data-slot="confirm-body">
          <span data-slot="confirm-icon" data-danger aria-hidden="true">
            <AlertTriangle />
          </span>
          <div className="min-w-0">
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription render={(props) => <div {...props} className="break-words" />}>
              {description}
            </AlertDialogDescription>
          </div>
        </div>
        <AlertDialogClose
          value="confirm"
          action={async () => {
            await onConfirm();
          }}
          render={(props, state) => (
            <>
              {state.error ? (
                <p role="alert" className="mx-6 mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                  {state.error instanceof Error && state.error.message
                    ? state.error.message
                    : 'Something went wrong. Please try again.'}
                </p>
              ) : null}
              <div data-slot="confirm-actions">
                <AlertDialogClose>{cancelLabel}</AlertDialogClose>
                <button {...props} data-danger="">
                  {state.pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {state.error ? 'Try again' : confirmLabel}
                </button>
              </div>
            </>
          )}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}
