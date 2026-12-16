import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar.tsx";
import { getProfilePhotoDetail } from "./getProfilePhotoDetail.ts";

type PhotoState =
  { status: "loading" | "missing" | "error" } | { status: "loading-image" | "loaded"; url: string };

export function ProfilePhotoViewer({ handle, onClose }: { handle: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();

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
      <PhotoViewerContent handle={handle} />
    </dialog>
  );
}

function PhotoViewerContent({ handle }: { handle: string }) {
  const [photo, setPhoto] = useState<PhotoState>({ status: "loading" });
  const isLoading = photo.status === "loading" || photo.status === "loading-image";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // A discarded Strict Mode mount is cleaned up before it sends a request.
    void Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return getProfilePhotoDetail(handle, signal);
      })
      .then(
        (url) => {
          if (signal.aborted) return;
          setPhoto(url === null ? { status: "missing" } : { status: "loading-image", url });
        },
        () => {
          if (!signal.aborted) setPhoto({ status: "error" });
        },
      );
    return () => controller.abort();
  }, [handle]);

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
          src={photo.url}
          alt="Full profile photo"
          referrerPolicy="no-referrer"
          className={`max-h-full max-w-full object-contain ${isLoading ? "invisible" : ""}`}
          onLoad={() => setPhoto({ status: "loaded", url: photo.url })}
          onError={() => setPhoto({ status: "error" })}
        />
      )}
      {photo.status === "missing" && (
        <div className="flex flex-col items-center gap-4 text-sm font-medium text-[#526357]">
          <Avatar size={96} thumbnailUrl={null} />
          <p>No profile photo</p>
        </div>
      )}
      {photo.status === "error" && (
        <p role="alert" className="text-sm text-danger-700">
          Photo couldn’t be loaded.
        </p>
      )}
    </div>
  );
}
