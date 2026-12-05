# Demo video script (2 minutes)

The submission video must be **2 minutes or shorter** and show the PoC working with the **real local Compellio Registry**, no mocks.
`npm run video` records it automatically from this script (see `scripts/record-demo.mjs`): a real browser session against the running stack, with on-screen captions instead of a voice-over.

**Story:** a signed contract says EUR 5,000. Someone changes it to EUR 15,000. Then an insider also edits the stored record so the change looks legitimate. SentinelProof catches both, and only the chain can catch the second.

Files: `samples/service-agreement-SA-2026-118.txt` (original) and `samples/service-agreement-SA-2026-118-TAMPERED.txt` (amount changed).

| Time | Screen | What happens | Caption |
|---|---|---|---|
| 0:00 | Title card | | **SentinelProof**: security records nobody can quietly change. Team ZeroTrust · Compellio Registry API · local blockchain |
| 0:07 | Overview | Live status: registry reachable, chain block number | Everything here is live: the Compellio Registry and a local blockchain, running in Docker. |
| 0:15 | Register | Drop the original contract | The file is fingerprinted with SHA-256 in the browser. It never leaves this machine. |
| 0:24 | Register | Name, category, file name left out, submit | Only the fingerprint and minimal metadata are registered. |
| 0:31 | Register | Pending → **Registered**: TAR id, version 1, checksum | The Compellio Registry stores the record and anchors its checksum on-chain. |
| 0:42 | Verify | Original contract → **Verified**, six proof steps | Verify the original: the record matches the chain, and the file matches the record. |
| 0:55 | Verify | Tampered contract (EUR 15,000) → **Mismatch**, differing fingerprint highlighted | Someone changed the amount to EUR 15,000. One character, a completely different fingerprint. |
| 1:08 | Demo | Insider edit (labelled **simulation**): the stored record now claims the modified file, with a matching checksum | An insider edits the stored record so the forged contract looks registered. |
| 1:20 | Verify | Tampered contract again → **Proof failed**: registry copy consistent, on-chain checksum differs | The registry looks consistent, but the blockchain still holds the original checksum. Proof failed. |
| 1:35 | Demo | Restore the record; verify original → Verified | Restored. The original verifies again. |
| 1:43 | Overview | Integrity alerts counted, chart by outcome | Every check is recorded, with an explicit outcome. No “verified” without a proof. |
| 1:51 | Closing card | | A match proves the file is unchanged since registration, not that it was correct. github.com/Bleri123/sentinelproof |
| 2:00 | End | | |

## Before recording
1. `docker compose up -d` and the app running (`npm run dev` or the docker `app` profile); `/api/health` shows `"ok":true` twice.
2. `DEMO_MODE=true` (default in `.env.example` and docker-compose).
3. `npm run e2e` passes (every outcome is right on this stack), then `npm run video`. The output lands in `video/` (gitignored). Check the length (≤ 2:00) and watch it once in full.
4. Upload as **unlisted** (YouTube) or share from Drive; open the link in a private window before putting it in the report and the form.

## Depends on
- #11 (independent proof module): without it, every verification ends in “error”, so Verified / Mismatch / Proof failed can't be shown.
- #9 (guided tamper demo screen): until it exists, the recorder triggers the insider edit through `POST /api/demo/tamper-record` and shows the result on the Verify screen.
