type CanvasTransform = [number, number, number, number, number, number];

export type ProfilePhotoImage = {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  transform: CanvasTransform;
};

export function orientProfilePhoto(bitmap: ImageBitmap, orientation = 1): ProfilePhotoImage {
  const { width, height } = bitmap;
  const transforms: CanvasTransform[] = [
    [1, 0, 0, 1, 0, 0],
    [-1, 0, 0, 1, width, 0],
    [-1, 0, 0, -1, width, height],
    [1, 0, 0, -1, 0, height],
    [0, 1, 1, 0, 0, 0],
    [0, 1, -1, 0, height, 0],
    [0, -1, -1, 0, height, width],
    [0, -1, 1, 0, 0, width],
  ];
  return {
    bitmap,
    width: orientation >= 5 ? height : width,
    height: orientation >= 5 ? width : height,
    transform: transforms[orientation - 1],
  };
}

export function normalizeWebpOrientation(bytes: ArrayBuffer): number {
  if (bytes.byteLength < 12) return 1;
  const view = new DataView(bytes);
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) return 1; // RIFF / WEBP
  const riffEnd = Math.min(view.byteLength, 8 + view.getUint32(4, true));

  for (let chunk = 12; chunk + 8 <= riffEnd;) {
    const start = chunk + 8;
    const size = view.getUint32(chunk + 4, true);
    const end = start + size;
    if (end > riffEnd) break;
    if (view.getUint32(chunk) === 0x45584946) {
      return normalizeExifOrientation(view, start, end);
    }
    chunk = end + (size % 2);
  }

  return 1;
}

function normalizeExifOrientation(view: DataView, start: number, end: number): number {
  // WebP encoders may write raw TIFF or prefix it with Exif followed by two null bytes.
  const hasPrefix =
    end - start >= 6 && view.getUint32(start) === 0x45786966 && view.getUint16(start + 4) === 0;
  const tiff = start + (hasPrefix ? 6 : 0);
  if (tiff + 8 > end) return 1;

  const byteOrder = view.getUint16(tiff);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return 1;
  const littleEndian = byteOrder === 0x4949;
  if (view.getUint16(tiff + 2, littleEndian) !== 42) return 1;

  const ifdOffset = view.getUint32(tiff + 4, littleEndian);
  const ifd = tiff + ifdOffset;
  if (ifdOffset < 8 || ifd + 2 > end) return 1;
  const entries = view.getUint16(ifd, littleEndian);

  for (let index = 0; index < entries; index++) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > end) break;
    if (view.getUint16(entry, littleEndian) !== 0x0112) continue;
    if (
      view.getUint16(entry + 2, littleEndian) !== 3 ||
      view.getUint32(entry + 4, littleEndian) !== 1
    ) {
      break;
    }

    const position = entry + 8;
    const orientation = view.getUint16(position, littleEndian);
    if (orientation < 1 || orientation > 8) break;
    view.setUint16(position, 1, littleEndian);
    return orientation;
  }

  return 1;
}
