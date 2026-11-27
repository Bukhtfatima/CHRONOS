import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { PasswordInput } from '@/components/FormField/PasswordInput';
import { Icon } from '@/components/Icon/Icon';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSetupStatus } from '@/hooks/useSetupStatus';
import { FullPageLoader } from '@/routes/ProtectedRoute';
import { HOME_BY_ROLE, PATHS } from '@/routes/paths';
import { setupSchema, type SetupFormValues } from '@/utils/accountSchemas';
import { actionErrorMessage } from '@/utils/errors';
import '../LoginPage/LoginPage.css';

/**
 * First-run setup: on an empty database, creates the first Administrator and signs them in.
 * The server closes setup for good as soon as any account exists (409).
 */
export function SetupPage() {
  useDocumentTitle('Set up CHRONOS');
  const { status, role, setup } = useAuth();
  const navigate = useNavigate();
  const setupStatus = useSetupStatus();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupFormValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: { name: '', email: '', password: '', confirm_password: '' },
  });

  if (status === 'authenticated' && role) return <Navigate to={HOME_BY_ROLE[role]} replace />;
  if (setupStatus.isPending) return <FullPageLoader label="Checking CHRONOS…" />;
  if (setupStatus.data && !setupStatus.data.needs_setup) {
    return <Navigate to={PATHS.login} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      const admin = await setup({
        name: values.name,
        email: values.email,
        password: values.password,
      });
      navigate(HOME_BY_ROLE[admin.role], { replace: true });
    } catch (error) {
      setSubmitError(
        actionErrorMessage(error, {
          409: 'CHRONOS is already set up. Sign in with your account.',
        }),
      );
    }
  });

  return (
    <div className="login">
      <aside className="login__intro" aria-label="About CHRONOS">
        <div className="login__brand">
          <span className="login__logo" aria-hidden="true">
            <Icon name="clock" />
          </span>
          CHRONOS
        </div>
        <p className="login__headline">
          Welcome.
          <br />
          Let’s set things up.
        </p>
        <p className="login__lead">
          Create the first Administrator account. The Administrator then adds departments,
          Department Heads, teachers, rooms and courses, or imports them from Excel.
        </p>
      </aside>

      <main className="login__panel">
        <div className="login__card">
          <h1 className="login__title">First-run setup</h1>
          <p className="login__subtitle">
            This page is only available until the first account exists.
          </p>

          {(submitError || setupStatus.isError) && (
            <ErrorState
              className="login__alert"
              title="Setup could not be completed."
              message={submitError ?? 'Please try again in a moment.'}
              error={setupStatus.isError ? setupStatus.error : undefined}
            />
          )}

          <form onSubmit={onSubmit} noValidate aria-busy={isSubmitting || undefined}>
            <fieldset className="login__fields" disabled={isSubmitting}>
              <legend className="sr-only">Administrator account</legend>
              <FormField label="Your name" error={errors.name?.message} className="login__first">
                {(field) => (
                  <Input {...field} {...register('name')} autoComplete="name" maxLength={100} />
                )}
              </FormField>
              <FormField label="Email" error={errors.email?.message}>
                {(field) => (
                  <Input
                    {...field}
                    {...register('email')}
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    spellCheck={false}
                    maxLength={254}
                    placeholder="name@university.edu"
                  />
                )}
              </FormField>
              <FormField
                label="Password"
                error={errors.password?.message}
                hint="At least 8 characters with an uppercase letter, a lowercase letter and a number."
              >
                {(field) => (
                  <PasswordInput {...field} {...register('password')} autoComplete="new-password" />
                )}
              </FormField>
              <FormField label="Repeat the password" error={errors.confirm_password?.message}>
                {(field) => (
                  <PasswordInput
                    {...field}
                    {...register('confirm_password')}
                    autoComplete="new-password"
                  />
                )}
              </FormField>
            </fieldset>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              className="login__submit"
              loading={isSubmitting}
              loadingText="Creating account…"
            >
              Create Administrator account
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
