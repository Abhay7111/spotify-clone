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

export type UploadProgress = { loaded: number; total: number; remaining: number; percent: number };

export function apiUploadRequest<T>(
  path: string,
  method: 'POST' | 'PATCH',
  body: FormData,
  token?: string | null,
  onProgress?: (progress: UploadProgress) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let lastProgress: UploadProgress | null = null;
    request.open(method, `${apiBase}${path.startsWith('/') ? path : `/${path}`}`);
    if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return;
      lastProgress = {
        loaded: event.loaded,
        total: event.total,
        remaining: Math.max(0, event.total - event.loaded),
        percent: Math.min(100, Math.round((event.loaded / event.total) * 100)),
      };
      onProgress?.(lastProgress);
    });
    request.addEventListener('load', () => {
      let result: { error?: string };
      try {
        const parsed: unknown = JSON.parse(request.responseText);
        result = parsed && typeof parsed === 'object' ? parsed as { error?: string } : {};
      } catch {
        result = {};
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(result.error || `The request failed (${request.status}).`));
        return;
      }
      if (lastProgress) onProgress?.({ ...lastProgress, loaded: lastProgress.total, remaining: 0, percent: 100 });
      resolve(result as T);
    });
    request.addEventListener('error', () => reject(new Error('Can’t reach the Spotify server. Start the API and try again.')));
    request.addEventListener('abort', () => reject(new Error('The upload was cancelled.')));
    request.send(body);
  });
}

export function assetUrl(path: string) {
  return path.startsWith('http') || path.startsWith('blob:') ? path : `${apiOrigin}${path.startsWith('/') ? path : `/${path}`}`;
}
