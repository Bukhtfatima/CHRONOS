import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { Icon } from '@/components/Icon/Icon';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useRooms, useTeachers } from '@/hooks/useAcademicData';
import { useUpdateTimetableEntry } from '@/hooks/useTimetables';
import type { Classroom, Teacher, Timetable, TimetableEntry } from '@/types';
import { findEntryConflicts, type EntryConflict } from '@/utils/conflicts';
import { formatDate } from '@/utils/date';
import { actionErrorMessage, serverConflicts } from '@/utils/errors';
import { ShowMoreList } from '../shared/ShowMoreList';
import {
  buildCandidate,
  changedFields,
  createEditEntrySchema,
  dayOptions,
  entryToFormValues,
  LOOKUP_LIST_PARAMS,
  readOnlyReason,
  roomOptions,
  teacherOptions,
  timeOptions,
  type EditEntryFormValues,
  type EditEntryPeriod,
} from './reviewUtils';

export interface EditEntryCardProps {
  /** The entry selected in the draft grid or the entries list, if any. */
  entry: TimetableEntry | undefined;
  /** All entries of the timetable, for the live conflict check. */
  entries: readonly TimetableEntry[];
  /** The timetable being reviewed (status, type and scheduling period). */
  timetable: Pick<Timetable, 'status' | 'timetable_type' | 'start_date' | 'end_date'>;
}

/** id of the card, used to move focus to it after an entry is selected from a list. */
export const EDIT_ENTRY_CARD_ID = 'edit-entry';

/** "SE-361 Software Construction", plus the paper's date for examination timetables. */
function entrySubtitle(entry: TimetableEntry, isExam: boolean): string {
  const name = `${entry.course_code} ${entry.course_title}`;
  return isExam ? `${name} · ${formatDate(entry.date)}` : name;
}

/** "Edit entry" card: changes one entry only (BR-11) after a conflict pre-check (BR-10). */
export function EditEntryCard({ entry, entries, timetable }: EditEntryCardProps) {
  const rooms = useRooms(LOOKUP_LIST_PARAMS);
  const teachers = useTeachers(LOOKUP_LIST_PARAMS);
  const isExam = timetable.timetable_type === 'EXAMINATION';
  const { start_date: periodStart, end_date: periodEnd } = timetable;
  // Exam papers move to any date of the examination period (FR-42).
  const period = useMemo<EditEntryPeriod | undefined>(
    () => (isExam ? { start: periodStart, end: periodEnd } : undefined),
    [isExam, periodStart, periodEnd],
  );

  let body = null;
  if (entry) {
    if (rooms.isPending || teachers.isPending) {
      body = <LoadingSpinner label="Loading rooms and teachers…" />;
    } else if ((rooms.isError && !rooms.data) || (teachers.isError && !teachers.data)) {
      body = (
        <ErrorState
          className="review-card-state"
          title="Rooms and teachers could not be loaded."
          error={rooms.error ?? teachers.error}
          onRetry={() => {
            void rooms.refetch();
            void teachers.refetch();
          }}
        />
      );
    } else {
      body = (
        <EditEntryForm
          key={entry.entry_id}
          entry={entry}
          entries={entries}
          rooms={rooms.data.items}
          teachers={teachers.data.items}
          readOnly={readOnlyReason(timetable.status)}
          period={period}
        />
      );
    }
  }

  return (
    <Card
      id={EDIT_ENTRY_CARD_ID}
      className="review-edit-card"
      // Focusable so the page can move focus here after selecting from a list.
      tabIndex={-1}
      title="Edit entry"
      subtitle={
        entry ? entrySubtitle(entry, isExam) : 'Select an entry in the draft timetable to edit it.'
      }
    >
      {body}
    </Card>
  );
}

interface EditEntryFormProps {
  entry: TimetableEntry;
  entries: readonly TimetableEntry[];
  rooms: readonly Classroom[];
  teachers: readonly Teacher[];
  /** Explanation shown when the timetable cannot be edited. */
  readOnly: string | null;
  /** Examination period: the paper is moved by date within it. Undefined for classes. */
  period: EditEntryPeriod | undefined;
}

const conflictKey = (conflict: EntryConflict, index: number) => `${conflict.type}-${index}`;
const conflictText = (conflict: EntryConflict) => conflict.message;

function EditEntryForm({ entry, entries, rooms, teachers, readOnly, period }: EditEntryFormProps) {
  const toast = useToast();
  const updateEntry = useUpdateTimetableEntry();
  const byDate = period !== undefined;
  const schema = useMemo(() => createEditEntrySchema(period), [period]);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<EditEntryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: entryToFormValues(entry),
    mode: 'onChange',
  });
  const values = useWatch({ control });

  const candidate = useMemo(() => {
    const next = buildCandidate(entry, values, rooms, teachers, byDate);
    // A date outside the examination period is reported by the form and never checked or saved.
    return next && schema.shape.date.safeParse(next.date).success ? next : null;
  }, [entry, values, rooms, teachers, byDate, schema]);
  const conflicts = useMemo(
    () => (candidate ? findEntryConflicts(candidate, entries) : []),
    [candidate, entries],
  );
  const hasChanges = candidate ? Object.keys(changedFields(entry, candidate)).length > 0 : false;
  const saving = updateEntry.isPending;
  const canSave = !readOnly && candidate !== null && hasChanges && conflicts.length === 0;

  const options = useMemo(
    () => ({
      days: dayOptions(entry.day),
      times: timeOptions(entry, byDate ? entries : undefined),
      rooms: roomOptions(rooms, entry),
      teachers: teacherOptions(teachers, entry),
    }),
    [entry, entries, byDate, rooms, teachers],
  );

  const onSubmit = handleSubmit(async (formValues) => {
    const next = buildCandidate(entry, formValues, rooms, teachers, byDate);
    // Validate before saving (BR-10); the server checks again and keeps the original on 409.
    if (readOnly || !next || findEntryConflicts(next, entries).length > 0) return;
    const body = changedFields(entry, next);
    if (Object.keys(body).length === 0) return;
    try {
      await updateEntry.mutateAsync({ entryId: entry.entry_id, body });
      toast.show({
        tone: 'success',
        title: 'Entry updated',
        message: 'The old and new values were recorded in the change history.',
      });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: actionErrorMessage(error, {
          409: 'This change conflicts with another entry. The original entry was kept.',
        }),
        message: serverConflicts(error)[0],
      });
    }
  });

  return (
    <form className="review-edit" onSubmit={onSubmit} noValidate>
      <fieldset className="review-edit__fields" disabled={Boolean(readOnly)}>
        <legend className="sr-only">
          Edit {entry.course_code} {entry.course_title}
        </legend>
        {byDate ? (
          <FormField label="Date" error={errors.date?.message}>
            {(field) => (
              <Input
                {...field}
                type="date"
                min={period?.start}
                max={period?.end}
                {...register('date')}
              />
            )}
          </FormField>
        ) : (
          <FormField label="Day" error={errors.day?.message}>
            {(field) => <Select {...field} options={options.days} {...register('day')} />}
          </FormField>
        )}
        <FormField label="Time" error={errors.slot?.message}>
          {(field) => <Select {...field} options={options.times} {...register('slot')} />}
        </FormField>
        <FormField label="Room" error={errors.room_id?.message}>
          {(field) => <Select {...field} options={options.rooms} {...register('room_id')} />}
        </FormField>
        <FormField label="Teacher" error={errors.teacher_id?.message}>
          {(field) => <Select {...field} options={options.teachers} {...register('teacher_id')} />}
        </FormField>
      </fieldset>

      {readOnly ? (
        <p className="review-note review-edit__note">{readOnly}</p>
      ) : (
        <div aria-live="polite">
          {conflicts.length === 0 ? (
            <div className="review-check review-check--ok">
              <Icon name="tick" className="review-check__icon" />
              <div>
                No conflicts. Saving updates only this entry and records the old and new values in
                the change history.
              </div>
            </div>
          ) : (
            <div className="review-check review-check--bad">
              <Icon name="warn" className="review-check__icon" />
              <div>
                <b>This change has conflicts and cannot be saved.</b>
                <ShowMoreList
                  className="review-check__list"
                  items={conflicts}
                  getKey={conflictKey}
                  renderItem={conflictText}
                  itemLabel="conflicts"
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="review-edit__actions">
        <Button
          type="submit"
          variant="primary"
          className="review-edit__save"
          disabled={!canSave}
          loading={saving}
          loadingText="Saving…"
        >
          Save changes
        </Button>
        <Button
          onClick={() => reset(entryToFormValues(entry))}
          disabled={Boolean(readOnly) || saving}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
