const APP_ORIGIN = 'https://zenox.invalid';

export function authRedirect(value: string | null) {
  if (!value?.startsWith('/') || value.startsWith('//')) return '/';
  try {
    const parsed = new URL(value, APP_ORIGIN);
    return parsed.origin === APP_ORIGIN && !parsed.pathname.startsWith('//')
      ? parsed.pathname + parsed.search + parsed.hash
      : '/';
  } catch {
    return '/';
  }
}
