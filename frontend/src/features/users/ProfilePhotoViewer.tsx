import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar.tsx";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
import { getProfilePhotoDetail } from "./getProfilePhotoDetail.ts";

const timeoutMs = 60_000;
const photoFailure = { status: "error" } as const;

type PhotoResult = { status: "missing" | "error" } | { status: "loaded"; url: string };
type PhotoState = PhotoResult | { status: "loading" } | { status: "loading-image"; url: string };

export function ProfilePhotoViewer({ handle, onClose }: { handle: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [attemptNumber, setAttemptNumber] = useState(0);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    close.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto h-141 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-156 grid-rows-[auto_minmax(0,1fr)] gap-4 rounded-xl bg-white p-4 text-neutral-900 shadow-[0_12px_28px_#17241d38] ring-1 ring-[#e2e5e0] ring-inset backdrop:bg-[#17241d]/58 open:grid sm:p-6"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-heading text-xl font-bold text-[#242827]">
          Profile photo
        </h2>
        <button
          ref={close}
          type="button"
          className="flex h-9 w-19.5 items-center justify-center gap-2 rounded-md bg-[#f5f6f3] text-sm font-medium text-[#526357] ring-1 ring-[#c4ccc2] ring-inset hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-primary-600"
          onClick={onClose}
        >
          <svg
            aria-hidden="true"
            className="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
          Close
        </button>
      </header>
      <PhotoViewerContent
        key={attemptNumber}
        handle={handle}
        onClose={onClose}
        onRetry={() => {
          close.current?.focus({ preventScroll: true });
          setAttemptNumber((number) => number + 1);
        }}
      />
    </dialog>
  );
}

function PhotoViewerContent({
  handle,
  onClose,
  onRetry,
}: {
  handle: string;
  onClose: () => void;
  onRetry: () => void;
}) {
  const client = useQueryClient();
  const [photo, setPhoto] = useState<PhotoState>({ status: "loading" });
  const cancelImage = useRef<(() => void) | null>(null);
  const imageAttempt = useRef<{
    isPending: () => boolean;
    complete: (result: PhotoResult) => void;
  } | null>(null);
  const isLoading = photo.status === "loading" || photo.status === "loading-image";

  const imageUrl = "url" in photo ? photo.url : null;
  const attachImage = useCallback(
    (element: HTMLImageElement | null) => {
      if (!element || imageUrl === null) return;
      let attached = true;
      const detach = () => {
        attached = false;
        element.removeAttribute("src");
      };
      cancelImage.current = detach;
      // Keep the native image request cancellable without requiring CDN CORS.
      queueMicrotask(() => {
        if (
          attached &&
          imageAttempt.current?.isPending() &&
          element.getAttribute("src") !== imageUrl
        ) {
          element.src = imageUrl;
        }
      });
      return () => {
        // Strict Mode can replay this ref after a cached image has loaded.
        // Only ending the attempt should remove the image source.
        attached = false;
      };
    },
    [imageUrl],
  );

  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const authKey = authMeQueryOptions.queryKey;
    const readSession = () => client.getQueryData(authKey);
    const sessionId = readSession()?.id;
    const deadline = performance.now() + timeoutMs;
    let settled = false;

    const cancel = () => {
      settled = true;
      clearTimeout(timer);
      controller.abort();
      cancelImage.current?.();
    };
    const finish = (result: PhotoResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (result.status === "error") cancel();
      setPhoto(result);
    };
    const timer = setTimeout(() => finish(photoFailure), timeoutMs);
    const isPending = () => {
      if (settled) return false;
      if (performance.now() < deadline) return true;
      // An image or HTTP event can run before an overdue timeout callback.
      finish(photoFailure);
      return false;
    };
    imageAttempt.current = {
      isPending,
      complete: (result) => {
        if (isPending()) finish(result);
      },
    };

    const closeForSessionEnd = () => {
      cancel();
      onClose();
    };
    const unsubscribe = client.getQueryCache().subscribe(({ query }) => {
      if (query.queryKey[0] !== authKey[0] || query.queryKey[1] !== authKey[1]) return;
      const session = readSession();
      if (session === null || session?.id !== sessionId) closeForSessionEnd();
    });
    const onRefreshUnauthorized = () => {
      if (!isPending()) return;
      if (sessionId !== undefined && readSession()?.id === sessionId) {
        void client.cancelQueries({ queryKey: authKey, exact: true });
        client.setQueryData(authKey, null);
      } else {
        closeForSessionEnd();
      }
    };

    // A discarded Strict Mode mount is cleaned up before it sends a request.
    void Promise.resolve().then(async () => {
      if (!isPending()) return;
      try {
        const url = await getProfilePhotoDetail(handle, {
          signal,
          checkDeadline: isPending,
          onRefreshUnauthorized,
        });
        if (!isPending()) return;
        if (url === null) {
          finish({ status: "missing" });
        } else {
          setPhoto({ status: "loading-image", url });
        }
      } catch {
        finish(photoFailure);
      }
    });
    return () => {
      unsubscribe();
      cancel();
      imageAttempt.current = null;
    };
  }, [client, handle, onClose]);

  return (
    <div className="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-[#f8f8f6]">
      {isLoading && (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-sm font-medium text-[#526357]"
        >
          <span
            aria-hidden="true"
            className="size-8 rounded-full border-3 border-[#b8c8bd] border-t-primary-600 motion-safe:animate-spin"
          />
          Loading photo…
        </div>
      )}
      {"url" in photo && (
        <img
          ref={attachImage}
          alt="Full profile photo"
          referrerPolicy="no-referrer"
          className={`max-h-full max-w-full object-contain ${isLoading ? "invisible" : ""}`}
          onLoad={() => imageAttempt.current?.complete({ status: "loaded", url: photo.url })}
          onError={() => imageAttempt.current?.complete(photoFailure)}
        />
      )}
      {photo.status === "missing" && (
        <div className="flex flex-col items-center gap-4 text-sm font-medium text-[#526357]">
          <Avatar size={96} thumbnailUrl={null} />
          <p>No profile photo</p>
        </div>
      )}
      {photo.status === "error" && (
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-[#fdf1ef] text-danger-700">
            <svg
              aria-hidden="true"
              className="size-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4m0 4h.01" />
            </svg>
          </span>
          <p role="alert" className="text-base font-semibold text-[#893c33]">
            Photo couldn’t be loaded.
          </p>
          <button
            type="button"
            className="h-10 w-25 rounded-md bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            onClick={onRetry}
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
