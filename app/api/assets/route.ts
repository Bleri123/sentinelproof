import { after, NextResponse } from "next/server";
import { z } from "zod";
import { CATEGORIES, createPendingAsset, listAssets, runRegistration } from "@/lib/assets";
import { parseBody, sha256Hex } from "@/lib/http";
import type { Category } from "@/lib/types";

// GET /api/assets?q=&category=&status=&sort=createdAt|name&order=asc|desc
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const sort = p.get("sort") === "name" ? "name" : "createdAt";
  const order = p.get("order") === "asc" ? "asc" : "desc";
  const assets = await listAssets({
    q: p.get("q") ?? undefined,
    category: p.get("category") ?? undefined,
    status: p.get("status") ?? undefined,
    sort,
    order,
  });
  return NextResponse.json(assets);
}

const RegisterBody = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.enum(CATEGORIES as [Category, ...Category[]]),
  description: z.string().trim().max(1000).optional(),
  fileName: z.string().trim().max(255).optional(),
  includeFileName: z.boolean().default(true),
  fileSize: z.number().int().nonnegative(),
  fileHash: sha256Hex,
});

// POST /api/assets -> 202 Asset (pending). Registration runs in the background, one at a time.
export async function POST(req: Request) {
  const body = await parseBody(req, RegisterBody);
  if ("response" in body) return body.response;
  const input = body.data;
  const asset = await createPendingAsset(input);
  after(() =>
    runRegistration(asset.id, { fileHash: input.fileHash, fileSize: input.fileSize, fileName: input.fileName }),
  );
  return NextResponse.json(asset, { status: 202 });
}
