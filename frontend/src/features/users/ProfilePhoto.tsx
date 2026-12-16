import { Avatar } from "@/components/Avatar.tsx";
import { ProfilePhotoPicker } from "./ProfilePhotoPicker.tsx";

type Props = {
  ownerId?: number;
  thumbnailUrl: string | null;
  size: 72 | 80;
  alt: string;
  onViewPhoto?: () => void;
};

export function ProfilePhoto({ ownerId, thumbnailUrl, size, alt, onViewPhoto }: Props) {
  if (ownerId !== undefined) {
    return (
      <ProfilePhotoPicker
        key={ownerId}
        userId={ownerId}
        thumbnailUrl={thumbnailUrl}
        size={size}
        alt={alt}
        onViewPhoto={onViewPhoto}
      />
    );
  }

  return (
    <button
      type="button"
      aria-label="View full photo"
      className="w-fit shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
      onClick={onViewPhoto}
    >
      <Avatar size={size} thumbnailUrl={thumbnailUrl} alt={alt} />
    </button>
  );
}
