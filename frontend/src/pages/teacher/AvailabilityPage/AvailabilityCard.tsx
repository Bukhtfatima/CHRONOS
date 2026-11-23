import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { DEFAULT_DAYS, DEFAULT_TIME_SLOTS } from '@/components/TimetableGrid/timetableGridUtils';
import { useToast } from '@/components/Toast/useToast';
import { useAvailability, useReplaceAvailability } from '@/hooks/useAcademicData';
import type { Availability } from '@/types';
import { actionErrorMessage } from '@/utils/errors';
import { ownRows } from '../shared/useMyCorrectionRequests';
import { AvailabilityGrid } from './AvailabilityGrid';
import {
  NO_AVAILABLE_SLOT_MESSAGE,
  availabilitySubmissionSchema,
  buildAvailableSlots,
  countAvailable,
  sameSlots,
  serializeAvailability,
  toggleSlot,
  type AvailableSlots,
  type SlotKey,
} from './availabilitySlots';

const DAYS = DEFAULT_DAYS;
const SLOTS = DEFAULT_TIME_SLOTS;
const TOTAL_SLOTS = DAYS.length * SLOTS.length;

/** Wording for the server answers that need more than the generic message. */
const SUBMIT_ERROR_MESSAGES: Partial<Record<number, string>> = {
  400: 'Some slots were not accepted. Reload the page and try again.',
  403: 'You can only change your own availability.',
  409: 'Your availability conflicts with existing data. Reload the page and try again.',
  422: 'Some slots were not accepted. Reload the page and try again.',
};

export interface AvailabilityCardProps {
  teacherId: string;
}

/** "My availability" card (FR-60): switch slots between available and busy, then submit. */
export function AvailabilityCard({ teacherId }: AvailabilityCardProps) {
  const query = useAvailability({ teacher_id: teacherId, page_size: 100 });
  // The server scopes the rows to this teacher; filtering again keeps another teacher's
  // slots out of the grid and out of the PUT if the server ever ignores the filter.
  const items = query.data?.items;
  const rows = useMemo(() => (items ? ownRows(items, teacherId) : undefined), [items, teacherId]);

  let body: ReactNode;
  if (rows) {
    // Keep the editor (and the teacher's unsaved changes) when a background refetch fails.
    body = <AvailabilityEditor teacherId={teacherId} rows={rows} />;
  } else if (query.isError) {
    body = (
      <ErrorState
        className="avail-state"
        title="Your availability could not be loaded."
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    body = <LoadingSpinner label="Loading your availability…" className="avail-state" />;
  }

  return (
    <Card
      title="My availability"
      subtitle="Select a slot to switch it between available and busy. The scheduler never places you in a busy slot."
    >
      {body}
    </Card>
  );
}

interface AvailabilityEditorProps {
  teacherId: string;
  rows: readonly Availability[];
}

/** Slots the server accepted, valid while the loaded rows are still the same object. */
interface ConfirmedSlots {
  rows: readonly Availability[];
  slots: AvailableSlots;
}

function isFocusLost(): boolean {
  const active = document.activeElement;
  return (
    active === null ||
    active === document.body ||
    (active instanceof HTMLButtonElement && active.disabled)
  );
}

function AvailabilityEditor({ teacherId, rows }: AvailabilityEditorProps) {
  const toast = useToast();
  const replace = useReplaceAvailability();
  const errorId = useId();
  const gridWrap = useRef<HTMLDivElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const latestRows = useRef(rows);

  // After a successful submit whose refetch failed, the accepted slots stay the baseline
  // until fresh rows arrive (otherwise the grid would jump back to the old availability).
  const [confirmed, setConfirmed] = useState<ConfirmedSlots | null>(null);
  const fromRows = useMemo(() => buildAvailableSlots(rows, DAYS, SLOTS), [rows]);
  const saved = confirmed?.rows === rows ? confirmed.slots : fromRows;

  // null = no edits, the grid follows the saved availability.
  const [draft, setDraft] = useState<AvailableSlots | null>(null);
  const [triedEmpty, setTriedEmpty] = useState(false);

  const current = draft ?? saved;
  const dirty = draft !== null && !sameSlots(draft, saved);
  const count = countAvailable(current, DAYS, SLOTS);
  const showEmptyError = triedEmpty && count === 0;

  useEffect(() => {
    latestRows.current = rows;
  }, [rows]);

  // The grid and Submit are disabled while saving; give focus back once they are enabled.
  useEffect(() => {
    if (replace.isPending || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (!isFocusLost()) return;
    const button = submitButton.current;
    if (button && !button.disabled) {
      button.focus();
      return;
    }
    gridWrap.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  }, [replace.isPending]);

  const toggle = useCallback(
    (key: SlotKey) => {
      setTriedEmpty(false);
      setDraft((prev) => toggleSlot(prev ?? saved, key));
    },
    [saved],
  );

  function submit() {
    const slots = serializeAvailability(current, DAYS, SLOTS);
    if (!availabilitySubmissionSchema.safeParse(slots).success) {
      setTriedEmpty(true);
      return;
    }
    setTriedEmpty(false);
    const submitted = current;
    restoreFocus.current = true;
    replace.mutate(
      { teacher_id: teacherId, slots },
      {
        // The hook refetches the availability before this runs. If that refetch failed,
        // the rows are unchanged and the submitted slots become the saved state.
        onSuccess: () => {
          setConfirmed({ rows: latestRows.current, slots: submitted });
          setDraft(null);
          toast.show({
            tone: 'success',
            title: 'Availability submitted',
            message: `${slots.length} of ${TOTAL_SLOTS} slots available. The scheduler will use them.`,
          });
        },
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: 'Availability not submitted',
            message: actionErrorMessage(error, SUBMIT_ERROR_MESSAGES),
          }),
      },
    );
  }

  return (
    <>
      <div className="avail-count" aria-live="polite">
        <Pill tone="blue">{`${count} of ${TOTAL_SLOTS} slots available`}</Pill>
      </div>
      <div className="avail-grid-scroll" ref={gridWrap}>
        <AvailabilityGrid
          days={DAYS}
          slots={SLOTS}
          available={current}
          onToggle={toggle}
          label="My availability"
          disabled={replace.isPending}
        />
      </div>
      <div className="avail-actions">
        <Button
          ref={submitButton}
          variant="primary"
          onClick={submit}
          disabled={!dirty}
          loading={replace.isPending}
          loadingText="Submitting…"
          aria-describedby={showEmptyError ? errorId : undefined}
        >
          Submit availability
        </Button>
        <span className="avail-legend">
          <span className="avail-legend__item">
            <span className="avail-legend__swatch avail-legend__swatch--yes" aria-hidden="true" />
            Available
          </span>
          <span className="avail-legend__item">
            <span className="avail-legend__swatch avail-legend__swatch--no" aria-hidden="true" />
            Busy
          </span>
        </span>
        {dirty && <span className="avail-unsaved">You have unsaved changes.</span>}
      </div>
      {showEmptyError && (
        <p id={errorId} role="alert" className="avail-error">
          {NO_AVAILABLE_SLOT_MESSAGE}
        </p>
      )}
    </>
  );
}
