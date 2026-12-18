import { z } from "zod";
import { apiFetch } from "@/api/apiFetch.ts";

const detailResponse = z.object({ detailUrl: z.url({ protocol: /^https?$/ }).nullable() });

export async function getProfilePhotoDetail(
  handle: string,
  options: { signal: AbortSignal; checkDeadline: () => void; onRefreshUnauthorized: () => void },
) {
  const path = `/users/${encodeURIComponent(handle)}/profile-image/detail`;
  const response = await apiFetch(path, options);
  if (response.status !== 200) throw new Error("Photo lookup failed");
  return detailResponse.parse(await response.json()).detailUrl;
}
