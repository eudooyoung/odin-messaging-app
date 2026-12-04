import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { ProfilePhotoCropDialog } from "./ProfilePhotoCropDialog.tsx";
import type { ProfilePhotoCrop } from "./profilePhotoCrop.ts";
import type { ProfilePhotoImage } from "./profilePhotoOrientation.ts";
import { profilePhotoAccept, validateProfilePhoto } from "./validateProfilePhoto.ts";

type PhotoDraft = { file: File; crop: ProfilePhotoCrop };
type PhotoEditor = { file: File; image: ProfilePhotoImage };

export function ProfilePhotoPicker() {
  const inputRef = useRef<HTMLInputElement>(null);
  const bitmap = useRef<ImageBitmap | null>(null);
  const latestSelection = useRef(0);
  const feedbackId = useId();
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<PhotoEditor | null>(null);
  const [draft, setDraft] = useState<PhotoDraft | null>(null);

  useEffect(
    () => () => {
      latestSelection.current++;
      bitmap.current?.close();
    },
    [],
  );

  const closeEditor = () => {
    bitmap.current?.close();
    bitmap.current = null;
    setEditor(null);
  };

  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    input.value = "";
    const request = ++latestSelection.current;
    setError(null);
    closeEditor();
    const result = await validateProfilePhoto(file);
    if (request !== latestSelection.current) {
      if ("image" in result) result.image.bitmap.close();
      return;
    }
    if ("error" in result) {
      setError(result.error);
      return;
    }

    bitmap.current = result.image.bitmap;
    setEditor({ file, image: result.image });
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept={profilePhotoAccept}
        hidden
        onChange={(event) => void selectPhoto(event)}
      />
      <button
        type="button"
        className="group flex cursor-pointer flex-col items-center gap-2 rounded-md text-sm font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
        aria-describedby={error || draft ? feedbackId : undefined}
        onClick={() => inputRef.current?.click()}
      >
        <span className="relative grid size-18 place-items-center rounded-full border border-primary-200 bg-[#dceee3] group-hover:bg-primary-100">
          <svg
            aria-hidden="true"
            className="size-7.5"
            viewBox="0 0 30 30"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="15" cy="9" r="6" />
            <path d="M4 27v-2a7 7 0 0 1 7-7h8a7 7 0 0 1 7 7v2" />
          </svg>
          <span className="absolute -right-px -bottom-px grid size-6.5 place-items-center rounded-full border-2 border-primary-50 bg-primary-600 text-white">
            <svg
              aria-hidden="true"
              className="size-3.5"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
            >
              <path d="M2 4.5h2.2L5.1 3h3.8l.9 1.5H12a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z" />
              <circle cx="7" cy="8" r="2" />
            </svg>
          </span>
        </span>
        Add profile photo
      </button>
      {error ? (
        <p id={feedbackId} className="text-center text-sm text-danger-700" role="alert">
          {error}
        </p>
      ) : (
        draft && (
          <p
            id={feedbackId}
            className="max-w-full text-center text-sm break-all text-neutral-600"
            role="status"
          >
            Crop ready: {draft.file.name}
          </p>
        )
      )}
      {editor && (
        <ProfilePhotoCropDialog
          image={editor.image}
          onCancel={closeEditor}
          onSave={(crop) => {
            setDraft({ file: editor.file, crop });
            closeEditor();
          }}
        />
      )}
    </div>
  );
}
