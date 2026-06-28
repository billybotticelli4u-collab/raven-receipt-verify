// Demo: verify a REAL production-signed Raven receipt (BONK) end-to-end — no API
// key needed to verify. Offline by default: it checks the ed25519 signature AND
// confirms the receipt was signed by Raven's published key (bundled with this
// fixture). Pass --online to fetch the CURRENTLY-published key from /pubkey.
//
//   node --experimental-strip-types examples/verify-live-bonk.ts [--online]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { verifyRavenReceipt, fetchPublishedKeys } from "../src/ravenReceipt.ts";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(join(here, "..", "fixtures", "production-receipt-v1-bonk-verified.json"), "utf8"),
) as { input: Record<string, unknown>; trustedKeys?: string[] };
const receipt = fixture.input;

// Raven's published signing key (bundled with this captured fixture).
let trustedKeys = new Set<string>(fixture.trustedKeys ?? []);
let keySource = "bundled published key";
if (process.argv.includes("--online")) {
  try {
    trustedKeys = await fetchPublishedKeys();
    keySource = "live /pubkey";
  } catch (e) {
    console.error(`(could not reach /pubkey: ${(e as Error).message}; using bundled key)\n`);
  }
}

console.log(`Verifying a production Raven receipt for ${receipt.mintAddress}`);
console.log(`Key checked against: ${keySource}\n`);

// `now` is pinned to issuance time so an old captured receipt isn't flagged
// "stale" — staleness is freshness, not tampering.
const result = verifyRavenReceipt(receipt, { now: receipt.timestamp as string, trustedKeys });

console.log("signature valid :", result.valid);
console.log("signed by Raven :", result.keyTrusted);
console.log("stale           :", result.stale);
console.log("reasons         :", result.reasons.length ? result.reasons.join(", ") : "(none)");
console.log(
  result.valid && result.keyTrusted
    ? "\n✅ Genuine, unmodified Raven receipt — verified locally, no trust in Raven's server required."
    : "\n❌ Verification did not pass — see reasons above.",
);
process.exit(result.valid && result.keyTrusted ? 0 : 1);
