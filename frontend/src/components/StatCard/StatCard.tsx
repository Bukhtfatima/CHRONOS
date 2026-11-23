import { Link } from 'react-router-dom';
import { memo, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Icon, type IconName } from '../Icon/Icon';
import './StatCard.css';

export type StatCardTone = 'amber' | 'green' | 'red' | 'blue' | 'gray';

export interface StatCardProps {
  /** What the number means, e.g. "Pending approval" (.stat .k). */
  label: ReactNode;
  /** The figure itself, e.g. 1 or "Mon 08:30" (.stat .v). */
  value: ReactNode;
  /** Small muted line under the value, e.g. "Class timetable v4 draft" (.stat .s). */
  sub?: ReactNode;
  /** Optional icon shown in a coloured 30x30 tile next to the label (.sic). */
  icon?: IconName;
  /** Colour of the icon tile. Defaults to `gray`. */
  tone?: StatCardTone;
  /**
   * Compact tile from the Generate page: smaller padding, 26px value and the
   * label shown under the value. Any `sub` is ignored in this layout.
   */
  compact?: boolean;
  /** Makes the whole card a link (dashboard stat cards open the related page). */
  to?: string;
  className?: string;
}

/**
 * Summary number tile (.stat in docs/chronos.html).
 * Rendered as a description list so screen readers announce
 * "Pending approval: 1". In the compact layout the label still comes first in
 * the DOM and is moved under the value with CSS only.
 */
function StatCardComponent({
  label,
  value,
  sub,
  icon,
  tone = 'gray',
  compact = false,
  to,
  className,
}: StatCardProps) {
  const classes = cn('stat', compact && 'stat--compact', to && 'stat--link', className);
  const body = (
    <dl className="stat__list">
      <dt className="stat__label">
        <span>{label}</span>
        {icon && !compact && (
          <span className={cn('stat__icon', `stat__icon--${tone}`)}>
            <Icon name={icon} size={16} />
          </span>
        )}
      </dt>
      <dd className="stat__value">{value}</dd>
      {sub != null && sub !== false && sub !== '' && !compact && (
        <dd className="stat__sub">{sub}</dd>
      )}
    </dl>
  );
  return to ? (
    <Link to={to} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

export const StatCard = memo(StatCardComponent);
StatCard.displayName = 'StatCard';
