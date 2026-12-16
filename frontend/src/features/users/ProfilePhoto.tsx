import { useCallback, useState } from "react";
import { Avatar } from "@/components/Avatar.tsx";
import { ProfilePhotoPicker } from "./ProfilePhotoPicker.tsx";
import { ProfilePhotoViewer } from "./ProfilePhotoViewer.tsx";

type Props = {
  ownerId?: number;
  handle: string;
  thumbnailUrl: string | null;
  size: 72 | 80;
  alt: string;
};

export function ProfilePhoto({ ownerId, handle, thumbnailUrl, size, alt }: Props) {
  const [viewerHandle, setViewerHandle] = useState<string | null>(null);
  const openViewer = () => setViewerHandle(handle);
  const closeViewer = useCallback(() => setViewerHandle(null), []);

  if (viewerHandle !== null && viewerHandle !== handle) setViewerHandle(null);

  return (
    <>
      {ownerId !== undefined ? (
        <ProfilePhotoPicker
          key={ownerId}
          userId={ownerId}
          thumbnailUrl={thumbnailUrl}
          size={size}
          alt={alt}
          onViewPhoto={openViewer}
        />
      ) : (
        <button
          type="button"
          aria-label="View full photo"
          className="w-fit shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
          onClick={openViewer}
        >
          <Avatar size={size} thumbnailUrl={thumbnailUrl} alt={alt} />
        </button>
      )}
      {viewerHandle === handle && <ProfilePhotoViewer handle={handle} onClose={closeViewer} />}
    </>
  );
}
