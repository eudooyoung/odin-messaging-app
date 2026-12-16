import { useState } from "react";

const dimensions = {
  24: "size-6",
  32: "size-8",
  40: "size-10",
  72: "size-18",
  80: "size-20",
  96: "size-24",
};

type AvatarProps = {
  size: keyof typeof dimensions;
  thumbnailUrl: string | null;
  alt?: string;
};

export function Avatar({ thumbnailUrl, ...props }: AvatarProps) {
  return <AvatarArtwork key={thumbnailUrl} thumbnailUrl={thumbnailUrl} {...props} />;
}

function AvatarArtwork({ size, thumbnailUrl, alt = "" }: AvatarProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const showImage = thumbnailUrl !== null && status !== "failed";
  const isLoading = showImage && status === "loading";

  return (
    <span
      aria-busy={isLoading}
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full border bg-[#dceee3] text-primary-600 ${isLoading ? "border-[#d4d9d3]" : "border-primary-200"} ${dimensions[size]}`}
    >
      {isLoading && (
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-r from-[#e3e7e1] via-[#f2f4f0] to-[#e3e7e1] motion-safe:animate-pulse"
        />
      )}
      {showImage ? (
        <img
          alt={alt}
          className={`absolute inset-0 size-full object-cover ${isLoading ? "opacity-0" : ""}`}
          referrerPolicy="no-referrer"
          src={thumbnailUrl}
          onError={() => setStatus("failed")}
          onLoad={() => setStatus("loaded")}
        />
      ) : (
        <svg
          aria-hidden="true"
          className="size-[42%]"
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
    </span>
  );
}
