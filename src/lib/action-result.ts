/**
 * Production builds hide the text of errors thrown by server actions, so
 * actions return their failures as data.
 */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function unwrap<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
