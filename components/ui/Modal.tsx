'use client';

import React, { useRef } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { X } from 'lucide-react';
import { useOpener } from '@/components/ui/useOpener';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | '6xl';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Small square icon left of the title. */
  icon?: React.ReactNode;
  size?: ModalSize;
  /** False while something is saving, so Escape and outside presses don't close it. */
  dismissible?: boolean;
  /** Where focus goes on open. "content" starts reading at the top of a long modal. */
  initialFocus?: 'content';
  /** Extra content in the header row, before the close button. */
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * The app's modal, on ui-sdk's Dialog: traps focus, closes on Escape and outside press,
 * returns focus to what opened it, and keeps the page behind it inert.
 * Put the content in <ModalBody> and buttons in <ModalFooter>. A form wraps both:
 * <form className="modal-form">…</form>.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  icon,
  size = 'md',
  dismissible = true,
  initialFocus,
  headerExtra,
  children,
}: ModalProps) {
  const finalFocus = useOpener(open);
  const contentRef = useRef<HTMLDivElement>(null);
  // Start in the first field of the body, like a form expects; otherwise ui-sdk's default.
  const firstField = () =>
    contentRef.current?.querySelector<HTMLElement>(
      '[data-slot="modal-body"] :is(input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]))'
    ) ?? null;

  return (
    <Dialog
      open={open}
      dismissible={dismissible}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop data-tone="app" />
      <DialogContent
        ref={contentRef}
        data-tone="app"
        data-size={size}
        initialFocus={initialFocus ?? (() => firstField() ?? contentRef.current)}
        finalFocus={finalFocus}
      >
        <div data-slot="modal-header">
          {icon && (
            <span data-slot="modal-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </div>
          {headerExtra}
          <DialogClose aria-label="Close" data-slot-variant="modal-close">
            <X aria-hidden="true" />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ModalBody({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div data-slot="modal-body" className={className}>
      {children}
    </div>
  );
}

export function ModalFooter({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div data-slot="modal-footer" className={className}>
      {children}
    </div>
  );
}
