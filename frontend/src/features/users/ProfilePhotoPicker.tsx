import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { UserFacingError } from "@/api/UserFacingError.ts";
import { UserFacingErrorMessage } from "@/components/UserFacingErrorMessage.tsx";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
import type { AuthUser } from "@/features/auth/auth.type.ts";
import { ProfilePhotoCropDialog } from "./ProfilePhotoCropDialog.tsx";
import type { ProfilePhotoCrop } from "./profilePhotoCrop.ts";
import type { ProfilePhotoImage } from "./profilePhotoOrientation.ts";
import { registerProfilePhoto } from "./registerProfilePhoto.ts";
import { profilePhotoAccept, validateProfilePhoto } from "./validateProfilePhoto.ts";

type PhotoEditor = { file: File; image: ProfilePhotoImage };

function belongsToCurrentSession(queryClient: QueryClient, userId: number) {
  const auth = queryClient.getQueryState<AuthUser | null>(authMeQueryOptions.queryKey);
  return auth?.status === "success" && auth.data?.id === userId;
}

export function ProfilePhotoPicker({ userId }: { userId: number }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const bitmap = useRef<ImageBitmap | null>(null);
  const latestSelection = useRef(0);
  const feedbackId = useId();
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<PhotoEditor | null>(null);
  const [registeredPhoto, setRegisteredPhoto] = useState<{ url: string; failed: boolean } | null>(
    null,
  );
  const [isRegistering, setIsRegistering] = useState(false);
  const [registrationError, setRegistrationError] = useState<Error | null>(null);
  const activeRegistration = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const discardSessionPhoto = () => {
      latestSelection.current++;
      activeRegistration.current?.abort();
      activeRegistration.current = null;
      bitmap.current?.close();
      bitmap.current = null;
    };
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      const [scope, operation] = authMeQueryOptions.queryKey;
      if (event.query.queryKey[0] !== scope || event.query.queryKey[1] !== operation) return;
      if (belongsToCurrentSession(queryClient, userId)) return;

      discardSessionPhoto();
      setEditor(null);
      setRegisteredPhoto(null);
      setError(null);
      setRegistrationError(null);
      setIsRegistering(false);
    });
    return () => {
      unsubscribe();
      discardSessionPhoto();
    };
  }, [queryClient, userId]);

  const closeEditor = () => {
    bitmap.current?.close();
    bitmap.current = null;
    setEditor(null);
  };

  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || activeRegistration.current || !belongsToCurrentSession(queryClient, userId))
      return;

    input.value = "";
    const request = ++latestSelection.current;
    setError(null);
    setRegistrationError(null);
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

  const savePhoto = async (crop: ProfilePhotoCrop) => {
    if (!editor || activeRegistration.current || !belongsToCurrentSession(queryClient, userId)) {
      return;
    }
    const controller = new AbortController();
    activeRegistration.current = controller;
    setRegistrationError(null);
    setIsRegistering(true);
    try {
      const image = await registerProfilePhoto({
        userId,
        file: editor.file,
        crop,
        signal: controller.signal,
      });
      if (controller.signal.aborted || !belongsToCurrentSession(queryClient, userId)) return;

      setRegisteredPhoto({ url: image.thumbnailUrl, failed: false });
      closeEditor();
    } catch (error) {
      if (controller.signal.aborted) return;
      setRegistrationError(
        error instanceof UserFacingError ? error : new UserFacingError("Could not save the photo."),
      );
    } finally {
      if (activeRegistration.current === controller) {
        activeRegistration.current = null;
        setIsRegistering(false);
      }
    }
  };

  const photoAction = registeredPhoto ? "Change profile photo" : "Add profile photo";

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
        aria-describedby={error ? feedbackId : undefined}
        aria-label={photoAction}
        onClick={() => inputRef.current?.click()}
      >
        <span className="relative grid size-18 place-items-center rounded-full border border-primary-200 bg-[#dceee3] group-hover:bg-primary-100">
          {registeredPhoto && !registeredPhoto.failed ? (
            <img
              className="absolute inset-0 size-full rounded-full object-cover"
              src={registeredPhoto.url}
              alt="Profile photo"
              referrerPolicy="no-referrer"
              onError={() =>
                setRegisteredPhoto((current) =>
                  current === registeredPhoto ? { ...current, failed: true } : current,
                )
              }
            />
          ) : (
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
          )}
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
        {photoAction}
      </button>
      {error && (
        <p id={feedbackId} className="text-center text-sm text-danger-700" role="alert">
          {error}
        </p>
      )}
      {editor && (
        <ProfilePhotoCropDialog
          image={editor.image}
          isSaving={isRegistering}
          onCancel={closeEditor}
          onSave={(crop) => void savePhoto(crop)}
        >
          {registrationError && (
            <div className="text-sm text-danger-700">
              <UserFacingErrorMessage
                error={registrationError}
                fallbackMessage="Could not save the photo."
              />
            </div>
          )}
        </ProfilePhotoCropDialog>
      )}
    </div>
  );
}
