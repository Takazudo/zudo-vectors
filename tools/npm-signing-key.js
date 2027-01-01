import assert from "node:assert/strict";

function utcMillis(value) {
  assert(
    typeof value === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value),
  );
  const time = Date.parse(value);
  assert(Number.isFinite(time) && new Date(time).toISOString() === value);
  return time;
}

// TUF can list the same key under both roles, with role-specific dates.
// Only the signature role can authorize verification of the package bytes.
export function signingKey(keys, keyid) {
  assert(typeof keyid === "string" && keyid.length > 0);
  const matches = keys.filter((key) => key.keyId === keyid);
  const signing = matches.filter((key) => key.keyUsage === "npm:signatures");
  assert.equal(signing.length, 1, "expected one npm:signatures key");
  const { publicKey } = signing[0];
  const { rawBytes, keyDetails, validFor } = publicKey;
  assert.equal(keyDetails, "PKIX_ECDSA_P256_SHA_256");
  assert(typeof rawBytes === "string" && rawBytes.length > 0);
  const others = matches.filter((key) => key !== signing[0]);
  assert(others.length <= 1, "duplicate TUF role");
  for (const key of others) {
    assert.equal(key.keyUsage, "npm:attestations");
    assert.equal(key.publicKey.rawBytes, rawBytes, "conflicting TUF key bytes");
    assert.equal(
      key.publicKey.keyDetails,
      keyDetails,
      "conflicting TUF key type",
    );
  }
  const now = Date.now();
  assert(utcMillis(validFor.start) <= now);
  if (validFor.end !== undefined) assert(now < utcMillis(validFor.end));
  return rawBytes;
}
