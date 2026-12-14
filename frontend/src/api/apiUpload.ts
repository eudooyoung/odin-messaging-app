import { API_URL, withAuthRecovery } from "./authRecovery.ts";

export type UploadEvent =
  | { type: "start" | "complete" | "refresh" }
  | { type: "progress"; loaded: number; total: number; lengthComputable: boolean };

type UploadOptions = {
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

export function apiUpload(path: string, options: UploadOptions) {
  return withAuthRecovery(path, () => sendUpload(`${API_URL}${path}`, options), {
    signal: options.signal,
    onRefresh: () => options.onUploadEvent?.({ type: "refresh" }),
  });
}
