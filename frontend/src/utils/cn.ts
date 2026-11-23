/** Joins class names, skipping falsy values. A tiny replacement for the `clsx` library. */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
