import { apiFetch } from "@/api/apiFetch.ts";

const timeoutMs = 60_000;

export class ProfilePhotoRemovalError extends Error {
  readonly status: number;

  constructor(status: number) {
    super("Photo removal failed");
    this.status = status;
  }
}

export async function removeProfilePhoto(
  sessionSignal: AbortSignal,
  onLateRefreshUnauthorized?: () => void,
) {
  const deadlineController = new AbortController();
  const signal = AbortSignal.any([sessionSignal, deadlineController.signal]);
  const deadline = performance.now() + timeoutMs;
  const expire = () =>
    deadlineController.abort(new DOMException("Photo removal timed out", "TimeoutError"));
  const timer = setTimeout(expire, timeoutMs);
  let refresh: Promise<Response> | undefined;
  const checkDeadline = () => {
    if (performance.now() >= deadline) expire();
    signal.throwIfAborted();
  };

  try {
    const response = await apiFetch("/users/me/profile-image", {
      method: "DELETE",
      signal,
      checkDeadline,
      onRefresh: (sharedRefresh) => {
        refresh = sharedRefresh;
      },
    });
    checkDeadline();
    if (response.status !== 204) throw new ProfilePhotoRemovalError(response.status);
  } finally {
    clearTimeout(timer);
    if (performance.now() >= deadline) expire();
    if (deadlineController.signal.aborted && refresh) {
      void refresh.then(
        (response) => {
          if (!sessionSignal.aborted && response.status === 401) onLateRefreshUnauthorized?.();
        },
        () => {},
      );
    }
    signal.throwIfAborted();
  }
}
