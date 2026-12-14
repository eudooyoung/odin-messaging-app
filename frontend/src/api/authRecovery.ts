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

function waitForRefresh(signal?: AbortSignal | null) {
  const refresh = refreshAccessToken();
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
  onRefresh?: () => void;
};

export async function withAuthRecovery<T extends { status: number }>(
  path: string,
  send: () => Promise<T>,
  { signal, onRefresh }: Options,
): Promise<T | Response> {
  signal?.throwIfAborted();
  const response = await send();
  signal?.throwIfAborted();

  if (response.status !== 401 || path === REFRESH_PATH) return response;

  onRefresh?.();
  signal?.throwIfAborted();
  const refresh = await waitForRefresh(signal);
  signal?.throwIfAborted();

  if (!refresh.ok) return refresh.status === 401 ? response : refresh;

  const retried = await send();
  signal?.throwIfAborted();
  return retried;
}
