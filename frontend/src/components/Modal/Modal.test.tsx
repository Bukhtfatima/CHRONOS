import { useRef, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal, type ModalProps } from './Modal';

function Harness(props: Partial<ModalProps> & { withFocusTarget?: boolean }) {
  const [open, setOpen] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { withFocusTarget, ...rest } = props;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Modal
        title="Reject timetable"
        description="Give a reason so the administrator can fix it."
        footer={
          <>
            <button type="button" ref={cancelRef} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button">Reject</button>
          </>
        }
        initialFocusRef={withFocusTarget ? cancelRef : undefined}
        {...rest}
        open={open}
        onClose={() => {
          rest.onClose?.();
          setOpen(false);
        }}
      >
        <label htmlFor="reason">Reason</label>
        <input id="reason" />
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('renders nothing when closed', () => {
    render(<Modal open={false} onClose={() => {}} title="Hidden" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has dialog semantics and is portalled into document.body', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = screen.getByRole('dialog', { name: 'Reject timetable' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Give a reason so the administrator can fix it.');
    expect(container).not.toContainElement(dialog);
    expect(screen.getByRole('heading', { level: 2, name: 'Reject timetable' })).toBeVisible();
  });

  it('moves focus to the first focusable element, or to initialFocusRef', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
    unmount();

    render(<Harness withFocusTarget />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('traps focus with Tab and Shift+Tab', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const close = screen.getByRole('button', { name: 'Close dialog' });
    const input = screen.getByLabelText('Reason');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const reject = screen.getByRole('button', { name: 'Reject' });

    expect(close).toHaveFocus();
    await user.tab();
    expect(input).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab();
    expect(reject).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(reject).toHaveFocus();
  });

  it('closes on overlay click unless disabled, but not on panel click', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<Harness onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('modal-overlay'));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    onClose.mockClear();
    render(<Harness onClose={onClose} closeOnOverlayClick={false} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByTestId('modal-overlay'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('closes with the close button', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('locks body scroll while open and restores it after', async () => {
    document.body.style.overflow = 'auto';
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('applies the size class and omits aria-describedby without a description', () => {
    render(
      <Modal open onClose={() => {}} title="Info" size="lg">
        <p>Read only</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Info' });
    expect(dialog).toHaveClass('modal--lg');
    expect(dialog).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
  });

  it('only closes the top-most modal on Escape', async () => {
    function Nested() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(false);
      return (
        <Modal open={outer} onClose={() => setOuter(false)} title="Edit entry">
          <button type="button" onClick={() => setInner(true)}>
            Pick room
          </button>
          <Modal open={inner} onClose={() => setInner(false)} title="Choose room" size="sm">
            <p>Room 204</p>
          </Modal>
        </Modal>
      );
    }
    const user = userEvent.setup();
    render(<Nested />);
    const pick = screen.getByRole('button', { name: 'Pick room' });
    await user.click(pick);
    expect(screen.getByRole('dialog', { name: 'Choose room' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Choose room' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    expect(pick).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('returns focus to the trigger even when a child uses autoFocus', async () => {
    function AutoFocusHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Rename">
            <label htmlFor="name">Name</label>
            <input id="name" autoFocus />
          </Modal>
        </>
      );
    }
    const user = userEvent.setup();
    render(<AutoFocusHarness />);
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
  });

  it('pulls focus back into the dialog when Tab is pressed from outside it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.body).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
    (document.activeElement as HTMLElement | null)?.blur();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Reject' })).toHaveFocus();
  });

  it('keeps focus inside when the overlay is pressed but does not close', async () => {
    const user = userEvent.setup();
    render(<Harness closeOnOverlayClick={false} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByTestId('modal-overlay'));
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
  });

  it('skips elements removed from the tab order and focuses the panel when empty', async () => {
    const user = userEvent.setup();
    render(
      <Modal open onClose={() => {}} title="Notice">
        <button type="button" tabIndex={-1}>
          Hidden from tab
        </button>
        <button type="button" disabled>
          Disabled
        </button>
      </Modal>,
    );
    const close = screen.getByRole('button', { name: 'Close dialog' });
    expect(close).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });
});
