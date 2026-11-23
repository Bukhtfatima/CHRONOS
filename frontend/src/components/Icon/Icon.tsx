import { memo, type ReactElement } from 'react';

/**
 * Inline SVG icons copied from docs/chronos.html. They use `currentColor`,
 * so set the colour with CSS `color` on the icon or its parent.
 * Icons are decorative (aria-hidden) unless a `label` is given.
 */

interface IconDef {
  /** Default size in px, matching the design. */
  size: number;
  strokeWidth: number;
  linecap?: 'round';
  linejoin?: 'round';
  body: ReactElement;
}

const ICONS = {
  clock: {
    size: 19,
    strokeWidth: 2.2,
    linecap: 'round',
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
  },
  grid: {
    size: 17,
    strokeWidth: 2,
    body: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
  },
  bolt: {
    size: 17,
    strokeWidth: 2,
    linejoin: 'round',
    body: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  },
  check: {
    size: 17,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12l3 3 5-6" />
      </>
    ),
  },
  db: {
    size: 17,
    strokeWidth: 2,
    body: (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
      </>
    ),
  },
  up: {
    size: 17,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M12 16V4M7 9l5-5 5 5" />
        <path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
      </>
    ),
  },
  down: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M12 4v12M7 11l5 5 5-5" />
        <path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
      </>
    ),
  },
  cal: {
    size: 17,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4" />
      </>
    ),
  },
  msg: {
    size: 17,
    strokeWidth: 2,
    linejoin: 'round',
    body: <path d="M4 5h16v11H9l-5 4z" />,
  },
  warn: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M12 3l10 18H2z" />
        <path d="M12 10v5M12 18v.01" />
      </>
    ),
  },
  tick: {
    size: 15,
    strokeWidth: 2.5,
    linecap: 'round',
    linejoin: 'round',
    body: <path d="M5 12l5 5 9-10" />,
  },
  file: {
    size: 16,
    strokeWidth: 2,
    linejoin: 'round',
    body: (
      <>
        <path d="M6 2h9l5 5v15H6z" />
        <path d="M14 2v6h6" />
      </>
    ),
  },
  plus: {
    size: 16,
    strokeWidth: 2.4,
    linecap: 'round',
    body: <path d="M12 5v14M5 12h14" />,
  },
  search: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </>
    ),
  },
  edit: {
    size: 16,
    strokeWidth: 2,
    linejoin: 'round',
    body: <path d="M4 20h4L19 9l-4-4L4 16z" />,
  },
  trash: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    body: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  },
  eye: {
    size: 18,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  eyeOff: {
    size: 18,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        <path d="M3 3l18 18" />
      </>
    ),
  },
  shield: {
    size: 18,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
  },
  close: {
    size: 18,
    strokeWidth: 2.2,
    linecap: 'round',
    body: <path d="M6 6l12 12M18 6L6 18" />,
  },
  chevronDown: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: <path d="M6 9l6 6 6-6" />,
  },
  chevronLeft: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: <path d="M15 6l-6 6 6 6" />,
  },
  chevronRight: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: <path d="M9 6l6 6-6 6" />,
  },
  info: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8v.01" />
      </>
    ),
  },
  logout: {
    size: 16,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M9 20H5a1 1 0 01-1-1V5a1 1 0 011-1h4" />
        <path d="M16 16l4-4-4-4M20 12H9" />
      </>
    ),
  },
  inbox: {
    size: 22,
    strokeWidth: 2,
    linecap: 'round',
    linejoin: 'round',
    body: (
      <>
        <path d="M3 13l3-8h12l3 8" />
        <path d="M3 13v6h18v-6h-5l-1 2h-6l-1-2z" />
      </>
    ),
  },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  /** Size in px. Defaults to the size used in the design. */
  size?: number;
  /** Accessible label. When omitted the icon is hidden from assistive technology. */
  label?: string;
  className?: string;
}

function IconComponent({ name, size, label, className }: IconProps) {
  const def: IconDef = ICONS[name];
  const px = size ?? def.size;
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={def.strokeWidth}
      strokeLinecap={def.linecap}
      strokeLinejoin={def.linejoin}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {def.body}
    </svg>
  );
}

export const Icon = memo(IconComponent);
