// End-to-end check against the running stack: real registry, real chain, no mocks.
// Registers a fresh test asset, then checks that every verification outcome comes out as documented
// in docs/api-contract.md. Exits 1 if any check fails, so it can gate a release or a demo recording.
//
// Usage (stack running, app on :3000):
//   npm run e2e                      (or BASE_URL=http://localhost:3000 node scripts/e2e.mjs)
//
// Only Node builtins, like scripts/seed.mjs. Each run adds one asset named "E2E check …" with two versions.
// The insider checks run only when DEMO_MODE=true, and always restore the registry record afterwards.
// The forged-version check adds a version straight through the registry API; it cannot be undone, so that run's
// asset stays flagged as "proof failed" (each run uses a new asset, so later runs are unaffected).
import { createHash, randomBytes } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// The Compellio Registry API itself, used only by the forged-version check (as an outsider would reach it).
const REGISTRY = process.env.REGISTRY_URL ?? "http://localhost:8080";
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

async function api(method, p, body) {
  const { status, json } = await call(method, p, body);
  if (status >= 400) throw new Error(`${method} ${p} -> ${status}: ${json.error ?? JSON.stringify(json)}`);
  return json;
}

// ------------------------------------------------------------------ reporting
const results = [];
let errorOutcomes = 0; // verify answered "error": usually the proof module is missing
const GREEN = "\x1b[32m", RED = "\x1b[31m", DIM = "\x1b[2m", RESET = "\x1b[0m";

function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? `${GREEN}PASS${RESET}` : `${RED}FAIL${RESET}`}  ${name}${detail ? `  ${DIM}${detail}${RESET}` : ""}`);
}

/** Verify `fileHash` (optionally against `assetId`) and expect `outcome`, plus any extra condition. */
async function expectVerify(name, body, outcome, extra) {
  try {
    const r = await api("POST", "/api/verify", body);
    if (r.outcome === "error") errorOutcomes++;
    let ok = r.outcome === outcome;
    let detail = `outcome ${r.outcome}${r.outcome !== outcome ? ` (expected ${outcome}): ${r.message}` : ""}`;
    if (ok && extra) {
      const problem = extra(r);
      if (problem) [ok, detail] = [false, problem];
    }
    record(name, ok, detail);
    return r;
  } catch (e) {
    record(name, false, e.message);
  }
}

/** On a verified result the three checksums must agree: registry, our recomputation, the chain. */
function proofHolds(r) {
  const { record: rec, recomputedChecksum: mine, onChainChecksum: chain } = r;
  if (!rec?.checksum || !mine || !chain) return "missing checksum fields in the result";
  const norm = (c) => c.toLowerCase().replace(/^0x/, "");
  if (norm(mine) !== norm(chain)) return `recomputed ${mine} != on-chain ${chain}`;
  if (norm(rec.checksum) !== norm(chain)) return `registry ${rec.checksum} != on-chain ${chain}`;
  const failed = r.steps?.find((s) => s.status !== "ok");
  if (failed) return `step ${failed.key} is ${failed.status}`;
  return null;
}

async function waitFor(id, done, label) {
  for (let i = 0; i < 90; i++) {
    const a = await api("GET", `/api/assets/${id}`);
    if (a.status === "failed") throw new Error(`${label}: registration failed: ${a.error}`);
    if (a.versionError) throw new Error(`${label}: new version failed: ${a.versionError}`);
    if (done(a)) return a;
    await sleep(1000);
  }
  throw new Error(`${label}: timed out waiting for the registry`);
}

// ------------------------------------------------------------------ preflight
const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch((e) => ({ error: e.message }));
if (!health.registry?.ok || !health.chain?.ok) {
  console.error(`Stack not ready at ${BASE}: ${JSON.stringify(health)}`);
  console.error("Start it with `docker compose up -d` and `npm run dev` (or `docker compose --profile app up -d --build`).");
  process.exit(1);
}
console.log(`${DIM}Stack at ${BASE}: registry reachable, chain ${health.chain.chainId} at block ${health.chain.blockNumber}${RESET}\n`);

// Fresh, unique file contents for this run, so nothing collides with earlier runs or the seed data.
const run = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const nonce = randomBytes(8).toString("hex");
const v1 = `E2E check ${run} ${nonce}\nPayment: EUR 5,000.00\n`;
const v2 = `E2E check ${run} ${nonce}\nPayment: EUR 5,000.00\nAmendment 1: term extended to 2028.\n`;
const tampered = v1.replace("5,000.00", "15,000.00");
const [h1, h2, hT] = [sha256(v1), sha256(v2), sha256(tampered)];

let asset;
try {
  // ---------------------------------------------------------------- register
  asset = await api("POST", "/api/assets", {
    name: `E2E check ${run}`,
    category: "Other digital asset",
    description: "Created by scripts/e2e.mjs",
    includeFileName: false,
    fileSize: Buffer.byteLength(v1),
    fileHash: h1,
  });
  record("register: accepted and queued", asset.status === "pending", `status ${asset.status}`);

  // A check before the registry confirms must say pending, never verified. Skipped if the queue was faster.
  const early = await api("GET", `/api/assets/${asset.id}`);
  if (early.status === "pending") await expectVerify("verify while queued → pending", { assetId: asset.id, fileHash: h1 }, "pending");

  asset = await waitFor(asset.id, (a) => a.status === "registered", "register");
  record("register: anchored as version 1", asset.currentVersion === 1, `TAR ${asset.tarId ?? "?"}, version ${asset.currentVersion}`);

  // ---------------------------------------------------------------- outcomes
  await expectVerify("original file → verified, proof holds", { assetId: asset.id, fileHash: h1 }, "verified", proofHolds);
  await expectVerify("lookup by fingerprint only → verified", { fileHash: h1 }, "verified", (r) =>
    r.assetId === asset.id ? null : `matched asset ${r.assetId}, expected ${asset.id}`);
  await expectVerify("changed file (EUR 15,000) → mismatch", { assetId: asset.id, fileHash: hT }, "mismatch");
  await expectVerify("unknown fingerprint → not registered", { fileHash: sha256(randomBytes(32)) }, "not_registered");
  try {
    const p = await api("GET", `/api/proof/${asset.id}`);
    const problem = p.outcome === "verified" ? proofHolds({ ...p, steps: p.steps }) : `outcome ${p.outcome}: ${p.message}`;
    record("record proof (no file) → verified", !problem, problem ?? "registry = recomputed = on-chain");
  } catch (e) {
    record("record proof (no file) → verified", false, e.message);
  }

  // ---------------------------------------------------------------- versions
  await api("POST", `/api/assets/${asset.id}/versions`, { fileSize: Buffer.byteLength(v2), fileHash: h2 });
  asset = await waitFor(asset.id, (a) => a.currentVersion === 2 && !a.updating, "new version");
  record("new version: anchored as version 2", asset.currentVersion === 2, `version ${asset.currentVersion}`);
  await expectVerify("version 2 file → verified", { assetId: asset.id, fileHash: h2 }, "verified", proofHolds);
  await expectVerify("version 1 file → mismatch, matches version 1", { assetId: asset.id, fileHash: h1 }, "mismatch", (r) =>
    r.matchedOlderVersion === 1 ? null : `matchedOlderVersion ${r.matchedOlderVersion}, expected 1`);
  try {
    const p = await api("GET", `/api/proof/${asset.id}?version=1`);
    record("record proof of version 1 → verified", p.outcome === "verified", `outcome ${p.outcome}`);
  } catch (e) {
    record("record proof of version 1 → verified", false, e.message);
  }

  // ---------------------------------------------------------------- insider (demo mode only)
  const probe = await call("POST", "/api/demo/restore-record", {});
  if (probe.status === 404) {
    console.log(`\n${DIM}Insider checks skipped: DEMO_MODE is not true on this server.${RESET}`);
  } else {
    let tamperedOk = false;
    try {
      const t = await api("POST", "/api/demo/tamper-record", { assetId: asset.id, fileHash: hT });
      tamperedOk = true;
      record("insider edit: registry record rewritten (simulation)", t.simulation === true, `version ${t.version}`);
      await expectVerify("insider's file after the edit → proof failed", { assetId: asset.id, fileHash: hT }, "proof_failed");
      await expectVerify("genuine file after the edit → proof failed", { assetId: asset.id, fileHash: h2 }, "proof_failed");
    } catch (e) {
      record("insider edit: registry record rewritten (simulation)", false, e.message);
    } finally {
      if (tamperedOk) {
        try {
          await api("POST", "/api/demo/restore-record", { assetId: asset.id });
          record("restore: registry record written back", true);
        } catch (e) {
          record("restore: registry record written back", false, `${e.message}. Restore it by hand: POST /api/demo/restore-record {"assetId":"${asset.id}"}`);
        }
      }
    }
    if (tamperedOk) await expectVerify("genuine file after restore → verified", { assetId: asset.id, fileHash: h2 }, "verified", proofHolds);
  }

  // ---------------------------------------------------------------- forged version (threat 6, docs/threat-model.md)
  // The registry API has no authentication: anyone who can reach it can PUT a new version, and the registry anchors
  // it on-chain like a real one. SentinelProof must answer proof_failed. The chain keeps that version for good, so
  // this runs last, on this run's own asset, which stays flagged afterwards (later runs use new assets).
  const latest = await fetch(`${REGISTRY}/api/v1/TAR/${asset.tarId}`, { headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (!latest?.data) {
    console.log(`\n${DIM}Forged-version checks skipped: the registry API is not reachable at ${REGISTRY} (set REGISTRY_URL).${RESET}`);
  } else {
    const forged = { ...latest.data, fileHash: hT, fileSize: Buffer.byteLength(tampered) };
    const res = await fetch(`${REGISTRY}/api/v1/TAR/${asset.tarId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify(forged),
    });
    const put = await res.json().catch(() => ({}));
    const expected = asset.currentVersion + 1;
    record(
      "forged version: registry accepts a direct PUT, bypassing SentinelProof",
      res.ok && put.version === expected,
      res.ok ? `registry now at version ${put.version}` : `HTTP ${res.status}`,
    );
    if (res.ok) {
      const flagsForgery = (r) => (/outside SentinelProof/.test(r.message ?? "") ? null : `message: ${r.message}`);
      await expectVerify("forger's file after the forged version → proof failed", { assetId: asset.id, fileHash: hT }, "proof_failed", flagsForgery);
      await expectVerify("genuine file after the forged version → proof failed", { assetId: asset.id, fileHash: h2 }, "proof_failed", flagsForgery);
    }
  }
} catch (e) {
  record("run aborted", false, e.message);
}

// ------------------------------------------------------------------ summary
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${asset ? `  ${DIM}(asset ${asset.id})${RESET}` : ""}`);
if (errorOutcomes) {
  console.log(`${DIM}${errorOutcomes} verification(s) answered "error" (fail closed). Until lib/proof.ts (issue #11) is merged, that is expected.${RESET}`);
}
process.exit(failed.length ? 1 : 0);
