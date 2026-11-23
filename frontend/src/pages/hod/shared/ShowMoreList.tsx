import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button/Button';
import './shared.css';

/** Items shown before "Show all" is selected. */
export const SHOW_MORE_LIMIT = 10;

export interface ShowMoreListProps<T> {
  items: readonly T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T) => ReactNode;
  /** Number of items shown while collapsed. */
  limit?: number;
  className?: string;
  /** Plural noun for the toggle, e.g. "conflicts" -> "Show all 24 conflicts". */
  itemLabel: string;
}

/**
 * A list that renders only the first `limit` items until the user asks for the rest, so a
 * badly constrained draft with hundreds of conflicts never renders them all at once.
 */
export function ShowMoreList<T>({
  items,
  getKey,
  renderItem,
  limit = SHOW_MORE_LIMIT,
  className,
  itemLabel,
}: ShowMoreListProps<T>) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const hidden = items.length - limit;
  const visible = expanded || hidden <= 0 ? items : items.slice(0, limit);

  return (
    <>
      <ul id={listId} className={className}>
        {visible.map((item, index) => (
          <li key={getKey(item, index)}>{renderItem(item)}</li>
        ))}
      </ul>
      {hidden > 0 && (
        <Button
          variant="secondary"
          size="sm"
          className="hod-show-more"
          aria-controls={listId}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show fewer' : `Show all ${items.length} ${itemLabel}`}
        </Button>
      )}
    </>
  );
}
