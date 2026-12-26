import { index, match } from "./search.js";
export function getSubject(id) {
  return subjects.find((s) => s.id === id);
}
let entries;
export function search(query) {
  entries ??= subjects.map((s) => ({
    ...index([
      s.id,
      s.category,
      ...[s.name, s.description, s.aliases, s.features, s.uses].flatMap(
        (field) => Object.values(field).flat(),
      ),
    ]),
    subject: s,
  }));
  return match(entries, query).map((e) => e.subject);
}
