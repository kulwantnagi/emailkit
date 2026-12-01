// @vitest-environment jsdom
import '../../test/dom-setup';
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { ConfirmDialog } from './ConfirmDialog';
import { FeedbackHost } from './FeedbackHost';
import { Modal, ModalBody, ModalFooter } from './Modal';
import { askConfirm, toast } from '@/lib/ui/feedback';
import { TagModal } from '../tags/TagModal';

describe('ConfirmDialog', () => {
  function Harness(props: { onConfirm: () => Promise<void> | void; onClose?: () => void }) {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Delete row
        </button>
        <ConfirmDialog
          isOpen={open}
          title="Delete subscriber?"
          description="This cannot be undone."
          confirmLabel="Delete subscriber"
          onConfirm={props.onConfirm}
          onClose={() => {
            props.onClose?.();
            setOpen(false);
          }}
        />
      </>
    );
  }

  it('Cancel closes without confirming and returns focus to the opener', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole('button', { name: 'Delete row' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Delete subscriber?' });
    expect(dialog).toHaveProperty('textContent', expect.stringContaining('This cannot be undone.'));
    expect(screen.getByRole('button', { name: 'Delete subscriber' }).hasAttribute('aria-disabled')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete row' }));
  });

  it('confirming runs the action and closes', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<Harness onConfirm={onConfirm} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Delete row' }));
    await user.click(await screen.findByRole('button', { name: 'Delete subscriber' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('a failed action keeps the dialog open and shows why', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValue(new Error('Server said no'));
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole('button', { name: 'Delete row' }));
    await user.click(await screen.findByRole('button', { name: 'Delete subscriber' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Server said no');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('askConfirm and toast', () => {
  it('askConfirm resolves true on confirm and false on cancel', async () => {
    const user = userEvent.setup();
    render(<FeedbackHost />);

    let answer: Promise<boolean>;
    act(() => {
      answer = askConfirm({ title: 'Delete this rule?', description: 'It stops running.', confirmLabel: 'Delete rule' });
    });
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this rule?' });
    expect(dialog.textContent).toContain('It stops running.');
    const confirmButton = screen.getByRole('button', { name: 'Delete rule' });
    expect(confirmButton.hasAttribute('data-danger')).toBe(true);
    await user.click(confirmButton);
    await expect(answer!).resolves.toBe(true);

    act(() => {
      answer = askConfirm({ title: 'Send now?', confirmLabel: 'Send now', tone: 'default' });
    });
    await screen.findByRole('alertdialog', { name: 'Send now?' });
    expect(screen.getByRole('button', { name: 'Send now' }).hasAttribute('data-danger')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(answer!).resolves.toBe(false);
  });

  it('toast.error shows the message with its type', async () => {
    render(<FeedbackHost />);
    act(() => {
      toast.error('Failed to save template');
    });
    await waitFor(() => {
      const el = document.querySelector('[data-slot="toast"]');
      expect(el?.getAttribute('data-type')).toBe('error');
      expect(el?.textContent).toContain('Failed to save template');
    });
    act(() => {
      toast.dismiss();
    });
  });
});

describe('Modal', () => {
  function Harness({ dismissible = true, onClose = () => {} }: { dismissible?: boolean; onClose?: () => void }) {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          New segment
        </button>
        <Modal
          open={open}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          title="Create segment"
          dismissible={dismissible}
        >
          <ModalBody>
            <label htmlFor="seg-name">Segment name</label>
            <input id="seg-name" />
          </ModalBody>
          <ModalFooter>
            <button type="button">Save segment</button>
          </ModalFooter>
        </Modal>
      </>
    );
  }

  it('starts in the first field, closes on Escape and returns focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'New segment' }));
    await screen.findByRole('dialog', { name: 'Create segment' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Segment name')));
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New segment' }));
  });

  it('ignores Escape while not dismissible', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness dismissible={false} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'New segment' }));
    await screen.findByRole('dialog', { name: 'Create segment' });
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('the header X closes it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'New segment' }));
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('TagModal (agent test)', () => {
  it('an agent can find every control by name', async () => {
    const agent = createAgent();
    render(<TagModal isOpen onClose={() => {}} onSaved={() => {}} />);
    await screen.findByRole('dialog', { name: 'Create new tag' });

    const components = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more');
    for (const entry of components) {
      expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy();
    }
    for (const name of ['Close', 'Lime', 'Cancel', 'Save tag']) {
      expect(screen.getByRole('button', { name }).isConnected).toBe(true);
    }
    expect(screen.getByLabelText('Custom colour').getAttribute('type')).toBe('color');
    expect(screen.getByLabelText('Tag name')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lime' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Blue' }).getAttribute('aria-pressed')).toBe('false');
  });
});
