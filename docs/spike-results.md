# Day 1 spike results

Run on 5 Dec 2026 against `ghcr.io/compellio/dcap-web:v0.0.9` and a local Anvil chain (chain id 31337), using `scripts/spike.mjs`.
Re-run any time with `docker compose up -d` then `node scripts/spike.mjs`.

| # | Question | Answer |
|---|---|---|
| 1 | Registry version | **v0.0.9** (image label). Includes the v0.0.8 fix for the duplicate `0x` on PUT. |
| 2 | POST body shape | The **raw JSON record** is the body. No wrapper. `Content-Type: application/json`. |
| 3 | POST response | `201` with `{ id, receipt, data, checksum, version, _sdHashes }`. |
| 4 | Checksum format | `0x` + **uppercase** hex (e.g. `0xCD46…7F29`). On-chain it is a `bytes32`, returned **lowercase**. Always compare lowercased. |
| 5 | What the registry hashes | **SHA-256 of the exact JSON text we send** (`TAR.cs:54`, `tar.Data.RootElement.ToString()`). v0.0.9 does **not** re-canonicalise. |
| 6 | Does our JCS + SHA-256 match? | **Yes, if we send the body already canonicalised** with `canonicalize(record)`. Then `sha256(canonicalize(response.data))` equals the registry checksum, after POST and after GET. Sending `JSON.stringify(record)` does **not** match. |
| 7 | Contract address | Last part of the TAR id: `urn:tar:eip155.31337:0x5fbd…0aa3` → `0x5fbd…0aa3`. One contract per TAR. |
| 8 | Contract functions | `getChecksum(uint256) returns (bytes32)`, `totalVersions() returns (uint256)`, also `hasChecksum(bytes32)`, `getVersion(bytes32)`. |
| 9 | Version index on-chain | **0-based.** Registry version 1 = `getChecksum(0)`, version 2 = `getChecksum(1)`. `getChecksum(totalVersions)` reverts. |
| 10 | PUT | `PUT /api/v1/TAR/{id}` with the new raw JSON → `201`, `version: 2`, single `0x` prefix. |
| 11 | Old versions | `GET /api/v1/TAR/version/{id}:1` still returns version 1 with its original data. |
| 12 | Two POSTs at once | **One fails** with HTTP 500 (`replacement transaction underpriced`: both used the same wallet nonce). Confirms the guide: registrations must be serialised. |

## Rules that follow for our code

1. **Always send `canonicalize(record)` as the request body**, never `JSON.stringify(record)`.
2. **Independent check:** `"0x" + sha256(canonicalize(rec.data)) === rec.checksum.toLowerCase() === (await contract.getChecksum(rec.version - 1)).toLowerCase()`.
3. **One registration at a time** (POST and PUT both send a transaction from the same wallet).
4. The private key in `docker-compose.yml` is Anvil's publicly known development key. Local chain only; it never goes in the frontend.

## Example (real output)

```json
{
  "id": "urn:tar:eip155.31337:0x5fbdb2315678afecb367f032d93f642f64180aa3",
  "receipt": "a7ddd164-59e0-4251-a3c6-fc0aa51d91a3",
  "data": {
    "type": "DocumentIntegrity",
    "assetId": "spike-1796472299500",
    "category": "Legal document",
    "algorithm": "SHA-256",
    "fileHash": "97eb4a91b6b3ab63311e1148e7b9e9609c6e9ff9f226660cfd6be91106adb929",
    "registeredAt": "2026-12-05T12:04:59.500Z",
    "status": "active"
  },
  "checksum": "0xCD4657E4C77CACF700D105F5AA5C74AA720A22954D1D4C75CAE87EBCD9437F29",
  "version": 1,
  "_sdHashes": null
}
```
