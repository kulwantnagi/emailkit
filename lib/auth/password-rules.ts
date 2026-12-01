/** Shared with client pages, so it must not import anything server-only. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

export interface PasswordValidationResult {
  valid: boolean;
  problem: string | null;
}

/**
 * Validates password strength against SOC 2 CC6.1 and ISO 27001 A.8.5 requirements:
 * - Minimum 10 characters
 * - Maximum 200 characters
 * - Confirmation match check (when confirm is supplied)
 * - At least one lowercase letter
 * - At least one uppercase letter
 * - At least one number
 * - At least one special character
 */
export function validatePasswordStrength(password: unknown, confirm?: unknown): PasswordValidationResult {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return { valid: false, problem: `Use at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { valid: false, problem: `Password is too long (maximum ${MAX_PASSWORD_LENGTH} characters).` };
  }
  if (confirm !== undefined && confirm !== password) {
    return { valid: false, problem: 'The two passwords do not match.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, problem: 'Password must include at least one lowercase letter.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, problem: 'Password must include at least one uppercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, problem: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, problem: 'Password must include at least one special character (e.g. !@#$%^&*).' };
  }
  return { valid: true, problem: null };
}
