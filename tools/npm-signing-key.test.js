import assert from "node:assert/strict";
import { mock } from "node:test";
import { signingKey } from "./npm-signing-key.js";

const keyId = "fixture";
const publicKey = {
  rawBytes: "AQID",
  keyDetails: "PKIX_ECDSA_P256_SHA_256",
  validFor: { start: "2025-01-13T00:00:00.000Z" },
};
const signing = { keyId, publicKey, keyUsage: "npm:signatures" };
const attestation = { ...signing, keyUsage: "npm:attestations" };
const select = (...keys) => signingKey(keys, keyId);
assert.equal(select(signing), publicKey.rawBytes);
assert.equal(select(signing, attestation), publicKey.rawBytes);
assert.equal(
  select(attestation, signing, { ...signing, keyId: "other" }),
  publicKey.rawBytes,
);

const conflict = { ...publicKey, rawBytes: "BAUG" };
for (const rows of [
  [],
  [attestation],
  [{ ...signing, keyId: "other" }, attestation],
  [signing, { ...signing }],
  [signing, { ...signing, publicKey: conflict }],
  [signing, attestation, { ...attestation }],
  [signing, { ...attestation, publicKey: conflict }],
  [
    signing,
    { ...attestation, publicKey: { ...publicKey, keyDetails: "other" } },
  ],
  [signing, { keyId, publicKey }],
  [signing, { ...attestation, keyUsage: "unknown" }],
  [{ ...signing, publicKey: { ...publicKey, keyDetails: "other" } }],
]) {
  assert.throws(() => select(...rows), assert.AssertionError);
}

// An active attestation key must never rescue an invalid signing window.
for (const validFor of [
  { start: "9999-01-01" },
  { start: "invalid" },
  { start: ["2025-01-13"] },
  { ...publicKey.validFor, end: ["9999-01-01"] },
  { ...publicKey.validFor, end: "2025-01-14" },
  { ...publicKey.validFor, end: "" },
]) {
  const invalid = { ...publicKey, validFor };
  assert.throws(
    () => select(attestation, { ...signing, publicKey: invalid }),
    assert.AssertionError,
  );
}

const at = "2026-06-01T00:00:00.000Z";
const clock = mock.method(Date, "now", () => Date.parse(at));
try {
  const window = (start, end) =>
    select(attestation, {
      ...signing,
      publicKey: { ...publicKey, validFor: { start, end } },
    });
  const before = "2024-02-29T00:00:00.000Z";
  const after = "2028-02-29T00:00:00.000Z";
  assert.equal(window(at, after), publicKey.rawBytes);
  assert.equal(window(before, "2026-06-01T00:00:00.001Z"), publicKey.rawBytes);
  assert.throws(() => window(before, at), assert.AssertionError);
  assert.throws(() => window(after, undefined), assert.AssertionError);
  for (const year of ["2025", "2027"]) {
    for (const invalid of [
      "2026-02-30T00:00:00.000Z",
      "0",
      year + "-02-29T00:00:00.000Z",
      year + "-01-01",
      year + "-01-01T24:00:00.000Z",
      year + "-01-01T00:00:00Z",
      year + "-01-01T00:00:00.000+00:00",
      year + "-01-01T00:00:00.000Z\n",
      [year + "-01-01T00:00:00.000Z"],
      null,
      0,
    ]) {
      assert.throws(() => window(invalid, after), assert.AssertionError);
      assert.throws(() => window(before, invalid), assert.AssertionError);
    }
  }
} finally {
  clock.mock.restore();
}
