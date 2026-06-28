# raven-receipt-verify

Independent, **zero-dependency** verifier for [Raven](https://ravenattest.com) **Receipt v1** — confirm a production-signed Solana token evidence receipt yourself, locally, against Raven's published public key. No API key needed to *verify*. No trust in Raven's server required.

A Raven receipt reports **observed on-chain facts within a stated scope at a stated slot** — findings, the checks performed, the checks *not* performed (coverage gaps), the observed slot, and an ed25519 signature. It is **not** a safe/unsafe judgment and gives no trading advice. This library reproduces the exact verification recipe so you can check any receipt independently.

## Requirements

- **Node.js ≥ 22.6** (runs the TypeScript directly via native type-stripping — no build step).
- Older Node? `npm i -D typescript && npx tsc` then run the compiled JS. Zero runtime dependencies either way.

## 5-minute integration

```ts
import { verifyRavenReceipt, fetchPublishedKeys } from "raven-receipt-verify";

// `receipt` is the JSON object Raven returned from POST /receipt/v1.
// Confirm it was signed by Raven's *currently published* key:
const trustedKeys = await fetchPublishedKeys(); // GET /pubkey
const result = verifyRavenReceipt(receipt, { trustedKeys });

if (result.valid && result.keyTrusted) {
  // Genuine, unmodified Raven receipt. Apply your OWN policy to the evidence:
  for (const f of receipt.findings) console.log(f.code, f.subject);
  console.log("not evaluated:", receipt.coverageGaps);
} else {
  console.warn("receipt did not verify:", result.reasons);
}
```

Offline (you already have Raven's key, or don't want a network call):

```ts
const result = verifyRavenReceipt(receipt); // signature + integrity only
// result.valid === signature + hash + disclaimer + forbidden-word checks all hold
```

### The result

```ts
interface VerifyResult {
  valid: boolean;       // signature + payload hash + receiptId + disclaimer + forbidden-word all hold
  stale: boolean;       // older than the receipt's own maxAgeSeconds (freshness, NOT tampering)
  reasons: string[];    // every failed/relevant check, e.g. ["payload_hash_mismatch", "signature_invalid"]
  keyTrusted?: boolean; // present only when you pass trustedKeys: was it signed by Raven's published key?
}
```

`valid` is gated only by integrity (steps 1–5). **Key trust** and **staleness** are reported separately and never silently flip `valid` — a self-consistent signature from an unknown key is still a valid signature; trust is a distinct signal you decide how to weight.

## CLI

```bash
# verify a receipt file (offline)
node --experimental-strip-types bin/cli.ts ./receipt.json

# also confirm it's signed by Raven's currently-published key
node --experimental-strip-types bin/cli.ts ./receipt.json --online
```

Exit code is `0` when the signature is valid, `1` when not — easy to gate CI or a script on.

## Run the demo

Verifies a **real production-signed** receipt (BONK) end-to-end and confirms it was signed by Raven's key:

```bash
npm run demo          # offline, against the bundled published key
npm run demo -- --online   # fetches the live /pubkey instead
```

## Run the tests

Every committed fixture is a test case — valid receipts, the production BONK capture, a stale receipt, plus tampered/wrong-key/forbidden-word negatives:

```bash
npm test
```

## What it checks (the recipe)

1. **Shape** — exactly the 18 receipt fields, correct types.
2. **Disclaimer** — byte-for-byte exact.
3. **Forbidden words** — no `safe/unsafe/legit/scam-free/approved/guaranteed` anywhere in the signed fields (Raven reports evidence, never those judgments).
4. **Payload hash** — `sha256` over the canonical JSON of the 14 body fields matches `payloadHash`.
5. **Receipt id** — `raven-receipt-v1:<payloadHash>`.
6. **Signature** — ed25519 over `canonicalJson({ domain: "raven-receipt", version: "v1", payloadHash })`, verified against `signerPublicKey`.
7. *(optional)* **Key trust** — is `signerPublicKey` in Raven's published `/pubkey` set?
8. *(optional)* **Freshness** — is the receipt older than its own `maxAgeSeconds`?

## Fetching a fresh receipt (optional, needs a dev key)

Verifying needs no key. *Fetching* a new receipt calls `POST /receipt/v1`, which is API-key gated — request a key at [ravenattest.com](https://ravenattest.com) and use a **dev/test** key here, never a production signer key:

```ts
import { fetchReceipt, verifyAgainstPublishedKey } from "raven-receipt-verify";

const receipt = await fetchReceipt({
  mintAddress: "<mint>",
  tokenProgramAddress: "<owning program: SPL Token or Token-2022>",
  apiKey: process.env.RAVEN_API_KEY!, // dev/test key only
});
const result = await verifyAgainstPublishedKey(receipt);
```

(The `tokenProgramAddress` is the mint account's owning program; resolve it from the mint account's `owner` field via `getAccountInfo`.)

## License

MIT. Built as an open reference so anyone can verify a Raven receipt without trusting Raven. Learn more at [ravenattest.com](https://ravenattest.com).
