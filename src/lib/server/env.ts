/**
 * Read a required server-side environment variable.
 * Throws instead of returning a fallback: a missing secret must never be
 * silently replaced with a default.
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
