// Records the 2-minute demo video (docs/demo-script.md) from a real browser session against the running stack.
// Usage:  npm run video            (app on http://localhost:3000, DEMO_MODE=true)
// Needs:  playwright-core (dev dependency), Microsoft Edge, and Playwright's ffmpeg once: npx playwright-core install ffmpeg
// Output: video/sentinelproof-demo.webm (gitignored). Nothing is mocked: every step calls the real API, registry and chain.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const REGISTRY = process.env.REGISTRY_PUBLIC_URL ?? "http://localhost:8080";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "video");
const ORIGINAL = path.join(ROOT, "samples", "service-agreement-SA-2026-118.txt");
const TAMPERED = path.join(ROOT, "samples", "service-agreement-SA-2026-118-TAMPERED.txt");
const SIZE = { width: 1280, height: 720 };
// A fresh record on every run; the newest one with this name is the one in the video.
const NAME = "Service Agreement SA-2026-118 (demo)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (method, p, body) => {
  const res = await fetch(BASE + p, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status}: ${json.error ?? ""}`);
  return json;
};

// ---- preflight: never record a broken stack
const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch((e) => ({ error: e.message }));
if (!health.registry?.ok || !health.chain?.ok) {
  console.error(`Stack not ready at ${BASE}: ${JSON.stringify(health)}`);
  process.exit(1);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT, size: SIZE }, colorScheme: "dark" });
const page = await context.newPage();
// The Next.js dev-mode badge is not part of the app; keep it out of the video.
await page.addInitScript(() => {
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.head.appendChild(style);
  });
});
const started = Date.now();
const clock = () => ((Date.now() - started) / 1000).toFixed(1).padStart(5) + "s";

// ---- captions: a bar at the bottom of every screen
async function caption(text, { step } = {}) {
  console.log(`${clock()}  ${text}`);
  await page.evaluate(
    ({ text, step }) => {
      let bar = document.getElementById("demo-caption");
      if (!bar) {
        bar = document.createElement("div");
        bar.id = "demo-caption";
        bar.style.cssText =
          "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:1040px;" +
          "padding:14px 22px;border-radius:12px;background:rgba(8,11,16,.92);border:1px solid #2b3440;" +
          "color:#edf2f7;font:500 20px/1.4 Arial,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.5)";
        document.body.appendChild(bar);
      }
      bar.innerHTML = (step ? `<span style="color:#34d399;font-weight:700;margin-right:10px">${step}</span>` : "") + text;
    },
    { text, step },
  );
}

async function card(title, lines, ms) {
  await page.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;
    background:radial-gradient(circle at 30% 20%,#12302a 0,#080b10 55%);font-family:Arial,sans-serif;color:#edf2f7">
    <div style="text-align:center;max-width:980px">
      <div style="font-size:15px;letter-spacing:.18em;color:#34d399;font-weight:700">BLOCKJUMP OPEN INNOVATION CHALLENGES 2026 · CYBERSECURITY</div>
      <h1 style="font-size:64px;margin:18px 0 10px">${title}</h1>
      ${lines.map((l) => `<p style="font-size:24px;color:#aab6c3;margin:10px 0">${l}</p>`).join("")}
    </div></body></html>`);
  await sleep(ms);
}

/** Registry copy before / after the insider edit, next to the on-chain checksum. */
async function insiderTable(before, after, chain) {
  const short = (h) => `${h.slice(0, 18)}…${h.slice(-6)}`;
  const cell = (v, bad) =>
    `<td style="padding:14px 16px;font:15px Consolas,monospace;color:${bad ? "#fb7185" : "#edf2f7"};${bad ? "background:rgba(251,113,133,.08)" : ""}">${v}</td>`;
  const row = (label, b, a, c) => `<tr><th style="text-align:left;padding:14px 16px;color:#8d9aa8;font-weight:500">${label}</th>${b}${a}${c}</tr>`;
  const head = (t, sub) => `<th style="text-align:left;padding:12px 16px;color:#edf2f7">${t}<div style="font-weight:400;color:#8d9aa8;font-size:12px">${sub}</div></th>`;
  const changed = after && after.checksum.toLowerCase() !== chain.toLowerCase();
  await page.setContent(`<!doctype html><body style="margin:0;height:100vh;background:#080b10;font-family:Arial,sans-serif;color:#edf2f7">
    <div style="padding:56px 64px">
      <div style="font-size:14px;letter-spacing:.16em;color:#fbbf24;font-weight:700">SIMULATION · INSIDER WITH ACCESS TO THE REGISTRY'S STORAGE</div>
      <h1 style="font-size:34px;margin:12px 0 6px">${asset.name}</h1>
      <div style="color:#8d9aa8;font:14px Consolas,monospace">${asset.tarId} · version ${asset.currentVersion}</div>
      <table style="margin-top:30px;border-collapse:collapse;width:100%;table-layout:fixed;border:1px solid #202833;border-radius:12px;font-size:16px">
        <tr style="background:#111820">${head("", "")}${head("Registry copy", "as registered")}${head("Registry copy", after ? "after the insider edit" : "&nbsp;")}${head("Blockchain", "read just now")}</tr>
        ${row("File fingerprint", cell(short(before.data.fileHash)), cell(after ? short(after.data.fileHash) : "", after), cell("not stored on-chain"))}
        ${row("Record checksum", cell(short(before.checksum.toLowerCase())), cell(after ? short(after.checksum.toLowerCase()) : "", after), cell(short(chain), changed))}
      </table>
      <p style="margin-top:22px;color:#8d9aa8;font-size:16px">${
        after
          ? "The forged record and its checksum agree with each other, so the registry looks fine. Only the on-chain checksum, which nobody can quietly change, no longer matches."
          : "The registry copy and the blockchain agree."
      }</p>
    </div></body>`);
}

async function goto(p) {
  await page.goto(BASE + p, { waitUntil: "networkidle" });
}

/** Verify a file on the Verify screen and return the outcome text shown. */
async function verify(file, assetId, label) {
  await goto("/verify");
  await caption(label.text, { step: label.step });
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.locator("select").selectOption(assetId);
  await sleep(1800);
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => /Verification steps/.test(document.querySelector("main")?.innerText ?? ""), null, {
    timeout: 30000,
  });
  await sleep(400);
  await page.getByText("Verification steps").first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, -260);
}

// ================================================================== scenes (see docs/demo-script.md)
await card("SentinelProof", ["Security records nobody can quietly change.", "Team ZeroTrust · Compellio Registry API · local blockchain"], 6500);

await goto("/");
await caption("Everything here is live: the Compellio Registry and a local blockchain, running in Docker.");
await sleep(7500);

await goto("/register");
await caption("The file is fingerprinted with SHA-256 in the browser. It never leaves this machine.", { step: "Register" });
await page.locator('input[type="file"]').setInputFiles(ORIGINAL);
await sleep(4000);
await page.getByPlaceholder("e.g. Service Agreement SA-2026-118").pressSequentially(NAME, { delay: 18 });
await caption("Only the fingerprint and minimal metadata are registered. The file name stays out.", { step: "Register" });
await sleep(2500);
await page.locator('button[type="submit"]').click();
await page.getByText("Asset registered").waitFor({ timeout: 60000 });
await page.getByText("Asset registered").scrollIntoViewIfNeeded();
await caption("The Compellio Registry stores the record and anchors its checksum on-chain.", { step: "Registered" });
await sleep(8000);
const asset = (await api("GET", `/api/assets?q=${encodeURIComponent(NAME)}`))[0];

await verify(ORIGINAL, asset.id, {
  step: "Verify",
  text: "Verify the original: the record must match the chain, and the file must match the record.",
});
await sleep(9000);

await verify(TAMPERED, asset.id, {
  step: "Changed file",
  text: "Someone changed the amount to EUR 15,000. One edit, a completely different fingerprint.",
});
await sleep(9000);

// Insider (simulation). Until the guided demo screen (#9) exists, the edit is triggered through the demo endpoint
// and shown as a before/after table. Every value is read live: registry API before and after, and the chain.
const tamperedHash = createHash("sha256").update(await readFile(TAMPERED)).digest("hex");
const readRegistry = async () => (await fetch(`${REGISTRY}/api/v1/TAR/${asset.tarId}`)).json();
const onChain = await new ethers.Contract(
  asset.tarId.split(":").pop(),
  ["function getChecksum(uint256) view returns (bytes32)"],
  new ethers.JsonRpcProvider(process.env.RPC_URL ?? "http://localhost:8545"),
).getChecksum(asset.currentVersion - 1);
const before = await readRegistry();
await insiderTable(before, null, onChain);
await caption("The registry's stored record and the checksum on the blockchain. They match.", { step: "Insider · simulation" });
await sleep(6000);
await api("POST", "/api/demo/tamper-record", { assetId: asset.id, fileHash: tamperedHash });
await insiderTable(before, await readRegistry(), onChain);
await caption("An insider rewrites the stored record and its checksum. The registry still looks consistent.", {
  step: "Insider · simulation",
});
await sleep(8500);

await verify(TAMPERED, asset.id, {
  step: "Insider",
  text: "The registry looks consistent, but the blockchain still holds the original checksum.",
});
await sleep(10000);

await api("POST", "/api/demo/restore-record", { assetId: asset.id });
await verify(ORIGINAL, asset.id, { step: "Restored", text: "Record restored. The original verifies against the chain again." });
await sleep(5000);

await goto("/");
await caption("Every check is recorded with an explicit outcome. No “verified” without a proof.");
await sleep(5000);

await card(
  "A match proves: unchanged since registration.",
  ["Not that the file was correct or safe when registered.", "github.com/Bleri123/sentinelproof"],
  5500,
);

// ---- save
const video = page.video();
await context.close();
await browser.close();
const raw = await video.path();
const final = path.join(OUT, "sentinelproof-demo.webm");
await rename(raw, final);
for (const f of await readdir(OUT)) if (f !== "sentinelproof-demo.webm") await rm(path.join(OUT, f), { force: true });
console.log(`\nSaved ${final} (${((Date.now() - started) / 1000).toFixed(0)} s). Watch it in full before uploading.`);
