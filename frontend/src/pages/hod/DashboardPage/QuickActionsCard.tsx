import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/Card/Card';
import { Icon } from '@/components/Icon/Icon';
import { PATHS, reviewPath } from '@/routes/paths';
import type { Timetable } from '@/types';
import { DownloadModal } from './DownloadModal';

interface QuickActionsCardProps {
  /** Newest timetable waiting for approval, if any. */
  pending: Timetable | undefined;
  /** Latest published timetable to download, if any. */
  downloadTarget: Timetable | undefined;
  /** Every timetable version, so another one can be chosen in the dialog (FR-59). */
  versions: readonly Timetable[];
}

const GENERATE = PATHS.departmentHead.generate;

/** Shortcuts to the most common Department Head tasks. */
export function QuickActionsCard({ pending, downloadTarget, versions }: QuickActionsCardProps) {
  const [downloadOpen, setDownloadOpen] = useState(false);

  return (
    <Card title="Quick actions" className="dashboard__quick">
      <ul className="dash-qa-list">
        <li>
          <Link to={`${GENERATE}?type=CLASS`} className="dash-qa">
            <Icon name="cal" className="dash-qa__icon" />
            Generate class timetable
          </Link>
        </li>
        <li>
          <Link to={`${GENERATE}?type=EXAMINATION`} className="dash-qa">
            <Icon name="file" className="dash-qa__icon" />
            Generate examination timetable
          </Link>
        </li>
        <li>
          {pending ? (
            <Link to={reviewPath(pending.timetable_id)} className="dash-qa">
              <Icon name="check" className="dash-qa__icon" />
              Review pending timetable
            </Link>
          ) : (
            <span className="dash-qa dash-qa--disabled" aria-disabled="true">
              <Icon name="check" className="dash-qa__icon" />
              Review pending timetable
              <span className="sr-only"> (nothing is waiting)</span>
            </span>
          )}
        </li>
        <li>
          <button
            type="button"
            className="dash-qa"
            disabled={!downloadTarget}
            aria-haspopup="dialog"
            onClick={() => setDownloadOpen(true)}
          >
            <Icon name="down" className="dash-qa__icon" />
            Download latest as Excel or PDF
          </button>
        </li>
      </ul>
      {downloadTarget && (
        <DownloadModal
          key={downloadTarget.timetable_id}
          open={downloadOpen}
          timetable={downloadTarget}
          versions={versions}
          onClose={() => setDownloadOpen(false)}
        />
      )}
    </Card>
  );
}
