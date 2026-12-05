import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export const sha256Hex = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.string().regex(/^[0-9a-f]{64}$/, "must be a SHA-256 hex digest (64 characters)"));

/** Parse a JSON body with a zod schema; returns data or a 400 response. */
export async function parseBody<T extends z.ZodType>(
  req: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { response: fail(400, "Body must be JSON") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return { response: fail(400, msg) };
  }
  return { data: parsed.data };
}
