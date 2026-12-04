type ImageSize = { width: number; height: number };
type Point = { x: number; y: number };

export type ProfilePhotoCrop = Point & ImageSize;

const minimumCropSide = 128;

export function getProfilePhotoCrop(
  image: ImageSize,
  zoom: number,
  center: Point = { x: image.width / 2, y: image.height / 2 },
): ProfilePhotoCrop {
  const shortSide = Math.min(image.width, image.height);
  const minSide = Math.min(shortSide, minimumCropSide);
  const side = Math.round(shortSide - ((shortSide - minSide) * zoom) / 100);

  // Round against the oriented source, then keep the entire square inside it.
  return {
    x: Math.max(0, Math.min(image.width - side, Math.round(center.x - side / 2))),
    y: Math.max(0, Math.min(image.height - side, Math.round(center.y - side / 2))),
    width: side,
    height: side,
  };
}
