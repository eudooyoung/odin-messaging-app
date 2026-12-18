import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import type { AuthUser } from "@/features/auth/auth.type.ts";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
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
  vi.useRealTimers();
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

describe("detail request lifecycle", () => {
  const detailUrl = "https://cdn.example.test/detail.webp?Signature=current";
  const newUrl = "https://cdn.example.test/detail.webp?Signature=retry";
  const viewerSession = {
    id: 9,
    username: "viewer",
    handle: "viewer",
    displayName: "Viewer",
  };

  function renderVisitor() {
    const client = createTestQueryClient();
    client.setQueryData(authMeQueryOptions.queryKey, viewerSession);
    render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <ProfilePhoto handle="other" size={80} alt="Other user's photo" thumbnailUrl={null} />
        </QueryClientProvider>
      </StrictMode>,
    );
    const open = async () => {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "View full photo" }));
      });
      return within(screen.getByRole("dialog", { name: "Profile photo" }));
    };
    const signal = () => vi.mocked(apiFetch).mock.lastCall?.[1]?.signal;
    return { client, open, signal };
  }

  it.each([401, 404, 500])(
    "shows a final API %s in place and retries only on user action",
    async (status) => {
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(jsonResponse({ detailUrl: newUrl }));
      const { client, open } = renderVisitor();
      const viewer = await open();

      expect(viewer.getByRole("alert")).toHaveTextContent("Photo couldn’t be loaded.");
      expect(client.getQueryData(authMeQueryOptions.queryKey)).toEqual(viewerSession);
      expect(apiFetch).toHaveBeenCalledOnce();

      await act(async () => fireEvent.click(viewer.getByRole("button", { name: "Try again" })));
      const image = viewer.getByAltText("Full profile photo");
      expect(image).toHaveAttribute("src", newUrl);
      fireEvent.load(image);
      expect(viewer.queryByRole("alert")).not.toBeInTheDocument();
      expect(apiFetch).toHaveBeenCalledTimes(2);
    },
  );

  it("fetches a fresh URL after an image error", async () => {
    const retry = createDeferred<Response>();
    vi.mocked(apiFetch)
      .mockResolvedValueOnce(jsonResponse({ detailUrl }))
      .mockReturnValueOnce(retry.promise);
    const { open } = renderVisitor();
    const viewer = await open();

    fireEvent.error(viewer.getByAltText("Full profile photo"));
    expect(viewer.getByRole("alert")).toBeVisible();
    expect(apiFetch).toHaveBeenCalledOnce();

    await act(async () => fireEvent.click(viewer.getByRole("button", { name: "Try again" })));
    expect(viewer.getByRole("status")).toBeVisible();
    await act(async () => retry.resolve(jsonResponse({ detailUrl: newUrl })));
    expect(viewer.getByAltText("Full profile photo")).toHaveAttribute("src", newUrl);
  });

  it("aborts the lookup on close and ignores a response delivered after reopening", async () => {
    const oldLookup = createDeferred<Response>();
    vi.mocked(apiFetch)
      .mockReturnValueOnce(oldLookup.promise)
      .mockResolvedValueOnce(jsonResponse({ detailUrl: newUrl }));
    const { open, signal } = renderVisitor();
    const viewer = await open();
    const oldSignal = signal();

    fireEvent.click(viewer.getByRole("button", { name: "Close" }));
    expect(oldSignal?.aborted).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const reopened = await open();
    await act(async () => oldLookup.resolve(jsonResponse({ detailUrl })));
    expect(reopened.getByAltText("Full profile photo")).toHaveAttribute("src", newUrl);
  });

  it("stops the pending native image request on close", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(jsonResponse({ detailUrl }));
    const { open } = renderVisitor();
    const viewer = await open();
    const image = viewer.getByAltText("Full profile photo");

    fireEvent.click(viewer.getByRole("button", { name: "Close" }));

    expect(image).not.toHaveAttribute("src");
    fireEvent.load(image);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shares one 60 second deadline across the API lookup and image load", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const lookup = createDeferred<Response>();
    vi.mocked(apiFetch).mockReturnValueOnce(lookup.promise);
    const { open, signal } = renderVisitor();
    const viewer = await open();

    await act(async () => vi.advanceTimersByTimeAsync(59_000));
    await act(async () => lookup.resolve(jsonResponse({ detailUrl })));
    const image = viewer.getByAltText("Full profile photo");
    await act(async () => vi.advanceTimersByTimeAsync(999));
    expect(viewer.getByRole("status")).toBeVisible();

    await act(async () => vi.advanceTimersByTimeAsync(1));

    expect(viewer.getByRole("alert")).toBeVisible();
    expect(signal()?.aborted).toBe(true);
    expect(image).not.toHaveAttribute("src");
    fireEvent.load(image);
    expect(viewer.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(viewer.queryByRole("status")).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("rejects image completion after the deadline even before the queued timer runs", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    vi.mocked(apiFetch).mockResolvedValueOnce(jsonResponse({ detailUrl }));
    const { open } = renderVisitor();
    const viewer = await open();

    now.mockReturnValue(60_000);
    fireEvent.load(viewer.getByAltText("Full profile photo"));

    expect(viewer.getByRole("alert")).toBeVisible();
  });

  it("closes on confirmed session expiration during the common refresh", async () => {
    const { client, open, signal } = renderVisitor();
    // Open first and then let the mocked shared refresh finish.
    const lookup = createDeferred<Response>();
    vi.mocked(apiFetch).mockReturnValueOnce(lookup.promise);
    await open();
    const oldSignal = signal();

    await act(async () => {
      vi.mocked(apiFetch).mock.lastCall?.[1]?.onRefreshUnauthorized?.();
      lookup.resolve(new Response(null, { status: 401 }));
    });

    expect(client.getQueryData(authMeQueryOptions.queryKey)).toBeNull();
    expect(oldSignal?.aborted).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each(["logout", "account change"])("aborts the active lookup on %s", async (transition) => {
    const lookup = createDeferred<Response>();
    vi.mocked(apiFetch).mockReturnValueOnce(lookup.promise);
    const { client, open, signal } = renderVisitor();
    await open();
    const oldSignal = signal();

    await act(async () => {
      client.setQueryData<AuthUser | null>(
        authMeQueryOptions.queryKey,
        () => (transition === "logout" ? null : { ...viewerSession, id: 10 }),
      );
      lookup.resolve(jsonResponse({ detailUrl }));
    });

    expect(oldSignal?.aborted).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
