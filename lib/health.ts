// Registry and chain status. Used by GET /api/health and the overview page.
import "server-only";
import { CHAIN_ID, NETWORK_NAME, provider, withTimeout } from "./chain";
import { queueDepth } from "./registry";
import type { Health } from "./types";

const REGISTRY_URL = process.env.REGISTRY_URL ?? "http://localhost:8080";

export async function getHealth(): Promise<Health> {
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
          ? { ok: true, name: NETWORK_NAME, chainId, expectedChainId: CHAIN_ID, blockNumber }
          : {
              ok: false,
              name: NETWORK_NAME,
              chainId,
              expectedChainId: CHAIN_ID,
              blockNumber,
              message: `Expected chain ${CHAIN_ID}, got ${chainId}`,
            };
      })
      .catch((e: Error) => ({
        ok: false,
        name: NETWORK_NAME,
        expectedChainId: CHAIN_ID,
        message: e.message,
      })),
  ]);
  return { registry: { url: REGISTRY_URL, ...registry }, chain, queueDepth: queueDepth() };
}
