# Threat model

What SentinelProof protects, who might attack it, and which check catches each attack. Written for the PoC as it runs today (local Compellio Registry v0.0.9, local Anvil chain), with notes on what production would need.

## What we protect

**The claim "this file is unchanged since it was registered".** Concretely: a SHA-256 fingerprint of a file, kept in a small JSON record in the Compellio Registry, whose checksum is anchored in that record's smart contract on-chain.

We do **not** protect the file itself (we never store it), and we do not claim the file was correct, safe or authentic when it was registered. See "What it does not claim" in the report.

## The parts and who controls them

```
Browser ──(fingerprint only)──> SentinelProof server ──> Compellio Registry API ──> blockchain (TAR contract)
                                       │                        │
                                   PostgreSQL               registry storage
                              (our list of assets)      (record JSON + checksum index)
```

| Part | Holds | Who can change it |
|---|---|---|
| Browser | The file; computes SHA-256 locally | The user |
| SentinelProof server + PostgreSQL | Asset list, versions we registered, verification history | Our admins (and, in the PoC, anyone who can reach port 3000: there is no login) |
| Registry storage | The record JSON and its checksum, per version | The registry operator, anyone with access to its disk |
| Registry API | Write path for new records and versions | In the PoC: anyone who can reach port 8080 (no authentication) |
| Blockchain | One checksum per version, append-only | Nobody can change a past checksum. The registry's wallet can append versions |

**The trust root is the chain.** Every verification recomputes the record's checksum ourselves (canonical JSON, RFC 8785, then SHA-256) and compares it with the value read directly from the contract. We do not take the registry's or our own database's word for it.

## Threats and what catches them

Steps refer to the verification order in [api-contract.md](api-contract.md): 1 hash, 2 fetch the record, 3 recompute its checksum, 4 read the chain, 5 compare record and chain, 6 compare the file. Outcomes are those the contract specifies; the steps that need the proof module (#11) are checked end to end with `npm run e2e`.

| # | Attack | Example | Caught by | Outcome |
|---|---|---|---|---|
| 1 | **Change the file** | The amount in a contract goes from EUR 5,000 to EUR 15,000 | Step 6: the file's fingerprint differs from the registered one | `mismatch` |
| 2 | **Hand over an older version** | Someone sends version 1 of a policy that has since been updated | Step 6, then the older versions are checked | `mismatch`, naming the version it matches |
| 3 | **Edit the stored record only** | An insider changes `fileHash` in the registry's JSON but not its checksum | Step 3: our recomputed checksum differs from the record's | `proof_failed` |
| 4 | **Edit the stored record and its checksum** (the insider demo) | An insider rewrites the JSON and the checksum index, so the registry looks consistent | Step 5: the on-chain checksum, which nobody can change, no longer matches | `proof_failed` |
| 5 | **Edit our database** | An admin changes the fingerprint stored in PostgreSQL | Nothing to catch: verification reads the record from the registry and the chain, never our copy of the fingerprint | No effect. One exception: our database also says how many versions we registered, which threat 6's check relies on. An attacker who edits that count **and** appends a forged version through the registry would get past that check; the activity log and the on-chain version history still show the extra version |
| 6 | **Append a forged version through the registry API** | Someone calls `PUT /api/v1/TAR/{id}` with the forged fingerprint. The registry anchors it on-chain as a new version, so record and chain agree | The registry's latest version and the contract's `totalVersions()` must both equal the versions SentinelProof registered (`pending` while our own new version is in flight) | `proof_failed`: "A version was added outside SentinelProof" |
| 7 | **Registry or chain unreachable** | Outage, or an attacker blocks the connection to hide a change | Fail closed: any network error ends the check | `registry_unavailable`, never `verified` |
| 8 | **Check before the registration is anchored** | Someone verifies right after registering, before the chain confirms | The asset is still `pending` in our database | `pending` |
| 9 | **Unknown file** | A file nobody registered | Lookup by fingerprint finds nothing | `not_registered` |
| 10 | **Two registrations at once** | Both use the registry's wallet nonce; one fails and could leave a half-made record | Every registry write goes through one queue, and each returned checksum is compared with the hash of the record we sent | Registration marked `failed` with a reason |
| 11 | **Lie in the result** | A compromised SentinelProof server shows "verified" for anything | Not caught by us, by definition. Anyone can re-check without trusting us: SHA-256 of their file, `getChecksum(version − 1)` on the contract, compare. Proof receipts (#40) make that easy | The third party's own check |
| 12 | **Forge a SHA-256 match** | Craft a different file with the same fingerprint | SHA-256 second-preimage resistance | Not feasible |

## Other risks, and how the PoC handles them

| Risk | In the PoC | Production |
|---|---|---|
| **Privacy of the file** | The file never leaves the browser; only its fingerprint and minimal metadata are sent. The file name is left out unless the user opts in | Same |
| **Demo endpoints** (`/api/demo/tamper-record`, `restore-record`) | Return 404 unless `DEMO_MODE=true`. They only touch the registry's local storage, never the chain, and log an activity event. The UI labels them as a simulation | `DEMO_MODE` off. The endpoints should not be deployed |
| **No login** | Anyone who can reach port 3000 can register and verify. Every registration, new version and check is in the activity log | Authentication, with roles: only record owners may add versions |
| **Registry API without authentication** | Port 8080 is published on the host, so anyone on the machine can write (threat 6) | Registry reachable only from the SentinelProof server, with credentials, plus the version check from threat 6 |
| **Local chain** | Anvil is a single node run by us: whoever controls it could rewrite its history | A public testnet or mainnet, where past blocks cannot be rewritten by one party |
| **Keys** | The registry's wallet key in `docker-compose.yml` is Anvil's publicly known development key. No key or secret ever reaches the browser | A real key in a secret store, never in the repository |
| **npm dependency advisories** | `npm audit` reports six high findings: `ws` via `ethers` (memory exhaustion through WebSocket pong handling), and Prisma CLI config dependencies `deepmerge-ts` (recursive stack exhaustion) and `effect` (ReDoS). The app uses ethers' HTTP `JsonRpcProvider`; no WebSocket provider or URL is present. `prisma` is a dev dependency, but the Docker image copies all of `node_modules` and runs `prisma migrate deploy` at startup. Request handlers use `@prisma/client`, not the Prisma CLI/config packages; the schema and migrations are shipped with the app, not supplied by requests | Keep dependencies unchanged for the PoC. Upgrade Prisma to 7 after the PoC and reassess the `ethers`/`ws` fix |
| **Exposed services** | PostgreSQL (5433), Anvil (8545), registry (8080) and explorer (5100) are published on the host for development | Only the app is exposed, behind TLS |
| **Input** | Every request body is validated (zod); fingerprints must be 64 hex characters. React escapes all text (asset names, messages) | Same, plus rate limits |
| **Container** | The app image runs as the unprivileged `node` user | Same, plus a read-only filesystem |

## Open items

- **Threat 6, closed by the proof module (#11).** Found on 5 Dec 2026: a direct `PUT` to the registry with a fake fingerprint was accepted (201) and anchored on-chain as a new version, while our database still listed the old count. With the proof module, the same attack gives `proof_failed` for the genuine and the forged file alike (unit tests in `lib/proof.test.ts`; `npm run e2e` repeats the attack on the real stack on every run). The registry API itself stays unauthenticated in the PoC.
- Proof receipts (#40), so a third party can re-check a result without trusting our server (threat 11).
