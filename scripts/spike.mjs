// Day 1 spike: answer the open questions about the Compellio Registry with real calls.
// Run with the stack up:  docker compose up -d  &&  node scripts/spike.mjs
import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import { JsonRpcProvider, Contract } from "ethers";

const REGISTRY = process.env.REGISTRY_URL ?? "http://localhost:8080";
const RPC = process.env.RPC_URL ?? "http://localhost:8545";
const ABI = [
  "function getChecksum(uint256 version_) view returns (bytes32)",
  "function totalVersions() view returns (uint256)",
];

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const norm = (h) => String(h).toLowerCase().replace(/^0x/, "");
const log = (title, v) => console.log(`\n## ${title}\n` + (typeof v === "string" ? v : JSON.stringify(v, null, 2)));

async function call(method, path, body) {
  const res = await fetch(REGISTRY + path, {
    method,
    headers: body ? { "Content-Type": "application/json", accept: "application/json" } : { accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

const provider = new JsonRpcProvider(RPC);
const contractFor = (id) => new Contract("0x" + norm(id.split(":").pop()), ABI, provider);

async function chainChecksums(id) {
  const c = contractFor(id);
  const total = Number(await c.totalVersions());
  const out = { totalVersions: total };
  for (let v = 0; v <= total + 1; v++) {
    try { out[`getChecksum(${v})`] = await c.getChecksum(v); } catch (e) { out[`getChecksum(${v})`] = "reverts"; }
  }
  return out;
}

const record = {
  type: "DocumentIntegrity",
  assetId: "spike-" + Date.now(),
  category: "Legal document",
  algorithm: "SHA-256",
  fileHash: sha256("Payment: EUR 5,000.00"),
  registeredAt: new Date().toISOString(),
  status: "active",
};

// Q1/Q2: POST body shape and response shape
const post = await call("POST", "/api/v1/TAR", record);
log("POST /api/v1/TAR -> " + post.status, post.json);
if (post.status >= 300) process.exit(1);
const id = post.json.id;

// Q3/Q6: checksum format, and does our JCS + SHA-256 match?
const ours = sha256(canonicalize(post.json.data ?? record));
log("Checksum comparison (version 1)", {
  registryChecksum: post.json.checksum,
  oursFromResponseData: ours,
  matches: norm(post.json.checksum) === ours,
  responseDataEqualsSent: canonicalize(post.json.data) === canonicalize(record),
});

// Q4/Q5: contract address from TAR id, and on-chain reads (0- or 1-based?)
log("On-chain after POST", await chainChecksums(id));

// GET latest
const get1 = await call("GET", `/api/v1/TAR/${id}`);
log("GET latest -> " + get1.status, { version: get1.json.version, checksum: get1.json.checksum });

// Q7: PUT creates version 2, version 1 still readable, single 0x prefix
const v2 = { ...record, fileHash: sha256("Payment: EUR 15,000.00"), registeredAt: new Date().toISOString() };
const put = await call("PUT", `/api/v1/TAR/${id}`, v2);
log("PUT -> " + put.status, { version: put.json.version, checksum: put.json.checksum, doublePrefix: String(put.json.checksum).startsWith("0x0x") });
if (put.status < 300) {
  log("Checksum comparison (version 2)", { matches: norm(put.json.checksum) === sha256(canonicalize(put.json.data ?? v2)) });
}
const ver1 = await call("GET", `/api/v1/TAR/version/${id}:1`);
log("GET version :1 -> " + ver1.status, { version: ver1.json.version, checksum: ver1.json.checksum, fileHash: ver1.json.data?.fileHash });
const ver2 = await call("GET", `/api/v1/TAR/version/${id}:2`);
log("GET version :2 -> " + ver2.status, { version: ver2.json.version, checksum: ver2.json.checksum, fileHash: ver2.json.data?.fileHash });
log("On-chain after PUT", await chainChecksums(id));

// Q8: two POSTs at once
const both = await Promise.allSettled([
  call("POST", "/api/v1/TAR", { ...record, assetId: record.assetId + "-a" }),
  call("POST", "/api/v1/TAR", { ...record, assetId: record.assetId + "-b" }),
]);
log("Two parallel POSTs", both.map((r) => (r.status === "fulfilled" ? { status: r.value.status, id: r.value.json?.id, error: r.value.status >= 300 ? r.value.json : undefined } : { error: String(r.reason) })));

console.log("\nTAR used for the spike:", id);
