// Fills a fresh install with sample records through our own API, so they are real TARs on the local chain.
// Usage (app running on :3000, via `npm run dev` or the docker "app" profile):
//   npm run seed                 (or BASE_URL=http://localhost:3000 node scripts/seed.mjs)
// Safe to run twice: assets that already exist (same name) are skipped.
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "samples");

const SAMPLES = [
  { name: "Service Agreement SA-2026-118 (sample)", category: "Legal document", files: ["service-agreement-SA-2026-118.txt"],
    description: "Fictional contract used in the tamper demo. A tampered copy is in samples/." },
  { name: "Q3 2026 financial summary (sample)", category: "Financial record", files: ["q3-2026-financial-summary.csv"] },
  { name: "Information security policy (sample)", category: "Policy document", files: ["infosec-policy-v1.txt", "infosec-policy-v2.txt"],
    description: "Registered as version 1, then updated to version 2." },
  { name: "Northwind Agent 3.2.0 release manifest (sample)", category: "Software release", files: ["northwind-agent-3.2.0-release-manifest.json"] },
  { name: "IAM audit log snapshot 2026-12-05 (sample)", category: "Audit log", files: ["iam-audit-log-2026-12-05.jsonl"],
    description: "Snapshot of one hour of IAM events. A copy with entry 4 removed is in samples/." },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status}: ${json.error ?? JSON.stringify(json)}`);
  return json;
}

async function fileInfo(name) {
  const full = path.join(DIR, name);
  const bytes = await readFile(full);
  return { fileName: name, fileSize: (await stat(full)).size, fileHash: createHash("sha256").update(bytes).digest("hex") };
}

/** Poll until the asset reaches `done(asset)`, or fail on timeout / failed registration. */
async function waitFor(id, done, label) {
  for (let i = 0; i < 90; i++) {
    const a = await api("GET", `/api/assets/${id}`);
    if (a.status === "failed") throw new Error(`${label}: registration failed: ${a.error}`);
    if (done(a)) return a;
    await sleep(1000);
  }
  throw new Error(`${label}: timed out waiting for the registry`);
}

const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch((e) => ({ error: e.message }));
if (!health.registry?.ok || !health.chain?.ok) {
  console.error(`Stack not ready at ${BASE}: ${JSON.stringify(health)}`);
  console.error("Start it with `docker compose up -d` and `npm run dev` (or `docker compose --profile app up -d --build`).");
  process.exit(1);
}

const existing = new Set((await api("GET", "/api/assets")).map((a) => a.name));
let created = 0;

for (const s of SAMPLES) {
  if (existing.has(s.name)) {
    console.log(`skip     ${s.name} (already exists)`);
    continue;
  }
  const [first, ...more] = await Promise.all(s.files.map(fileInfo));
  const asset = await api("POST", "/api/assets", {
    name: s.name, category: s.category, description: s.description, includeFileName: true, ...first,
  });
  let a = await waitFor(asset.id, (x) => x.status === "registered", s.name);
  for (const next of more) {
    const target = a.currentVersion + 1;
    await api("POST", `/api/assets/${asset.id}/versions`, next);
    a = await waitFor(asset.id, (x) => x.currentVersion >= target && !x.updating, s.name);
  }
  console.log(`created  ${s.name}  v${a.currentVersion}  ${a.tarId}`);
  created++;
}

console.log(`\nDone: ${created} created, ${SAMPLES.length - created} skipped. Sample files to verify are in samples/.`);
