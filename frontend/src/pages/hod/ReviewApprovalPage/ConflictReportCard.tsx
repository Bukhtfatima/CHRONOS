import { useMemo } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Card } from '@/components/Card/Card';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { CONFLICT_TYPES, type Conflict, type ConflictReport, type Id } from '@/types';
import { CONFLICT_TYPE_LABELS } from '@/utils/labels';
import { ShowMoreList } from '../shared/ShowMoreList';
import { groupConflictsByType } from './reviewUtils';

export interface ConflictReportCardProps {
  /** Result of useTimetableConflicts(id), shared with the rest of the page. */
  query: UseQueryResult<ConflictReport>;
  /** Opens an entry of a conflict in the Edit entry card (FR-41). */
  onSelectEntry?: (entryId: Id) => void;
  /** Ids of the entries of this timetable; conflicts pointing elsewhere are not selectable. */
  entryIds?: ReadonlySet<Id>;
}

const conflictKey = (conflict: Conflict, index: number) =>
  `${conflict.entry_ids.join('-')}-${index}`;

/** "Conflict report" card (FR-40): one row per conflict type with the number found. */
export function ConflictReportCard({ query, onSelectEntry, entryIds }: ConflictReportCardProps) {
  const report = query.data;
  // One pass over the conflicts per report, not one filter per type on every render.
  const grouped = useMemo(() => (report ? groupConflictsByType(report.conflicts) : null), [report]);

  const renderConflict = (conflict: Conflict) => {
    const entryId = conflict.entry_ids[0];
    if (!onSelectEntry || entryId === undefined || (entryIds && !entryIds.has(entryId))) {
      return conflict.description;
    }
    return (
      <button
        type="button"
        className="hod-link-button"
        onClick={() => onSelectEntry(entryId)}
        aria-label={`${conflict.description}. Open the entry for editing.`}
      >
        {conflict.description}
      </button>
    );
  };

  let body;
  if (query.isPending) {
    body = <LoadingSpinner label="Checking for conflicts…" />;
  } else if (query.isError || !report || !grouped) {
    body = (
      <ErrorState
        className="review-card-state"
        title="The conflict report could not be loaded."
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    body = (
      <ul className="review-conflicts">
        {CONFLICT_TYPES.map((type) => {
          const found = grouped[type];
          const count = Math.max(found.length, report.counts[type] ?? 0);
          const label = `${CONFLICT_TYPE_LABELS[type]} conflicts`;
          return (
            <li key={type} className="review-conflicts__item">
              <div className="review-row">
                <span>{label}</span>
                <Pill tone={count > 0 ? 'red' : 'green'}>{count} found</Pill>
              </div>
              {found.length > 0 && (
                <ShowMoreList
                  className="review-conflicts__list"
                  items={found}
                  getKey={conflictKey}
                  renderItem={renderConflict}
                  itemLabel={label.toLowerCase()}
                />
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card id="conflict-report" title="Conflict report" aria-busy={query.isFetching || undefined}>
      {body}
    </Card>
  );
}
