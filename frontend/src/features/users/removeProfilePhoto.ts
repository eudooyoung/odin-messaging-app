import { apiFetch } from "@/api/apiFetch.ts";

export async function removeProfilePhoto(signal: AbortSignal) {
  const response = await apiFetch("/users/me/profile-image", { method: "DELETE", signal });
  if (response.status !== 204) throw new Error("Photo removal failed");
}
