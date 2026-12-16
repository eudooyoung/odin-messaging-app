import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar.tsx";

const firstUrl = "https://cdn.example.test/first.webp";
const nextUrl = "https://cdn.example.test/next.webp";

describe("Avatar", () => {
  it("shows the default artwork for an unregistered image", () => {
    const { container } = render(<Avatar size={40} thumbnailUrl={null} alt="Profile photo" />);

    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
  });

  it("loads a changed URL with a fresh skeleton and restores the default on failure", () => {
    const { container, rerender } = render(
      <Avatar size={40} thumbnailUrl={firstUrl} alt="Profile photo" />,
    );
    const firstImage = screen.getByAltText("Profile photo");
    expect(firstImage.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");

    fireEvent.load(firstImage);
    expect(firstImage.closest("[aria-busy]")).toHaveAttribute("aria-busy", "false");

    rerender(<Avatar size={40} thumbnailUrl={nextUrl} alt="Profile photo" />);
    const nextImage = screen.getByAltText("Profile photo");
    expect(nextImage).toHaveAttribute("src", nextUrl);
    expect(nextImage.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");

    fireEvent.error(nextImage);
    expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
