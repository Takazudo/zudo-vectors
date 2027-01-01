import assert from "node:assert/strict";
import dates from "./dates.json" with { type: "json" };

// [subject ID, createdDate, updatedDate]. The first cohort was admitted in
// #81 on 2026-12-27 in Asia/Tokyo, also the day of #32. Registration alone
// is not adoption. List any documented historical gaps per ID and field here.
const historicalGaps = new Set();

function calendarDay(value) {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const instant = Date.parse(value);
  return (
    Number.isFinite(instant) &&
    new Date(instant).toISOString().slice(0, 10) === value
  );
}

// Join only after validating the original, digest-bound subjects and cells.
export function datedSubjects(
  subjects,
  records = dates,
  gaps = historicalGaps,
) {
  const remaining = new Map();
  for (const row of records) {
    assert(Array.isArray(row) && row.length === 3, "Invalid date record");
    const [id, createdDate, updatedDate] = row;
    assert(!remaining.has(id), "Duplicate dates for " + id);
    const fields = { createdDate, updatedDate };
    for (const [key, value] of Object.entries(fields))
      assert(
        value === null ? gaps.has(id + "/" + key) : calendarDay(value),
        "Invalid " + key + " for " + id,
      );
    if (createdDate && updatedDate)
      assert(createdDate <= updatedDate, "Reversed dates for " + id);
    remaining.set(id, fields);
  }
  const result = subjects.map((subject) => {
    const fields = remaining.get(subject.id);
    assert(remaining.delete(subject.id), "Missing dates for " + subject.id);
    return { ...subject, ...fields };
  });
  assert.equal(remaining.size, 0, "Unexpected subject dates");
  return result;
}
