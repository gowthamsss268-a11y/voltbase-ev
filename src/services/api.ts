const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

let inMemoryToken: string | null = null;
let hasActiveSession = false;
let unauthorizedHandler: (() => void) | null = null;

export function setApiToken(token: string | null, authenticated = Boolean(token)) {
  inMemoryToken = token;
  hasActiveSession = authenticated;
}

export function getApiToken(): string | null {
  return inMemoryToken;
}

export function registerUnauthorizedHandler(cb: () => void) {
  unauthorizedHandler = cb;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError('Network request failed. Please check your connection and try again.', 0);
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) || `Request failed (${response.status})`;

    if (
      response.status === 401 &&
      (inMemoryToken || hasActiveSession) &&
      !path.includes('/auth/login') &&
      !path.includes('/auth/session')
    ) {
      inMemoryToken = null;
      hasActiveSession = false;
      unauthorizedHandler?.();
    }

    throw new ApiError(errMsg, response.status, data);
  }

  return data as T;
}
