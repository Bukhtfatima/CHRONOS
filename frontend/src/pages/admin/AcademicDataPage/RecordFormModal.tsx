import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm, type DefaultValues, type FieldValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { isApiError } from '@/api/client';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Modal } from '@/components/Modal/Modal';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useCreateResource, useUpdateResource, type ResourceEntity } from '@/hooks/useAcademicData';
import { queryKeys } from '@/hooks/queryKeys';
import { capitalize, saveErrorMessage, type Lookups, type TabId } from './academicUtils';
import type { FormMode } from './schemas';
import type { FieldDef, FormContext, TabConfig } from './tabs';
import { neededLookups, type AcademicLookups } from './useAcademicLookups';

export interface RecordFormModalProps<R extends TabId, V extends FieldValues> {
  config: TabConfig<R, V>;
  /** The record to edit. Leave out to add a new record. */
  record?: ResourceEntity<R>;
  /** Departments, courses and teachers for the select options. */
  lookups: AcademicLookups;
  /** Starting values for a new record (e.g. the department chosen in the filter). */
  context: FormContext;
  onClose: () => void;
}

/**
 * "Add student" / "Edit student" dialog (FR-06 – FR-13). Validates with the tab's Zod schema,
 * then creates or updates through the API. The server validates everything again.
 */
export function RecordFormModal<R extends TabId, V extends FieldValues>({
  config,
  record,
  lookups,
  context,
  onClose,
}: RecordFormModalProps<R, V>) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const formId = `record-form-${useId()}`;
  const mode: FormMode = record ? 'edit' : 'create';
  const create = useCreateResource(config.id);
  const update = useUpdateResource(config.id);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const saving = create.isPending || update.isPending;
  const noun = capitalize(config.singular);
  // Only the lists this tab's form uses (e.g. a failed teacher list never blocks a student).
  const needed = neededLookups(lookups, config.lookups);

  async function save(values: V) {
    setSubmitError(null);
    try {
      if (record) {
        await update.mutateAsync({ id: config.getId(record), body: config.toUpdateBody(values) });
      } else {
        await create.mutateAsync(config.toCreateBody(values));
      }
      toast.show({ tone: 'success', title: `${noun} ${record ? 'updated' : 'added'}` });
      onClose();
    } catch (error) {
      // Shown inside the dialog only (an extra error toast would announce it twice).
      setSubmitError(saveErrorMessage(error, config.duplicateMessage));
      // Someone else removed the record: refresh the table behind the dialog.
      if (isApiError(error, 404)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.resource.all(config.id) });
      }
    }
  }

  let body;
  if (needed.isError) {
    body = (
      <ErrorState
        title="The form could not be loaded."
        error={needed.error}
        onRetry={needed.refetch}
      />
    );
  } else if (!needed.isReady) {
    body = <LoadingSpinner label="Loading form…" />;
  } else {
    body = (
      <RecordForm
        formId={formId}
        config={config}
        mode={mode}
        record={record}
        lookups={lookups.lookups}
        context={context}
        disabled={saving}
        onSave={save}
        submitError={submitError}
      />
    );
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      closeOnOverlayClick={!saving}
      title={`${record ? 'Edit' : 'Add'} ${config.singular}`}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={!needed.isReady}
            loading={saving}
            loadingText="Saving…"
          >
            Save
          </Button>
        </>
      }
    >
      {body}
    </Modal>
  );
}

interface RecordFormProps<R extends TabId, V extends FieldValues> {
  formId: string;
  config: TabConfig<R, V>;
  mode: FormMode;
  record: ResourceEntity<R> | undefined;
  lookups: Lookups;
  context: FormContext;
  disabled: boolean;
  onSave: (values: V) => Promise<void>;
  submitError: string | null;
}

function RecordForm<R extends TabId, V extends FieldValues>({
  formId,
  config,
  mode,
  record,
  lookups,
  context,
  disabled,
  onSave,
  submitError,
}: RecordFormProps<R, V>) {
  const schema = useMemo(() => config.schema(mode), [config, mode]);
  // Computed once: the form keeps its own values after the first render.
  const [defaultValues] = useState(() =>
    record ? config.toFormValues(record) : config.emptyValues(context),
  );
  const { register, handleSubmit, formState, getFieldState, setFocus } = useForm<V, unknown, V>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues as DefaultValues<V>,
  });
  const errorRef = useRef<HTMLDivElement>(null);

  const isLocked = (field: FieldDef<V>) => mode === 'edit' && field.idField === true;
  const firstEditable = config.fields.find((field) => !isLocked(field))?.name;

  // Focus the first field the user can change when the dialog opens.
  useEffect(() => {
    if (firstEditable) setFocus(firstEditable);
  }, [firstEditable, setFocus]);

  // The Save button was disabled while saving, which drops focus to <body>: move it to the
  // message so keyboard and screen-reader users land on what went wrong.
  useEffect(() => {
    if (submitError) errorRef.current?.focus();
  }, [submitError]);

  return (
    <form id={formId} className="academic-form" onSubmit={handleSubmit(onSave)} noValidate>
      {submitError && (
        <div ref={errorRef} tabIndex={-1} className="academic-form__error">
          <ErrorState title={`The ${config.singular} could not be saved.`} message={submitError} />
        </div>
      )}
      <fieldset className="academic-form__fields" disabled={disabled}>
        <legend className="sr-only">{`${mode === 'edit' ? 'Edit' : 'Add'} ${config.singular}`}</legend>
        {config.fields.map((field) => {
          if (mode === 'edit' && field.createOnly) return null;
          const locked = isLocked(field);
          const optional =
            field.optional === true || (mode === 'edit' && field.optionalOnEdit === true);
          const hint = (mode === 'edit' ? field.editHint : undefined) ?? field.hint;
          return (
            <FormField
              key={field.name}
              label={field.label}
              error={getFieldState(field.name, formState).error?.message}
              hint={hint}
              optional={optional}
              required={!optional && !locked}
            >
              {(control) =>
                field.kind === 'select' ? (
                  <Select
                    {...control}
                    options={field.options(lookups)}
                    placeholder={field.placeholder}
                    {...register(field.name)}
                  />
                ) : (
                  <Input
                    {...control}
                    type={field.type ?? 'text'}
                    inputMode={field.inputMode}
                    placeholder={field.placeholder}
                    maxLength={field.maxLength}
                    autoComplete={field.autoComplete ?? 'off'}
                    spellCheck={false}
                    readOnly={locked}
                    className={locked ? 'academic-form__readonly' : undefined}
                    {...register(field.name)}
                  />
                )
              }
            </FormField>
          );
        })}
      </fieldset>
    </form>
  );
}
