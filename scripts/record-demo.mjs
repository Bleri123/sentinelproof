// Records the 2-minute demo video (docs/demo-script.md) from a real browser session against the running stack.
// Usage:  npm run video            (app on http://localhost:3000, DEMO_MODE=true)
// Needs:  playwright-core (dev dependency), Microsoft Edge, and Playwright's ffmpeg once: npx playwright-core install ffmpeg
// Output: video/sentinelproof-demo.webm (gitignored), 1920x1080 VP9. Nothing is mocked: every step calls the real API, registry and chain.
// Playwright's own video recorder encodes in real time at a low bitrate, which blurs text. Instead we capture the screen as sharp
// JPEG frames while the demo runs, and encode them afterwards at high quality.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "video");
const ORIGINAL = path.join(ROOT, "samples", "service-agreement-SA-2026-118.txt");
const SIZE = { width: 1920, height: 1080 };
const FPS = 30;
// The demo screen's result cards fit on a 1440x810 page; drawn at 4/3 scale that is exactly 1920x1080 video pixels.
const VIEWPORT = { width: 1440, height: 810 };
// The guided tamper demo (/demo, issue #9) registers a fresh record with this name on every run.
const NAME = "Service Agreement SA-2026-118";

/** Playwright's ffmpeg build (it has the VP9 encoder). Set FFMPEG to use another one. */
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const base =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA ?? "", "ms-playwright")
      : process.platform === "darwin"
        ? path.join(os.homedir(), "Library", "Caches", "ms-playwright")
        : path.join(os.homedir(), ".cache", "ms-playwright"));
  const exe = { win32: "ffmpeg-win64.exe", darwin: "ffmpeg-mac", linux: "ffmpeg-linux" }[process.platform];
  const dirs = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith("ffmpeg-")).sort().reverse() : [];
  for (const d of dirs) if (existsSync(path.join(base, d, exe))) return path.join(base, d, exe);
  throw new Error("ffmpeg not found: run `npx playwright-core install ffmpeg`, or set FFMPEG");
}
const FFMPEG = findFfmpeg();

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
const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SIZE.width / VIEWPORT.width, colorScheme: "dark" });
const page = await context.newPage();

// ---- screen capture: every repaint arrives as a JPEG frame with its time; encoded after the run.
// At most one frame per 1/30 s is saved (the newest in that slot), in the background, so capturing does not slow the demo.
const FRAMES = path.join(OUT, "frames");
await mkdir(FRAMES, { recursive: true });
const shots = [];
const saves = [];
let pending = null; // newest frame of the current slot, not saved yet
function flushFrame() {
  if (!pending) return;
  const file = path.join(FRAMES, `${String(shots.length).padStart(6, "0")}.jpg`);
  saves.push(writeFile(file, pending.data, "base64"));
  shots.push({ file, t: pending.t });
  pending = null;
}
const cdp = await context.newCDPSession(page);
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  const t = metadata.timestamp ? metadata.timestamp * 1000 : Date.now();
  if (pending && t - pending.t < 1000 / FPS) {
    pending.data = data; // same slot: keep the newer picture
    return;
  }
  flushFrame();
  pending = { data, t };
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: SIZE.width, maxHeight: SIZE.height });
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

// The video recorder only captures frames when the page repaints. A static card would repeat the first frame the
// browser drew (before the window reached full size, so the card sat in the top-left corner), so the glow pulses gently.
async function card(title, lines, ms) {
  await page.setContent(`<!doctype html><html><head><style>@keyframes glow{from{opacity:.75}to{opacity:1}}</style></head>
    <body style="margin:0;height:100vh;display:grid;place-items:center;background:#080b10;font-family:Arial,sans-serif;color:#edf2f7">
    <div style="position:fixed;inset:0;background:radial-gradient(circle at 30% 20%,#12302a 0,#080b10 55%);
      animation:glow 2.5s ease-in-out infinite alternate"></div>
    <div style="position:relative;text-align:center;max-width:980px">
      <div style="font-size:15px;letter-spacing:.18em;color:#34d399;font-weight:700">BLOCKJUMP OPEN INNOVATION CHALLENGES 2026 · CYBERSECURITY</div>
      <h1 style="font-size:64px;margin:18px 0 10px">${title}</h1>
      ${lines.map((l) => `<p style="font-size:24px;color:#aab6c3;margin:10px 0">${l}</p>`).join("")}
    </div></body></html>`);
  await sleep(ms);
}

async function goto(p) {
  await page.goto(BASE + p, { waitUntil: "networkidle" });
}

/** Smoothly scroll an element to the middle of the screen. */
async function show(locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
  await sleep(700);
}

const outcomes = []; // what the demo screen showed for each verification, checked at the end

/**
 * One step of the guided demo: click the screen's own "next action" button, wait until the screen moves on
 * to `next` (the following button, or the final summary), then hold so the result can be read.
 */
async function step(action, next, text, label, hold, focus) {
  await caption(text, { step: label });
  await show(page.getByRole("button", { name: action }));
  await sleep(1200);
  await page.getByRole("button", { name: action }).click();
  const done = next ? page.getByRole("button", { name: next }) : page.getByRole("button", { name: "Start a new demo" });
  await done.waitFor({ timeout: 90000 });
  await page.waitForFunction((n) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.innerText.includes(n));
    return b && !b.disabled;
  }, next ?? "Start a new demo", { timeout: 90000 });
  const result = page.locator("section[role=alert], section[role=status]").last();
  if (action.startsWith("Verify")) {
    const badge = await result.innerText();
    outcomes.push(`${action}: ${badge.split(/\s*\n\s*/).slice(0, 2).join(" · ")}`);
  }
  // Bring what changed into view: the verification result, or the part of the screen the step is about.
  await show(focus ? page.getByText(focus).first() : action.startsWith("Verify") ? result : page.getByRole("button", { name: next }));
  await sleep(hold);
}

// ================================================================== scenes (see docs/demo-script.md)
await card("SentinelProof", ["Security records nobody can quietly change.", "Team ZeroTrust · Compellio Registry API · local blockchain"], 4000);

await goto("/");
await caption("Everything here is live: the Compellio Registry and a local blockchain, running in Docker.");
await sleep(5000);

await goto("/register");
await caption("Any file is fingerprinted with SHA-256 in the browser. The file itself never leaves this machine.", { step: "Register" });
await page.locator('input[type="file"]').setInputFiles(ORIGINAL);
await sleep(5500);

// The guided tamper demo: eight real steps, every outcome comes from the API.
await goto("/demo");
await page.getByRole("button", { name: "Register original contract" }).waitFor();
await page.waitForFunction(() => !document.querySelector("main")?.innerText.includes("Computing both fingerprints"));
await page.getByText("Demo sequence").first().evaluate((el) => el.closest("section").scrollIntoView({ block: "start" }));
await page.mouse.wheel(0, -16);
await caption("A service agreement: EUR 5,000 per invoice. Eight steps, all against the real registry and chain.", { step: "Tamper demo" });
await sleep(3500);

await step("Register original contract", "Verify original contract",
  "Only the fingerprint and minimal metadata are registered. The registry anchors the record's checksum on-chain.", "1 · Register", 4500, "Active asset");
await step("Verify original contract", "Change amount to EUR 15,000",
  "Verify: the record must match the chain, and the file must match the record.", "2 · Verify", 5500);
await step("Change amount to EUR 15,000", "Verify modified contract",
  "Someone changes the payment to EUR 15,000. One clause, a completely different fingerprint.", "3 · Change", 5000, "Fingerprint comparison");
await step("Verify modified contract", "Simulate insider edit",
  "The changed contract no longer matches what was registered.", "4 · Verify", 5500);
await step("Simulate insider edit", "Verify after insider edit",
  "Simulation: an insider rewrites the registry's stored record, and its checksum, to claim the EUR 15,000 version.", "5 · Insider", 5500, "The Registry is currently altered");
await step("Verify after insider edit", "Restore original record",
  "The registry looks consistent, but the blockchain still holds the original checksum. The proof fails.", "6 · Verify", 7000);
await step("Restore original record", "Verify original after restore",
  "The trusted record is written back.", "7 · Restore", 3000);
await step("Verify original after restore", null,
  "The original verifies against the chain again.", "8 · Verify", 5000);

// The same record in the asset registry: every check is kept with its outcome.
const asset = (await api("GET", `/api/assets?q=${encodeURIComponent(NAME)}`))[0];
await goto(`/assets/${asset.id}`);
await caption("The record: its fingerprint, its smart contract on the chain, and the registry checksum.");
await sleep(3500);
await show(page.getByText("Verification history").first());
await caption("Every check is kept with an explicit outcome. No “verified” without a proof.");
await sleep(3500);

// Plan to adoption (30% of the score), from the report and docs/adoption-notes.md. Nothing here is a claim we can't back.
await card(
  "Who pays, and the first pilot",
  [
    "The organisation that owns the records: contracts, releases, audit logs.",
    "First pilot: 30 days, one organisation, one workflow to protect.",
    "First interview: Celsius HVAC. Paper sign-off today is safe, but slow.",
  ],
  8000,
);

await card(
  "A match proves: unchanged since registration.",
  [
    "Not that the file was correct or safe when registered.",
    "github.com/Bleri123/sentinelproof",
    `<span style="font-size:17px;color:#6f7c8b">Music: “Golden” by HoobeZa</span>`,
  ],
  4500,
);

// ---- save
await sleep(300);
await cdp.send("Page.stopScreencast");
flushFrame();
await Promise.all(saves);
const end = shots.at(-1).t + 300;
await context.close();
await browser.close();

// Each captured frame is held until the next one arrives, at a constant 30 frames per second.
const final = path.join(OUT, "sentinelproof-demo.webm");
console.log(`\nEncoding ${shots.length} captured frames (takes a few minutes)...`);
const ff = spawn(
  FFMPEG,
  [
    "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0",
    "-vf", `scale=${SIZE.width}:${SIZE.height}:flags=lanczos,format=yuv420p`,
    "-c:v", "libvpx-vp9", "-crf", "18", "-b:v", "0", "-deadline", "good", "-cpu-used", "2", "-row-mt", "1",
    final,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const ffDone = new Promise((resolve, reject) =>
  ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)))),
);
const write = (buf) => new Promise((resolve) => (ff.stdin.write(buf) ? resolve() : ff.stdin.once("drain", resolve)));
let written = 0;
for (let i = 0; i < shots.length; i++) {
  const until = i + 1 < shots.length ? shots[i + 1].t : end;
  const target = Math.round(((until - shots[0].t) * FPS) / 1000);
  if (target <= written) continue;
  const frame = readFileSync(shots[i].file);
  while (written < target) {
    await write(frame);
    written++;
  }
}
ff.stdin.end();
await ffDone;
await rm(FRAMES, { recursive: true, force: true });
for (const o of outcomes) console.log(`  ${o}`);
if (outcomes.some((o) => /error/i.test(o))) {
  console.log('\nDRAFT: a verification answered "error" (is the proof module, #11, merged?). Run `npm run e2e` first; do not upload this one.');
}
console.log(`\nSaved ${final} (${((Date.now() - started) / 1000).toFixed(0)} s). Watch it in full before uploading.`);
