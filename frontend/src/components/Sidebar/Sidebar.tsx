import { memo, useId, useRef, useState, type KeyboardEvent } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Icon } from '@/components/Icon/Icon';
import type { Role } from '@/types';
import { cn } from '@/utils/cn';
import { initials, ROLE_LABELS } from '@/utils/labels';
import { NAV_ITEMS } from './navigation';
import './Sidebar.css';

export interface SidebarProps {
  /** Role of the signed-in user; decides which menu items are shown. */
  role: Role;
  /** Full display name of the signed-in user, e.g. "Dr. Farhan Shaikh". */
  userName: string;
  /** Called when the user presses "Sign out". */
  onSignOut: () => void;
  /** True while the sign-out request is running: the button is disabled. */
  signingOut?: boolean;
  /** Extra class names for the outer element. */
  className?: string;
}

/** Three-line "menu" glyph for the mobile toggle (not part of the shared icon set). */
function MenuGlyph() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

/**
 * Dark application sidebar (docs/chronos.html `.side`): brand, role label,
 * role-based navigation and the signed-in user with a "Sign out" button.
 * On screens of 900px or less it collapses into a top bar with a menu toggle.
 *
 * The Sidebar trusts only its props for display. Hiding links per role is
 * purely cosmetic; the backend is the real authorization check.
 */
function SidebarComponent({
  role,
  userName,
  onSignOut,
  signingOut = false,
  className,
}: SidebarProps) {
  const { pathname } = useLocation();
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Close the mobile menu whenever the location changes (including browser
  // back/forward). Adjusting state during render avoids an extra effect pass.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }
  const items = NAV_ITEMS[role];

  const close = () => setOpen(false);
  const toggle = () => setOpen((value) => !value);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && open) {
      close();
      // The panel is hidden on small screens, so keep focus on a visible control.
      toggleRef.current?.focus();
    }
  };

  return (
    <aside
      className={cn('sidebar', open && 'sidebar--open', className)}
      aria-label="Sidebar"
      onKeyDown={onKeyDown}
    >
      <div className="sidebar__top">
        <div className="sidebar__brand">
          <span className="sidebar__logo">
            <Icon name="clock" />
          </span>
          CHRONOS
        </div>
        <button
          ref={toggleRef}
          type="button"
          className="sidebar__toggle"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={toggle}
        >
          {open ? <Icon name="close" size={20} /> : <MenuGlyph />}
        </button>
      </div>

      <div id={panelId} className="sidebar__panel">
        <p className="sidebar__role">{ROLE_LABELS[role]}</p>

        <nav aria-label="Main navigation" className="sidebar__nav">
          <ul role="list">
            {items.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={item.end}
                  className={({ isActive }) => cn('sidebar__link', isActive && 'is-active')}
                  onClick={close}
                >
                  <Icon name={item.icon} className="sidebar__link-icon" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sidebar__user">
          <span className="sidebar__avatar" aria-hidden="true">
            {initials(userName)}
          </span>
          <div className="sidebar__user-text">
            <b className="sidebar__user-name" title={userName}>
              {userName}
            </b>
            <button
              type="button"
              className="sidebar__signout"
              onClick={onSignOut}
              disabled={signingOut}
              aria-busy={signingOut || undefined}
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export const Sidebar = memo(SidebarComponent);
