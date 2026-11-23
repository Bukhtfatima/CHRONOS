import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/utils/cn';
import { Icon } from '../Icon/Icon';
import { getFocusableElements } from './focusable';
import { isTopModal, pushModal } from './modalStack';
import './Modal.css';

export type ModalSize = 'sm' | 'md' | 'lg';

export interface ModalProps {
  /** Whether the dialog is shown. The component renders nothing when false. */
  open: boolean;
  /** Called on Escape, the close button, or an overlay click. */
  onClose: () => void;
  /** Dialog title (h2). Also the dialog's accessible name. */
  title: ReactNode;
  /** Short text under the title. Used as aria-describedby. */
  description?: ReactNode;
  /** Dialog body. */
  children?: ReactNode;
  /** Actions, aligned right (e.g. Cancel + Save buttons). */
  footer?: ReactNode;
  /** Max width: sm 420px, md 560px (default), lg 760px. */
  size?: ModalSize;
  /** Close when the dark overlay is clicked. Default true. */
  closeOnOverlayClick?: boolean;
  /** Element to focus when the dialog opens. Defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Extra class on the panel. */
  className?: string;
}

/**
 * Accessible dialog rendered into document.body. Moves focus inside on open,
 * traps Tab / Shift+Tab, closes on Escape (top-most modal only), locks page scroll and returns focus
 * to the previously focused element when it closes.
 */
export function Modal(props: ModalProps) {
  if (!props.open || typeof document === 'undefined') return null;
  return createPortal(<ModalDialog {...props} />, document.body);
}

/** Keeps Tab / Shift+Tab focus cycling inside `panel`. */
function trapTab(event: globalThis.KeyboardEvent, panel: HTMLElement) {
  const focusable = getFocusableElements(panel);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;

  if (!first || !last) {
    event.preventDefault();
    panel.focus();
    return;
  }
  if (!panel.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && (active === first || active === panel)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function ModalDialog({
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  closeOnOverlayClick = true,
  initialFocusRef,
  className,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const pointerDownOnOverlay = useRef(false);
  const [token] = useState(() => Symbol('modal'));
  // Read during the first render, before any autoFocus inside the dialog runs,
  // so focus can always go back to the element that opened it.
  const [previouslyFocused] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const uid = useId();
  const titleId = `modal-${uid}-title`;
  const descriptionId = `modal-${uid}-description`;
  const hasDescription = description !== undefined && description !== null && description !== '';

  // Keep the latest onClose without re-running the open/close effects.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus in on open, restore on close, lock page scroll.
  useEffect(() => {
    const panel = panelRef.current;
    const removeFromStack = pushModal(token);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Leave focus alone if a child already took it (e.g. autoFocus).
    if (panel && !panel.contains(document.activeElement)) {
      const target = initialFocusRef?.current ?? getFocusableElements(panel)[0] ?? panel;
      target.focus();
    }

    return () => {
      removeFromStack();
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && previouslyFocused.isConnected) previouslyFocused.focus();
    };
    // Run once per opening; initialFocusRef is read only at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape closes and Tab / Shift+Tab stay inside the dialog. Handled on the
  // document so it also works when focus has left the panel (for example after
  // a click on a toast), and only by the top-most modal.
  useEffect(() => {
    function onDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (!isTopModal(token) || event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === 'Tab' && panelRef.current) {
        trapTab(event, panelRef.current);
      }
    }
    document.addEventListener('keydown', onDocumentKeyDown);
    return () => document.removeEventListener('keydown', onDocumentKeyDown);
  }, [token]);

  // Close only when both press and release happen on the overlay itself,
  // so dragging a text selection out of the panel does not close it.
  function handleOverlayMouseDown(event: MouseEvent<HTMLDivElement>) {
    const onOverlay = event.target === event.currentTarget;
    pointerDownOnOverlay.current = onOverlay;
    // Keep focus inside the dialog instead of moving it to <body>.
    if (onOverlay) event.preventDefault();
  }

  function handleOverlayClick(event: MouseEvent<HTMLDivElement>) {
    const startedOnOverlay = pointerDownOnOverlay.current;
    pointerDownOnOverlay.current = false;
    if (closeOnOverlayClick && startedOnOverlay && event.target === event.currentTarget) {
      onCloseRef.current();
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      data-testid="modal-overlay"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        tabIndex={-1}
        className={cn('modal', `modal--${size}`, className)}
      >
        <div className="modal__header">
          <div className="modal__heading">
            <h2 id={titleId} className="modal__title">
              {title}
            </h2>
            {hasDescription && (
              <p id={descriptionId} className="modal__description">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="modal__close"
            aria-label="Close dialog"
            onClick={() => onCloseRef.current()}
          >
            <Icon name="close" />
          </button>
        </div>
        {children !== undefined && children !== null && (
          <div className="modal__body">{children}</div>
        )}
        {footer !== undefined && footer !== null && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
