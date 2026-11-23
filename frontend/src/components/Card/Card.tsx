import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './Card.css';

export type CardPadding = 'md' | 'sm';
export type CardTone = 'default' | 'subtle';
export type CardElement = 'section' | 'div' | 'article';
/** Space between the card header and its body. */
export type CardHeaderGap = 'none' | 'sm' | 'md';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Card heading (.card h2, 18px bold display font). */
  title?: ReactNode;
  /** Muted line under the title (.card .sub, 13px). */
  subtitle?: ReactNode;
  /** Shown inline right after the title, e.g. a "Draft v4" pill (Generate page). */
  badge?: ReactNode;
  /**
   * Shown on the right of the header, e.g. a "Published" pill or a
   * "View full change history" link (Dashboard).
   */
  actions?: ReactNode;
  /** `md` = 22px (default). `sm` = 16px 22px, used for the steps card. */
  padding?: CardPadding;
  /** `subtle` uses the light grey background of the "Good to know" card. */
  tone?: CardTone;
  /** Use the smaller 15px title used by the "Good to know" card. */
  smallTitle?: boolean;
  /** Heading level of the title. Defaults to 2. */
  headingLevel?: 2 | 3;
  /**
   * Space between the header and the body: `none` (0, like a plain `.card h2`),
   * `sm` (6px, "Recent activity") or `md` (16px, e.g. the dashboard timetable card
   * header with a Published pill). Defaults to `md` when `actions` are given and
   * `none` otherwise, matching docs/chronos.html.
   */
  headerGap?: CardHeaderGap;
  /**
   * Element to render. `section` and `article` are labelled by the title
   * (aria-labelledby). Defaults to `section`.
   */
  as?: CardElement;
  children?: ReactNode;
}

/** True when React would render something visible for the node. */
function hasContent(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== true && node !== '';
}

/** White bordered container (.card in docs/chronos.html) with an optional header. */
export function Card({
  title,
  subtitle,
  badge,
  actions,
  padding = 'md',
  tone = 'default',
  smallTitle = false,
  headingLevel = 2,
  headerGap,
  as: Element = 'section',
  className,
  children,
  ...rest
}: CardProps) {
  const titleId = useId();
  const hasTitle = hasContent(title);
  const hasSubtitle = hasContent(subtitle);
  const hasBadge = hasContent(badge);
  const hasActions = hasContent(actions);
  const hasHeader = hasTitle || hasSubtitle || hasBadge || hasActions;
  const gap = hasContent(children) ? (headerGap ?? (hasActions ? 'md' : 'none')) : 'none';
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const labelled = hasTitle && Element !== 'div';

  return (
    <Element
      className={cn(
        'card',
        padding === 'sm' && 'card--pad-sm',
        tone === 'subtle' && 'card--subtle',
        className,
      )}
      aria-labelledby={labelled ? titleId : undefined}
      {...rest}
    >
      {hasHeader && (
        <div className={cn('card__header', gap !== 'none' && `card__header--gap-${gap}`)}>
          <div className="card__heading">
            {(hasTitle || hasBadge) && (
              <div className="card__title-row">
                {hasTitle && (
                  <Heading
                    id={titleId}
                    className={cn('card__title', smallTitle && 'card__title--sm')}
                  >
                    {title}
                  </Heading>
                )}
                {badge}
              </div>
            )}
            {hasSubtitle && <div className="card__sub">{subtitle}</div>}
          </div>
          {hasActions && <div className="card__actions">{actions}</div>}
        </div>
      )}
      {children}
    </Element>
  );
}
