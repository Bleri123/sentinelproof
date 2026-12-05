# API contract (v1, 5 Dec 2026)

> **Status:** all routes below are implemented (PR for #1 and #2), except the proof itself: `/api/verify` and `/api/proof` return `outcome: "error"` until `lib/proof.ts` lands (#11). That is deliberate: fail closed.

Our own backend routes (Next.js Route Handlers under `app/api/`). The browser only talks to these, **never** to the Compellio Registry directly.
Types live in [`lib/types.ts`](../lib/types.ts). Build screens against them with mock data until the real routes land; swap the mocks for `fetch` calls on Wed 9 Dec.

All bodies are JSON. Errors use `{ "error": string }` with a 4xx/5xx status.

## Assets

### `GET /api/assets`
Query: `q` (search name), `category`, `status`, `sort` (`createdAt` | `name` | `lastVerification`), `order` (`asc` | `desc`).
Returns `Asset[]`.

### `GET /api/assets/:id`
Returns `Asset` (with all `versions`) plus `verifications: VerificationResult[]` (newest first).

### `POST /api/assets` (register)
The browser computes `fileHash` with Web Crypto. The file itself is never sent.
```json
{ "name": "Service Agreement SA-2026-118", "category": "Legal document",
  "description": "optional, stays in our DB only",
  "fileName": "service-agreement.pdf", "includeFileName": true,
  "fileSize": 48213, "fileHash": "97eb4a91…b929" }
```
- `202` `Asset` with `status: "pending"` immediately (it is queued: one registration at a time).
- The UI polls `GET /api/assets/:id` until `status` is `registered` or `failed`.

### `POST /api/assets/:id/versions` (new version, registry `PUT`)
Body: `{ "fileName"?, "fileSize", "fileHash" }`. Returns `202` `Asset`, same polling.
- `409` if the asset is not registered yet, or a new version is already queued.
- `404` if the asset does not exist.
- `Asset.updating` is `true` while the Registry PUT is queued or running. Poll `GET /api/assets/:id` until `currentVersion` increases or `updating` becomes `false`.
- On failure, `Asset.versionError` contains the error message and `updating` is `false`; on success `versionError` is cleared.
- While queued, the latest version is still the old one; do not treat the `202` response as the new version being registered.

## Verification

### `POST /api/verify`
```json
{ "assetId": "ast_…", "fileHash": "54834eac…80e2" }
```
`assetId` is optional: without it we look the fingerprint up among registered assets (no match → `not_registered`).
Returns `VerificationResult`. Order of checks, stopping at the first failure:

| Step | key | What |
|---|---|---|
| 1 | `hash` | File hash received (computed in the browser) |
| 2 | `fetch` | `GET /api/v1/TAR/{tarId}` from the registry |
| 3 | `recompute` | `sha256(canonicalize(record.data))` equals the record's checksum |
| 4 | `chain` | `getChecksum(version - 1)` read from the contract |
| 5 | `proof` | recomputed checksum equals on-chain checksum, else `proof_failed` |
| 6 | `compare` | `fileHash` equals `record.data.fileHash`, else `mismatch` (and check older versions) |

**Fail closed:** any network error → `registry_unavailable`; any other exception → `error`. Never `verified`.

### `GET /api/proof/:assetId?version=N`
Record-only proof (no file). Returns `VerificationResult` with steps 2–5, outcome `verified` or `proof_failed`.

## System

### `GET /api/activity?type=…`
Returns `ActivityEvent[]`, newest first.

### `GET /api/stats`
Everything the overview shows, from the database: `assets` (total, registered, pending, failed, categories), `verifications` (total, `byOutcome` for all 7 outcomes), `perDay` (last 14 UTC days: verified, mismatch, proofFailed, other), `recentAssets`, `recentVerifications`, `recentActivity`. Shape: `Overview` in `lib/overview.ts`.

### `GET /api/health`
Returns `Health`: registry reachable, chain id and block number, queue depth.
The Settings connection test adds `?record=true` to log its result as a connection activity event.

## Demo only (behind `DEMO_MODE=true`)

### `POST /api/demo/tamper-record`
```json
{ "assetId": "ast_…", "fileHash": "<sha256 of the modified file>" }
```
Simulates an insider with access to the registry's **off-chain storage**: rewrites the stored record of the current version so it claims `fileHash`, **and** rewrites the registry's stored checksum to match. The registry therefore still looks consistent (step 3 passes), but the on-chain checksum (never touched) no longer matches, so verification ends in **`proof_failed`** (step 5).

Why the registry copy and not our database: verification reads the record from the registry, so editing our own database would change nothing.

Returns `{ assetId, tarId, version, registryChecksum, originalChecksum, simulation: true, message }`. `404` unknown asset, `409` not registered yet, `503` registry storage not reachable (`REGISTRY_DATA_DIR`).

### `POST /api/demo/restore-record`
`{ "assetId": "ast_…" }`. Writes the registered record back from our database (checked against its registered checksum first). Same response shape.

Both routes return `404` unless `DEMO_MODE=true`, never touch the chain, and log a `Demo: …` activity event. The UI must label this step as a simulation.

The guided demo hashes its fixed sample contract in the browser; it sends the fingerprint, file size, and asset metadata, never the contract text. Because the insider simulation changes persistent Registry storage, the page keeps the affected asset ID in the current tab's `sessionStorage` and exposes a restore action after a reload.
