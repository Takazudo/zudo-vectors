import assert from "node:assert/strict";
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
