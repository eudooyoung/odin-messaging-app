import { useId, useLayoutEffect, useRef } from "react";

export function ProfilePhotoRemoveDialog({
  removing,
  failed,
  onCancel,
  onConfirm,
}: {
  removing: boolean;
  failed: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, []);

  const secondaryButton =
    "rounded-md border border-neutral-300 bg-white px-4 font-semibold text-[#354335] hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary-600";

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={messageId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-120 overflow-y-auto rounded-xl bg-white p-6 text-neutral-900 shadow-[0_16px_48px_#10231930] ring-1 ring-neutral-200 ring-inset backdrop:bg-[#17241d]/58"
      aria-busy={removing}
      onCancel={(event) => {
        event.preventDefault();
        if (!removing) onCancel();
      }}
    >
      <header className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-body text-xl font-bold">
          Remove profile photo?
        </h2>
        <button
          type="button"
          className="flex h-9 w-19.5 shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#c4ccc2] bg-[#f5f6f3] text-sm font-medium text-[#526357] hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary-600 disabled:border-neutral-200 disabled:text-neutral-500"
          disabled={removing}
          onClick={onCancel}
        >
          <svg
            aria-hidden="true"
            className="size-4"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.33"
            strokeLinecap="round"
          >
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>{" "}
          Close
        </button>
      </header>
      <p id={messageId} className="mt-4 text-sm text-[#526357]">
        Your profile will show the default avatar after removal.
      </p>
      {failed && (
        <p
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-md bg-[#fdf1ef] px-3 py-2.5 text-sm font-semibold text-[#893c33] ring-1 ring-[#f1d2cc] ring-inset"
        >
          <svg
            aria-hidden="true"
            className="size-4 shrink-0"
            viewBox="0 0 16 16"
            fill="none"
            stroke="#a74439"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 4.75V8.5m0 2.75v.1" />
          </svg>
          Photo couldn’t be removed.
        </p>
      )}
      <footer className="mt-4 flex justify-end gap-2 border-t border-neutral-200 pt-4 text-sm">
        <button
          ref={cancel}
          type="button"
          className={`${secondaryButton} h-10 min-w-20 disabled:border-neutral-200 disabled:bg-[#f5f6f3] disabled:text-neutral-500`}
          disabled={removing}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="flex h-10 min-w-33 items-center justify-center gap-2 rounded-md bg-[#893c33] px-4 font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-danger-700 disabled:bg-[#e1e7e1] disabled:text-[#526357] disabled:opacity-100"
          disabled={removing}
          onClick={onConfirm}
        >
          {removing && (
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-[#b8c8bd] border-t-primary-600"
            />
          )}
          {removing ? "Deleting..." : failed ? "Try again" : "Remove photo"}
        </button>
      </footer>
    </dialog>
  );
}
