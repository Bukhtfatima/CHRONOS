import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { INVALID_LOGIN_MESSAGE, isApiError } from '@/api';
import { Button } from '@/components/Button/Button';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { FormField } from '@/components/FormField/FormField';
import { Input } from '@/components/FormField/Input';
import { PasswordInput } from '@/components/FormField/PasswordInput';
import { Icon, type IconName } from '@/components/Icon/Icon';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useSetupStatus } from '@/hooks/useSetupStatus';
import { PATHS, postLoginPath } from '@/routes/paths';
import type { LoginRequest } from '@/types';
import { ROLE_LABELS } from '@/utils/labels';
import { loginSchema, type LoginFormValues } from '@/utils/validation';
import './LoginPage.css';

const FEATURES: Array<{ icon: IconName; title: string; text: string }> = [
  {
    icon: 'shield',
    title: 'Conflict-free by design',
    text: 'Student, teacher, classroom and time-slot clashes are caught before anything is published.',
  },
  {
    icon: 'up',
    title: 'Import once, schedule anywhere',
    text: 'Upload academic data from Excel and see validation feedback row by row.',
  },
  {
    icon: 'check',
    title: 'You stay in control',
    text: 'Review, edit single entries, approve or reject, then publish for teachers and students.',
  },
];

const SIGN_OUT_MESSAGES = {
  idle: 'You were signed out after 15 minutes of inactivity.',
  expired: 'Your session has ended. Please sign in again.',
} as const;

type SubmitError = { kind: 'invalid' } | { kind: 'other'; error: unknown };

/** Login page (FR-01, Figure 1): default, invalid-login and signing-in states. */
export function LoginPage() {
  useDocumentTitle('Sign in');
  const { status, role, login, signOutReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [demoSigningIn, setDemoSigningIn] = useState(false);
  const demoHeadingId = useId();
  // A fresh installation has no accounts yet: send the first visitor to first-run setup.
  const setupStatus = useSetupStatus(status === 'unauthenticated');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', remember_me: false },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const from = (location.state as { from?: unknown } | null)?.from;

  if (setupStatus.data?.needs_setup) return <Navigate to={PATHS.setup} replace />;

  // Already signed in: go straight to the user's own dashboard.
  if (status === 'authenticated' && role) {
    return <Navigate to={postLoginPath(role, from)} replace />;
  }

  const signIn = async (credentials: LoginRequest) => {
    setSubmitError(null);
    try {
      const user = await login(credentials);
      navigate(postLoginPath(user.role, from), { replace: true });
    } catch (error) {
      const invalid = isApiError(error) && error.message === INVALID_LOGIN_MESSAGE;
      setSubmitError(invalid ? { kind: 'invalid' } : { kind: 'other', error });
    }
  };

  const onSubmit = handleSubmit((values) =>
    signIn({ email: values.email, password: values.password, remember_me: values.remember_me }),
  );

  // Public showcase only: the server lists shared demo logins (DEMO_MODE).
  const demo = setupStatus.data?.demo;
  const signInAsDemo = async (email: string) => {
    if (!demo) return;
    setDemoSigningIn(true);
    try {
      await signIn({ email, password: demo.password, remember_me: false });
    } finally {
      setDemoSigningIn(false);
    }
  };

  const invalidLogin = submitError?.kind === 'invalid';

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
          Timetables that
          <br />
          schedule themselves.
        </p>
        <p className="login__lead">
          Smart examination and class timetable management for university departments.
        </p>
        <ul className="login__features">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="login__feature">
              <span className="login__feature-icon" aria-hidden="true">
                <Icon name={feature.icon} size={18} />
              </span>
              <span>
                <b>{feature.title}</b>
                <span className="login__feature-text">{feature.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="login__footer">
          University of Sindh · Faculty of Engineering and Technology
          <br />
          BS Software Engineering · Software Construction and Development
        </p>
      </aside>

      <main className="login__panel">
        <div className="login__card">
          <h1 className="login__title">Sign in</h1>
          <p className="login__subtitle">Use your university account to open your dashboard.</p>

          {signOutReason && signOutReason !== 'user' && !submitError && (
            <p className="login__notice" role="status">
              <Icon name="info" />
              {SIGN_OUT_MESSAGES[signOutReason]}
            </p>
          )}

          {submitError && (
            <ErrorState
              className="login__alert"
              title={invalidLogin ? 'Incorrect email or password.' : 'Sign-in failed.'}
              message={
                invalidLogin
                  ? 'Please check your details and try again.'
                  : 'Please try again in a moment.'
              }
              error={submitError.kind === 'other' ? submitError.error : undefined}
            />
          )}

          <form onSubmit={onSubmit} noValidate aria-busy={isSubmitting || undefined}>
            <fieldset className="login__fields" disabled={isSubmitting}>
              <legend className="sr-only">Your account</legend>
              <FormField label="Email" error={errors.email?.message} className="login__first">
                {(field) => (
                  <Input
                    {...field}
                    {...register('email')}
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    spellCheck={false}
                    placeholder="name@university.edu"
                    invalid={Boolean(errors.email) || invalidLogin}
                  />
                )}
              </FormField>
              <FormField label="Password" error={errors.password?.message}>
                {(field) => (
                  <PasswordInput
                    {...field}
                    {...register('password')}
                    placeholder="Enter your password"
                    invalid={Boolean(errors.password) || invalidLogin}
                  />
                )}
              </FormField>
              <label className="login__remember">
                <input type="checkbox" {...register('remember_me')} />
                Keep me signed in on this device
              </label>
            </fieldset>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              className="login__submit"
              loading={isSubmitting}
              loadingText="Signing in…"
            >
              Sign in
            </Button>
          </form>

          {demo && (
            <section className="login__demo" aria-labelledby={demoHeadingId}>
              <h2 id={demoHeadingId} className="login__demo-title">
                Try the demo
              </h2>
              <p className="login__demo-text">
                Sign in with one click. The demo data is reset every night.
              </p>
              <div className="login__demo-list">
                {demo.accounts.map((account) => (
                  <Button
                    key={account.email}
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={isSubmitting || demoSigningIn}
                    onClick={() => void signInAsDemo(account.email)}
                  >
                    {ROLE_LABELS[account.role]} · {account.name}
                  </Button>
                ))}
              </div>
              <p className="login__demo-text">
                Password for every demo account: <code>{demo.password}</code>
              </p>
            </section>
          )}

          <p className="login__help">
            Forgot your password? Contact your department administrator.
          </p>
          <hr className="login__divider" />
          <p className="login__roles-intro">Your dashboard opens automatically for your role</p>
          <p className="login__roles">
            <span>● Administrator</span>
            <span>● Department Head</span>
            <span>● Teacher</span>
          </p>
        </div>

        <Link to={PATHS.publicTimetables} className="login__student">
          <Icon name="cal" />
          <span>
            <b>Student?</b>
            <span className="login__student-text">View published timetables. No login needed.</span>
          </span>
          <span className="login__student-cta" aria-hidden="true">
            View timetables →
          </span>
        </Link>
      </main>
    </div>
  );
}
