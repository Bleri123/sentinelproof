import { describe, expect, it } from "vitest";
import { getVersionUpdateState } from "./version-update-state";

describe("getVersionUpdateState", () => {
  it("reports success only after the current version advances", () => {
    expect(getVersionUpdateState({ currentVersion: 2, updating: false }, 1)).toBe("updated");
  });

  it("keeps queued work pending", () => {
    expect(getVersionUpdateState({ currentVersion: 1, updating: true }, 1)).toBe("updating");
  });

  it("surfaces a completed update failure", () => {
    expect(getVersionUpdateState({
      currentVersion: 1,
      updating: false,
      versionError: "Registry write rejected",
    }, 1)).toBe("failed");
  });

  it("does not mistake an unexplained unchanged version for success", () => {
    expect(getVersionUpdateState({ currentVersion: 1, updating: false }, 1)).toBe("unresolved");
  });
});
