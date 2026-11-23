import { useRef, type ReactNode } from 'react';
import { Button, type ButtonVariant } from '../Button/Button';
import { Modal } from '../Modal/Modal';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Explains what will happen. */
  description?: ReactNode;
  /** Optional extra content, e.g. the rejection reason being sent. */
  children?: ReactNode;
  confirmLabel: string;
  /** Text on the confirm button while `loading`, e.g. "Publishing…". */
  loadingLabel?: string;
  confirmVariant?: Extract<ButtonVariant, 'primary' | 'success' | 'danger'>;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation step before an important action (Approve, Reject, Publish).
 * Focus starts on Cancel so Enter never confirms by accident; the dialog cannot be
 * closed while the action is running.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel,
  loadingLabel,
  confirmVariant = 'primary',
  cancelLabel = 'Cancel',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (!loading) onCancel();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      closeOnOverlayClick={!loading}
      initialFocusRef={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} onClick={close} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            onClick={onConfirm}
            loading={loading}
            loadingText={loadingLabel ?? confirmLabel}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
