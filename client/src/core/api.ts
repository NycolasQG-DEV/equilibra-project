/**
 * Cliente HTTP tipado para consumo da API REST
 */

export class ApiError extends Error {
  status: number;
  data?: unknown;

  constructor(message: string, status = 500, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `/api${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const token = localStorage.getItem('equilibra_token');
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const activeOrgId = localStorage.getItem('equilibra_org_id');
  if (activeOrgId && !headers.has('X-Organization-Id')) {
    headers.set('X-Organization-Id', activeOrgId);
  }

  let response: Response;
  try {
    response = await fetch(url, { ...options, headers, credentials: 'include' });
  } catch {
    throw new ApiError('Erro de conexão com o servidor. Verifique se ele está ativo e tente novamente.', 0);
  }

  if (response.status === 204) {
    return {} as T;
  }

  let body: any;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errorMsg = body?.error || body?.message || `Erro HTTP ${response.status}`;
    throw new ApiError(errorMsg, response.status, body);
  }

  return body as T;
}

export function get<T>(endpoint: string): Promise<T> {
  return request<T>(endpoint, { method: 'GET' });
}

export function post<T>(endpoint: string, data?: unknown): Promise<T> {
  return request<T>(endpoint, {
    method: 'POST',
    body: data ? JSON.stringify(data) : undefined,
  });
}

export function put<T>(endpoint: string, data?: unknown): Promise<T> {
  return request<T>(endpoint, {
    method: 'PUT',
    body: data ? JSON.stringify(data) : undefined,
  });
}

export function del<T>(endpoint: string): Promise<T> {
  return request<T>(endpoint, { method: 'DELETE' });
}

export async function downloadFile(endpoint: string, fallbackName: string): Promise<void> {
  const url = endpoint.startsWith('http') ? endpoint : `/api${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const headers = new Headers();
  const token = localStorage.getItem('equilibra_token');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const activeOrgId = localStorage.getItem('equilibra_org_id');
  if (activeOrgId) headers.set('X-Organization-Id', activeOrgId);

  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers, credentials: 'include' });
  } catch {
    throw new ApiError('Erro de conexão ao baixar o arquivo. Tente novamente.', 0);
  }
  if (!response.ok) {
    throw new ApiError(`Erro ao baixar arquivo (HTTP ${response.status})`, response.status);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fallbackName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
