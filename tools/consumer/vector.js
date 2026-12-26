import { toSVG } from "@takazudo/zudo-vectors/svg";
export function draw(leaf) {
  const doc = new DOMParser().parseFromString(toSVG(leaf), "image/svg+xml");
  if (doc.querySelector("parsererror")) throw Error("Malformed SVG");
  return document.importNode(doc.documentElement, true);
}
