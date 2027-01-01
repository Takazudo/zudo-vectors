// Always start with catalog order, even after switching families in place.
// Array sorting is stable. Compare ISO days directly to avoid local time shifts.
export function orderSubjects(subjects, mode) {
  const field =
    mode === "created-asc" || mode === "created-desc"
      ? "createdDate"
      : mode === "updated-asc" || mode === "updated-desc"
        ? "updatedDate"
        : null;
  if (!field) return subjects;
  const direction = mode.endsWith("-desc") ? -1 : 1;
  return subjects.toSorted((left, right) => {
    const a = left[field],
      b = right[field];
    if (a === b) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a < b ? -direction : direction;
  });
}
