import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import { createDeferred } from "@/tests/createDeferred.ts";
import { jsonResponse } from "@/tests/jsonResponse.ts";
import { createTestQueryClient } from "@/tests/createTestQueryClient.ts";
import { ProfilePhoto } from "./ProfilePhoto.tsx";

vi.mock("@/api/apiFetch.ts", () => ({ apiFetch: vi.fn() }));

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

it.each([
  { ownerId: 1, profile: "own" },
  { ownerId: undefined, profile: "another user's" },
])(
  "opens the detail dialog on $profile profile, fetching anew on each open",
  async ({ ownerId }) => {
    const client = createTestQueryClient();
    const lookup = createDeferred<Response>();
    const detailUrl = "https://cdn.example.test/detail.webp?Signature=first";
    vi.mocked(apiFetch)
      .mockReturnValueOnce(lookup.promise)
      .mockResolvedValueOnce(jsonResponse({ detailUrl: null }));
    const user = userEvent.setup();
    render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <ProfilePhoto
            ownerId={ownerId}
            size={80}
            alt="Profile"
            thumbnailUrl="https://cdn.example.test/thumbnail.webp"
            handle="a/b?#"
          />
        </QueryClientProvider>
      </StrictMode>,
    );

    const openViewer = async () => {
      if (ownerId) await user.click(screen.getByRole("button", { name: "Profile photo" }));
      await user.click(screen.getByRole("button", { name: "View full photo" }));
      return within(await screen.findByRole("dialog", { name: "Profile photo" }));
    };

    expect(apiFetch).not.toHaveBeenCalled();
    const viewer = await openViewer();
    expect(screen.queryByRole("group", { name: "Profile photo actions" })).not.toBeInTheDocument();
    expect(viewer.getByRole("status")).toHaveTextContent("Loading photo…");
    expect(apiFetch).toHaveBeenCalledWith(
      "/users/a%2Fb%3F%23/profile-image/detail",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    await act(async () => lookup.resolve(jsonResponse({ detailUrl })));

    const image = viewer.getByAltText("Full profile photo");
    expect(image).toHaveAttribute("src", detailUrl);
    expect(viewer.getByRole("status")).toBeVisible();
    fireEvent.load(image);
    expect(viewer.queryByRole("status")).not.toBeInTheDocument();
    expect(image).toBeVisible();

    await user.click(viewer.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const reopened = await openViewer();
    expect(await reopened.findByText("No profile photo")).toBeVisible();
    expect(reopened.queryByRole("img")).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  },
);
