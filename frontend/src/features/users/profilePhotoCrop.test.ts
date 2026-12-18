import { describe, expect, it } from "vitest";
import { getProfilePhotoCrop } from "./profilePhotoCrop.ts";

describe("getProfilePhotoCrop", () => {
  it.each([
    { width: 601, height: 400, x: 101, y: 0, size: 400 },
    { width: 301, height: 800, x: 0, y: 250, size: 301 },
    { width: 501, height: 501, x: 0, y: 0, size: 501 },
  ])("centers the minimum-zoom crop for $width×$height", ({ width, height, x, y, size }) => {
    expect(getProfilePhotoCrop({ width, height }, 0)).toEqual({
      x,
      y,
      width: size,
      height: size,
    });
  });

  it.each([
    { shortSide: 1, size: 1 },
    { shortSide: 127, size: 127 },
    { shortSide: 128, size: 128 },
    { shortSide: 129, size: 128 },
    { shortSide: 500, size: 128 },
  ])("limits the maximum zoom when the short side is $shortSide", ({ shortSide, size }) => {
    const crop = getProfilePhotoCrop({ width: 800, height: shortSide }, 100);
    expect(crop.width).toBe(size);
    expect(crop.height).toBe(size);
    expect(crop.y + crop.height).toBeLessThanOrEqual(shortSide);
  });

  it.each([
    { center: { x: -100, y: -100 }, x: 0, y: 0 },
    { center: { x: 2000, y: 2000 }, x: 473, y: 173 },
    { center: { x: 200.7, y: 150.2 }, x: 137, y: 86 },
  ])("returns an in-bounds integer square for center $center", ({ center, x, y }) => {
    expect(getProfilePhotoCrop({ width: 601, height: 301 }, 100, center)).toEqual({
      x,
      y,
      width: 128,
      height: 128,
    });
  });

  it("keeps the selected center while changing zoom when there is room", () => {
    expect(getProfilePhotoCrop({ width: 601, height: 301 }, 50, { x: 380, y: 160 })).toEqual({
      x: 273,
      y: 53,
      width: 215,
      height: 215,
    });
  });
});
