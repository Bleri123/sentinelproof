import type { Asset } from "./types";

export type VersionUpdateState = "updating" | "updated" | "failed" | "unresolved";

export function getVersionUpdateState(
  asset: Pick<Asset, "currentVersion" | "updating" | "versionError">,
  previousVersion: number,
): VersionUpdateState {
  if (asset.currentVersion > previousVersion) return "updated";
  if (asset.updating) return "updating";
  if (asset.versionError) return "failed";
  return "unresolved";
}
