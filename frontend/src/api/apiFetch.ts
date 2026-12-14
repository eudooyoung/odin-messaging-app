import { API_URL, withAuthRecovery } from "./authRecovery.ts";

export const apiFetch = (path: string, init: RequestInit = {}) => {
  const requestUrl = `${API_URL}${path}`;
  const requestInit: RequestInit = {
    ...init,
    credentials: init.credentials ?? "include",
  };

  return withAuthRecovery(path, () => fetch(requestUrl, requestInit), { signal: init.signal });
};
