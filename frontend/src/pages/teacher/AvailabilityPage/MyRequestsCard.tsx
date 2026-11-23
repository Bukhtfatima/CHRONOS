import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { CorrectionStatusPill } from '@/components/Pill/Pill';
import type { CorrectionRequest, TimetableEntry } from '@/types';
import { useMyCorrectionRequests } from '../shared/useMyCorrectionRequests';
import {
  requestMeta,
  requestRemark,
  requestTitle,
  sortRequestsNewestFirst,
} from './requestDisplay';

/** Requests shown at first and added by each "Show older requests" click. */
export const REQUESTS_PAGE_SIZE = 10;

export interface MyRequestsCardProps {
  /** The signed-in teacher; only their own requests are shown. */
  teacherId: string;
  /** The teacher's entries, used to name a request when the API sends no entry label. */
  entries: readonly TimetableEntry[];
}

/** "My requests" card (FR-62, FR-65): the teacher's correction requests and their answers. */
export function MyRequestsCard({ teacherId, entries }: MyRequestsCardProps) {
  const query = useMyCorrectionRequests(teacherId);
  const requests = useMemo(
    () => (query.data ? sortRequestsNewestFirst(query.data) : []),
    [query.data],
  );
  const entryById = useMemo(() => new Map(entries.map((e) => [e.entry_id, e])), [entries]);

  let body: ReactNode;
  if (query.data) {
    // A failed background refetch keeps showing the last loaded list.
    body =
      requests.length === 0 ? (
        <EmptyState compact icon="msg" title="You have not sent any requests yet." />
      ) : (
        <RequestList requests={requests} entryById={entryById} />
      );
  } else if (query.isError) {
    body = (
      <ErrorState
        className="avail-state"
        title="Your requests could not be loaded."
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    body = <LoadingSpinner label="Loading your requests…" className="avail-state" />;
  }

  return (
    <Card title="My requests" className="avail-requests">
      {body}
    </Card>
  );
}

interface RequestListProps {
  requests: readonly CorrectionRequest[];
  entryById: ReadonlyMap<number, TimetableEntry>;
}

/** Newest requests first, REQUESTS_PAGE_SIZE at a time so a long history stays light. */
function RequestList({ requests, entryById }: RequestListProps) {
  const [visible, setVisible] = useState(REQUESTS_PAGE_SIZE);
  const list = useRef<HTMLUListElement>(null);
  const focusIndex = useRef<number | null>(null);
  const shown = requests.slice(0, visible);
  const remaining = requests.length - shown.length;
  const now = new Date();

  // After "Show older requests", move focus to the first newly shown request.
  useEffect(() => {
    const index = focusIndex.current;
    if (index === null) return;
    focusIndex.current = null;
    const item = list.current?.children.item(index);
    if (item instanceof HTMLElement) item.focus();
  }, [visible]);

  function showMore() {
    focusIndex.current = shown.length;
    setVisible((count) => count + REQUESTS_PAGE_SIZE);
  }

  return (
    <>
      <ul className="avail-reqs" ref={list}>
        {shown.map((request) => (
          <RequestRow
            key={request.request_id}
            request={request}
            entry={entryById.get(request.entry_id)}
            now={now}
          />
        ))}
      </ul>
      {remaining > 0 && (
        <div className="avail-reqs__more">
          <Button size="sm" onClick={showMore}>
            {`Show older requests (${remaining} more)`}
          </Button>
        </div>
      )}
    </>
  );
}

interface RequestRowProps {
  request: CorrectionRequest;
  entry: TimetableEntry | undefined;
  now: Date;
}

function RequestRow({ request, entry, now }: RequestRowProps) {
  const remark = requestRemark(request);
  const meta = requestMeta(request, now);
  return (
    <li className="avail-req" data-request-id={request.request_id} tabIndex={-1}>
      <div className="avail-req__top">
        <b className="avail-req__title">{requestTitle(request, entry)}</b>
        <CorrectionStatusPill status={request.status} />
      </div>
      {meta && <p className="avail-req__meta">{meta}</p>}
      <p className="avail-req__text">{request.description}</p>
      {remark && (
        <p className="avail-req__text avail-req__remark">
          <b>{"Department Head's remark:"}</b> {remark}
        </p>
      )}
    </li>
  );
}
