import type { Category } from "./types";

export interface RegistrationPayloadInput {
  name: string;
  category: Category;
  description: string;
  fileName: string;
  includeFileName: boolean;
  fileSize: number;
  fileHash: string;
}

export function createRegistrationPayload({
  name,
  category,
  description,
  fileName,
  includeFileName,
  fileSize,
  fileHash,
}: RegistrationPayloadInput) {
  return {
    name: name.trim(),
    category,
    ...(description.trim() ? { description: description.trim() } : {}),
    ...(includeFileName ? { fileName } : {}),
    includeFileName,
    fileSize,
    fileHash,
  };
}
