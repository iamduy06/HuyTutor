export function getSsoUrl(): string {
  const envUrl = import.meta.env.SSO_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return '';
}
