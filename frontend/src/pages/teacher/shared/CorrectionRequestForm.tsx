import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { FormField } from '@/components/FormField/FormField';
import { TextArea } from '@/components/FormField/TextArea';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useCreateCorrectionRequest } from '@/hooks/useRequests';
import { CORRECTION_CHANGE_TYPES, type TimetableEntry } from '@/types';
import { errorMessage } from '@/utils/errors';
import { CORRECTION_CHANGE_TYPE_LABELS } from '@/utils/labels';
import { correctionRequestSchema, type CorrectionRequestFormValues } from './correctionSchema';
import { entryLabel } from './useMyTimetable';
import './CorrectionRequestForm.css';

export interface CorrectionRequestFormProps {
  /** The teacher's own entries in the latest published timetable. */
  entries: readonly TimetableEntry[];
  /** Entry to preselect (e.g. the one the teacher clicked on the grid). */
  defaultEntryId?: number;
  /** Called after the request was saved (e.g. to close a modal). */
  onSubmitted?: () => void;
  /** id for the form element, so a button outside the form can submit it. */
  formId?: string;
  /** Hide the built-in "Send request" button when the parent renders its own. */
  hideSubmit?: boolean;
}

const CHANGE_OPTIONS = CORRECTION_CHANGE_TYPES.map((value) => ({
  value,
  label: CORRECTION_CHANGE_TYPE_LABELS[value],
}));

/**
 * "Request a correction" form (FR-61). The request is saved as Pending and the
 * Department Head reviews it. Used on both teacher pages.
 */
export function CorrectionRequestForm({
  entries,
  defaultEntryId,
  onSubmitted,
  formId,
  hideSubmit = false,
}: CorrectionRequestFormProps) {
  const toast = useToast();
  const create = useCreateCorrectionRequest();

  const entryOptions = useMemo(
    () => entries.map((e) => ({ value: String(e.entry_id), label: entryLabel(e) })),
    [entries],
  );
  const initialEntry = String(defaultEntryId ?? entries[0]?.entry_id ?? '');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CorrectionRequestFormValues>({
    resolver: zodResolver(correctionRequestSchema),
    defaultValues: { entry_id: initialEntry, change_type: 'DAY_OR_TIME', description: '' },
  });

  // Follow the preselected entry when the parent changes it.
  useEffect(() => {
    reset((values) => ({ ...values, entry_id: initialEntry }));
  }, [initialEntry, reset]);

  const onSubmit = handleSubmit((values) => {
    const parsed = correctionRequestSchema.parse(values);
    create.mutate(
      {
        entry_id: Number(parsed.entry_id),
        change_type: parsed.change_type,
        description: parsed.description,
      },
      {
        onSuccess: () => {
          toast.show({
            tone: 'success',
            title: 'Request sent',
            message: 'The Department Head will review it.',
          });
          reset({ entry_id: initialEntry, change_type: 'DAY_OR_TIME', description: '' });
          onSubmitted?.();
        },
        onError: (error) =>
          toast.show({ tone: 'error', title: 'Request not sent', message: errorMessage(error) }),
      },
    );
  });

  if (entries.length === 0) {
    return (
      <p className="correction-form__empty">
        You have no classes in the published timetable, so there is nothing to correct.
      </p>
    );
  }

  return (
    <form id={formId} className="correction-form" onSubmit={onSubmit} noValidate>
      <FormField label="Timetable entry" error={errors.entry_id?.message}>
        {(field) => <Select {...field} {...register('entry_id')} options={entryOptions} />}
      </FormField>
      <FormField label="What needs to change?" error={errors.change_type?.message}>
        {(field) => <Select {...field} {...register('change_type')} options={CHANGE_OPTIONS} />}
      </FormField>
      <FormField label="Reason" error={errors.description?.message}>
        {(field) => (
          <TextArea
            {...field}
            {...register('description')}
            rows={4}
            className="correction-form__reason"
            placeholder="Tell the Department Head why this change is needed"
          />
        )}
      </FormField>
      {!hideSubmit && (
        <Button
          type="submit"
          variant="primary"
          fullWidth
          className="correction-form__submit"
          loading={create.isPending}
          loadingText="Sending…"
        >
          Send request
        </Button>
      )}
    </form>
  );
}
