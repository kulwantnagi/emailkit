'use server';

import { APP_NAME } from '@/lib/config/app';

export async function signUpWithEmail(
  _prevState: { error?: string } | null,
  _formData: FormData
) {
  return {
    error: `Public registration is disabled. Only the Super Admin can invite new team members to ${APP_NAME}.`,
  };
}
