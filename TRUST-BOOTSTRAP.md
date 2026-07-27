# Trust Bootstrap: How Verifiers Learn Raven's Signing Keys

**Status: design note (docs-only). No behavior in this repository changes with this document.** It records the current trust model, its threat model, and the remediation path. Anything marked PROPOSED is not implemented.

## 1. Current model (as of 2026-07)

A receipt is considered *authentic* when its ed25519 signature verifies against `signerPublicKey`. But *trusting* that key is a separate decision:

1. **Pinning (strongest, opt-in):** `RAVEN_TRUSTED_KEYS` (comma-separated base64 SPKI DER). The verifier trusts exactly this set. Default: **empty**.
2. **TOFU fallback (the default path):** fetch `GET {verifier}/pubkey` and trust whatever keys the server publishes (cached 10 minutes).

The fallback is **self-attesting**: the receipt and the public key arrive from the *same* server. If that server (or its hosting account, or its TLS termination) is compromised, an attacker can serve forged receipts together with a forged key set, and local verification reports `keyTrusted: true` on attacker-controlled evidence.

Observed production state (read-only probes, 2026-07-27):

- `GET /pubkey` returns a single key (`rvk_c2997e90215279c2`), unsigned response, no rotation history.
- Registry metadata still declares the v2 domain (`raven-official-attestation`, `version: v2`) while receipts are v1-domain.
- No revocation mechanism; after any future rotation, historical receipts have no way to resolve the key that was valid at issuance time.

## 2. Threat model

| Attacker capability | Consequence today | Desired property |
|---|---|---|
| Controls hosted verifier host | Forges receipts + keys; passes `keyTrusted:true` for unpinned verifiers | Detectable, never silent |
| MITM on TLS to `/pubkey` | Same as above | Prevented by pinning / signed registry |
| Legitimate key rotation | All historical receipts flip to `keyTrusted:false` | Historical keys resolvable with validity windows |
| Key compromise, known to Raven | No way to signal revocation to verifiers | Signed revocation, short cache TTL |

## 3. Remediation path

1. **Pin by default (operator behavior, no code change):** production integrations SHOULD set `RAVEN_TRUSTED_KEYS` from an out-of-band source (signed release notes, DNS TXT at the Raven domain, multiple independent mirrors). When unpinned, verifiers SHOULD present `keyTrusted` as "server-attested", not "independently trusted".
2. **Signed key-manifest chain (PROPOSED — design exists):** manifests list keys with validity windows, each manifest signed and hash-chained to a genesis pin; consumers pin the genesis hash once and refresh only along the signed chain. A reference implementation already exists at `-launchguard/packages/verify-js/src/keyManifest.ts` (status: PROPOSED, no production manifest published yet).
3. **Transparency log (PROPOSED):** append-only RFC 6962-style log of receipts and key events, so a compromised producer cannot rewrite or fork history silently. A prototype package exists at `-launchguard/packages/transparency-log` (status: proposal, not deployed).
4. **Registry hardening:** serve `/pubkey` with cache headers + ETag, publish historical keys with validity windows, and align registry domain metadata with the receipt domain (`raven-receipt` / `v1`).
5. **Rotation & revocation runbook:** documented procedure for planned rotation (overlapping validity windows), emergency revocation (signed revocation entry, reduced cache TTL), and consumer notification.

## 4. What verifiers should do TODAY

- Prefer `RAVEN_TRUSTED_KEYS` in any environment where evidence quality matters.
- Treat `keyTrusted:false` as disqualifying for high-stakes use; treat `keyTrusted:true` via the TOFU path as "consistent with the server's own claims", not independent verification.
- Keep verification fail-closed: an unreachable `/pubkey` yields an empty trusted set, never a permissive one.
