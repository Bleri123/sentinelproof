# Demo video script (2 minutes)

The submission video must be **2 minutes or shorter** and show the PoC working with the **real local Compellio Registry**, no mocks.
`npm run video` records it automatically from this script (see `scripts/record-demo.mjs`): a real browser session against the running stack, with on-screen captions instead of a voice-over.

**Story:** a signed contract says EUR 5,000. Someone changes it to EUR 15,000. Then an insider also edits the stored record so the change looks legitimate. SentinelProof catches both, and only the chain can catch the second.

The contract is the fixed sample on the guided **Tamper demo** screen (`/demo`, issue #9), the same text as `samples/service-agreement-SA-2026-118.txt`. The screen registers a fresh record on every run and takes every outcome from the API.

| Time | Screen | What happens | Caption |
|---|---|---|---|
| 0:00 | Title card | | **SentinelProof**: security records nobody can quietly change. Team ZeroTrust · Compellio Registry API · local blockchain |
| 0:05 | Overview | Live status: registry reachable, chain block number | Everything here is live: the Compellio Registry and a local blockchain, running in Docker. |
| 0:11 | Register | The original contract is dropped in; its SHA-256 appears (not submitted) | Any file is fingerprinted with SHA-256 in the browser. The file itself never leaves this machine. |
| 0:17 | Tamper demo | Eight steps, contract shown side by side with the modified copy | A service agreement: EUR 5,000 per invoice. Eight steps, all against the real registry and chain. |
| 0:21 | 1 · Register | Original registered: active asset **Registered** | Only the fingerprint and minimal metadata are registered. The registry anchors the record's checksum on-chain. |
| 0:33 | 2 · Verify | Original → **Verified** | Verify: the record must match the chain, and the file must match the record. |
| 0:43 | 3 · Change | Payment clause EUR 5,000 → 15,000; fingerprint comparison | Someone changes the payment to EUR 15,000. One clause, a completely different fingerprint. |
| 0:51 | 4 · Verify | Modified → **Mismatch** | The changed contract no longer matches what was registered. |
| 1:01 | 5 · Insider | Insider edit, labelled **simulation**; "Registry is currently altered" | Simulation: an insider rewrites the registry's stored record, and its checksum, to claim the EUR 15,000 version. |
| 1:09 | 6 · Verify | Modified again → **Proof failed** | The registry looks consistent, but the blockchain still holds the original checksum. The proof fails. |
| 1:21 | 7 · Restore | Trusted record written back | The trusted record is written back. |
| 1:27 | 8 · Verify | Original → **Verified** again | The original verifies against the chain again. |
| 1:36 | Asset details | The same record: fingerprint, TAR contract, registry checksum | The record: its fingerprint, its smart contract on the chain, and the registry checksum. |
| 1:41 | Asset details | Verification history, one entry per check | Every check is kept with an explicit outcome. No “verified” without a proof. |
| 1:42 | Adoption card | | Who pays, and the first pilot: the organisation that owns the records; a 30-day pilot with one organisation and one workflow; first interview, Celsius HVAC (see docs/adoption-notes.md) |
| 1:50 | Closing card | | A match proves: unchanged since registration. Not that the file was correct or safe when registered. github.com/Bleri123/sentinelproof. Music credit |
| 1:57 | End | | |

## Before recording
1. `docker compose up -d` and the app running (`npm run dev` or the docker `app` profile); `/api/health` shows `"ok":true` twice.
2. `DEMO_MODE=true` (default in `.env.example` and docker-compose).
3. `npm run e2e` passes (every outcome is right on this stack), then `npm run video`. The output lands in `video/` (gitignored). Check the length (≤ 2:00) and watch it once in full.
4. Upload as **unlisted** (YouTube) or share from Drive; open the link in a private window before putting it in the report and the form.

## Depends on
- #11 (independent proof module): done.
- #9 (guided tamper demo screen): done; the recorder clicks through it.

The recorder lists the outcome of each verification at the end and prints **DRAFT** if any of them is "error". Do not upload a draft.
