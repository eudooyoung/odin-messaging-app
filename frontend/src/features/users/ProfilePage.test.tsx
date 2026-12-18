import { type QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as uploadApi from "@/api/apiUpload.ts";
import { apiFetch } from "@/api/apiFetch.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
import type { AuthUser } from "@/features/auth/auth.type.ts";
import { createDeferred } from "@/tests/createDeferred.ts";
import { createTestQueryClient } from "@/tests/createTestQueryClient.ts";
import { jsonResponse } from "@/tests/jsonResponse.ts";
import { ProfilePage } from "./ProfilePage.tsx";
import { ProfilePhotoCropDialog } from "./ProfilePhotoCropDialog.tsx";
import { ProfileImageRegistrationError, registerProfilePhoto } from "./registerProfilePhoto.ts";
import type { UpdatedUserProfile, UserProfile } from "./user.type.ts";
import { orientProfilePhoto } from "./profilePhotoOrientation.ts";
import { userProfileQueryOptions } from "./userProfileQuery.ts";
import { updateUserProfile } from "./updateUserProfile.ts";

vi.mock("@/api/apiFetch.ts", () => ({
  apiFetch: vi.fn(),
}));

vi.mock("./registerProfilePhoto.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./registerProfilePhoto.ts")>()),
  registerProfilePhoto: vi.fn(),
}));

vi.mock("./updateUserProfile.ts", () => ({
  updateUserProfile: vi.fn(),
}));

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

const currentUser: AuthUser = {
  id: 1,
  username: "current-user",
  handle: "current_handle",
  displayName: "Current User",
};

const baseProfile: UserProfile = {
  id: currentUser.id,
  handle: currentUser.handle,
  displayName: "Current User",
  bio: "Current bio",
  thumbnailUrl: null,
};

const profileQueryKey = userProfileQueryOptions(currentUser.handle).queryKey;

const profileResponse = (profile: UserProfile) => jsonResponse(profile);

const renderProfilePage = (
  queryClient: QueryClient,
  observer?: ReactNode,
  initialEntries = ["/profile"],
) => {
  queryClient.setQueryData(authMeQueryOptions.queryKey, currentUser);

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route
            path="/profile"
            element={
              <>
                <ProfilePage />
                {observer}
              </>
            }
          />
          <Route path="/" element={<h1>Messages</h1>} />
          <Route path="/previous" element={<h1>Previous page</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const submitProfileChanges = async (
  user: ReturnType<typeof userEvent.setup>,
  changes: {
    displayName: string;
    bio?: string;
  },
) => {
  const displayNameInput = await screen.findByRole("textbox", {
    name: "Display name",
  });
  await user.clear(displayNameInput);
  if (changes.displayName) {
    await user.type(displayNameInput, changes.displayName);
  }

  const bioInput =
    changes.bio === undefined ? undefined : screen.getByRole("textbox", { name: "Bio" });
  if (bioInput) {
    await user.clear(bioInput);
    if (changes.bio) {
      await user.type(bioInput, changes.bio);
    }
  }

  const submitButton = screen.getByRole("button", { name: "Save profile" });
  await user.click(submitButton);

  return { displayNameInput, bioInput, submitButton };
};

const ProfileQueryObserver = () => {
  const { data: profile } = useQuery(userProfileQueryOptions(currentUser.handle));

  return <output data-testid="profile-query-display-name">{profile?.displayName}</output>;
};

describe("ProfilePage", () => {
  describe("navigation", () => {
    it.each([
      { viewport: "mobile", width: 375 },
      { viewport: "desktop", width: 1024 },
    ])("can close a failed profile editor on $viewport", async ({ width }) => {
      vi.stubGlobal("innerWidth", width);
      vi.mocked(apiFetch).mockRejectedValue(new TypeError("Failed to fetch"));
      const user = userEvent.setup();

      renderProfilePage(queryClient, undefined, ["/previous", "/profile"]);

      expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load profile");
      await user.click(screen.getByRole("link", { name: "Close profile" }));

      expect(await screen.findByRole("heading", { name: "Previous page" })).toBeInTheDocument();
    });

    it("returns to the previous history entry from the profile editor", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      const user = userEvent.setup();

      renderProfilePage(queryClient, undefined, ["/previous", "/profile"]);

      await user.click(await screen.findByRole("link", { name: "Close profile" }));

      expect(await screen.findByRole("heading", { name: "Previous page" })).toBeInTheDocument();
    });
  });

  describe("photo selection", () => {
    const thumbnailUrl = "https://cdn.example.test/thumbnail.webp";

    const mockRegistration = (registration = Promise.resolve({ thumbnailUrl })) => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      vi.mocked(registerProfilePhoto).mockReturnValue(registration);
    };

    beforeEach(() => {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
      // jsdom provides the dialog element without a native modal implementation.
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
      vi.restoreAllMocks();
    });

    const pngFile = (name: string) =>
      new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], name, { type: "image/png" });

    it("offers registration for an empty avatar and closes without selecting", async () => {
      mockRegistration();
      const user = userEvent.setup();
      renderProfilePage(queryClient);
      const trigger = await screen.findByRole("button", { name: "Profile photo" });

      await user.click(trigger);

      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("button", { name: "Add profile photo" })).toHaveFocus();
      expect(screen.queryByRole("button", { name: "View full photo" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Remove profile photo" }),
      ).not.toBeInTheDocument();

      await user.keyboard("{Escape}");

      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(trigger).toHaveFocus();
      expect(screen.queryByRole("button", { name: "Add profile photo" })).not.toBeInTheDocument();
    });

    it("opens the existing file picker for replacement and closes the menu", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse({ ...baseProfile, thumbnailUrl }));
      const user = userEvent.setup();
      const { container } = renderProfilePage(queryClient);
      const trigger = await screen.findByRole("button", { name: "Profile photo" });
      const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const openPicker = vi.spyOn(input, "click");

      await user.click(trigger);
      expect(screen.getByRole("button", { name: "View full photo" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Change profile photo" }));

      expect(openPicker).toHaveBeenCalledOnce();
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("replaces an existing photo and fetches its new detail after retrying a failed upload", async () => {
      const previousUrl = "https://cdn.example.test/previous.webp";
      const previousProfile = { ...baseProfile, thumbnailUrl: previousUrl };
      const oldDetail = "https://cdn.example.test/old-detail.webp";
      const newDetail = "https://cdn.example.test/new-detail.webp";
      let detailUrl = oldDetail;
      vi.mocked(apiFetch).mockImplementation(async (path) =>
        path === "/users/current_handle/profile-image/detail"
          ? jsonResponse({ detailUrl })
          : profileResponse(previousProfile),
      );
      const registration = createDeferred<{ thumbnailUrl: string }>();
      vi.mocked(registerProfilePhoto)
        .mockRejectedValueOnce(new ProfileImageRegistrationError(500))
        .mockReturnValueOnce(registration.promise);
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn().mockResolvedValue({ width: 260, height: 400, close: vi.fn() }),
      );
      const user = userEvent.setup();
      const { container } = renderProfilePage(queryClient);
      const trigger = await screen.findByRole("button", { name: "Profile photo" });
      const openDetail = async () => {
        await user.click(trigger);
        await user.click(screen.getByRole("button", { name: "View full photo" }));
        const image = await screen.findByAltText("Full profile photo");
        fireEvent.load(image);
        return image;
      };
      expect(await openDetail()).toHaveAttribute("src", oldDetail);
      await user.click(screen.getByRole("button", { name: "Close" }));
      await user.click(trigger);
      await user.click(screen.getByRole("button", { name: "Change profile photo" }));
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const file = pngFile("replacement.png");
      await user.upload(picker, file);
      await user.click(await screen.findByRole("button", { name: "Save photo" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Photo couldn’t be uploaded.");
      expect(queryClient.getQueryData(profileQueryKey)).toEqual(previousProfile);
      expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", previousUrl);
      await user.click(screen.getByRole("button", { name: "Retry upload" }));
      expect(screen.getByRole("button", { name: "Uploading..." })).toBeDisabled();
      expect(queryClient.getQueryData(profileQueryKey)).toEqual(previousProfile);
      await act(async () => registration.resolve({ thumbnailUrl }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(queryClient.getQueryData(profileQueryKey)).toEqual({
        ...previousProfile,
        thumbnailUrl,
      });
      await waitFor(() =>
        expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl),
      );
      detailUrl = newDetail;
      expect(await openDetail()).toHaveAttribute("src", newDetail);
      expect(apiFetch).toHaveBeenCalledTimes(3);
    });

    it("applies a confirmed 204 to the current profile cache and restores the default avatar", async () => {
      const currentProfile = { ...baseProfile, thumbnailUrl };
      const otherProfile = { ...currentProfile, id: 2, handle: "other-user" };
      const otherKey = userProfileQueryOptions(otherProfile.handle).queryKey;
      queryClient.setQueryData(otherKey, otherProfile);
      const removal = createDeferred<Response>();
      vi.mocked(apiFetch).mockImplementation((path) =>
        path === "/users/me/profile-image"
          ? removal.promise
          : Promise.resolve(profileResponse(currentProfile)),
      );
      const user = userEvent.setup();
      renderProfilePage(queryClient);
      const trigger = await screen.findByRole("button", { name: "Profile photo" });

      await user.click(trigger);
      await user.click(screen.getByRole("button", { name: "Remove profile photo" }));
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("dialog", { name: "Remove profile photo?" })).toBeVisible();
      expect(apiFetch).not.toHaveBeenCalledWith("/users/me/profile-image", expect.anything());
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      expect(apiFetch).toHaveBeenCalledWith(
        "/users/me/profile-image",
        expect.objectContaining({
          method: "DELETE",
          signal: expect.any(AbortSignal),
        }),
      );

      expect(queryClient.getQueryData(profileQueryKey)).toEqual(currentProfile);
      expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);
      await act(async () => removal.resolve(new Response(null, { status: 204 })));

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(queryClient.getQueryData(profileQueryKey)).toEqual(baseProfile);
      expect(queryClient.getQueryData(otherKey)).toEqual(otherProfile);
      await waitFor(() => expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument());
      expect(apiFetch).toHaveBeenCalledTimes(2);
      await user.click(trigger);
      expect(screen.getByRole("button", { name: "Add profile photo" })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Remove profile photo" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "View full photo" })).not.toBeInTheDocument();
    });

    it.each(["Cancel", "Close", "Escape"])(
      "dismisses the confirmation via %s without deleting",
      async (action) => {
        vi.mocked(apiFetch).mockResolvedValue(profileResponse({ ...baseProfile, thumbnailUrl }));
        const user = userEvent.setup();
        renderProfilePage(queryClient);
        const trigger = await screen.findByRole("button", { name: "Profile photo" });
        await user.click(trigger);
        await user.click(screen.getByRole("button", { name: "Remove profile photo" }));
        const dialog = screen.getByRole("dialog", { name: "Remove profile photo?" });
        if (action === "Escape") fireEvent(dialog, new Event("cancel", { cancelable: true }));
        else await user.click(screen.getByRole("button", { name: action }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
        expect(apiFetch).not.toHaveBeenCalledWith("/users/me/profile-image", expect.anything());
      },
    );

    it.each([404, 500, "network", "timeout"])(
      "keeps the photo and supports retry after %s",
      async (failure) => {
        const profile = { ...baseProfile, thumbnailUrl };
        const pending = createDeferred<Response>();
        const request = vi
          .fn()
          .mockReturnValueOnce(pending.promise)
          .mockResolvedValueOnce(new Response(null, { status: 204 }));
        vi.mocked(apiFetch).mockImplementation((path) =>
          path === "/users/me/profile-image"
            ? request()
            : Promise.resolve(profileResponse(profile)),
        );
        const user = userEvent.setup();
        renderProfilePage(queryClient);
        const trigger = await screen.findByRole("button", { name: "Profile photo" });
        await user.click(trigger);
        await user.click(screen.getByRole("button", { name: "Remove profile photo" }));
        const dialog = screen.getByRole("dialog", { name: "Remove profile photo?" });
        await user.click(screen.getByRole("button", { name: "Remove photo" }));
        expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
        fireEvent(dialog, new Event("cancel", { cancelable: true }));
        expect(dialog).toBeVisible();
        await act(async () => {
          if (typeof failure === "number") pending.resolve(new Response(null, { status: failure }));
          else
            pending.resolve(
              Promise.reject(
                failure === "timeout"
                  ? new DOMException("Timed out", "TimeoutError")
                  : new TypeError("Network failed"),
              ),
            );
        });
        expect(await screen.findByRole("alert")).toHaveTextContent("Photo couldn’t be removed.");
        expect(dialog).toBeVisible();
        expect(screen.getByRole("button", { name: "Close" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
        expect(queryClient.getQueryData(profileQueryKey)).toEqual(profile);
        expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);
        expect(request).toHaveBeenCalledOnce();
        expect(apiFetch).toHaveBeenCalledTimes(2);
        await user.click(screen.getByRole("button", { name: "Try again" }));
        expect(request).toHaveBeenCalledTimes(2);
        expect(dialog).not.toBeInTheDocument();
        expect(queryClient.getQueryData(profileQueryKey)).toEqual(baseProfile);
        await waitFor(() => expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument());
      },
    );

    it.each([false, true])("closes on session termination (pending=%s)", async (pending) => {
      const removal = createDeferred<Response>();
      vi.mocked(apiFetch).mockImplementation((path) =>
        path === "/users/me/profile-image"
          ? removal.promise
          : Promise.resolve(profileResponse({ ...baseProfile, thumbnailUrl })),
      );
      const user = userEvent.setup();
      renderProfilePage(queryClient);
      await user.click(await screen.findByRole("button", { name: "Profile photo" }));
      await user.click(screen.getByRole("button", { name: "Remove profile photo" }));
      if (pending) await user.click(screen.getByRole("button", { name: "Remove photo" }));
      const signal = vi
        .mocked(apiFetch)
        .mock.calls.find(([path]) => path === "/users/me/profile-image")?.[1]?.signal;
      await act(async () => queryClient.setQueryData(authMeQueryOptions.queryKey, null));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      if (pending) {
        expect(signal?.aborted).toBe(true);
        await act(async () => removal.resolve(new Response(null, { status: 204 })));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(queryClient.getQueryData(profileQueryKey)).toEqual({ ...baseProfile, thumbnailUrl });
      }
    });

    it.each([200, 401])(
      "recovers or closes after a final 401 and session lookup %s",
      async (status) => {
        const profile = { ...baseProfile, thumbnailUrl };
        const auth = createDeferred<Response>();
        vi.mocked(apiFetch).mockImplementation(async (path) => {
          if (path === "/users/me/profile-image") return new Response(null, { status: 401 });
          if (path === "/auth/me") return auth.promise;
          return profileResponse(profile);
        });
        function AuthObserver() {
          useQuery({ ...authMeQueryOptions, staleTime: Infinity });
          return null;
        }
        const user = userEvent.setup();
        renderProfilePage(queryClient, <AuthObserver />);
        await user.click(await screen.findByRole("button", { name: "Profile photo" }));
        await user.click(screen.getByRole("button", { name: "Remove profile photo" }));
        await user.click(screen.getByRole("button", { name: "Remove photo" }));
        await act(async () =>
          auth.resolve(status === 401 ? new Response(null, { status }) : jsonResponse(currentUser)),
        );
        await waitFor(() =>
          expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual(
            status === 401 ? null : currentUser,
          ),
        );
        if (status === 401) expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        else expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
        expect(queryClient.getQueryData(profileQueryKey)).toEqual(profile);
      },
    );

    it("reports an invalid format below the photo action without saving the profile", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      const user = userEvent.setup({ applyAccept: false });
      const { container } = renderProfilePage(queryClient);
      const photoButton = await screen.findByRole("button", { name: "Profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;

      await user.upload(picker, new File(["gif"], "profile.gif", { type: "image/gif" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Choose a JPEG, PNG, or WebP image.");
      expect(photoButton).toHaveAccessibleDescription(alert.textContent);
      expect(updateUserProfile).not.toHaveBeenCalled();
    });

    it("writes the registered thumbnail into the profile cache and falls back on a load error", async () => {
      mockRegistration();
      const { user, dialog } = await openCrop();

      await user.click(screen.getByRole("button", { name: "Save photo" }));

      expect(dialog).not.toBeInTheDocument();
      expect(queryClient.getQueryData(profileQueryKey)).toEqual({ ...baseProfile, thumbnailUrl });
      expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual(currentUser);
      expect(apiFetch).toHaveBeenCalledOnce();
      const thumbnail = await screen.findByAltText("Profile photo");
      expect(thumbnail).toHaveAttribute("src", thumbnailUrl);

      fireEvent.error(thumbnail);
      expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Profile photo" })).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(queryClient.getQueryData(profileQueryKey)).toEqual({ ...baseProfile, thumbnailUrl });
      expect(updateUserProfile).not.toHaveBeenCalled();

      const nextUrl = "https://cdn.example.test/replacement.webp";
      act(() => {
        queryClient.setQueryData(profileQueryKey, { ...baseProfile, thumbnailUrl: nextUrl });
      });
      expect(await screen.findByAltText("Profile photo")).toHaveAttribute("src", nextUrl);
    });

    it("accepts the current thumbnail from a profile refetch after remount", async () => {
      mockRegistration();
      const { user, unmount } = await openCrop();
      await user.click(screen.getByRole("button", { name: "Save photo" }));
      expect(await screen.findByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);

      unmount();
      const refreshedProfile = {
        ...baseProfile,
        bio: "New bio from the server",
        thumbnailUrl: "https://cdn.example.test/refreshed.webp",
      };
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(refreshedProfile));
      renderProfilePage(queryClient);

      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Bio" })).toHaveValue(refreshedProfile.bio),
      );
      expect(queryClient.getQueryData(profileQueryKey)).toEqual(refreshedProfile);
      expect(screen.getByAltText("Profile photo")).toHaveAttribute(
        "src",
        refreshedProfile.thumbnailUrl,
      );
      expect(registerProfilePhoto).toHaveBeenCalledOnce();
    });

    it("keeps the registered thumbnail when saving text under a new profile handle", async () => {
      mockRegistration();
      const { user } = await openCrop();
      await user.click(screen.getByRole("button", { name: "Save photo" }));
      expect(await screen.findByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);

      const updatedProfile = { ...baseProfile, handle: "new_handle", displayName: "New name" };
      vi.mocked(updateUserProfile).mockResolvedValue({
        ...updatedProfile,
        username: currentUser.username,
      });
      vi.mocked(apiFetch).mockResolvedValue(profileResponse({ ...updatedProfile, thumbnailUrl }));
      const handle = screen.getByRole("textbox", { name: "Profile ID" });
      await user.clear(handle);
      await user.type(handle, updatedProfile.handle);
      await submitProfileChanges(user, { displayName: updatedProfile.displayName });

      expect(await screen.findByText("Profile updated")).toBeVisible();
      expect(
        queryClient.getQueryData(userProfileQueryOptions(updatedProfile.handle).queryKey),
      ).toEqual({
        ...updatedProfile,
        thumbnailUrl,
      });
      expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);
    });

    it("keeps the newest photo when an older selection finishes validating later", async () => {
      const bitmap = { width: 128, height: 200, close: vi.fn() };
      const firstDecode = createDeferred<typeof bitmap>();
      const decode = vi
        .fn()
        .mockReturnValueOnce(firstDecode.promise)
        .mockResolvedValue({ ...bitmap });
      vi.stubGlobal("createImageBitmap", decode);
      mockRegistration();
      const user = userEvent.setup();
      const { container } = renderProfilePage(queryClient);
      await screen.findByRole("button", { name: "Profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;

      const firstPhoto = pngFile("first.png");
      await user.upload(picker, firstPhoto);
      await waitFor(() =>
        expect(decode).toHaveBeenCalledWith(firstPhoto, { imageOrientation: "from-image" }),
      );
      const newestPhoto = pngFile("newest.png");
      await user.upload(picker, newestPhoto);
      await screen.findByRole("dialog", { name: "Crop profile photo" });

      await act(async () => firstDecode.resolve(bitmap));

      await user.click(screen.getByRole("button", { name: "Save photo" }));
      await screen.findByAltText("Profile photo");
      expect(registerProfilePhoto).toHaveBeenCalledWith(
        expect.objectContaining({ file: newestPhoto }),
      );
    });
    it.each(["logout", "account change", "route exit"])(
      "discards a late registration response after %s",
      async (transition) => {
        const registration = createDeferred<{ thumbnailUrl: string }>();
        mockRegistration(registration.promise);
        vi.stubGlobal(
          "createImageBitmap",
          vi.fn().mockResolvedValue({
            width: 128,
            height: 200,
            close: vi.fn(),
          }),
        );
        const user = userEvent.setup();
        const { container, unmount } = renderProfilePage(queryClient);
        await screen.findByRole("button", { name: "Profile photo" });
        await user.upload(
          container.querySelector<HTMLInputElement>('input[type="file"]')!,
          pngFile("portrait.png"),
        );
        await user.click(await screen.findByRole("button", { name: "Save photo" }));

        const signal = vi.mocked(registerProfilePhoto).mock.lastCall?.[0].signal;
        expect(signal?.aborted).toBe(false);
        expect(screen.getByRole("button", { name: "Uploading..." })).toBeDisabled();
        expect(screen.getByRole("slider", { name: "Zoom" })).toBeDisabled();

        await act(async () => {
          if (transition === "logout") queryClient.clear();
          if (transition === "account change") {
            queryClient.setQueryData<AuthUser>(authMeQueryOptions.queryKey, {
              ...currentUser,
              id: 2,
            });
          }
          if (transition === "route exit") unmount();
          expect(signal?.aborted).toBe(true);
          registration.resolve({ thumbnailUrl });
        });

        expect(queryClient.getQueryData<UserProfile>(profileQueryKey)?.thumbnailUrl).toBe(
          transition === "logout" ? undefined : null,
        );
        expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      },
    );

    it("discards the registration if the same account returns after logout", async () => {
      const registration = createDeferred<{ thumbnailUrl: string }>();
      mockRegistration(registration.promise);
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn().mockResolvedValue({
          width: 160,
          height: 200,
          close: vi.fn(),
        }),
      );
      const user = userEvent.setup();
      const { container } = renderProfilePage(queryClient);
      await screen.findByRole("button", { name: "Profile photo" });
      await user.upload(
        container.querySelector<HTMLInputElement>('input[type="file"]')!,
        pngFile("portrait.png"),
      );
      await user.click(await screen.findByRole("button", { name: "Save photo" }));
      const signal = vi.mocked(registerProfilePhoto).mock.lastCall?.[0].signal;

      await act(async () => {
        queryClient.setQueryData<AuthUser | null>(authMeQueryOptions.queryKey, null);
        queryClient.setQueryData<AuthUser>(authMeQueryOptions.queryKey, currentUser);
        expect(signal?.aborted).toBe(true);
        registration.resolve({ thumbnailUrl });
      });

      expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    async function openCrop(observer?: ReactNode) {
      const bitmap = { width: 260, height: 400, close: vi.fn() };
      vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
      const user = userEvent.setup();
      const file = pngFile("portrait.png");
      const { container, unmount } = renderProfilePage(queryClient, observer);
      await screen.findByRole("button", { name: "Profile photo" });
      await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, file);
      const dialog = await screen.findByRole("dialog", { name: "Crop profile photo" });
      return { user, file, bitmap, dialog, unmount };
    }

    it("keeps the modal locked and displays upload progress until the response", async () => {
      const registration = createDeferred<{ thumbnailUrl: string }>();
      mockRegistration(registration.promise);
      const { user, dialog } = await openCrop();

      await user.click(screen.getByRole("button", { name: "Save photo" }));
      expect(screen.getByRole("button", { name: "Uploading..." })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      expect(screen.getByRole("slider", { name: "Zoom" })).toBeDisabled();
      expect(screen.getByLabelText(/^Crop position/)).toHaveAttribute("aria-disabled", "true");
      expect(fireEvent(dialog, new Event("cancel", { cancelable: true }))).toBe(false);
      expect(dialog).toBeVisible();
      expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");

      const emit = vi.mocked(registerProfilePhoto).mock.lastCall?.[0].onUploadEvent;
      act(() => emit?.({ type: "progress", loaded: 10, total: 40, lengthComputable: true }));
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
      expect(dialog).not.toHaveTextContent("25%");

      act(() => emit?.({ type: "progress", loaded: 20, total: 0, lengthComputable: false }));
      expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
      act(() => emit?.({ type: "progress", loaded: 40, total: 40, lengthComputable: true }));
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
      act(() => emit?.({ type: "complete" }));
      expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
      expect(dialog).toBeVisible();

      act(() => emit?.({ type: "refresh" }));
      act(() => emit?.({ type: "start" }));
      expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
      act(() => emit?.({ type: "progress", loaded: 4, total: 40, lengthComputable: true }));
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");

      await act(async () => registration.resolve({ thumbnailUrl }));
      expect(dialog).not.toBeInTheDocument();
    });

    it.each(["server failure", "timeout", "timeout during refresh"] as const)(
      "keeps the selected photo and crop after %s and sends a fresh request on Retry upload",
      async (failure) => {
        mockRegistration();
        const register = vi.mocked(registerProfilePhoto);
        const error =
          failure === "server failure"
            ? new ProfileImageRegistrationError(503)
            : new uploadApi.UploadTimeoutError(
                failure === "timeout during refresh"
                  ? Promise.resolve(new Response(null, { status: 204 }))
                  : undefined,
              );
        register.mockRejectedValueOnce(error);
        const { user, file, bitmap, dialog } = await openCrop();
        const zoom = screen.getByRole("slider", { name: "Zoom" });
        fireEvent.change(zoom, { target: { value: "50" } });
        await user.click(screen.getByRole("button", { name: "Save photo" }));

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(
          failure === "server failure" ? "Photo couldn’t be uploaded." : "Photo upload timed out.",
        );
        expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
        expect(zoom).toBeEnabled();
        expect(zoom).toHaveValue("50");
        expect(bitmap.close).not.toHaveBeenCalled();
        expect(register).toHaveBeenCalledOnce();

        await user.click(screen.getByRole("button", { name: "Retry upload" }));
        expect(register).toHaveBeenCalledTimes(2);
        const [first, second] = register.mock.calls.map(([input]) => input);
        expect(second.file).toBe(file);
        expect(second.crop).toEqual(first.crop);
        expect(second.signal).not.toBe(first.signal);
        expect(dialog).not.toBeInTheDocument();
      },
    );

    it.each([200, 401])(
      "handles a final replacement 401 when session lookup returns %s",
      async (status) => {
        const previousProfile = {
          ...baseProfile,
          thumbnailUrl: "https://cdn.example.test/previous.webp",
        };
        const session = createDeferred<Response>();
        mockRegistration();
        vi.mocked(apiFetch).mockImplementation(async (path) =>
          path === "/auth/me" ? session.promise : profileResponse(previousProfile),
        );
        vi.mocked(registerProfilePhoto).mockRejectedValueOnce(
          new ProfileImageRegistrationError(401),
        );
        function AuthObserver() {
          useQuery({ ...authMeQueryOptions, staleTime: Infinity });
          return null;
        }
        const { user, bitmap, dialog } = await openCrop(<AuthObserver />);
        await user.click(screen.getByRole("button", { name: "Save photo" }));
        expect(dialog).toBeVisible();
        expect(queryClient.getQueryData(profileQueryKey)).toEqual(previousProfile);
        await act(async () =>
          session.resolve(
            status === 401 ? new Response(null, { status }) : jsonResponse(currentUser),
          ),
        );
        if (status === 401) {
          expect(dialog).not.toBeInTheDocument();
          expect(bitmap.close).toHaveBeenCalledOnce();
        } else {
          expect(dialog).toBeVisible();
          expect(bitmap.close).not.toHaveBeenCalled();
          expect(screen.getByRole("button", { name: "Retry upload" })).toBeEnabled();
          await user.click(screen.getByRole("button", { name: "Retry upload" }));
          expect(dialog).not.toBeInTheDocument();
          expect(queryClient.getQueryData(profileQueryKey)).toEqual({
            ...baseProfile,
            thumbnailUrl,
          });
        }
      },
    );

    it.each([200, 401])(
      "checks the session after a late refresh 401 and respects the auth query status %s",
      async (status) => {
        const refresh = createDeferred<Response>();
        const session = createDeferred<Response>();
        mockRegistration();
        vi.mocked(apiFetch).mockImplementation(async (path) =>
          path === "/auth/me" ? session.promise : profileResponse(baseProfile),
        );
        vi.mocked(registerProfilePhoto).mockRejectedValueOnce(
          new uploadApi.UploadTimeoutError(refresh.promise),
        );
        function AuthObserver() {
          useQuery({ ...authMeQueryOptions, staleTime: Infinity });
          return null;
        }
        const { user, bitmap, dialog } = await openCrop(<AuthObserver />);
        await user.click(screen.getByRole("button", { name: "Save photo" }));

        expect(await screen.findByRole("alert")).toHaveTextContent("Photo upload timed out.");
        expect(dialog).toBeVisible();
        expect(bitmap.close).not.toHaveBeenCalled();
        expect(apiFetch).not.toHaveBeenCalledWith("/auth/me", expect.anything());

        await act(async () => refresh.resolve(new Response(null, { status: 401 })));
        expect(apiFetch).toHaveBeenCalledWith("/auth/me", expect.anything());
        expect(dialog).toBeVisible();

        await act(async () => {
          session.resolve(
            status === 401 ? new Response(null, { status }) : jsonResponse(currentUser),
          );
        });
        await waitFor(() => {
          expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual(
            status === 401 ? null : currentUser,
          );
        });

        if (status === 401) {
          expect(dialog).not.toBeInTheDocument();
          expect(bitmap.close).toHaveBeenCalledOnce();
        } else {
          expect(dialog).toBeVisible();
          expect(bitmap.close).not.toHaveBeenCalled();
          expect(screen.getByRole("button", { name: "Retry upload" })).toBeEnabled();
        }
        expect(registerProfilePhoto).toHaveBeenCalledOnce();
      },
    );

    it("confirms the current oriented pixel square after zoom and keyboard movement", async () => {
      const onSave = vi.fn();
      const user = userEvent.setup();
      const image = orientProfilePhoto({ width: 601, height: 301 } as ImageBitmap, 6);
      render(<ProfilePhotoCropDialog image={image} onCancel={vi.fn()} onSave={onSave} />);
      const slider = screen.getByRole("slider", { name: "Zoom" });
      const preview = screen.getByLabelText("Crop position. Use arrow keys to move the photo.");

      for (let zoom = 1; zoom <= 100; zoom++) {
        fireEvent.change(slider, { target: { value: String(zoom) } });
      }
      preview.focus();
      await user.keyboard("{ArrowLeft}{ArrowDown}");
      await user.click(screen.getByRole("button", { name: "Save photo" }));

      expect(onSave).toHaveBeenCalledWith({ x: 88, y: 236, width: 128, height: 128 });
    });

    it("cancels the crop and allows picking the same file again", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn().mockResolvedValue({ width: 127, height: 200, close: vi.fn() }),
      );
      const user = userEvent.setup();
      const { container } = renderProfilePage(queryClient);
      await screen.findByRole("button", { name: "Profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const photo = pngFile("small.png");

      await user.upload(picker, photo);
      expect(await screen.findByRole("slider", { name: "Zoom" })).toBeDisabled();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText("Crop ready: small.png")).not.toBeInTheDocument();
      await user.upload(picker, photo);
      expect(await screen.findByRole("dialog", { name: "Crop profile photo" })).toBeVisible();
      expect(updateUserProfile).not.toHaveBeenCalled();
    });
  });

  describe("profile loading and form state", () => {
    it("loads the current user's profile and shows a loading state while it is pending", () => {
      const pendingProfileResponse = new Promise<Response>(() => undefined);
      vi.mocked(apiFetch).mockReturnValue(pendingProfileResponse);

      renderProfilePage(queryClient);

      expect(screen.getByRole("status")).toHaveTextContent("Loading profile...");
      expect(apiFetch).toHaveBeenCalledWith(`/users/${currentUser.handle}`, {
        signal: expect.any(AbortSignal),
      });
    });

    it("shows the current profile values as the initial form values", async () => {
      vi.mocked(apiFetch).mockResolvedValue(
        profileResponse({
          ...baseProfile,
          bio: "Hello from my profile.",
          thumbnailUrl: "https://example.com/current-user.jpg",
        }),
      );
      renderProfilePage(queryClient);

      expect(await screen.findByRole("textbox", { name: "Display name" })).toHaveValue(
        "Current User",
      );
      expect(screen.getByRole("textbox", { name: "Bio" })).toHaveValue("Hello from my profile.");
      expect(screen.queryByRole("textbox", { name: "Profile image" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Profile photo" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Profile ID" })).toHaveValue(baseProfile.handle);
    });

    it("shows an empty bio and the add-photo action when the profile bio and image are null", async () => {
      vi.mocked(apiFetch).mockResolvedValue(
        profileResponse({
          ...baseProfile,
          bio: null,
          thumbnailUrl: null,
        }),
      );
      renderProfilePage(queryClient);

      expect(await screen.findByRole("textbox", { name: "Display name" })).toHaveValue(
        "Current User",
      );
      expect(screen.getByRole("textbox", { name: "Bio" })).toHaveValue("");
      expect(screen.getByRole("button", { name: "Profile photo" })).toBeInTheDocument();
    });

    it("preserves unsaved form values after a profile refetch updates the query data", async () => {
      const refreshedProfile = {
        ...baseProfile,
        displayName: "Server User",
        bio: "Server bio",
      };
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(profileResponse(baseProfile))
        .mockResolvedValueOnce(profileResponse(refreshedProfile));
      const user = userEvent.setup();

      renderProfilePage(queryClient, <ProfileQueryObserver />);

      const displayNameInput = await screen.findByRole("textbox", {
        name: "Display name",
      });
      const bioInput = screen.getByRole("textbox", { name: "Bio" });
      const handleInput = screen.getByRole("textbox", { name: "Profile ID" });
      expect(displayNameInput).toHaveValue("Current User");
      expect(bioInput).toHaveValue("Current bio");

      await user.clear(handleInput);
      await user.type(handleInput, "unsaved_handle");
      await user.clear(displayNameInput);
      await user.type(displayNameInput, "Unsaved User");
      await user.clear(bioInput);
      await user.type(bioInput, "Unsaved bio");

      await act(async () => {
        await queryClient.refetchQueries({ queryKey: profileQueryKey, exact: true });
      });

      await waitFor(() => {
        expect(screen.getByTestId("profile-query-display-name")).toHaveTextContent("Server User");
      });
      expect(queryClient.getQueryData(profileQueryKey)).toEqual(refreshedProfile);
      expect(handleInput).toHaveValue("unsaved_handle");
      expect(displayNameInput).toHaveValue("Unsaved User");
      expect(bioInput).toHaveValue("Unsaved bio");
    });

    it("shows the profile query fallback in an alert when the request fails", async () => {
      vi.mocked(apiFetch).mockRejectedValue(new TypeError("Failed to fetch"));

      renderProfilePage(queryClient);

      expect(await screen.findByRole("alert")).toHaveTextContent("Failed to load profile");
    });
  });

  describe("validation", () => {
    it.each([
      {
        caseName: "the handle is shorter than 3 characters",
        fieldName: "Profile ID",
        value: "ab",
        expectedMessage: "Handle must be at least 3 characters",
      },
      {
        caseName: "the handle is longer than 30 characters after trimming",
        fieldName: "Profile ID",
        value: ` ${"a".repeat(31)} `,
        expectedMessage: "Handle must be at most 30 characters",
      },
      {
        caseName: "the handle contains disallowed characters",
        fieldName: "Profile ID",
        value: "Invalid-Handle",
        expectedMessage:
          "Handle can only contain lowercase letters, numbers, underscores, and periods",
      },
      {
        caseName: "the handle starts with a period",
        fieldName: "Profile ID",
        value: ".invalid",
        expectedMessage: "Handle cannot start or end with a period",
      },
      {
        caseName: "the handle ends with a period",
        fieldName: "Profile ID",
        value: "invalid.",
        expectedMessage: "Handle cannot start or end with a period",
      },
      {
        caseName: "the handle contains consecutive periods",
        fieldName: "Profile ID",
        value: "invalid..handle",
        expectedMessage: "Handle cannot contain consecutive periods",
      },
      {
        caseName: "the display name is blank after trimming",
        fieldName: "Display name",
        value: "   ",
        expectedMessage: "Display name is required",
      },
      {
        caseName: "the display name is longer than 50 characters after trimming",
        fieldName: "Display name",
        value: ` ${"a".repeat(51)} `,
        expectedMessage: "Display name must be at most 50 characters",
      },
      {
        caseName: "the bio is longer than 300 characters after trimming",
        fieldName: "Bio",
        value: ` ${"a".repeat(301)} `,
        expectedMessage: "Bio must be at most 300 characters",
      },
    ])(
      "shows a validation error and does not update the profile when $caseName",
      async ({ fieldName, value, expectedMessage }) => {
        vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
        const user = userEvent.setup();

        renderProfilePage(queryClient);

        const input = await screen.findByRole("textbox", { name: fieldName });
        await user.clear(input);
        await user.type(input, value);
        await user.click(screen.getByRole("button", { name: "Save profile" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(expectedMessage);
        expect(updateUserProfile).not.toHaveBeenCalled();
      },
    );
  });

  describe("successful update", () => {
    const previousThumbnailUrl = "https://cdn.example.test/current-user.webp";
    it("saves only text fields and preserves the signed thumbnail in the profile cache", async () => {
      const updatedProfile: UpdatedUserProfile = {
        username: currentUser.username,
        handle: "updated_handle",
        displayName: "Updated User",
        bio: null,
      };
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(
          profileResponse({
            ...baseProfile,
            thumbnailUrl: previousThumbnailUrl,
          }),
        )
        .mockResolvedValue(
          profileResponse({
            id: currentUser.id,
            handle: updatedProfile.handle,
            displayName: updatedProfile.displayName,
            bio: updatedProfile.bio,
            thumbnailUrl: previousThumbnailUrl,
          }),
        );
      vi.mocked(updateUserProfile).mockResolvedValue(updatedProfile);
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      const handleInput = await screen.findByRole("textbox", { name: "Profile ID" });
      await user.clear(handleInput);
      await user.type(handleInput, updatedProfile.handle);

      const { displayNameInput, bioInput } = await submitProfileChanges(user, {
        displayName: " Updated User ",
        bio: "",
      });

      expect(await screen.findByRole("status")).toHaveTextContent("Profile updated");
      expect(updateUserProfile).toHaveBeenCalledWith({
        handle: updatedProfile.handle,
        displayName: "Updated User",
        bio: null,
      });
      expect(
        queryClient.getQueryData(userProfileQueryOptions(updatedProfile.handle).queryKey),
      ).toEqual({
        ...baseProfile,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
        bio: updatedProfile.bio,
        thumbnailUrl: previousThumbnailUrl,
      });
      expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual({
        ...currentUser,
        handle: updatedProfile.handle,
        displayName: "Updated User",
      });
      expect(handleInput).toHaveValue(updatedProfile.handle);
      expect(displayNameInput).toHaveValue(updatedProfile.displayName);
      expect(bioInput).toHaveValue(updatedProfile.bio ?? "");
    });

    it("updates auth and public profile caches using the new handle", async () => {
      const updatedProfile: UpdatedUserProfile = {
        username: currentUser.username,
        handle: "new_handle",
        displayName: "Updated User",
        bio: "Updated bio",
      };
      vi.mocked(apiFetch).mockImplementation((input) => {
        if (input === `/users/${currentUser.handle}`) {
          return Promise.resolve(profileResponse(baseProfile));
        }

        if (input === `/users/${updatedProfile.handle}`) {
          return Promise.resolve(
            profileResponse({
              id: currentUser.id,
              handle: updatedProfile.handle,
              displayName: updatedProfile.displayName,
              bio: updatedProfile.bio,
              thumbnailUrl: null,
            }),
          );
        }

        return Promise.reject(new Error(`Unexpected request: ${input.toString()}`));
      });
      vi.mocked(updateUserProfile).mockResolvedValue(updatedProfile);
      const user = userEvent.setup();

      renderProfilePage(queryClient);
      await submitProfileChanges(user, {
        displayName: updatedProfile.displayName,
        bio: updatedProfile.bio ?? "",
      });

      expect(await screen.findByText("Profile updated")).toBeInTheDocument();
      await waitFor(() => {
        expect(apiFetch).toHaveBeenCalledWith(`/users/${updatedProfile.handle}`, {
          signal: expect.any(AbortSignal),
        });
      });
      expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual({
        ...currentUser,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
      });
      expect(
        queryClient.getQueryData(userProfileQueryOptions(updatedProfile.handle).queryKey),
      ).toEqual({
        id: currentUser.id,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
        bio: updatedProfile.bio,
        thumbnailUrl: null,
      });
    });
  });

  describe("update lifecycle", () => {
    it("keeps the new-handle profile when an old-handle refetch finishes afterward", async () => {
      const updatedProfile: UpdatedUserProfile = {
        username: currentUser.username,
        handle: "new_handle",
        displayName: "Saved User",
        bio: "Saved bio",
      };
      const newProfileQueryKey = userProfileQueryOptions(updatedProfile.handle).queryKey;
      const savedPublicProfile: UserProfile = {
        id: currentUser.id,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
        bio: updatedProfile.bio,
        thumbnailUrl: baseProfile.thumbnailUrl,
      };
      let profileGetCount = 0;
      const pendingProfileRefetch = createDeferred<Response>();
      vi.mocked(apiFetch).mockImplementation((input) => {
        if (input === `/users/${currentUser.handle}`) {
          profileGetCount += 1;

          if (profileGetCount === 1) {
            return Promise.resolve(profileResponse(baseProfile));
          }

          return pendingProfileRefetch.promise;
        }

        if (input === `/users/${updatedProfile.handle}`) {
          return Promise.resolve(profileResponse(savedPublicProfile));
        }

        return Promise.reject(new Error(`Unexpected request: ${input.toString()}`));
      });
      vi.mocked(updateUserProfile).mockResolvedValue(updatedProfile);
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      const displayNameInput = await screen.findByRole("textbox", {
        name: "Display name",
      });
      const bioInput = screen.getByRole("textbox", { name: "Bio" });
      await user.clear(displayNameInput);
      await user.type(displayNameInput, "Saved User");
      await user.clear(bioInput);
      await user.type(bioInput, "Saved bio");

      const refetchPromise = queryClient.refetchQueries({
        queryKey: profileQueryKey,
        exact: true,
      });
      await waitFor(() => {
        expect(profileGetCount).toBe(2);
      });

      await user.click(screen.getByRole("button", { name: "Save profile" }));

      expect(await screen.findByText("Profile updated")).toBeInTheDocument();
      expect(queryClient.getQueryData(newProfileQueryKey)).toEqual(savedPublicProfile);
      expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual({
        ...currentUser,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
      });

      await act(async () => {
        pendingProfileRefetch.resolve(profileResponse(baseProfile));
        await refetchPromise;
      });

      await waitFor(() => {
        expect(queryClient.getQueryData(newProfileQueryKey)).toEqual(savedPublicProfile);
      });
      expect(displayNameInput).toHaveValue("Saved User");
      expect(bioInput).toHaveValue("Saved bio");
    });

    it("keeps the saved handle and display name when an older auth refetch finishes afterward", async () => {
      const AuthQueryObserver = () => {
        const { data: user } = useQuery(authMeQueryOptions);

        return (
          <output data-testid="auth-me-identity">
            {user?.handle} {user?.displayName}
          </output>
        );
      };
      const profile = {
        ...baseProfile,
        bio: null,
      };
      const updatedProfile: UpdatedUserProfile = {
        username: currentUser.username,
        handle: "new_handle",
        displayName: "Saved User",
        bio: profile.bio,
      };
      const pendingAuthRefetch = createDeferred<Response>();
      vi.mocked(apiFetch).mockImplementation((input) => {
        if (input === "/auth/me") {
          return pendingAuthRefetch.promise;
        }

        if (input === `/users/${currentUser.handle}`) {
          return Promise.resolve(profileResponse(profile));
        }

        if (input === `/users/${updatedProfile.handle}`) {
          return Promise.resolve(
            profileResponse({
              ...profile,
              handle: updatedProfile.handle,
              displayName: updatedProfile.displayName,
            }),
          );
        }

        return Promise.reject(new Error(`Unexpected request: ${input.toString()}`));
      });
      vi.mocked(updateUserProfile).mockResolvedValue(updatedProfile);
      const user = userEvent.setup();

      renderProfilePage(queryClient, <AuthQueryObserver />);

      await waitFor(() => {
        expect(queryClient.getQueryState(authMeQueryOptions.queryKey)?.fetchStatus).toBe(
          "fetching",
        );
      });
      await submitProfileChanges(user, { displayName: "Saved User" });

      expect(await screen.findByText("Profile updated")).toBeInTheDocument();
      await waitFor(() => {
        expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual({
          ...currentUser,
          handle: updatedProfile.handle,
          displayName: "Saved User",
        });
        expect(screen.getByTestId("auth-me-identity")).toHaveTextContent("new_handle Saved User");
      });

      await act(async () => {
        pendingAuthRefetch.resolve(
          new Response(
            JSON.stringify({
              ...currentUser,
              displayName: "Current User",
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      });

      await waitFor(() => {
        expect(queryClient.getQueryState(authMeQueryOptions.queryKey)?.fetchStatus).toBe("idle");
        expect(queryClient.getQueryData(authMeQueryOptions.queryKey)).toEqual({
          ...currentUser,
          handle: updatedProfile.handle,
          displayName: "Saved User",
        });
        expect(screen.getByTestId("auth-me-identity")).toHaveTextContent("new_handle Saved User");
      });
    });

    it("disables submission and prevents duplicate updates while the request is pending", async () => {
      const pendingUpdate = new Promise<never>(() => undefined);
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      vi.mocked(updateUserProfile).mockReturnValue(pendingUpdate);
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      const { submitButton } = await submitProfileChanges(user, {
        displayName: "Updated User",
      });

      await waitFor(() => {
        expect(submitButton).toBeDisabled();
      });
      await user.click(submitButton);

      expect(updateUserProfile).toHaveBeenCalledOnce();
    });

    it("shows the duplicate handle message after a failed save", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      vi.mocked(updateUserProfile).mockRejectedValue(
        new UserFacingError("This handle is already taken"),
      );
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      const handleInput = await screen.findByRole("textbox", { name: "Profile ID" });
      await user.clear(handleInput);
      await user.type(handleInput, "taken_handle");
      await user.click(screen.getByRole("button", { name: "Save profile" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("This handle is already taken");
    });

    it.each([
      { caseName: "transport error", mutationError: new TypeError("Failed to fetch") },
      { caseName: "unexpected error", mutationError: new Error("Internal profile update failure") },
    ])("shows the save fallback without exposing a $caseName", async ({ mutationError }) => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      vi.mocked(updateUserProfile).mockRejectedValue(mutationError);
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      await submitProfileChanges(user, { displayName: "Unsaved User" });

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Failed to update profile");
      expect(alert).not.toHaveTextContent(mutationError.message);
    });

    it("shows the mutation error and preserves unsaved form values", async () => {
      const mutationError = new UserFacingError("Failed to update profile");
      vi.mocked(apiFetch).mockResolvedValue(
        profileResponse({
          ...baseProfile,
          thumbnailUrl: "https://example.com/current-user.jpg",
        }),
      );
      vi.mocked(updateUserProfile).mockRejectedValue(mutationError);
      const user = userEvent.setup();

      renderProfilePage(queryClient);

      const handleInput = await screen.findByRole("textbox", { name: "Profile ID" });
      await user.clear(handleInput);
      await user.type(handleInput, "unsaved_handle");

      const { displayNameInput, bioInput } = await submitProfileChanges(user, {
        displayName: "Unsaved User",
        bio: "Unsaved bio",
      });

      expect(await screen.findByRole("alert")).toHaveTextContent(mutationError.message);
      expect(handleInput).toHaveValue("unsaved_handle");
      expect(displayNameInput).toHaveValue("Unsaved User");
      expect(bioInput).toHaveValue("Unsaved bio");
    });
  });
});
