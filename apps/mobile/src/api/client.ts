import * as SecureStore from 'expo-secure-store';
const TOKEN_KEY = 'subtrackers.refresh';
let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;
const apiBase = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
async function refreshAccess(): Promise<string | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refreshToken = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!refreshToken) return null;
    const response = await fetch(`${apiBase}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      accessToken = null;
      return null;
    }
    const payload = (await response.json()) as { accessToken: string; refreshToken: string };
    accessToken = payload.accessToken;
    await SecureStore.setItemAsync(TOKEN_KEY, payload.refreshToken);
    return accessToken;
  })();
  try {
    return await refreshing;
  } finally {
    refreshing = null;
  }
}
export async function api<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  let response = await fetch(`${apiBase}${path}`, { ...options, headers });
  if (response.status === 401 && !path.includes('/auth/')) {
    const token = await refreshAccess();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
      response = await fetch(`${apiBase}${path}`, { ...options, headers });
    }
  }
  if (!response.ok) {
    const error = (await response
      .json()
      .catch(() => ({ error: { message: 'Network request failed' } }))) as {
      error?: { message?: string; code?: string; details?: unknown };
    };
    throw Object.assign(new Error(error.error?.message ?? 'Request failed'), {
      status: response.status,
      code: error.error?.code,
      details: error.error?.details,
    });
  }
  const contentType = response.headers.get('content-type') ?? '';
  return (contentType.includes('json') ? await response.json() : await response.text()) as T;
}
export async function signIn(email: string, password: string) {
  const data = await api<{ accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  accessToken = data.accessToken;
  await SecureStore.setItemAsync(TOKEN_KEY, data.refreshToken);
  return data;
}
export async function signOut() {
  try {
    await api('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({}) });
  } finally {
    accessToken = null;
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}
export async function restoreSession(): Promise<boolean> {
  try {
    return Boolean(await refreshAccess());
  } catch {
    return Boolean(await SecureStore.getItemAsync(TOKEN_KEY));
  }
}
export function setAccessToken(value: string | null) {
  accessToken = value;
}
export const apiOrigin = apiBase;
