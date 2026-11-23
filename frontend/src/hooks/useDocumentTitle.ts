import { useEffect } from 'react';

/** Sets the browser tab title, e.g. "Dashboard · CHRONOS". Helps screen readers on navigation. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · CHRONOS` : 'CHRONOS';
  }, [title]);
}
