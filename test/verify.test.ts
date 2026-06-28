// Fixture-driven tests: every committed Raven receipt-v1 fixture is a test case.
// `input` is the receipt; `expected` is the verification result we must reproduce.
// Covers positive (valid, production BONK, stale), and negative (tampered finding,
// tampered disclaimer, wrong key, forbidden word) paths.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { verifyRavenReceipt } from "../src/ravenReceipt.ts";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "..", "fixtures");

interface Fixture {
  name: string;
  input: unknown;
  now?: string;
  trustedKeys?: string[];
  expected: { valid: boolean; stale: boolean; keyTrusted?: boolean; reasons?: string[]; reasonsInclude?: string[] };
}

const files = readdirSync(fixturesDir).filter((f) => f.endsWith(".json"));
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
