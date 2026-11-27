import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { PasswordInput } from '@/components/FormField/PasswordInput';
import { Modal } from '@/components/Modal/Modal';
import { Select } from '@/components/Select/Select';
import { useToast } from '@/components/Toast/useToast';
import { useCreateUser } from '@/hooks/useUsers';
import type { Department } from '@/types';
import {
  ACCOUNT_ROLES,
  createAccountSchema,
  type CreateAccountFormValues,
} from '@/utils/accountSchemas';
import { actionErrorMessage } from '@/utils/errors';
import { ROLE_LABELS } from '@/utils/labels';

const EMPTY: CreateAccountFormValues = {
  name: '',
  email: '',
  role: 'DEPARTMENT_HEAD',
  department_id: '',
  password: '',
};

export interface AccountFormModalProps {
  open: boolean;
  onClose: () => void;
  departments: readonly Department[];
}

/**
 * "Add account": Department Heads and Administrators (FR-02). The parent remounts it for
 * every opening (key), so the form always starts empty.
 */
export function AccountFormModal({ open, onClose, departments }: AccountFormModalProps) {
  const formId = useId();
  const toast = useToast();
  const createUser = useCreateUser();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CreateAccountFormValues>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: EMPTY,
  });
  const role = useWatch({ control, name: 'role' });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const account = await createUser.mutateAsync({
        name: values.name,
        email: values.email,
        role: values.role,
        department_id: values.role === 'DEPARTMENT_HEAD' ? Number(values.department_id) : null,
        password: values.password,
      });
      toast.show({
        tone: 'success',
        title: 'Account created',
        message: `${account.name} can now sign in with ${account.email}.`,
      });
      onClose();
    } catch (error) {
      setSubmitError(
        actionErrorMessage(error, { 409: 'An account with this email already exists.' }),
      );
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add account"
      description="Department Heads and Administrators. Teacher accounts are created on the Teachers tab of Academic Data."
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
            loadingText="Creating…"
          >
            Create account
          </Button>
        </>
      }
    >
      <form id={formId} className="users-form" onSubmit={onSubmit} noValidate>
        {submitError && (
          <ErrorState title="The account could not be created." message={submitError} />
        )}
        <fieldset className="users-form__fields" disabled={isSubmitting}>
          <legend className="sr-only">New account</legend>
          <FormField label="Name" error={errors.name?.message} required>
            {(field) => (
              <Input {...field} {...register('name')} maxLength={100} autoComplete="off" />
            )}
          </FormField>
          <FormField label="Email" error={errors.email?.message} required>
            {(field) => (
              <Input
                {...field}
                {...register('email')}
                type="email"
                maxLength={254}
                autoComplete="off"
                spellCheck={false}
                placeholder="name@university.edu"
              />
            )}
          </FormField>
          <FormField label="Role" error={errors.role?.message} required>
            {(field) => (
              <Select
                {...field}
                options={ACCOUNT_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                {...register('role')}
              />
            )}
          </FormField>
          {role === 'DEPARTMENT_HEAD' && (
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
          <FormField
            label="Password"
            error={errors.password?.message}
            hint="At least 8 characters with an uppercase letter, a lowercase letter and a number."
            required
          >
            {(field) => (
              <PasswordInput {...field} {...register('password')} autoComplete="new-password" />
            )}
          </FormField>
        </fieldset>
      </form>
    </Modal>
  );
}
