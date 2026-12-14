import { API_URL, withAuthRecovery } from "./authRecovery.ts";

export type UploadEvent =
  | { type: "start" | "complete" | "refresh" }
  | { type: "progress"; loaded: number; total: number; lengthComputable: boolean };

export class UploadTimeoutError extends DOMException {
  readonly refresh?: Promise<Response>;

  constructor(refresh?: Promise<Response>) {
    super("The upload timed out", "TimeoutError");
    this.refresh = refresh;
  }
}

type UploadOptions = {
  timeoutMs: number;
  method: string;
  body: FormData;
  signal?: AbortSignal;
  onUploadEvent?: (event: UploadEvent) => void;
};

type UploadResponse = {
  status: number;
  json: () => Promise<unknown>;
};

async function sendUpload(url: string, { method, body, signal, onUploadEvent }: UploadOptions) {
  const xhr = new XMLHttpRequest();
  const abort = () => xhr.abort();

  try {
    return await new Promise<UploadResponse>((resolve, reject) => {
      if (onUploadEvent) {
        xhr.upload.addEventListener("loadstart", () => onUploadEvent({ type: "start" }));
        xhr.upload.addEventListener("progress", ({ loaded, total, lengthComputable }) =>
          onUploadEvent({ type: "progress", loaded, total, lengthComputable }),
        );
        xhr.upload.addEventListener("load", () => onUploadEvent({ type: "complete" }));
      }
      xhr.open(method, url);
      xhr.withCredentials = true;
      xhr.responseType = "json";
      xhr.onload = () => {
        const response: unknown = xhr.response;
        resolve({ status: xhr.status, json: async () => response });
      };
      xhr.onerror = () => reject(new TypeError("Failed to upload"));
      xhr.onabort = () =>
        reject(signal?.reason ?? new DOMException("The upload was aborted", "AbortError"));

      signal?.addEventListener("abort", abort, { once: true });
      xhr.send(body);
    });
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

export async function apiUpload(path: string, options: UploadOptions) {
  const deadlineController = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([options.signal, deadlineController.signal])
    : deadlineController.signal;
  const deadline = performance.now() + options.timeoutMs;
  let refresh: Promise<Response> | undefined;
  const expire = () => deadlineController.abort(new UploadTimeoutError(refresh));
  const timer = setTimeout(expire, options.timeoutMs);

  const checkDeadline = () => {
    // A queued response can run before the timeout callback when browser timers are delayed.
    if (performance.now() >= deadline) expire();
  };

  try {
    return await withAuthRecovery(
      path,
      () => {
        refresh = undefined;
        return sendUpload(`${API_URL}${path}`, { ...options, signal });
      },
      {
        signal,
        checkDeadline,
        onRefresh: (sharedRefresh) => {
          refresh = sharedRefresh;
          options.onUploadEvent?.({ type: "refresh" });
        },
      },
    );
  } finally {
    clearTimeout(timer);
    checkDeadline();
    signal.throwIfAborted();
  }
}
