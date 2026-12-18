const configuredApiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '');
const defaultApiUrl = import.meta.env.DEV
  ? 'http://localhost:4000/api'
  : 'https://spotify-clone-pjuc.onrender.com/api';
const apiBase = configuredApiUrl
  ? configuredApiUrl.endsWith('/api') ? configuredApiUrl : `${configuredApiUrl}/api`
  : defaultApiUrl;
export const apiOrigin = apiBase.replace(/\/api$/, '');

export function getDeviceId() {
  const key = 'sportify-device-id';
  let deviceId = localStorage.getItem(key);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(key, deviceId);
  }
  return deviceId;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path.startsWith('/') ? path : `/${path}`}`, { ...options, headers });
  } catch {
    throw new Error('Can’t reach the Spotify server. Start the API and try again.');
  }
  const result = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(result.error || `The request failed (${response.status}).`);
  return result as T;
}

export function assetUrl(path: string) {
  return path.startsWith('http') || path.startsWith('blob:') ? path : `${apiOrigin}${path.startsWith('/') ? path : `/${path}`}`;
}
