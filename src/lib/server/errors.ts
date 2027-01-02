import 'server-only';
import type { ActionResult } from '@/lib/action-result';

/** An error whose message is written for the person using the site. */
export class UserError extends Error {}

/** Run an action body. Only UserError text reaches the browser; the rest is logged. */
export async function respond<T>(body: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await body() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: 'Something went wrong on our side. Please try again.' };
  }
}
