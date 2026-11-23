import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Pill } from '@/components/Pill/Pill';
import { useToast } from '@/components/Toast/useToast';
import { useCorrectionRequests, useDecideCorrectionRequest } from '@/hooks/useRequests';
import type { CorrectionRequest, CorrectionStatus } from '@/types';
import { actionErrorMessage } from '@/utils/errors';
import { PENDING_REQUEST_PARAMS, remarkSchema } from './reviewUtils';

type Decision = Exclude<CorrectionStatus, 'PENDING'>;

export interface CorrectionRequestsCardProps {
  /** Called after a request is accepted, so the page can open its entry for editing. */
  onAccepted?: (request: CorrectionRequest) => void;
}

/** "Teacher correction requests" card (FR-63 – FR-65): accept or reject with a remark. */
export function CorrectionRequestsCard({ onAccepted }: CorrectionRequestsCardProps) {
  const query = useCorrectionRequests(PENDING_REQUEST_PARAMS);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Id of the request just decided; its row (and the focused button) is about to disappear.
  const decidedRef = useRef<CorrectionRequest['request_id'] | null>(null);
  const [decisions, setDecisions] = useState(0);

  const handleDecided = useCallback(
    (request: CorrectionRequest, status: Decision) => {
      decidedRef.current = request.request_id;
      setDecisions((n) => n + 1);
      if (status === 'ACCEPTED') onAccepted?.(request);
    },
    [onAccepted],
  );

  // Keep keyboard focus in the card after a decision: the next request's remark, or the
  // card body when none is left. Focus is only moved if it is still in this card (or lost).
  useEffect(() => {
    const decided = decidedRef.current;
    const container = bodyRef.current;
    if (decided === null || !container) return;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-request-id]'));
    const decidedRowShown = rows.some((row) => row.dataset.requestId === String(decided));
    if (!decidedRowShown) decidedRef.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !container.contains(active)) return;
    const next = rows.find((row) => row.dataset.requestId !== String(decided));
    (next?.querySelector<HTMLInputElement>('input') ?? container).focus();
  }, [decisions, query.data]);

  let body;
  if (query.isPending) {
    body = <LoadingSpinner label="Loading correction requests…" />;
  } else if (query.isError && !query.data) {
    body = (
      <ErrorState
        className="review-card-state"
        title="Correction requests could not be loaded."
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const pending = query.data.filter((r) => r.status === 'PENDING');
    body =
      pending.length === 0 ? (
        <EmptyState compact icon="msg" title="No pending correction requests." />
      ) : (
        <ul className="review-reqs">
          {pending.map((request) => (
            <CorrectionRequestRow
              key={request.request_id}
              request={request}
              onDecided={handleDecided}
            />
          ))}
        </ul>
      );
  }

  return (
    <Card id="correction-requests" title="Teacher correction requests">
      <div ref={bodyRef} tabIndex={-1} className="review-reqs-body">
        {body}
      </div>
    </Card>
  );
}

interface CorrectionRequestRowProps {
  request: CorrectionRequest;
  onDecided: (request: CorrectionRequest, status: Decision) => void;
}

function CorrectionRequestRow({ request, onDecided }: CorrectionRequestRowProps) {
  const toast = useToast();
  const decide = useDecideCorrectionRequest();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(remarkSchema),
    defaultValues: { remark: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const teacher = request.teacher_name ?? 'Teacher';
  const busyWith = decide.isPending ? decide.variables.body.status : null;

  // FR-64: a remark is required for either decision.
  const decideWith = (status: Decision) =>
    handleSubmit(async ({ remark }) => {
      try {
        await decide.mutateAsync({
          id: request.request_id,
          body: { status, response: remark.trim() },
        });
        toast.show({
          tone: 'success',
          title: status === 'ACCEPTED' ? 'Request accepted' : 'Request rejected',
          message: `${teacher} can see your remark.`,
        });
        onDecided(request, status);
      } catch (error) {
        toast.show({
          tone: 'error',
          title: actionErrorMessage(error, {
            409: 'This request was already decided.',
            422: 'Add a remark before deciding.',
          }),
        });
      }
    });

  return (
    <li className="review-req" data-request-id={request.request_id}>
      <div className="review-req__top">
        <b>{teacher}</b>
        <Pill tone="amber">Pending</Pill>
      </div>
      <p className="review-req__text">{request.description}</p>
      {request.entry_label && <p className="review-req__entry">{request.entry_label}</p>}
      <form className="review-req__actions" noValidate onSubmit={(e) => e.preventDefault()}>
        <FormField
          className="review-req__field"
          label={`Response remark for ${teacher}`}
          labelHidden
          error={errors.remark?.message}
        >
          {(field) => (
            <Input
              {...field}
              className="review-req__remark"
              placeholder="Add a response remark…"
              autoComplete="off"
              {...register('remark')}
            />
          )}
        </FormField>
        <Button
          size="sm"
          variant="success"
          onClick={() => void decideWith('ACCEPTED')()}
          disabled={decide.isPending}
          loading={busyWith === 'ACCEPTED'}
          aria-label={`Accept request from ${teacher}`}
        >
          Accept
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => void decideWith('REJECTED')()}
          disabled={decide.isPending}
          loading={busyWith === 'REJECTED'}
          aria-label={`Reject request from ${teacher}`}
        >
          Reject
        </Button>
      </form>
    </li>
  );
}
