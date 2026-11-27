import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { PasswordInput } from '@/components/FormField/PasswordInput';
import { Modal } from '@/components/Modal/Modal';
import { useToast } from '@/components/Toast/useToast';
import { useResetPassword } from '@/hooks/useUsers';
import type { UserAccount } from '@/types';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@/utils/accountSchemas';
import { errorMessage } from '@/utils/errors';

export interface ResetPasswordModalProps {
  account: UserAccount | null;
  onClose: () => void;
}

/**
 * Sets a new password; the server signs that account out everywhere (FR-04).
 * The parent remounts it per account (key), so every opening starts with an empty form.
 */
export function ResetPasswordModal({ account, onClose }: ResetPasswordModalProps) {
  const formId = useId();
  const toast = useToast();
  const resetPassword = useResetPassword();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirm_password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    if (!account) return;
    setSubmitError(null);
    try {
      await resetPassword.mutateAsync({ id: account.user_id, password: values.password });
      toast.show({
        tone: 'success',
        title: 'Password changed',
        message: `${account.name} was signed out everywhere and can sign in with the new password.`,
      });
      onClose();
    } catch (error) {
      setSubmitError(errorMessage(error));
    }
  });

  return (
    <Modal
      open={account !== null}
      onClose={onClose}
      title="Set a new password"
      description={account ? `For ${account.name} (${account.email}).` : undefined}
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
            Set password
          </Button>
        </>
      }
    >
      <form id={formId} className="users-form" onSubmit={onSubmit} noValidate>
        {submitError && (
          <ErrorState title="The password could not be changed." message={submitError} />
        )}
        <fieldset className="users-form__fields" disabled={isSubmitting}>
          <legend className="sr-only">New password</legend>
          <FormField
            label="New password"
            error={errors.password?.message}
            hint="At least 8 characters with an uppercase letter, a lowercase letter and a number."
            required
          >
            {(field) => (
              <PasswordInput {...field} {...register('password')} autoComplete="new-password" />
            )}
          </FormField>
          <FormField label="Repeat the password" error={errors.confirm_password?.message} required>
            {(field) => (
              <PasswordInput
                {...field}
                {...register('confirm_password')}
                autoComplete="new-password"
              />
            )}
          </FormField>
        </fieldset>
      </form>
    </Modal>
  );
}
