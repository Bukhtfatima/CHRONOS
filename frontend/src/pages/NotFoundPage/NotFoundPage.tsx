import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon/Icon';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { HOME_BY_ROLE, PATHS } from '@/routes/paths';
import '@/components/Button/Button.css';
import './NotFoundPage.css';

/** Shown for any unknown URL. */
export function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { role } = useAuth();
  const home = role ? HOME_BY_ROLE[role] : PATHS.login;

  return (
    <main className="not-found">
      <div className="not-found__card">
        <div className="not-found__brand">
          <span className="not-found__logo" aria-hidden="true">
            <Icon name="clock" />
          </span>
          CHRONOS
        </div>
        <p className="not-found__code" aria-hidden="true">
          404
        </p>
        <h1 className="not-found__title">Page not found</h1>
        <p className="not-found__text">The page you are looking for does not exist or has moved.</p>
        <div className="not-found__actions">
          <Link to={home} className="btn btn--primary">
            {role ? 'Go to your dashboard' : 'Go to sign in'}
          </Link>
          <Link to={PATHS.publicTimetables} className="btn btn--secondary">
            View published timetables
          </Link>
        </div>
      </div>
    </main>
  );
}
