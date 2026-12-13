import { mockApiFetch, mockDownloadFile } from './mockApi';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export const USE_MOCK_API =
  import.meta.env.VITE_USE_MOCK === 'true' ||
  (API_BASE === '' && import.meta.env.VITE_USE_MOCK !== 'false');

export function getStoredToken() {
  return localStorage.getItem('librix_token') || sessionStorage.getItem('librix_token');
}

export function setStoredToken(token, rememberMe = true) {
  localStorage.removeItem('librix_token');
  sessionStorage.removeItem('librix_token');
  if (token) {
    if (rememberMe) {
      localStorage.setItem('librix_token', token);
    } else {
      sessionStorage.setItem('librix_token', token);
    }
  }
}

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch(path, options = {}) {
  const token = getStoredToken();

  if (USE_MOCK_API) {
    try {
      return await mockApiFetch(path, options, token);
    } catch (err) {
      throw new ApiError(
        err?.message || 'Request failed. Please try again.',
        err?.status || 400,
        err?.data || null
      );
    }
  }

  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    ...options,
    headers,
    body:
      options.body && !(options.body instanceof FormData) && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  if (response.status === 204) {
    return null;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => null);
  }

  if (!response.ok) {
    let message = 'Request failed. Please try again.';
    if (data && typeof data === 'object') {
      if (typeof data.detail === 'string') {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        message = data.detail.map((d) => d.msg || JSON.stringify(d)).join(' ');
      }
    }
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export async function downloadFile(path, filename) {
  const token = getStoredToken();

  if (USE_MOCK_API) {
    return mockDownloadFile(path, filename, token);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('Failed to download file.');
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
