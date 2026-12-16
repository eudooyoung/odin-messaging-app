import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { createTestQueryClient } from "@/tests/createTestQueryClient.ts";
import { ProfilePhoto } from "./ProfilePhoto.tsx";

it.each([{ ownerId: 1, profile: "own" }, { ownerId: undefined, profile: "another user's" }])(
  "hands off full-photo selection on $profile profile",
  async ({ ownerId }) => {
    const client = createTestQueryClient();
    const onViewPhoto = vi.fn();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <ProfilePhoto
          ownerId={ownerId}
          size={80}
          alt="Profile"
          thumbnailUrl="https://cdn.example.test/thumbnail.webp"
          onViewPhoto={onViewPhoto}
        />
      </QueryClientProvider>,
    );

    if (ownerId) await user.click(screen.getByRole("button", { name: "Profile photo" }));
    await user.click(screen.getByRole("button", { name: "View full photo" }));

    expect(onViewPhoto).toHaveBeenCalledOnce();
    expect(screen.queryByRole("group", { name: "Profile photo actions" })).not.toBeInTheDocument();
    client.clear();
  },
);
