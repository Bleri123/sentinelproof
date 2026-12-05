import type { Asset, AssetVersion } from "./types";

export type AssetSortKey = "name" | "registeredAt" | "currentVersion" | "lastVerification";
export type SortDirection = "asc" | "desc";

export function buildAssetQuery(search: string, category: string, status: string) {
  const params = new URLSearchParams();
  const normalizedSearch = search.trim();
  if (normalizedSearch) params.set("q", normalizedSearch);
  if (category) params.set("category", category);
  if (status) params.set("status", status);
  return params.toString();
}

function currentVersion(asset: Asset): AssetVersion | undefined {
  return asset.versions.find((version) => version.version === asset.currentVersion);
}

function registeredAt(asset: Asset) {
  const value = currentVersion(asset)?.registeredAt;
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

function lastVerifiedAt(asset: Asset) {
  const value = asset.lastVerification?.at;
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

export function sortAssets(assets: Asset[], key: AssetSortKey, direction: SortDirection): Asset[] {
  const multiplier = direction === "asc" ? 1 : -1;
  return [...assets].sort((left, right) => {
    if (key === "name") {
      return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" }) * multiplier;
    }

    if (key === "currentVersion") {
      return (left.currentVersion - right.currentVersion) * multiplier;
    }

    const leftValue = key === "registeredAt" ? registeredAt(left) : lastVerifiedAt(left);
    const rightValue = key === "registeredAt" ? registeredAt(right) : lastVerifiedAt(right);
    if (leftValue === null) return rightValue === null ? 0 : 1;
    if (rightValue === null) return -1;
    return (leftValue - rightValue) * multiplier;
  });
}
