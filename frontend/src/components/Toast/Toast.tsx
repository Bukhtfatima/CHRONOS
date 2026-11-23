import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon, type IconName } from '../Icon/Icon';
import {
  DEFAULT_ERROR_TOAST_DURATION_MS,
  DEFAULT_TOAST_DURATION_MS,
  ToastContext,
  type ToastApi,
  type ToastItem,
  type ToastOptions,
  type ToastTone,
} from './ToastContext';
import './Toast.css';

const TONE_ICONS: Record<ToastTone, IconName> = {
  success: 'check',
  error: 'warn',
  info: 'info',
};

export interface ToastProps {
  /** Colour and icon: success (green), error (red), info (blue). */
  tone: ToastTone;
  /** Bold first line. */
  title: string;
  /** Optional second line. */
  message?: string;
  /** Called when the dismiss button is pressed. */
  onDismiss: () => void;
}

/** A single notification card. Usually rendered by ToastProvider, not directly. */
export function Toast({ tone, title, message, onDismiss }: ToastProps) {
  return (
    <div className={cn('toast', `toast--${tone}`)}>
      <Icon name={TONE_ICONS[tone]} className="toast__icon" />
      <div className="toast__body">
        <p className="toast__title">{title}</p>
        {message && <p className="toast__message">{message}</p>}
      </div>
      <button
        type="button"
        className="toast__dismiss"
        aria-label="Dismiss notification"
        onClick={onDismiss}
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** Provider-internal wrapper: memoized so existing toasts do not re-render when one is added. */
const StackedToast = memo(function StackedToast({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  return (
    <Toast
      tone={item.tone}
      title={item.title}
      message={item.message}
      onDismiss={() => onDismiss(item.id)}
    />
  );
});

export interface ToastProviderProps {
  children: ReactNode;
  /** Most toasts shown at once; the oldest is removed first. Default 5. */
  maxToasts?: number;
}

/**
 * Provides useToast() and renders the toast stack (fixed, bottom-right).
 * Two live regions are always present so screen readers announce new toasts:
 * errors in an assertive region (role="alert"), others in a polite one (role="status").
 */
export function ToastProvider({ children, maxToasts = 5 }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const nextId = useRef(0);

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      nextId.current += 1;
      const id = `toast-${nextId.current}`;
      const duration =
        options.durationMs ??
        (options.tone === 'error' ? DEFAULT_ERROR_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS);

      // Pure updater (React may call it twice); timers of toasts dropped by
      // the limit are cleared in the effect below.
      setToasts((current) => [...current, { ...options, id }].slice(-Math.max(1, maxToasts)));

      if (duration > 0 && Number.isFinite(duration)) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration),
        );
      }
      return id;
    },
    [dismiss, maxToasts],
  );

  // Clear timers of toasts that are no longer shown (e.g. dropped by maxToasts).
  useEffect(() => {
    const shown = new Set(toasts.map((t) => t.id));
    timers.current.forEach((timer, id) => {
      if (!shown.has(id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    });
  }, [toasts]);

  // Clear pending timers when the provider unmounts.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  const errors = toasts.filter((t) => t.tone === 'error');
  const others = toasts.filter((t) => t.tone !== 'error');

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack">
        <div className="toast-region" role="alert" aria-live="assertive" aria-atomic="false">
          {errors.map((t) => (
            <StackedToast key={t.id} item={t} onDismiss={dismiss} />
          ))}
        </div>
        <div className="toast-region" role="status" aria-live="polite" aria-atomic="false">
          {others.map((t) => (
            <StackedToast key={t.id} item={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
