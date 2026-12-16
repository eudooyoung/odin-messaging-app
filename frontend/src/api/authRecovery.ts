const REFRESH_PATH = "/auth/refresh";
export const API_URL = import.meta.env.VITE_API_URL;
let pendingRefresh: Promise<Response> | undefined;

const refreshAccessToken = () => {
  pendingRefresh ??= fetch(`${API_URL}${REFRESH_PATH}`, {
    method: "POST",
    credentials: "include",
  }).finally(() => {
    pendingRefresh = undefined;
  });

  return pendingRefresh;
};

function waitForRefresh(refresh: Promise<Response>, signal?: AbortSignal | null) {
  if (!signal) return refresh;

  return new Promise<Response>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    // Cancel this request's wait independently of other requests sharing the refresh.
    void refresh.finally(() => signal.removeEventListener("abort", abort)).then(resolve, reject);
  });
}

type Options = {
  signal?: AbortSignal | null;
  checkDeadline?: () => void;
  onRefresh?: (refresh: Promise<Response>) => void;
  onRefreshUnauthorized?: () => void;
};

export async function withAuthRecovery<T extends { status: number }>(
  path: string,
  send: () => Promise<T>,
  { signal, checkDeadline, onRefresh, onRefreshUnauthorized }: Options,
): Promise<T | Response> {
  const ensureActive = () => {
    checkDeadline?.();
    signal?.throwIfAborted();
  };

  ensureActive();
  const response = await send();
  ensureActive();

  if (response.status !== 401 || path === REFRESH_PATH) return response;

  const sharedRefresh = refreshAccessToken();
  onRefresh?.(sharedRefresh);
  const refresh = await waitForRefresh(sharedRefresh, signal);
  ensureActive();

  if (refresh.status === 401) {
    onRefreshUnauthorized?.();
    ensureActive();
    return response;
  }
  if (!refresh.ok) return refresh;

  const retried = await send();
  ensureActive();
  return retried;
}
