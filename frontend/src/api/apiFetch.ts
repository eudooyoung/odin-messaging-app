import { API_URL, withAuthRecovery } from "./authRecovery.ts";

type ApiFetchOptions = RequestInit & {
  checkDeadline?: () => void;
  onRefresh?: (refresh: Promise<Response>) => void;
  onRefreshUnauthorized?: () => void;
};

export const apiFetch = (
  path: string,
  { checkDeadline, onRefresh, onRefreshUnauthorized, ...init }: ApiFetchOptions = {},
) => {
  const requestUrl = `${API_URL}${path}`;
  const requestInit: RequestInit = {
    ...init,
    credentials: init.credentials ?? "include",
  };

  return withAuthRecovery(path, () => fetch(requestUrl, requestInit), {
    signal: init.signal,
    checkDeadline,
    onRefresh,
    onRefreshUnauthorized,
  });
};
