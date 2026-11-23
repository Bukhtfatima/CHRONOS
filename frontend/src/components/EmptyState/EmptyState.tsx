import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon, type IconName } from '../Icon/Icon';
import './EmptyState.css';

export interface EmptyStateProps {
  /** Short bold line, e.g. "No published timetable is available yet." */
  title: ReactNode;
  /** Optional muted explanation under the title. */
  description?: ReactNode;
  /** Icon in the round tile. Defaults to `inbox`. */
  icon?: IconName;
  /** Optional call to action, e.g. a Button. */
  action?: ReactNode;
  /** Less padding, for use inside small cards or table bodies. */
  compact?: boolean;
  className?: string;
}

/** Centred placeholder for empty lists and tables. */
export function EmptyState({
  title,
  description,
  icon = 'inbox',
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('empty-state', compact && 'empty-state--compact', className)}>
      <div className="empty-state__icon">
        <Icon name={icon} size={17} />
      </div>
      <p className="empty-state__title">{title}</p>
      {description != null && description !== false && description !== '' && (
        <p className="empty-state__description">{description}</p>
      )}
      {action != null && action !== false && <div className="empty-state__action">{action}</div>}
    </div>
  );
}
