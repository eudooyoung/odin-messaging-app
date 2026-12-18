import { useId, useLayoutEffect, useRef } from "react";

export function ProfilePhotoRemoveDialog({
  onCancel,
  onConfirm,
}: {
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
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <header className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-body text-xl font-bold">
          Remove profile photo?
        </h2>
        <button
          type="button"
          className={`flex h-9 w-19.5 shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#c4ccc2] bg-[#f5f6f3] text-sm font-medium text-[#526357] hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary-600`}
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
      <footer className="mt-4 flex justify-end gap-2 border-t border-neutral-200 pt-4 text-sm">
        <button ref={cancel} type="button" className={`${secondaryButton} h-10`} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="h-10 min-w-33 rounded-md bg-[#893c33] px-4 font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-danger-700"
          onClick={onConfirm}
        >
          Remove photo
        </button>
      </footer>
    </dialog>
  );
}
