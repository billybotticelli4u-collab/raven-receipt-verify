#!/usr/bin/env node
// raven-verify — verify a Raven Receipt v1 from the command line.
//
//   node --experimental-strip-types bin/cli.ts <receipt.json> [--online]
//
// <receipt.json> may be a raw receipt or a fixture wrapper ({ "input": {...} }).
// --online additionally fetches Raven's /pubkey and reports whether the receipt
// was signed by the currently-published key (key trust).
import { readFileSync } from "node:fs";
import { verifyRavenReceipt, fetchPublishedKeys } from "../src/ravenReceipt.ts";

const args = process.argv.slice(2);
const online = args.includes("--online");
const path = args.find((a) => !a.startsWith("--"));

if (!path) {
  console.error("usage: raven-verify <receipt.json> [--online]");
  process.exit(2);
}

const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
// Accept a raw receipt or a fixture wrapper { input: {...} }.
const receipt =
  raw && typeof raw === "object" && raw.input && typeof raw.input === "object" &&
  (raw.input as Record<string, unknown>).payloadHash
    ? (raw.input as Record<string, unknown>)
    : raw;

let trustedKeys: Set<string> | undefined;
if (online) {
  try {
    trustedKeys = await fetchPublishedKeys();
  } catch (e) {
    console.error(`(warning: could not reach /pubkey to check key trust: ${(e as Error).message}; verifying signature offline)`);
  }
}
const result = verifyRavenReceipt(receipt, { trustedKeys });

const r = receipt as Record<string, unknown>;
console.log("");
console.log(`mint        : ${r.mintAddress ?? "(unknown)"}`);
console.log(`receiptId   : ${r.receiptId ?? "(unknown)"}`);
console.log(`slot        : ${r.slot ?? "(unknown)"}`);
console.log(`findings    : ${(Array.isArray(r.findings) ? r.findings.map((f) => (f as { code: string }).code) : []).join(", ") || "none"}`);
console.log(`coverageGaps: ${(Array.isArray(r.coverageGaps) ? r.coverageGaps : []).join(", ") || "none"}`);
console.log("");
console.log(`signature   : ${result.valid ? "VALID" : "INVALID"}`);
console.log(`stale       : ${result.stale}`);
if (result.keyTrusted !== undefined) {
  console.log(`signed by Raven's published key: ${result.keyTrusted}`);
}
if (result.reasons.length) console.log(`reasons     : ${result.reasons.join(", ")}`);
console.log("");

process.exit(result.valid ? 0 : 1);
