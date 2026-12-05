import { describe, expect, it } from "vitest";
import { sha256File } from "./browser-hash";

describe("sha256File", () => {
  it("returns the lowercase SHA-256 fingerprint of file bytes", async () => {
    const file = new Blob(["hello"]);

    await expect(sha256File(file)).resolves.toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  });
});
