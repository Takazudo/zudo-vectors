// Derive the work list from the same trusted registration as staging.
import { pathToFileURL } from "node:url";
import subjects from "../../contract/subjects.json" with { type: "json" };
import { expected, plan } from "./validate.js";
import { requireValue as check } from "./geometry.js";

export function assignments() {
  const rows = plan(subjects);
  const remaining = expected(rows);
  check(remaining.size === 5000, "Incomplete catalog");
  const groups = {};
  for (let i = 1; i <= 100; i++) {
    const scope = "V" + String(i).padStart(3, "0");
    const cells = expected(rows, scope);
    check(cells.size === 50, scope);
    groups[scope] = Array.from(cells.keys(), (path) => {
      check(remaining.delete(path), "Unexpected or repeated path " + path);
      return "contract/staged/" + path;
    });
  }
  check(!remaining.size, "Unassigned cells");
  return groups;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const groups = assignments();
  const [scope, ...extra] = process.argv.slice(2);
  check(
    !extra.length && (scope === undefined || Object.hasOwn(groups, scope)),
    "Expected no arguments or V001 through V100",
  );
  console.log(JSON.stringify(scope ? groups[scope] : groups, null, 2));
}
