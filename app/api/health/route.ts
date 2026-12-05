import { connection, NextResponse } from "next/server";
import { CHAIN_ID, provider, withTimeout } from "@/lib/chain";
import { queueDepth } from "@/lib/registry";
import type { Health } from "@/lib/types";

const REGISTRY_URL = process.env.REGISTRY_URL ?? "http://localhost:8080";

// GET /api/health -> registry reachable, chain id + block, queue depth
export async function GET() {
  await connection(); // always run at request time, never prerendered
  const [registry, chain] = await Promise.all([
    fetch(`${REGISTRY_URL}/swagger/index.html`, { cache: "no-store", signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? { ok: true } : { ok: false, message: `HTTP ${r.status}` }))
      .catch((e: Error) => ({ ok: false, message: e.message })),
    withTimeout(
      Promise.all([provider.send("eth_chainId", []), provider.getBlockNumber()]),
      4000,
      "Chain RPC",
    )
      .then(([id, blockNumber]) => {
        const chainId = Number(id);
        return chainId === CHAIN_ID
          ? { ok: true, chainId, blockNumber }
          : { ok: false, chainId, blockNumber, message: `Expected chain ${CHAIN_ID}, got ${chainId}` };
      })
      .catch((e: Error) => ({ ok: false, message: e.message })),
  ]);
  const body: Health = { registry: { url: REGISTRY_URL, ...registry }, chain, queueDepth: queueDepth() };
  return NextResponse.json(body, { status: registry.ok && chain.ok ? 200 : 503 });
}
