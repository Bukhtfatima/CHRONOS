// "zod/mini" has the same rules as classic Zod at a fraction of the bundle size. The login page
// loads this module first, so it stays on the small build (project performance rules).
import * as z from 'zod/mini';

/**
 * Shared Zod rules. They help the user; the FastAPI backend validates everything again (NFR-19).
 */

export const emailSchema = z.pipe(
  z
    .string()
    .check(
      z.trim(),
      z.minLength(1, 'Enter your email address.'),
      z.maxLength(254, 'Enter a valid email address.'),
    ),
  z.email('Enter a valid email address.'),
);

/**
 * NFR-15 password rule for forms that SET a password (create user, change password):
 * at least 8 characters with 1 uppercase letter, 1 lowercase letter and 1 number.
 */
export const newPasswordSchema = z
  .string()
  .check(
    z.minLength(8, 'Use at least 8 characters.'),
    z.maxLength(128, 'Use at most 128 characters.'),
    z.regex(/[A-Z]/, 'Include at least one uppercase letter.'),
    z.regex(/[a-z]/, 'Include at least one lowercase letter.'),
    z.regex(/[0-9]/, 'Include at least one number.'),
  );

/**
 * Login form. The password is only required here, not checked against NFR-15: the rule is
 * enforced when a password is set, and the login form must not hint at what a valid password
 * looks like. The server gives one generic answer for any wrong combination.
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .check(z.minLength(1, 'Enter your password.'), z.maxLength(128, 'Enter your password.')),
  remember_me: z.boolean(),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
