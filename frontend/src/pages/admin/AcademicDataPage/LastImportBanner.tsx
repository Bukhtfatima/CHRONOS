import { Link } from 'react-router-dom';
import { useImportHistory } from '@/hooks/useImports';
import { IMPORT_HISTORY_LINK, LAST_IMPORT_PARAMS, lastImportSummary } from './academicUtils';

/**
 * "Last import: semester6_data.xlsx · 95 of 100 rows saved · Mon 09:15" (.banner.b-blue).
 * Nothing is shown while loading or when the history cannot be loaded, so the rest of the
 * page is never blocked by it.
 */
export function LastImportBanner() {
  const history = useImportHistory(LAST_IMPORT_PARAMS);
  if (!history.isSuccess) return null;
  const last = history.data.items[0];

  return (
    <div className="academic-banner">
      <p className="academic-banner__text">
        {last ? (
          <>
            <b>Last import:</b> {lastImportSummary(last)}
          </>
        ) : (
          'No imports yet.'
        )}
      </p>
      <Link to={IMPORT_HISTORY_LINK} className="academic-banner__link">
        View import history
      </Link>
    </div>
  );
}
