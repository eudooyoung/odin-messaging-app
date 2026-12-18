import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useId, useEffect, useLayoutEffect, useRef, useState } from "react";
import { UploadTimeoutError } from "@/api/apiUpload.ts";
import { Avatar } from "@/components/Avatar.tsx";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
import type { AuthUser } from "@/features/auth/auth.type.ts";
import { ProfilePhotoRemoveDialog } from "./ProfilePhotoRemoveDialog.tsx";
import { ProfilePhotoCropDialog } from "./ProfilePhotoCropDialog.tsx";
import type { ProfilePhotoCrop } from "./profilePhotoCrop.ts";
import type { ProfilePhotoImage } from "./profilePhotoOrientation.ts";
import { ProfileImageRegistrationError, registerProfilePhoto } from "./registerProfilePhoto.ts";
import { ProfilePhotoRemovalError, removeProfilePhoto } from "./removeProfilePhoto.ts";
import type { UserProfile } from "./user.type.ts";
import { userProfileQueryOptions } from "./userProfileQuery.ts";
import { profilePhotoAccept, validateProfilePhoto } from "./validateProfilePhoto.ts";

type PhotoEditor = { file: File; image: ProfilePhotoImage };

const timeoutMessage = "Photo upload timed out.";

function getCurrentSessionUser(queryClient: QueryClient, userId: number) {
  const auth = queryClient.getQueryState<AuthUser | null>(authMeQueryOptions.queryKey);
  return auth?.status === "success" && auth.data?.id === userId ? auth.data : undefined;
}

export function ProfilePhotoPicker({
  userId,
  thumbnailUrl,
  size,
  alt,
  onViewPhoto,
}: {
  userId: number;
  thumbnailUrl: string | null;
  size: 72 | 80;
  alt: string;
  onViewPhoto: () => void;
}) {
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuRegion = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const [removalOpen, setRemovalOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removalError, setRemovalError] = useState(false);
  const activeRemoval = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bitmap = useRef<ImageBitmap | null>(null);
  const latestSelection = useRef(0);
  const feedbackId = useId();
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<PhotoEditor | null>(null);
  const [upload, setUpload] = useState<{ progress?: number } | null>(null);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const activeRegistration = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const discardSessionPhoto = () => {
      latestSelection.current++;
      activeRegistration.current?.abort();
      activeRegistration.current = null;
      activeRemoval.current?.abort();
      activeRemoval.current = null;
      bitmap.current?.close();
      bitmap.current = null;
    };
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      const [scope, operation] = authMeQueryOptions.queryKey;
      if (event.query.queryKey[0] !== scope || event.query.queryKey[1] !== operation) return;
      if (getCurrentSessionUser(queryClient, userId)) return;

      discardSessionPhoto();
      setMenuOpen(false);
      setRemovalOpen(false);
      setRemoving(false);
      setRemovalError(false);
      setEditor(null);
      setError(null);
      setRegistrationError(null);
      setUpload(null);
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
    if (!file || activeRegistration.current || !getCurrentSessionUser(queryClient, userId)) return;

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
    if (!editor || activeRegistration.current || !getCurrentSessionUser(queryClient, userId)) {
      return;
    }
    const controller = new AbortController();
    activeRegistration.current = controller;
    setRegistrationError(null);
    setUpload({});
    try {
      const { thumbnailUrl } = await registerProfilePhoto({
        file: editor.file,
        crop,
        signal: controller.signal,
        onUploadEvent: (event) => {
          if (activeRegistration.current !== controller) return;
          if (event.type === "progress" && event.lengthComputable && event.total > 0) {
            setUpload({ progress: event.loaded / event.total });
          } else {
            setUpload({});
          }
        },
      });
      const currentUser = getCurrentSessionUser(queryClient, userId);
      if (controller.signal.aborted || !currentUser) return;

      const { queryKey } = userProfileQueryOptions(currentUser.handle);
      queryClient.setQueryData(queryKey, (profile) =>
        profile?.id === userId ? { ...profile, thumbnailUrl } : undefined,
      );
      closeEditor();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ProfileImageRegistrationError && error.status === 401) {
        setRegistrationError("Photo couldn’t be uploaded.");
        void queryClient.invalidateQueries(
          { queryKey: authMeQueryOptions.queryKey, exact: true },
          { cancelRefetch: false },
        );
      } else if (error instanceof UploadTimeoutError) {
        setRegistrationError(timeoutMessage);
        // The shared refresh can settle after this registration has timed out.
        void error.refresh?.then(
          (response) => {
            if (response.status !== 401 || !getCurrentSessionUser(queryClient, userId)) return;
            void queryClient.invalidateQueries(
              { queryKey: authMeQueryOptions.queryKey, exact: true },
              { cancelRefetch: false },
            );
          },
          () => {},
        );
      } else {
        setRegistrationError("Photo couldn’t be uploaded.");
      }
    } finally {
      if (activeRegistration.current === controller) {
        activeRegistration.current = null;
        setUpload(null);
      }
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    firstAction.current?.focus();
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRegion.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    trigger.current?.focus();
  };

  const closeRemoval = () => {
    setRemovalOpen(false);
    setRemovalError(false);
    trigger.current?.focus();
  };

  const removePhoto = async () => {
    if (activeRemoval.current || !getCurrentSessionUser(queryClient, userId)) return;
    const controller = new AbortController();
    activeRemoval.current = controller;
    setRemoving(true);
    setRemovalError(false);
    const refreshSession = () => {
      if (!getCurrentSessionUser(queryClient, userId)) return;
      void queryClient.invalidateQueries(
        { queryKey: authMeQueryOptions.queryKey, exact: true },
        { cancelRefetch: false },
      );
    };
    try {
      await removeProfilePhoto(controller.signal, refreshSession);
      const currentUser = getCurrentSessionUser(queryClient, userId);
      if (controller.signal.aborted || !currentUser) return;

      queryClient.setQueriesData<UserProfile>({ queryKey: ["users", "profile"] }, (profile) =>
        profile?.id === userId ? { ...profile, thumbnailUrl: null } : undefined,
      );
      closeRemoval();
    } catch (error) {
      if (controller.signal.aborted) return;
      setRemovalError(true);
      if (error instanceof ProfilePhotoRemovalError && error.status === 401) refreshSession();
    } finally {
      if (activeRemoval.current === controller) {
        activeRemoval.current = null;
        setRemoving(false);
      }
    }
  };

  const photoAction = thumbnailUrl === null ? "Add profile photo" : "Change profile photo";
  const actionClass =
    "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-primary-600";
  const menuPosition = size === 72 ? "left-1/2 -translate-x-1/2" : "left-0";

  return (
    <div className="flex flex-col items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept={profilePhotoAccept}
        hidden
        onChange={(event) => void selectPhoto(event)}
      />
      <div
        ref={menuRegion}
        className="relative"
        onKeyDown={(event) => {
          if (menuOpen && event.key === "Escape") {
            event.preventDefault();
            closeMenu();
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
        }}
      >
        <button
          ref={trigger}
          type="button"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-md text-sm font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
          aria-describedby={error ? feedbackId : undefined}
          aria-label="Profile photo"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span className="relative">
            <Avatar size={size} thumbnailUrl={thumbnailUrl} alt={alt} />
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
          <span className="flex items-center gap-1">
            Profile photo
            <svg
              aria-hidden="true"
              className="size-3"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
            >
              <path d="m2 4 4 4 4-4" />
            </svg>
          </span>
        </button>
        {menuOpen && (
          <div
            id={menuId}
            role="group"
            aria-label="Profile photo actions"
            className={`absolute top-full z-20 mt-2 w-53 rounded-lg border border-neutral-200 bg-white p-1.5 text-neutral-900 shadow-lg lg:-top-4 lg:left-full lg:mt-0 lg:ml-3 lg:translate-x-0 ${menuPosition}`}
          >
            <button
              ref={firstAction}
              type="button"
              className={actionClass}
              onClick={() => {
                closeMenu();
                inputRef.current?.click();
              }}
            >
              <PhotoActionIcon action={thumbnailUrl === null ? "add" : "change"} />
              {photoAction}
            </button>
            {thumbnailUrl !== null && (
              <>
                <button
                  type="button"
                  className={actionClass}
                  onClick={() => {
                    closeMenu();
                    onViewPhoto();
                  }}
                >
                  <PhotoActionIcon action="view" />
                  View full photo
                </button>
                <button
                  type="button"
                  className={`${actionClass} text-danger-700`}
                  onClick={() => {
                    closeMenu();
                    setRemovalOpen(true);
                  }}
                >
                  <PhotoActionIcon action="remove" />
                  Remove profile photo
                </button>
              </>
            )}
            <hr className="my-1 border-neutral-200" />
            <button type="button" className={actionClass} onClick={closeMenu}>
              <PhotoActionIcon action="close" />
              Close menu
            </button>
          </div>
        )}
      </div>
      {error && (
        <p id={feedbackId} className="text-center text-sm text-danger-700" role="alert">
          {error}
        </p>
      )}
      {removalOpen && (
        <ProfilePhotoRemoveDialog
          removing={removing}
          failed={removalError}
          onCancel={closeRemoval}
          onConfirm={() => void removePhoto()}
        />
      )}
      {editor && (
        <ProfilePhotoCropDialog
          image={editor.image}
          upload={upload}
          errorMessage={registrationError}
          onCancel={closeEditor}
          onSave={(crop) => void savePhoto(crop)}
        />
      )}
    </div>
  );
}

const actionPaths = {
  add: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M3 16l5-5 4 4 2-2 7 6M17 6h6m-3-3v6",
  change: "M15 3h6v6m0-6-7 7M9 21H3v-6m0 6 7-7",
  view: "M8 3H3v5m13-5h5v5m0 8v5h-5M3 16v5h5",
  remove: "M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6",
  close: "m6 6 12 12M18 6 6 18",
};

function PhotoActionIcon({ action }: { action: keyof typeof actionPaths }) {
  return (
    <svg
      aria-hidden="true"
      className="size-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={actionPaths[action]} />
    </svg>
  );
}
