import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './PageHeader.css';

export interface PageHeaderProps {
  /** Page title (h1, 30px bold display font). */
  title: ReactNode;
  /** Muted line under the title, e.g. "Software Engineering · Semester 6 · Fall 2026". */
  subtitle?: ReactNode;
  /** Shown next to the title, e.g. a status pill on Review and Approval. */
  badge?: ReactNode;
  /** Buttons on the right, e.g. "Generate timetable". */
  actions?: ReactNode;
  className?: string;
}

/** Top of every page (.head in docs/chronos.html). Wraps on narrow screens. */
export function PageHeader({ title, subtitle, badge, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('page-header', className)}>
      <div className="page-header__text">
        <h1 className="page-header__title">
          <span>{title}</span>
          {badge}
        </h1>
        {subtitle != null && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      {actions != null && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}
