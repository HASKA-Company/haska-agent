export interface DesktopBridge {
  apiBase: string;
  token: string;
  pickWorkspaceFolder?: () => Promise<string | null>;
  appVersion?: string;
}

declare global {
  interface Window {
    __HASKA_BOOTSTRAP__?: { token: string; apiBase: string };
    haskaDesktop?: DesktopBridge;
  }
}

export function getApiConnection(): { apiBase: string; token: string } {
  if (window.haskaDesktop) {
    return { apiBase: window.haskaDesktop.apiBase, token: window.haskaDesktop.token };
  }
  if (window.__HASKA_BOOTSTRAP__) {
    return window.__HASKA_BOOTSTRAP__;
  }
  return { apiBase: 'http://127.0.0.1:4317', token: '' };
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { apiBase, token } = getApiConnection();
  const res = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function streamSessionTurn(
  sessionId: string,
  message: string,
  onEvent: (event: Record<string, unknown>) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { apiBase, token } = getApiConnection();
  const res = await fetch(`${apiBase}/api/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message }),
    signal,
  });

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const frame = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 2);
      if (!frame.startsWith('data:')) continue;
      const payload = frame.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        onEvent(JSON.parse(payload) as Record<string, unknown>);
      } catch {
        // Ignore non-JSON frames.
      }
    }
  }
}
