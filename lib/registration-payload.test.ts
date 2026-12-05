import { describe, expect, it } from "vitest";
import { createRegistrationPayload } from "./registration-payload";

const input = {
  name: " Service Agreement ",
  category: "Legal document" as const,
  description: " Internal use ",
  fileName: "confidential-agreement.pdf",
  includeFileName: false,
  fileSize: 42,
  fileHash: "a".repeat(64),
};

describe("createRegistrationPayload", () => {
  it("omits the original file name unless the user opts in", () => {
    const payload = createRegistrationPayload(input);

    expect(payload).toEqual({
      name: "Service Agreement",
      category: "Legal document",
      description: "Internal use",
      includeFileName: false,
      fileSize: 42,
      fileHash: "a".repeat(64),
    });
    expect(payload).not.toHaveProperty("fileName");
  });

  it("includes the file name only when explicitly enabled", () => {
    const payload = createRegistrationPayload({ ...input, includeFileName: true });

    expect(payload.fileName).toBe("confidential-agreement.pdf");
  });
});
