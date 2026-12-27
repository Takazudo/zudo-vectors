import { jsx } from "@takazudo/zfb/zudo-react/jsx-runtime";
import { h } from "preact";
import { example, nativeExample } from "./example.js";
export const identity = { component: "Vector", build: "vectors" };
export function Vector() {
  return nativeExample((tag, props, ...children) =>
    jsx(tag, { ...props, children }),
  );
}
Vector.displayName = identity.component;
export const zudo = () => jsx(Vector, {});
export const preact = () => example(h);
