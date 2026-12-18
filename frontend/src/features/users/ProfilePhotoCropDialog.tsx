import { type PointerEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { getProfilePhotoCrop, type ProfilePhotoCrop } from "./profilePhotoCrop.ts";
import type { ProfilePhotoImage } from "./profilePhotoOrientation.ts";

const previewWidth = 432;
const previewHeight = 304;
const guideSide = 260;

const keyboardDirections = {
  ArrowLeft: { x: 1, y: 0 },
  ArrowRight: { x: -1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
};

type Drag = { id: number; x: number; y: number; crop: ProfilePhotoCrop };

type Props = {
  image: ProfilePhotoImage;
  upload?: { progress?: number } | null;
  errorMessage?: string | null;
  onCancel: () => void;
  onSave: (crop: ProfilePhotoCrop) => void;
};

export function ProfilePhotoCropDialog({
  image,
  upload = null,
  errorMessage,
  onCancel,
  onSave,
}: Props) {
  const isSaving = upload !== null;
  const progress = upload?.progress;
  const percentage = progress === undefined ? undefined : progress * 100;
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const guide = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const titleId = useId();
  const instructionsId = useId();
  const zoomId = useId();
  const [zoom, setZoom] = useState(0);
  const [center, setCenter] = useState(() => ({ x: image.width / 2, y: image.height / 2 }));
  const crop = getProfilePhotoCrop(image, zoom, center);
  const { x, y, width } = crop;
  const canZoom = getProfilePhotoCrop(image, 0).width !== getProfilePhotoCrop(image, 100).width;

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    title.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;

    const scale = guideSide / width;
    context.clearRect(0, 0, previewWidth, previewHeight);
    context.save();
    context.translate(
      (previewWidth - guideSide) / 2 - x * scale,
      (previewHeight - guideSide) / 2 - y * scale,
    );
    context.scale(scale, scale);
    context.transform(...image.transform);
    context.drawImage(image.bitmap, 0, 0);
    context.restore();
  }, [image, x, y, width]);

  const moveCrop = (x: number, y: number) => {
    const position = getProfilePhotoCrop(image, zoom, { x, y });
    setCenter({ x: position.x + position.width / 2, y: position.y + position.height / 2 });
  };

  const startDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, crop };
  };

  const moveDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;

    const scale = start.crop.width / guide.current!.getBoundingClientRect().width;
    moveCrop(
      start.crop.x + start.crop.width / 2 - (event.clientX - start.x) * scale,
      start.crop.y + start.crop.height / 2 - (event.clientY - start.y) * scale,
    );
  };

  const stopDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={instructionsId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-120 overflow-y-auto rounded-xl bg-white p-6 text-neutral-900 shadow-2xl ring-1 ring-neutral-200 ring-inset backdrop:bg-[#17241d]/58"
      onCancel={(event) => {
        event.preventDefault();
        if (!isSaving) onCancel();
      }}
    >
      <div className="flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h2
            ref={title}
            id={titleId}
            tabIndex={-1}
            className="font-heading text-xl font-bold focus:outline-none"
          >
            Crop profile photo
          </h2>
          <p id={instructionsId} className="text-sm text-neutral-600">
            Drag to position your photo within the circle.
          </p>
        </header>

        <div className="relative overflow-hidden rounded-lg bg-[#49584c]">
          <canvas
            ref={canvas}
            width={previewWidth}
            height={previewHeight}
            tabIndex={isSaving ? -1 : 0}
            aria-disabled={isSaving}
            aria-label="Crop position. Use arrow keys to move the photo."
            className="block h-auto w-full cursor-grab touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white active:cursor-grabbing"
            onPointerDown={isSaving ? undefined : startDrag}
            onPointerMove={isSaving ? undefined : moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onLostPointerCapture={stopDrag}
            onKeyDown={(event) => {
              if (isSaving || !Object.hasOwn(keyboardDirections, event.key)) return;
              event.preventDefault();
              const offset = keyboardDirections[event.key as keyof typeof keyboardDirections];
              const step = event.shiftKey ? 10 : 1;
              moveCrop(x + width / 2 + offset.x * step, y + width / 2 + offset.y * step);
            }}
          />
          <span
            ref={guide}
            aria-hidden="true"
            style={{ width: `${(guideSide / previewWidth) * 100}%` }}
            className="pointer-events-none absolute top-1/2 left-1/2 aspect-square -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_100vmax_#10201999]"
          />
        </div>

        <div className="flex flex-col gap-1 text-neutral-700">
          <label htmlFor={zoomId} className="text-sm font-semibold">
            Zoom
          </label>
          <div className={`flex h-6 items-center gap-3 ${isSaving ? "text-[#8a9489]" : ""}`}>
            <svg
              aria-hidden="true"
              className="size-5 shrink-0"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="8.5" cy="8.5" r="4.75" />
              <path d="M6 8.5h5m1 3.5 5 5" strokeLinecap="round" />
            </svg>
            <input
              id={zoomId}
              type="range"
              min={0}
              max={100}
              value={zoom}
              disabled={!canZoom || isSaving}
              data-uploading={isSaving || undefined}
              onChange={(event) => {
                drag.current = null;
                setZoom(event.currentTarget.valueAsNumber);
              }}
              style={{
                background: `linear-gradient(to right, ${isSaving ? "#bbc7bd" : "var(--color-primary-600)"} ${zoom}%, ${isSaving ? "#e2e7e1" : "var(--color-neutral-200)"} ${zoom}%)`,
              }}
              className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60 data-uploading:opacity-100 [&::-moz-range-thumb]:size-4.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary-600 [&::-moz-range-thumb]:bg-white data-uploading:[&::-moz-range-thumb]:border-[#aab6ac] data-uploading:[&::-moz-range-thumb]:bg-[#f4f6f3] [&::-webkit-slider-thumb]:size-4.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary-600 [&::-webkit-slider-thumb]:bg-white data-uploading:[&::-webkit-slider-thumb]:border-[#aab6ac] data-uploading:[&::-webkit-slider-thumb]:bg-[#f4f6f3]"
            />
            <svg
              aria-hidden="true"
              className="size-5 shrink-0"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="8.5" cy="8.5" r="4.75" />
              <path d="M6 8.5h5M8.5 6v5m3.5 1 5 5" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <footer className="flex flex-col gap-4 border-t border-neutral-200 pt-4">
          {errorMessage && (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-md border border-[#f1d2cc] bg-[#fdf1ef] px-3 py-2.5 text-sm font-semibold text-[#893c33]"
            >
              <svg
                aria-hidden="true"
                className="size-4 shrink-0 text-[#a74439]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <circle cx="8" cy="8" r="6.5" />
                <path d="M8 4.75v3.75m0 2.75v.1" />
              </svg>
              {errorMessage}
            </p>
          )}
          <span role="status" className="sr-only">
            {isSaving ? "Uploading..." : ""}
          </span>
          {isSaving && (
            <span
              role="progressbar"
              aria-label="Photo upload progress"
              aria-valuenow={percentage}
              className="sr-only"
            />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              className="min-w-20 rounded-md border border-neutral-300 px-[15px] py-[9px] text-sm font-semibold text-neutral-700 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:border-[#e2e7e1] disabled:bg-[#f6f7f5] disabled:text-[#7b867b]"
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              className="inline-flex min-w-29 items-center justify-center gap-2 rounded-md bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:w-33 disabled:cursor-not-allowed disabled:bg-[#e2e7e1] disabled:px-2 disabled:text-[#526357]"
              onClick={() => onSave(crop)}
            >
              {isSaving && (
                <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="7" stroke="#b8c8bd" strokeWidth="2" />
                  <circle
                    cx="8"
                    cy="8"
                    r="7"
                    pathLength="100"
                    transform="rotate(-90 8 8)"
                    className={
                      percentage === undefined
                        ? "origin-center motion-safe:animate-spin"
                        : undefined
                    }
                    stroke="var(--color-primary-600)"
                    strokeWidth="2"
                    strokeDasharray={`${percentage ?? 25} 100`}
                  />
                </svg>
              )}
              {isSaving ? "Uploading..." : errorMessage ? "Retry upload" : "Save photo"}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
