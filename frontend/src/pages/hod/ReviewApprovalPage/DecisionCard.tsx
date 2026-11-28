import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { FormField } from '@/components/FormField/FormField';
import { TextArea } from '@/components/FormField/TextArea';
import { Icon } from '@/components/Icon/Icon';
import { useToast } from '@/components/Toast/useToast';
import {
  useApproveTimetable,
  usePublishTimetable,
  useRejectTimetable,
  useSubmitForReview,
} from '@/hooks/useTimetables';
import { PATHS } from '@/routes/paths';
import type { Timetable } from '@/types';
import { actionErrorMessage } from '@/utils/errors';
import { REJECTION_REASON_MESSAGE, publishedAgoText, rejectionSchema } from './reviewUtils';

export const PUBLISH_LABEL = 'Publish to teachers and students';

type DialogKind = 'approve' | 'reject' | 'publish';
/** Where focus goes after a decision removes the button that opened the dialog. */
type FocusTarget = 'publish' | 'state';

export interface DecisionCardProps {
  timetable: Timetable;
  /** Hard conflicts in the latest report; undefined while it loads or when it failed. */
  conflictCount: number | undefined;
  /** True when the conflict report could not be loaded; Approve stays locked. */
  conflictsFailed?: boolean;
}

/**
 * "Decision" card: approve, reject with a reason (BR-13) and publish (BR-14).
 * Every decision is confirmed in a dialog first; the server enforces the same rules (BR-12).
 */
export function DecisionCard({
  timetable,
  conflictCount,
  conflictsFailed = false,
}: DecisionCardProps) {
  const toast = useToast();
  const hintId = useId();
  const approveNoteId = useId();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [reasonToSend, setReasonToSend] = useState('');
  const publishRef = useRef<HTMLButtonElement>(null);
  const stateRef = useRef<HTMLDivElement>(null);
  const focusAfterClose = useRef<FocusTarget | null>(null);

  // A successful decision unmounts the button that opened the dialog, so the dialog cannot
  // return focus to it. Move focus to the next control (Publish) or the new state instead.
  // The new status can arrive a render after the dialog closes; a disabled Publish button
  // cannot take focus, so keep waiting until it is enabled.
  const { status } = timetable;
  useEffect(() => {
    if (dialog !== null || focusAfterClose.current === null) return;
    if (focusAfterClose.current === 'publish') {
      const button = publishRef.current;
      if (!button || button.disabled) return;
      focusAfterClose.current = null;
      button.focus();
      return;
    }
    focusAfterClose.current = null;
    stateRef.current?.focus();
  }, [dialog, status]);

  const approve = useApproveTimetable();
  const reject = useRejectTimetable();
  const publish = usePublishTimetable();
  const submit = useSubmitForReview();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(rejectionSchema),
    defaultValues: { reason: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const { timetable_id: id, version } = timetable;
  const deciding = status === 'DRAFT' || status === 'PENDING_APPROVAL';
  const canApprove = status === 'PENDING_APPROVAL' && conflictCount === 0;
  const canPublish = status === 'APPROVED';

  // BR-13: an invalid reason shows the field error and never opens the dialog.
  const onReject = handleSubmit((values) => {
    setReasonToSend(values.reason.trim());
    setDialog('reject');
  });

  async function confirmApprove() {
    try {
      await approve.mutateAsync(id);
      focusAfterClose.current = 'publish';
      toast.show({
        tone: 'success',
        title: 'Timetable approved',
        message: 'You can now publish it to teachers and students.',
      });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: actionErrorMessage(error, {
          409: 'This timetable cannot be approved yet. Resolve all conflicts first.',
        }),
      });
    } finally {
      setDialog(null);
    }
  }

  async function confirmReject() {
    try {
      await reject.mutateAsync({ id, reason: reasonToSend });
      reset();
      focusAfterClose.current = 'state';
      toast.show({
        tone: 'success',
        title: 'Timetable rejected',
        message: 'The reason was saved with the decision.',
      });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: actionErrorMessage(error, {
          409: 'This timetable can no longer be rejected.',
          422: REJECTION_REASON_MESSAGE,
        }),
      });
    } finally {
      setDialog(null);
    }
  }

  async function confirmPublish() {
    try {
      await publish.mutateAsync(id);
      focusAfterClose.current = 'state';
      toast.show({ tone: 'success', title: 'Published to teachers and students' });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: actionErrorMessage(error, {
          409: 'Only approved timetables can be published.',
        }),
      });
    } finally {
      setDialog(null);
    }
  }

  async function sendToReview() {
    try {
      await submit.mutateAsync(id);
      toast.show({ tone: 'success', title: 'Sent to review' });
    } catch (error) {
      toast.show({
        tone: 'error',
        title: actionErrorMessage(error, { 409: 'Only drafts can be sent to review.' }),
      });
    }
  }

  let approveNote: ReactNode = null;
  if (status === 'DRAFT') {
    approveNote = (
      <div className="review-decision__note">
        <p id={approveNoteId} className="review-note">
          Send the draft to review first.
        </p>
        <Button
          size="sm"
          onClick={() => void sendToReview()}
          loading={submit.isPending}
          loadingText="Sending…"
        >
          Send to review
        </Button>
      </div>
    );
  } else if (status === 'PENDING_APPROVAL' && conflictCount === undefined) {
    approveNote = (
      <p id={approveNoteId} className="review-note review-decision__note">
        {conflictsFailed
          ? 'The conflict report could not be loaded. Approve unlocks once it loads.'
          : 'Checking for conflicts…'}
      </p>
    );
  } else if (status === 'PENDING_APPROVAL' && conflictCount !== undefined && conflictCount > 0) {
    approveNote = (
      <p id={approveNoteId} className="review-note review-decision__note">
        Resolve all conflicts before approving.
      </p>
    );
  }

  return (
    <Card
      className="review-decision"
      title="Decision"
      subtitle="Approve this draft or reject it with a reason. Only a Department Head can decide."
    >
      {deciding && (
        <form noValidate onSubmit={onReject}>
          <FormField
            label="Rejection reason"
            labelNote="(required to reject)"
            error={errors.reason?.message}
          >
            {(field) => (
              <TextArea
                {...field}
                placeholder="e.g. Two papers overlap for batch 2023"
                {...register('reason')}
              />
            )}
          </FormField>
          <div className="review-decision__buttons">
            <Button
              variant="success"
              className="review-decision__button"
              disabled={!canApprove}
              aria-describedby={approveNote ? approveNoteId : undefined}
              onClick={() => setDialog('approve')}
            >
              Approve
            </Button>
            <Button type="submit" variant="danger" className="review-decision__button">
              Reject
            </Button>
          </div>
          {approveNote}
        </form>
      )}

      {status === 'APPROVED' && (
        <div
          ref={stateRef}
          tabIndex={-1}
          className="review-check review-check--ok review-decision__state"
        >
          <Icon name="tick" className="review-check__icon" />
          <div>Approved. Ready to publish to teachers and students.</div>
        </div>
      )}

      {status === 'PUBLISHED' && (
        <div
          ref={stateRef}
          tabIndex={-1}
          className="review-check review-check--ok review-decision__state"
          role="status"
        >
          <Icon name="tick" className="review-check__icon" />
          <div>
            <b>{publishedAgoText(timetable.published_at)}</b>
            <div>Teachers and students can see this version.</div>
          </div>
        </div>
      )}

      {status === 'REJECTED' && (
        <div
          ref={stateRef}
          tabIndex={-1}
          className="review-check review-check--bad review-decision__state"
          role="status"
        >
          <Icon name="warn" className="review-check__icon" />
          <div>
            <b>Rejected.</b> This version will not be published.{' '}
            <Link to={PATHS.departmentHead.generate} className="review-link">
              Generate a new draft
            </Link>
          </div>
        </div>
      )}

      {status !== 'PUBLISHED' && status !== 'REJECTED' && (
        <>
          <Button
            ref={publishRef}
            variant={canPublish ? 'primary' : 'ghost'}
            fullWidth
            className="review-decision__publish"
            disabled={!canPublish}
            aria-describedby={canPublish ? undefined : hintId}
            onClick={() => setDialog('publish')}
          >
            {PUBLISH_LABEL}
          </Button>
          {!canPublish && (
            <p id={hintId} className="review-decision__hint">
              Publishing unlocks after approval.
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={dialog === 'approve'}
        title="Approve this timetable?"
        description={`Version ${version} will be approved. You can then publish it to teachers and students.`}
        confirmLabel="Approve"
        loadingLabel="Approving…"
        confirmVariant="success"
        loading={approve.isPending}
        onConfirm={() => void confirmApprove()}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        title="Reject this timetable?"
        description={`Version ${version} will be rejected and cannot be published. This reason is saved with the decision:`}
        confirmLabel="Reject"
        loadingLabel="Rejecting…"
        confirmVariant="danger"
        loading={reject.isPending}
        onConfirm={() => void confirmReject()}
        onCancel={() => setDialog(null)}
      >
        <blockquote className="review-quote">“{reasonToSend}”</blockquote>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'publish'}
        title="Publish to teachers and students?"
        description={`Version ${version} becomes visible to teachers and on the public student page. It replaces the currently published version for students.`}
        confirmLabel="Publish"
        loadingLabel="Publishing…"
        loading={publish.isPending}
        onConfirm={() => void confirmPublish()}
        onCancel={() => setDialog(null)}
      />
    </Card>
  );
}
