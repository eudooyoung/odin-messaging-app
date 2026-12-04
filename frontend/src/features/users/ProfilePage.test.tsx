import { type QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import { authMeQueryOptions } from "@/features/auth/authMeQuery.ts";
import type { AuthUser } from "@/features/auth/auth.type.ts";
import { createDeferred } from "@/tests/createDeferred.ts";
import { createTestQueryClient } from "@/tests/createTestQueryClient.ts";
import { jsonResponse } from "@/tests/jsonResponse.ts";
import { ProfilePage } from "./ProfilePage.tsx";
import { ProfilePhotoCropDialog } from "./ProfilePhotoCropDialog.tsx";
import type { UpdatedUserProfile, UserProfile } from "./user.type.ts";
import { orientProfilePhoto } from "./profilePhotoOrientation.ts";
import { userProfileQueryOptions } from "./userProfileQuery.ts";
import { updateUserProfile } from "./updateUserProfile.ts";

vi.mock("@/api/apiFetch.ts", () => ({
  apiFetch: vi.fn(),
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
  profileImage: null,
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
    const uploadUrl = "https://storage.example.test/upload";
    const thumbnailUrl = "https://cdn.example.test/thumbnail.webp";
    const objectKey = "uploads/1/44444444-4444-4444-8444-444444444444";

    const mockRegistration = (
      registration = Promise.resolve(
        jsonResponse({
          thumbnailUrl,
          detailUrl: "https://cdn.example.test/detail.webp",
        }),
      ),
    ) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response()));
      vi.mocked(apiFetch).mockImplementation(async (path) => {
        if (path === "/users/me/profile-image/upload-url")
          return jsonResponse({ uploadUrl, objectKey });
        if (path === "/users/me/profile-image") return registration;
        return profileResponse(baseProfile);
      });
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

    it("reports an invalid format below the photo action without saving the profile", async () => {
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(baseProfile));
      const user = userEvent.setup({ applyAccept: false });
      const { container } = renderProfilePage(queryClient);
      const photoButton = await screen.findByRole("button", { name: "Add profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;

      await user.upload(picker, new File(["gif"], "profile.gif", { type: "image/gif" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Choose a JPEG, PNG, or WebP image.");
      expect(photoButton).toHaveAccessibleDescription(alert.textContent);
      expect(updateUserProfile).not.toHaveBeenCalled();
    });

    it("uploads an accepted photo and shows the registered thumbnail independently of the profile form", async () => {
      mockRegistration();
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn().mockResolvedValue({
          width: 128,
          height: 200,
          close: vi.fn(),
        }),
      );
      const user = userEvent.setup({ applyAccept: false });
      const { container } = renderProfilePage(queryClient);
      await screen.findByRole("button", { name: "Add profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;

      await user.upload(picker, new File(["gif"], "profile.gif", { type: "image/gif" }));
      await screen.findByRole("alert");
      await user.upload(picker, pngFile("portrait.png"));

      const dialog = await screen.findByRole("dialog", { name: "Crop profile photo" });
      expect(dialog).toBeVisible();
      expect(screen.getByRole("slider", { name: "Zoom" })).toHaveValue("0");
      await user.click(screen.getByRole("button", { name: "Save photo" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(await screen.findByAltText("Profile photo")).toHaveAttribute("src", thumbnailUrl);
      fireEvent.error(screen.getByAltText("Profile photo"));
      expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change profile photo" })).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(updateUserProfile).not.toHaveBeenCalled();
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
      await screen.findByRole("button", { name: "Add profile photo" });
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;

      const firstPhoto = pngFile("first.png");
      await user.upload(picker, firstPhoto);
      await waitFor(() =>
        expect(decode).toHaveBeenCalledWith(firstPhoto, { imageOrientation: "from-image" }),
      );
      await user.upload(picker, pngFile("newest.png"));
      await screen.findByRole("dialog", { name: "Crop profile photo" });

      await act(async () => firstDecode.resolve(bitmap));

      await user.click(screen.getByRole("button", { name: "Save photo" }));
      await screen.findByAltText("Profile photo");
      expect(fetch).toHaveBeenCalledWith(
        uploadUrl,
        expect.objectContaining({
          body: expect.objectContaining({ name: "newest.png" }),
        }),
      );
    });
    it.each(["logout", "account change", "route exit"])(
      "discards a late registration response after %s",
      async (transition) => {
        const registration = createDeferred<Response>();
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
        await screen.findByRole("button", { name: "Add profile photo" });
        await user.upload(
          container.querySelector<HTMLInputElement>('input[type="file"]')!,
          pngFile("portrait.png"),
        );
        await user.click(await screen.findByRole("button", { name: "Save photo" }));

        const registerCall = vi
          .mocked(apiFetch)
          .mock.calls.find(([path]) => path === "/users/me/profile-image");
        expect(registerCall?.[1]?.signal?.aborted).toBe(false);
        expect(screen.getByRole("button", { name: "Save photo" })).toBeDisabled();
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
          expect(registerCall?.[1]?.signal?.aborted).toBe(true);
          registration.resolve(jsonResponse({ thumbnailUrl }));
        });

        expect(screen.queryByAltText("Profile photo")).not.toBeInTheDocument();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      },
    );

    it("clears an in-flight presign even if the same account returns before it resolves", async () => {
      const signed = createDeferred<Response>();
      vi.mocked(apiFetch).mockImplementation(async (path) =>
        path === "/users/me/profile-image/upload-url"
          ? signed.promise
          : profileResponse(baseProfile),
      );
      const upload = vi.fn();
      vi.stubGlobal("fetch", upload);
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
      await screen.findByRole("button", { name: "Add profile photo" });
      await user.upload(
        container.querySelector<HTMLInputElement>('input[type="file"]')!,
        pngFile("portrait.png"),
      );
      await user.click(await screen.findByRole("button", { name: "Save photo" }));
      const signedRequest = vi
        .mocked(apiFetch)
        .mock.calls.find(([path]) => path.endsWith("/upload-url"));

      await act(async () => {
        queryClient.setQueryData<AuthUser | null>(authMeQueryOptions.queryKey, null);
        queryClient.setQueryData<AuthUser>(authMeQueryOptions.queryKey, currentUser);
        expect(signedRequest?.[1]?.signal?.aborted).toBe(true);
        signed.resolve(jsonResponse({ uploadUrl, objectKey }));
      });

      expect(upload).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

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
      await screen.findByRole("button", { name: "Add profile photo" });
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
          profileImage: "https://example.com/current-user.jpg",
        }),
      );
      renderProfilePage(queryClient);

      expect(await screen.findByRole("textbox", { name: "Display name" })).toHaveValue(
        "Current User",
      );
      expect(screen.getByRole("textbox", { name: "Bio" })).toHaveValue("Hello from my profile.");
      expect(screen.queryByRole("textbox", { name: "Profile image" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add profile photo" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Profile ID" })).toHaveValue(baseProfile.handle);
    });

    it("shows an empty bio and the add-photo action when the profile bio and image are null", async () => {
      vi.mocked(apiFetch).mockResolvedValue(
        profileResponse({
          ...baseProfile,
          bio: null,
          profileImage: null,
        }),
      );
      renderProfilePage(queryClient);

      expect(await screen.findByRole("textbox", { name: "Display name" })).toHaveValue(
        "Current User",
      );
      expect(screen.getByRole("textbox", { name: "Bio" })).toHaveValue("");
      expect(screen.getByRole("button", { name: "Add profile photo" })).toBeInTheDocument();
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
    it("saves only text fields and preserves the legacy image in the profile cache", async () => {
      const updatedProfile: UpdatedUserProfile = {
        username: currentUser.username,
        handle: "updated_handle",
        displayName: "Updated User",
        bio: null,
        profileImage: "https://example.com/current-user.jpg",
      };
      vi.mocked(apiFetch)
        .mockResolvedValueOnce(
          profileResponse({
            ...baseProfile,
            profileImage: updatedProfile.profileImage,
          }),
        )
        .mockResolvedValue(
          profileResponse({
            id: currentUser.id,
            handle: updatedProfile.handle,
            displayName: updatedProfile.displayName,
            bio: updatedProfile.bio,
            profileImage: updatedProfile.profileImage,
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
        profileImage: updatedProfile.profileImage,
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
        profileImage: "https://example.com/updated-user.jpg",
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
              profileImage: updatedProfile.profileImage,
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
        profileImage: updatedProfile.profileImage,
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
        profileImage: baseProfile.profileImage,
      };
      const newProfileQueryKey = userProfileQueryOptions(updatedProfile.handle).queryKey;
      const savedPublicProfile: UserProfile = {
        id: currentUser.id,
        handle: updatedProfile.handle,
        displayName: updatedProfile.displayName,
        bio: updatedProfile.bio,
        profileImage: updatedProfile.profileImage,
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
        profileImage: profile.profileImage,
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
          profileImage: "https://example.com/current-user.jpg",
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
