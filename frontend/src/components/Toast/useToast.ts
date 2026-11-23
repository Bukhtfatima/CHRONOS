import { useContext } from 'react';
import { ToastContext, type ToastApi } from './ToastContext';

/**
 * Access the toast API: `const toast = useToast(); toast.show({ tone: 'success', title: 'Saved' })`.
 * Must be used inside <ToastProvider>.
 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast must be used inside <ToastProvider>.');
  }
  return api;
}
