import * as z from 'zod/mini';
import { emailSchema, newPasswordSchema } from '@/utils/validation';

/**
 * Zod rules for the Users page and first-run setup. They help the user; the FastAPI backend
 * validates everything again (NFR-15, NFR-19).
 */

const name = z
  .string()
  .check(
    z.trim(),
    z.minLength(1, 'Enter the name.'),
    z.minLength(2, 'Use at least 2 characters.'),
    z.maxLength(100, 'Use at most 100 characters.'),
  );

/** Accounts created on the Users page. Teacher accounts come from the Teachers tab. */
export const ACCOUNT_ROLES = ['DEPARTMENT_HEAD', 'ADMINISTRATOR'] as const;

export const DEPARTMENT_REQUIRED_MESSAGE = 'Choose the department this Department Head leads.';

export const createAccountSchema = z
  .object({
    name,
    email: emailSchema,
    role: z.enum(ACCOUNT_ROLES, 'Choose a role.'),
    department_id: z.string(),
    password: newPasswordSchema,
  })
  .check(
    z.refine((values) => values.role !== 'DEPARTMENT_HEAD' || /^\d+$/.test(values.department_id), {
      message: DEPARTMENT_REQUIRED_MESSAGE,
      path: ['department_id'],
    }),
  );
export type CreateAccountFormValues = z.infer<typeof createAccountSchema>;

export const PASSWORDS_DIFFER_MESSAGE = 'The passwords do not match.';

/** New password typed twice (reset password, first-run setup). */
const repeatedPassword = {
  password: newPasswordSchema,
  confirm_password: z.string().check(z.minLength(1, 'Enter the password again.')),
};

export const resetPasswordSchema = z.object(repeatedPassword).check(
  z.refine((values) => values.password === values.confirm_password, {
    message: PASSWORDS_DIFFER_MESSAGE,
    path: ['confirm_password'],
  }),
);
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const setupSchema = z.object({ name, email: emailSchema, ...repeatedPassword }).check(
  z.refine((values) => values.password === values.confirm_password, {
    message: PASSWORDS_DIFFER_MESSAGE,
    path: ['confirm_password'],
  }),
);
export type SetupFormValues = z.infer<typeof setupSchema>;

/** Edit an existing account: name, email and (for Heads and Teachers) the department. */
export const editAccountSchema = z
  .object({
    role: z.enum(['ADMINISTRATOR', 'DEPARTMENT_HEAD', 'TEACHER']),
    name,
    email: emailSchema,
    department_id: z.string(),
  })
  .check(
    z.refine((values) => values.role === 'ADMINISTRATOR' || /^\d+$/.test(values.department_id), {
      message: 'Choose a department.',
      path: ['department_id'],
    }),
  );
export type EditAccountFormValues = z.infer<typeof editAccountSchema>;
