// Fixture-driven tests: every committed Raven receipt-v1 fixture is a test case.
// `input` is the receipt; `expected` is the verification result we must reproduce.
// Covers positive (valid, production BONK, stale), and negative (tampered finding,
// tampered disclaimer, wrong key, forbidden word) paths.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { verifyRavenReceipt, canonicalJsonStringify } from "../src/ravenReceipt.ts";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "..", "fixtures");

interface Fixture {
  name: string;
  input: unknown;
  now?: string;
  trustedKeys?: string[];
  expected: { valid: boolean; stale: boolean; keyTrusted?: boolean; reasons?: string[]; reasonsInclude?: string[] };
}

const files = readdirSync(fixturesDir).filter((f) => f.endsWith(".json") && f !== "canonical-ordering.json");
assert.ok(files.length >= 6, "expected several fixtures");

for (const file of files) {
  const fx = JSON.parse(readFileSync(join(fixturesDir, file), "utf8")) as Fixture;
  test(`fixture: ${fx.name}`, () => {
    const result = verifyRavenReceipt(fx.input, {
      now: fx.now,
      trustedKeys: fx.trustedKeys ? new Set(fx.trustedKeys) : undefined,
    });
    assert.equal(result.valid, fx.expected.valid, "valid");
    assert.equal(result.stale, fx.expected.stale, "stale");
    if (fx.expected.keyTrusted !== undefined) {
      assert.equal(result.keyTrusted, fx.expected.keyTrusted, "keyTrusted");
    }
    if (fx.expected.reasons) {
      assert.deepEqual([...result.reasons].sort(), [...fx.expected.reasons].sort());
    }
    if (fx.expected.reasonsInclude) {
      for (const r of fx.expected.reasonsInclude) {
        assert.ok(result.reasons.includes(r), `expected reason "${r}" — got [${result.reasons.join(", ")}]`);
      }
    }
  });
}

// A tampered signature must never verify, even if everything else is consistent.
test("flipping a signature byte invalidates the receipt", () => {
  const fx = JSON.parse(
    readFileSync(join(fixturesDir, "production-receipt-v1-bonk-verified.json"), "utf8"),
  ) as Fixture;
  const receipt = { ...(fx.input as Record<string, unknown>) };
  const sig = Buffer.from(receipt.signature as string, "base64");
  sig[0] ^= 0x01;
  receipt.signature = sig.toString("base64");
  const result = verifyRavenReceipt(receipt, { now: fx.now });
  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("signature_invalid"));
});

// canonical-ordering is a two-receipt vector (inputA/inputB): byte-different key
// orderings must canonicalize identically and both receipts must verify.
test("vector canonical-ordering: byte-different inputs share one payloadHash and both verify", () => {
  const v = JSON.parse(readFileSync(join(fixturesDir, "canonical-ordering.json"), "utf8"));
  const a = v.inputA as Record<string, unknown>;
  const b = v.inputB as Record<string, unknown>;
  assert.notEqual(JSON.stringify(a), JSON.stringify(b));
  assert.equal(canonicalJsonStringify(a), canonicalJsonStringify(b));
  assert.equal(a.payloadHash, b.payloadHash);
  assert.equal(verifyRavenReceipt(a, { now: v.now }).valid, true);
  assert.equal(verifyRavenReceipt(b, { now: v.now }).valid, true);
});

// Regression: hostile deep nesting must produce an outcome, never an exception.
test("hostile deep nesting is contained (canonicalization_failed, no throw)", () => {
  let evidence: Record<string, unknown> = { leaf: true };
  for (let i = 0; i < 200_000; i++) evidence = { deeper: evidence };
  const v = JSON.parse(readFileSync(join(fixturesDir, "valid-minimal.json"), "utf8"));
  const input = {
    ...(v.input as Record<string, unknown>),
    findings: [{ code: "x", source: "hostile", evidence }],
  };
  const r = verifyRavenReceipt(input, { now: v.now });
  assert.equal(r.valid, false);
  assert.ok(
    r.reasons.includes("canonicalization_failed") || r.reasons.includes("payload_hash_mismatch"),
    `expected containment reason, got [${r.reasons.join(", ")}]`,
  );
});

// Regression: an unparseable timestamp must fail closed (stale + reason), never
// silently fresh. Covered by the unparseable-timestamp fixture above; assert the
// reason explicitly here so the semantics can't silently drift.
test("unparseable timestamp fails closed with a dedicated reason", () => {
  const v = JSON.parse(readFileSync(join(fixturesDir, "unparseable-timestamp.json"), "utf8"));
  const r = verifyRavenReceipt(v.input, { now: v.now });
  assert.equal(r.stale, true);
  assert.ok(r.reasons.includes("timestamp_unparseable"));
});
