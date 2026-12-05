// Read-only access to the local chain. Server-side only. No keys here: we only read.
import "server-only";
import { Contract, JsonRpcProvider, Network } from "ethers";

export const RPC_URL = process.env.RPC_URL ?? "http://localhost:8545";
export const CHAIN_ID = Number(process.env.CHAIN_ID ?? 31337);
export const NETWORK_NAME = CHAIN_ID === 31337 ? "Local Anvil" : `Chain ${CHAIN_ID}`;

// Minimal ABI of Compellio's TAR contract (DCAP.Web, Contracts/DCAPv2Definition.cs)
export const TAR_ABI = [
  "function getChecksum(uint256 version_) view returns (bytes32)",
  "function totalVersions() view returns (uint256)",
] as const;

const g = globalThis as unknown as { provider?: JsonRpcProvider };
export const provider =
  g.provider ?? new JsonRpcProvider(RPC_URL, Network.from(CHAIN_ID), { staticNetwork: true });
if (process.env.NODE_ENV !== "production") g.provider = provider;

/** The TAR contract for a TAR id: urn:tar:eip155.31337:0x<address> */
export const tarContract = (tarId: string) => new Contract(tarId.split(":").pop()!, TAR_ABI, provider);

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms)),
  ]);
}
