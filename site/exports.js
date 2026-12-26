import { labelEditor } from "./label-editor.js";
import { icon, dom } from "../tools/consumer/render.js";
import { markup } from "./markup.js";
import ui from "./ui.json";
const { copy, download, link } = ui;
import design from "./design.json";
const root = document.documentElement;
const ja = () => root.lang === "ja";
const t = (en, jp) => (ja() ? jp : en);
const mono = () => root.classList.contains("mono");
const formats = ["SVG", "JSX", "TSX", "Import"];

// Keep previews live across palette changes. Only exported accents are frozen.
function art(resource, family, size) {
  const svg = icon(dom, resource.drawings[family]);
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("focusable", "false");
  return svg;
}

function snippet(resource, family, id, format, edited) {
  if (format === "Import")
    return `import vector from "@takazudo/zudo-vectors/styles/${family}/vectors/${id}";`;
  if (format === "ID") return id;
  if (format === "Link") return gallery(family, id);
  let source =
    edited?.svg ??
    markup(
      resource.drawings[family],
      mono() ? "mono" : root.dataset.theme || "light",
    );
  if (format === "SVG") return source;
  source =
    edited?.jsx() ??
    source.replace(
      /\b(stroke|fill|font|text|dominant)-([a-z])(?=[a-z]*=)/g,
      (_, prefix, c) => prefix + c.toUpperCase(),
    );
  if (format === "JSX") return source;
  const name =
    "Vector" +
    (id + "-" + family)
      .split(/[^a-z0-9]+/i)
      .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
      .join("");
  const body = source.replace(">", " {...props}>").replaceAll("\n", "\n    ");
  return `import type { SVGProps } from "react";

export function ${name}(props: SVGProps<SVGSVGElement>) {
  return (
    ${body}
  );
}`;
}

function gallery(family, id) {
  const base = new URL(document.body.dataset.base, location.href);
  const url = new URL((ja() ? "ja/" : "") + "browse/" + family + "/", base);
  url.searchParams.set("vector", id);
  if (document.body.dataset.family) {
    const current = new URL(location.href);
    for (const key of ["q", "category"])
      if (current.searchParams.get(key))
        url.searchParams.set(key, current.searchParams.get(key));
  }
  if (mono()) url.searchParams.set("mono", "1");
  url.hash = "vector-" + id;
  return url.href;
}

function element(tag, cls = "", label = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = label;
  return node;
}
function button(cls, label, action, glyph) {
  const node = element("button", cls, label);
  node.type = "button";
  if (glyph) node.prepend(icon(dom, glyph));
  node.onclick = action;
  return node;
}

// Detached inspectors are not retained when the selected subject changes.
const refresh = new WeakMap();
const palette = () => (root.dataset.theme || "light") + ":" + mono();
let previousPalette = palette();
new MutationObserver(() => {
  const current = palette();
  if (current === previousPalette) return;
  previousPalette = current;
  for (const box of document.querySelectorAll(".exports")) refresh.get(box)?.();
}).observe(root, {
  attributes: true,
  attributeFilter: ["data-theme", "class"],
});

function controls(resource, family, id, compact = false) {
  const box = element("div", "exports");
  const status = element("div", "export-status");
  status.setAttribute("role", "status");
  const fallback = element("textarea", "manual-copy");
  fallback.readOnly = true;
  fallback.hidden = true;
  const manual = t(
    "Copy the selected text manually.",
    "選択したテキストを手動でコピーしてください。",
  );
  fallback.setAttribute("aria-label", manual);
  const parameters = {};
  let edited,
    renderEditor,
    renderCode = () => {};
  const text = (format) =>
    edited === null ? "" : snippet(resource, family, id, format, edited);
  let generation = 0;
  function display(value) {
    edited = value;
    for (const button of box.querySelectorAll("[data-act]"))
      button.disabled = edited === null;
    renderCode();
    updateFallback();
  }
  function redraw() {
    const token = ++generation;
    const result = renderEditor?.();
    if (!result?.then) return display(result);
    display(null);
    result.then((value) => {
      if (token === generation) display(value);
    });
  }
  function refreshPalette() {
    // A pending edit will use the latest palette. Failed edits need new input.
    if (edited === null) return;
    if (edited?.repaint) display(edited.repaint());
    else redraw();
  }
  function attach() {
    renderEditor?.cancel?.();
    box.querySelector(".label-editor")?.remove();
    const leaf = resource.drawings[family].editable;
    renderEditor =
      leaf && window.r04.pkg
        ? labelEditor(box, leaf, parameters, t, () => {
            revision++;
            status.textContent = "";
            redraw();
          })
        : undefined;
    redraw();
  }
  let timer;
  let manualFormat,
    revision = 0;
  function updateFallback() {
    if (!fallback.hidden) fallback.value = text(manualFormat);
  }
  async function write(format) {
    const current = ++revision;
    const value = text(format);
    clearTimeout(timer);
    fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(value);
      if (current !== revision) return;
      status.textContent = phrase(format, "Copied", "コピーしました");
      timer = setTimeout(() => (status.textContent = ""), 2200);
    } catch {
      if (current !== revision) return;
      status.textContent = manual;
      manualFormat = format;
      fallback.value = value;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
    }
  }
  const phrase = (format, en, ja) =>
    format === "Link"
      ? t(en + " link", "リンクを" + ja)
      : t(en + " " + format, format + " を" + ja);
  const copyLabel = (format) => phrase(format, "Copy", "コピー");
  function action(format, cls = "btn") {
    const node = button(
      cls,
      copyLabel(format),
      () => write(format),
      format === "Link" ? link : copy,
    );
    node.dataset.act = "copy:" + format;
    return node;
  }
  const save = button(
    "plain",
    "SVG",
    () => {
      const anchor = element("a");
      anchor.href = URL.createObjectURL(
        new Blob([text("SVG")], { type: "image/svg+xml" }),
      );
      anchor.download = id + "-" + family + ".svg";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 3000);
    },
    download,
  );
  save.title = t("Download SVG", "SVG を保存");
  save.setAttribute("aria-label", save.title);
  save.dataset.act = "save";
  const major = element("div", compact ? "flex" : "action");
  major.append(action("SVG", "btn primary"), action("JSX"));
  const minor = element("div", "minor");
  if (compact) {
    const bottom = element("div", "bottom");
    const sizes = element("div", "sizes");
    for (const size of design.sizes) {
      const sample = element("span");
      sample.append(art(resource, family, size), String(size));
      sizes.append(sample);
    }
    const open = element("a", "btn", t("Open in Gallery", "一覧で開く"));
    open.href = gallery(family, id);
    major.append(open);
    refresh.set(box, () => {
      open.href = gallery(family, id);
      refreshPalette();
    });
    minor.append(
      element("b", "plain", design.families[family]),
      action("TSX", "plain"),
      action("Import", "plain"),
      action("ID", "plain"),
      save,
    );
    bottom.append(sizes, major);
    box.append(bottom, minor);
  } else {
    major.append(action("TSX"), action("Import"));
    minor.append(action("ID", "plain"), action("Link", "plain"), save);
    box.append(major, minor);
    const details = element("details");
    const select = element("div", "seg");
    const code = element("pre");
    code.tabIndex = 0;
    let formatChoice = "SVG";
    const copyCode = action(formatChoice);
    renderCode = () => {
      if (details.open) code.textContent = text(formatChoice);
    };
    new MutationObserver(renderCode).observe(details, {
      attributes: true,
      attributeFilter: ["open"],
    });
    function choose(format) {
      for (const option of select.children)
        option.setAttribute(
          "aria-pressed",
          String(option.textContent === format),
        );
      formatChoice = format;
      renderCode();
      copyCode.lastChild.textContent = copyLabel(format);
      copyCode.dataset.act = "copy:" + format;
      copyCode.onclick = () => write(format);
    }

    details.append(
      element("summary", "", t("View code", "コードを見る")),
      select,
      code,
      copyCode,
    );
    for (const format of formats)
      select.append(button("", format, () => choose(format)));
    choose("SVG");
    // A retained detail keeps its open disclosure and selected format.
    box.updateDrawing = (nextResource, nextFamily) => {
      revision++;
      clearTimeout(timer);
      resource = nextResource;
      family = nextFamily;
      status.textContent = "";
      attach();
    };
    refresh.set(box, refreshPalette);
    box.append(details);
  }
  box.append(status, fallback);
  attach();
  return box;
}
Object.assign((window.r04 ??= {}), { art, controls, snippet });
