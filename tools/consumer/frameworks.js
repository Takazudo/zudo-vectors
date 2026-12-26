import { jsx } from "@takazudo/zfb/zudo-react/jsx-runtime";
import { h } from "preact";
import rocket from "@takazudo/zudo-vectors/styles/rounded/vectors/rocket";
import { icon } from "./render.js";
export const identity = { component: "Icon", build: "vectors" };
export function Icon() {
  return icon(
    (tag, props, children) => jsx(tag, { ...props, children }),
    rocket,
  );
}
Icon.displayName = identity.component;
export const zudo = () => jsx(Icon, {});
export const preact = () =>
  icon((tag, props, children) => h(tag, props, ...children), rocket);
