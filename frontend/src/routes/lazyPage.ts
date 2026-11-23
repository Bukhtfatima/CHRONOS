import { lazy, type ComponentType } from 'react';

/**
 * React.lazy for modules with named exports (our convention):
 *   const LoginPage = lazyPage(() => import('@/pages/LoginPage/LoginPage'), 'LoginPage');
 * Each page becomes its own chunk, loaded on first visit.
 */
export function lazyPage<M extends Record<string, unknown>, K extends keyof M & string>(
  loader: () => Promise<M>,
  exportName: K,
) {
  return lazy(async () => {
    const module = await loader();
    return { default: module[exportName] as ComponentType };
  });
}
