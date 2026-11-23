/**
 * Open modals, oldest first. Only the top-most modal reacts to Escape and Tab,
 * so a modal opened from inside another modal closes on its own.
 */
const stack: symbol[] = [];

/** Registers an open modal and returns a function that removes it again. */
export function pushModal(token: symbol): () => void {
  stack.push(token);
  return () => {
    const index = stack.lastIndexOf(token);
    if (index !== -1) stack.splice(index, 1);
  };
}

/** True when `token` belongs to the most recently opened modal. */
export function isTopModal(token: symbol): boolean {
  return stack[stack.length - 1] === token;
}
