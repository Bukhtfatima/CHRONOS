import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { Modal } from '@/components/Modal/Modal';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useUpdateUser } from '@/hooks/useUsers';
import type { Department, UpdateUserRequest, UserAccount } from '@/types';
import { editAccountSchema, type EditAccountFormValues } from '@/utils/accountSchemas';
import { actionErrorMessage } from '@/utils/errors';
import { ROLE_LABELS } from '@/utils/labels';

export interface EditAccountModalProps {
  account: UserAccount | null;
  onClose: () => void;
  departments: readonly Department[];
}

/**
 * Edit an account's name, email and department (FR-04), e.g. after a typo or when a
 * Department Head's address changes. The password is changed with "Set password". The parent
 * remounts it per account (key), so the form always starts from the saved values.
 */
export function EditAccountModal({ account, onClose, departments }: EditAccountModalProps) {
  const formId = useId();
  const toast = useToast();
  const updateUser = useUpdateUser();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EditAccountFormValues>({
    resolver: zodResolver(editAccountSchema),
    defaultValues: {
      role: account?.role ?? 'ADMINISTRATOR',
      name: account?.name ?? '',
      email: account?.email ?? '',
      department_id: account?.department_id ? String(account.department_id) : '',
    },
  });
  const hasDepartment = account !== null && account.role !== 'ADMINISTRATOR';

  const onSubmit = handleSubmit(async (values) => {
    if (!account) return;
    setSubmitError(null);
    // Send only what changed.
    const body: UpdateUserRequest = {};
    if (values.name !== account.name) body.name = values.name;
    if (values.email.toLowerCase() !== account.email.toLowerCase()) body.email = values.email;
    if (hasDepartment && Number(values.department_id) !== account.department_id) {
      body.department_id = Number(values.department_id);
    }
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    try {
      const saved = await updateUser.mutateAsync({ id: account.user_id, body });
      toast.show({
        tone: 'success',
        title: 'Account updated',
        message: body.email
          ? `${saved.name} now signs in with ${saved.email}.`
          : `${saved.name} was saved.`,
      });
      onClose();
    } catch (error) {
      setSubmitError(
        actionErrorMessage(error, { 409: 'Another account already uses this email.' }),
      );
    }
  });

  return (
    <Modal
      open={account !== null}
      onClose={onClose}
      title="Edit account"
      description={
        account ? `${ROLE_LABELS[account.role]} · the password does not change.` : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSubmitting}
            loadingText="Saving…"
          >
            Save changes
          </Button>
        </>
      }
    >
      <form id={formId} className="users-form" onSubmit={onSubmit} noValidate>
        {submitError && (
          <ErrorState title="The account could not be saved." message={submitError} />
        )}
        <fieldset className="users-form__fields" disabled={isSubmitting}>
          <legend className="sr-only">Account details</legend>
          <FormField label="Name" error={errors.name?.message} required>
            {(field) => (
              <Input {...field} {...register('name')} maxLength={100} autoComplete="off" />
            )}
          </FormField>
          <FormField
            label="Email"
            error={errors.email?.message}
            hint="Used to sign in. The account keeps its password."
            required
          >
            {(field) => (
              <Input
                {...field}
                {...register('email')}
                type="email"
                maxLength={254}
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </FormField>
          {hasDepartment && (
            <FormField label="Department" error={errors.department_id?.message} required>
              {(field) => (
                <Select
                  {...field}
                  placeholder="Select a department"
                  options={departments.map((d) => ({
                    value: String(d.department_id),
                    label: d.department_name,
                  }))}
                  {...register('department_id')}
                />
              )}
            </FormField>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
