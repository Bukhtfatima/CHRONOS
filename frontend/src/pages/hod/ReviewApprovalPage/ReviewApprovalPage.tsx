import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { isApiError } from '@/api/client';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { PageHeader } from '@/components/PageHeader/PageHeader';
import { TimetableStatusPill } from '@/components/Pill/Pill';
import { StepIndicator } from '@/components/StepIndicator/StepIndicator';
import { TimetableGrid } from '@/components/TimetableGrid/TimetableGrid';
import { useToast } from '@/components/Toast/useToast';
import { useDepartments, useRooms, useTeachers } from '@/hooks/useAcademicData';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useChangeHistory, useCorrectionRequests } from '@/hooks/useRequests';
import {
  useExportTimetable,
  useTimetable,
  useTimetableConflicts,
  useTimetables,
} from '@/hooks/useTimetables';
import { PATHS } from '@/routes/paths';
import type { CorrectionRequest, ExportFormat, Id, Timetable, TimetableEntry } from '@/types';
import { errorMessage } from '@/utils/errors';
import { TIMETABLE_STATUS_LABELS } from '@/utils/labels';
import {
  conflictTotal,
  pickReviewTimetable,
  timetableKindLabel,
  timetableName,
} from '@/utils/timetables';
import { HISTORY_SCOPE_PARAM, parseHistoryScope } from '../shared/historyLink';
import { ChangeHistoryCard } from './ChangeHistoryCard';
import { ConflictReportCard } from './ConflictReportCard';
import { CorrectionRequestsCard } from './CorrectionRequestsCard';
import { DecisionCard } from './DecisionCard';
import { EDIT_ENTRY_CARD_ID, EditEntryCard } from './EditEntryCard';
import { EntriesCard } from './EntriesCard';
import { TimetableVersionsCard } from './TimetableVersionsCard';
import {
  CHANGE_HISTORY_PAGE_SIZE,
  LOOKUP_LIST_PARAMS,
  PENDING_REQUEST_PARAMS,
  buildApprovalSteps,
  elementForHash,
  isEditableStatus,
  parseTimetableId,
} from './reviewUtils';
import './ReviewApprovalPage.css';

const PAGE_TITLE = 'Review and Approval';
const EMPTY_ENTRIES: readonly TimetableEntry[] = [];

/**
 * Review and Approval (Figure: review). Shows the timetable from ?id=, or the one waiting
 * for a decision. The Department Head edits single entries, decides, publishes and answers
 * teacher correction requests here. The server enforces every rule again (BR-10 – BR-14).
 */
export function ReviewApprovalPage() {
  useDocumentTitle(PAGE_TITLE);
  const [searchParams] = useSearchParams();
  const requestedId = parseTimetableId(searchParams.get('id'));

  if (requestedId === undefined) return <DefaultTimetable />;
  if (requestedId === null) return <NotFound />;
  return <ReviewView key={requestedId} timetableId={requestedId} />;
}

/** Shown before a timetable is known: the page header with a body. */
function PageShell({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader title={PAGE_TITLE} />
      {children}
    </>
  );
}

/** No ?id=: open the timetable waiting for a decision and put its id in the URL. */
function DefaultTimetable() {
  const list = useTimetables();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const historyScope = parseHistoryScope(searchParams.get(HISTORY_SCOPE_PARAM));
  const picked = list.data ? pickReviewTimetable(list.data) : undefined;
  const pickedId = picked?.timetable_id;

  // Keep the URL on this timetable, so it stays open after it is published.
  useEffect(() => {
    if (pickedId === undefined) return;
    const search = new URLSearchParams({ id: String(pickedId) });
    if (historyScope === 'all') search.set(HISTORY_SCOPE_PARAM, 'all');
    navigate(
      { pathname: location.pathname, search: `?${search.toString()}`, hash: location.hash },
      { replace: true },
    );
  }, [pickedId, historyScope, navigate, location.pathname, location.hash]);

  // A failed background refetch keeps the cached list usable; only a first-load failure blocks.
  if (list.isError && !list.data) {
    return (
      <PageShell>
        <ErrorState
          title="Timetables could not be loaded."
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      </PageShell>
    );
  }
  if (list.isPending || pickedId !== undefined) {
    return (
      <PageShell>
        <LoadingSpinner label="Loading timetable…" />
      </PageShell>
    );
  }
  return (
    <PageShell>
      <Card>
        <EmptyState
          icon="check"
          title="Nothing to review"
          description="There is no draft or pending timetable right now. Generate a new draft to start."
          action={
            <Link to={PATHS.departmentHead.generate} className="btn btn--primary">
              Generate timetable
            </Link>
          }
        />
      </Card>
      {/* Older, rejected and published versions stay reachable, with the full history. */}
      <TimetableVersionsCard />
      <ChangeHistoryCard />
    </PageShell>
  );
}

function NotFound() {
  return (
    <PageShell>
      <ErrorState
        title="Timetable not found."
        message="This timetable does not exist or was removed."
      />
      <p className="review-back">
        <Link to={PATHS.departmentHead.review} className="review-link">
          Open the timetable waiting for review
        </Link>
      </p>
    </PageShell>
  );
}

interface ReviewViewProps {
  timetableId: Id;
}

function ReviewView({ timetableId }: ReviewViewProps) {
  const detail = useTimetable(timetableId);
  const conflicts = useTimetableConflicts(timetableId);
  const location = useLocation();
  const [selectedId, setSelectedId] = useState<Id | null>(null);

  const entries = useMemo(() => detail.data?.entries ?? EMPTY_ENTRIES, [detail.data]);
  const selectedEntry = useMemo(
    () => (selectedId === null ? undefined : entries.find((e) => e.entry_id === selectedId)),
    [entries, selectedId],
  );
  const conflictCount = conflicts.data ? conflictTotal(conflicts.data) : undefined;

  const [searchParams] = useSearchParams();
  const historyScope = parseHistoryScope(searchParams.get(HISTORY_SCOPE_PARAM));
  const entryIds = useMemo(() => new Set(entries.map((e) => e.entry_id)), [entries]);

  const selectEntry = useCallback((entry: TimetableEntry) => setSelectedId(entry.entry_id), []);
  // Entries chosen in the list or the conflict report sit far below the Edit entry card, so
  // focus moves to the card to show (and announce) what was opened.
  const [revealCount, setRevealCount] = useState(0);
  const selectAndReveal = useCallback((entryId: Id) => {
    setSelectedId(entryId);
    setRevealCount((n) => n + 1);
  }, []);
  const selectFromList = useCallback(
    (entry: TimetableEntry) => selectAndReveal(entry.entry_id),
    [selectAndReveal],
  );
  useEffect(() => {
    if (revealCount === 0) return;
    const card = document.getElementById(EDIT_ENTRY_CARD_ID);
    card?.focus();
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [revealCount]);
  // Scenario 6: after accepting a request, open its entry so it can be changed right away.
  const openAcceptedEntry = useCallback(
    (request: CorrectionRequest) => {
      if (entries.some((e) => e.entry_id === request.entry_id)) setSelectedId(request.entry_id);
    },
    [entries],
  );

  // Scroll to #correction-requests / #change-history once the page content exists.
  const scrolledHash = useRef<string | null>(null);
  const loaded = detail.isSuccess;
  useEffect(() => {
    const hash = location.hash;
    if (!loaded || !hash || scrolledHash.current === hash) return;
    const target = elementForHash(hash);
    if (!target) return;
    scrolledHash.current = hash;
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loaded, location.hash]);

  if (detail.isPending) {
    return (
      <PageShell>
        <PrefetchReviewData timetableId={timetableId} />
        <LoadingSpinner label="Loading timetable…" />
      </PageShell>
    );
  }
  if (detail.isError && !detail.data) {
    if (isApiError(detail.error, 404)) return <NotFound />;
    return (
      <PageShell>
        <ErrorState
          title="The timetable could not be loaded."
          error={detail.error}
          onRetry={() => void detail.refetch()}
        />
      </PageShell>
    );
  }

  const { timetable } = detail.data;
  const editable = isEditableStatus(timetable.status);
  let hint: string;
  if (editable) {
    hint = selectedEntry
      ? 'The highlighted entry is open for editing on the right.'
      : 'Select an entry to edit it.';
  } else {
    hint = selectedEntry
      ? 'The highlighted entry is shown on the right.'
      : 'Select an entry to see its details.';
  }

  return (
    <>
      <ReviewHeader timetable={timetable} />

      {detail.isError && (
        // The cached timetable stays on screen; only the latest refresh failed.
        <ErrorState
          className="review-refresh-error"
          title="Could not refresh this timetable."
          message="You are seeing the last loaded version. Try again to get the latest changes."
          onRetry={() => void detail.refetch()}
        />
      )}

      <Card as="div" padding="sm">
        <StepIndicator
          label="Approval progress"
          steps={buildApprovalSteps(timetable.status, timetable.version, conflictCount)}
        />
      </Card>

      <div className="review-grid review-grid--main">
        <Card title="Draft timetable" actions={<span className="review-draft__hint">{hint}</span>}>
          {entries.length === 0 ? (
            <EmptyState compact icon="grid" title="This timetable has no entries." />
          ) : (
            <TimetableGrid
              entries={entries}
              selectedEntryId={selectedId}
              onSelectEntry={selectEntry}
              caption={`${timetableName(timetable)}, draft for review`}
            />
          )}
        </Card>
        <div className="review-side">
          <EditEntryCard entry={selectedEntry} entries={entries} timetable={timetable} />
          <DecisionCard
            timetable={timetable}
            conflictCount={conflictCount}
            conflictsFailed={conflicts.isError}
          />
        </div>
      </div>

      <EntriesCard
        timetableType={timetable.timetable_type}
        entries={entries}
        conflicts={conflicts.data}
        selectedId={selectedId}
        onSelect={selectFromList}
      />

      <div className="review-grid review-grid--lower">
        <ConflictReportCard query={conflicts} onSelectEntry={selectAndReveal} entryIds={entryIds} />
        <CorrectionRequestsCard onAccepted={openAcceptedEntry} />
      </div>

      <ChangeHistoryCard timetableId={timetableId} initialScope={historyScope} />
      <TimetableVersionsCard currentId={timetableId} />
    </>
  );
}

/**
 * Starts the requests that do not depend on the timetable while it is still loading, so
 * the cards below do not wait for it first (no request waterfall). Uses the same hooks and
 * params as the cards, so they read these results from the cache.
 */
function PrefetchReviewData({ timetableId }: { timetableId: Id }) {
  useDepartments(LOOKUP_LIST_PARAMS);
  useRooms(LOOKUP_LIST_PARAMS);
  useTeachers(LOOKUP_LIST_PARAMS);
  useCorrectionRequests(PENDING_REQUEST_PARAMS);
  useChangeHistory({ page: 1, page_size: CHANGE_HISTORY_PAGE_SIZE, timetable_id: timetableId });
  return null;
}

function ReviewHeader({ timetable }: { timetable: Timetable }) {
  const toast = useToast();
  const departments = useDepartments(LOOKUP_LIST_PARAMS);
  const exporter = useExportTimetable();
  const department = departments.data?.items.find(
    (d) => d.department_id === timetable.department_id,
  );

  const subtitle = [
    timetableKindLabel(timetable.timetable_type),
    department?.department_name,
    `Semester ${timetable.semester}`,
    `Version ${timetable.version}`,
  ]
    .filter(Boolean)
    .join(' · ');

  const busyFormat = exporter.isPending ? exporter.variables.format : null;

  async function download(format: ExportFormat) {
    const kind = format === 'xlsx' ? 'Excel' : 'PDF';
    try {
      await exporter.mutateAsync({
        id: timetable.timetable_id,
        format,
        fileName: `chronos_${timetable.timetable_type.toLowerCase()}_timetable_v${timetable.version}.${format}`,
      });
      toast.show({ tone: 'success', title: `${kind} file downloaded` });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: `The ${kind} file could not be downloaded.`,
        message: errorMessage(error),
      });
    }
  }

  return (
    <PageHeader
      title={PAGE_TITLE}
      // The pill is announced through the subtitle so the heading name stays the page title.
      badge={
        <span aria-hidden="true" className="review-header__badge">
          <TimetableStatusPill status={timetable.status} />
        </span>
      }
      subtitle={
        <>
          {subtitle}
          <span className="sr-only"> · Status: {TIMETABLE_STATUS_LABELS[timetable.status]}</span>
        </>
      }
      actions={
        <>
          <Button
            icon="down"
            onClick={() => void download('xlsx')}
            disabled={exporter.isPending}
            loading={busyFormat === 'xlsx'}
          >
            Download Excel
          </Button>
          <Button
            icon="down"
            onClick={() => void download('pdf')}
            disabled={exporter.isPending}
            loading={busyFormat === 'pdf'}
          >
            Download PDF
          </Button>
        </>
      }
    />
  );
}
