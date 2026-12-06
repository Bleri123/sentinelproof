# SentinelProof

Tamper-evident integrity verification for documents, software releases and audit logs, built on the [Compellio Registry API](https://github.com/compellio/DCAP.Web).

**Team ZeroTrust** · University "Isa Boletini", Mitrovica · BlockJump Open Innovation Challenges 2026, Challenge 3: Cybersecurity

> Status: proof of concept, in development. Runs on a local blockchain. Not production-ready.

**PoC report:** [docs/SentinelProof_PoC_Report.pdf](docs/SentinelProof_PoC_Report.pdf) (4 pages, on Compellio's template).

## What it does

1. A file is fingerprinted with SHA-256 **in the browser**. The file never leaves the machine.
2. A small JSON integrity record (fingerprint + minimal metadata) is registered in the Compellio Registry, which anchors the record's checksum on-chain.
3. Later, any copy of the file can be checked:
   - we fetch the record and **independently** recompute its checksum (JCS, RFC 8785 + SHA-256) and compare it with the on-chain value from the record's smart contract;
   - only if that proof holds do we compare the file's fingerprint with the registered one.

A match proves the file is unchanged since registration. It does **not** prove the file was correct, safe or authentic when it was registered.

## For evaluators: check it in 10 minutes

Report: [docs/SentinelProof_PoC_Report.pdf](docs/SentinelProof_PoC_Report.pdf) · Demo video: [Google Drive](https://drive.google.com/file/d/1uAE0EmEkflExyqjzcWt15fUHdj-ZzR1t/view) (under 2 minutes)

1. **Start it.** Needs only Docker Desktop. About 3 minutes the first time; everything runs locally (Compellio Registry v0.0.9, an Anvil chain, PostgreSQL), no accounts or keys.
   ```bash
   git clone https://github.com/Bleri123/sentinelproof && cd sentinelproof
   docker compose --profile app up -d --build
   npm run seed        # 5 sample records through the real registry (Node.js 20+, no npm install needed)
   ```
   Open http://localhost:3000. A port already taken? See [Ports](#ports).
2. **Run the tamper demo.** Sidebar → **Run demo**. Eight real steps on a sample contract: register, verify, change EUR 5,000 to EUR 15,000 (**integrity mismatch**), a simulated insider edit of the registry's stored record (**proof failed**: the checksum on-chain did not change), restore, verify again.
3. **Try your own file.** Register any file, verify it (**verified**), change one byte and verify again (**integrity mismatch**). The file never leaves the browser; [samples/](samples/) has originals and tampered copies.
4. **Run the end-to-end check.** `npm run e2e`: 20 checks against the real registry and chain, including a version forged straight through the registry API, as an outsider could (**proof failed**).
5. **Read the code that matters.**
   - [lib/proof.ts](lib/proof.ts): the independent proof. Recomputes the record's checksum (JCS + SHA-256), reads it on-chain with ethers.js, and rejects versions SentinelProof did not register.
   - [lib/registry.ts](lib/registry.ts): the Compellio Registry client (`POST`, `PUT`, `GET`), canonical JSON, one write at a time.
   - [docs/threat-model.md](docs/threat-model.md): who could change a record, and which check catches each attack.
   - [scripts/e2e.mjs](scripts/e2e.mjs): every outcome, end to end.

## Run it

### Everything in Docker (one command)

Requirements: Docker Desktop.

```bash
docker compose --profile app up -d --build
```

Then open http://localhost:3000 (health check: http://localhost:3000/api/health). Database migrations run automatically.
Compose prepares `.data/registry` with shared ownership for the Registry and app containers so the demo-only insider simulation can update stored records without running the app as root.
Stop with `docker compose --profile app down`; add `-v` to also delete the data.

> **Upgrading from before 6 Dec 2026:** the registry now stores its records in `.data/registry` (a project folder) instead of a Docker volume, so the insider demo can reach them. Copy your old records once, before `docker compose up -d`:
> ```bash
> docker compose cp registry-api:/data/. .data/registry/   # while the old container is still running
> ```
> Or start clean: `docker compose down -v`, then `npm run seed`. Also add `REGISTRY_DATA_DIR=./.data/registry` to your `.env` (see `.env.example`).

### For development

Requirements: Docker Desktop, Node.js 20+.

```bash
docker compose up -d          # Registry :8080, chain :8545, explorer :5100, Postgres :5433
cp .env.example .env          # local dev settings (no real secrets)
npm install
npm run db:deploy             # create the database tables
npm run dev                   # app on http://localhost:3000
```

- Registry Swagger: http://localhost:8080/swagger
- Block explorer: http://localhost:5100
- Day 1 spike (talks to the real registry and chain): `npm run spike`
- API health check: http://localhost:3000/api/health

### Demo video

`npm run video` records the 2-minute submission video from a real browser session against the running stack, following [docs/demo-script.md](docs/demo-script.md). It needs Microsoft Edge and, once, `npx playwright-core install ffmpeg`. Output: `video/sentinelproof-demo.webm` (1920×1080, VP9; encoding takes a few minutes after the run).

Music in the submitted video: "Golden" by HoobeZa, free to use with credit.

### Demo data

With the app running, `npm run seed` registers five sample records through our own API, so each one is a real TAR on the local chain (about 30 seconds). It is safe to run twice: records that already exist are skipped.

The files are in [samples/](samples/). They are fictional and every record name ends in "(sample)". Drag them into the verify screen:

| File | Expected result |
|---|---|
| `service-agreement-SA-2026-118.txt` | Verified |
| `service-agreement-SA-2026-118-TAMPERED.txt` | Mismatch: the amount was changed from EUR 5,000.00 to EUR 15,000.00 |
| `iam-audit-log-2026-12-05.jsonl` | Verified |
| `iam-audit-log-2026-12-05-TAMPERED.jsonl` | Mismatch: entry 4 was deleted |
| `infosec-policy-v1.txt` / `infosec-policy-v2.txt` | Matches version 1 / version 2 of the policy record |
| `q3-2026-financial-summary.csv`, `northwind-agent-3.2.0-release-manifest.json` | Verified |

Sample files are stored as binary in git (`.gitattributes`), so line endings never change their hash.

### Ports

The stack publishes 3000 (app), 8080 (registry), 8545 (chain), 5100 (explorer) and 5433 (PostgreSQL) on the host. If one is already in use, override it, for example:

```bash
REGISTRY_PORT=18080 docker compose --profile app up -d --build
REGISTRY_URL=http://localhost:18080 npm run e2e    # e2e talks to the registry directly for its forged-version check
```

The variables are `APP_PORT`, `REGISTRY_PORT`, `CHAIN_PORT`, `EXPLORER_PORT` and `POSTGRES_PORT`. The app reaches the other services inside Docker, so it keeps working.
- Browse the database: `npm run db:studio`
- Unit tests: `npm test` (no Docker needed; registry and database are mocked)
- End-to-end check: `npm run e2e` against the running stack (real registry and chain, no mocks). It registers a fresh test asset with two versions and checks every outcome: pending, verified, mismatch (including the older version a file matches), not registered and, with `DEMO_MODE=true`, proof failed after a simulated insider edit, then restores the record. Last, it adds a forged version straight through the registry API, as an outsider could, and expects proof failed (threat 6 in the threat model). Prints PASS/FAIL per check (20 in all) and exits 1 on any failure. Each run adds one asset named "E2E check …"; the forged version cannot be undone, so that asset stays flagged.

## Architecture

![SentinelProof architecture: browser, SentinelProof server, Compellio Registry API and blockchain](docs/architecture.svg)

**Register:** the browser sends only the fingerprint (1), the server registers a canonical JSON record (2) and the registry anchors its checksum on-chain (3).

**Verify:** the browser sends a new fingerprint (1); the proof module reads the record (4) and the on-chain checksum directly (5), and returns the outcome with every proof step (6).

The diagram is generated by `scripts/draw-architecture.py`.

- [docs/spike-results.md](docs/spike-results.md): what we measured against the real registry.
- [docs/api-contract.md](docs/api-contract.md): our backend routes; shapes in [lib/types.ts](lib/types.ts).

## Repository layout

```
app/                 Next.js screens and app/api route handlers
lib/registry.ts      Compellio client (canonical JSON, one write at a time)
lib/proof.ts         independent proof: JCS + SHA-256 + getChecksum
lib/types.ts         shared API types
lib/assets.ts        asset service: register, versions, verification history, activity
lib/db.ts            Prisma client
lib/chain.ts         read-only chain access (ethers.js)
prisma/              database schema and migrations
scripts/spike.mjs    day 1 integration spike
scripts/seed.mjs     demo data through our own API (npm run seed)
scripts/e2e.mjs      end-to-end check of every outcome (npm run e2e)
samples/             fictional sample files, originals and tampered copies
docs/                PoC report (PDF), spike results, API contract, threat model
docker-compose.yml   registry, chain, explorer, database, app (profile "app")
Dockerfile           production image of the app
```

## Security notes

See [docs/threat-model.md](docs/threat-model.md): who could change a record, which check catches each attack, and what the PoC does not cover yet.

- The private key in `docker-compose.yml` is Anvil's **publicly known development key**, for the local chain only.
- No keys or secrets are ever sent to the browser.
- Only fingerprints and minimal metadata are registered; file contents are never stored or uploaded.

## Team

Bleon Nasufi (lead) · Elton Rexha · Erjon Abazi
