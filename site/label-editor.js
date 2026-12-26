// The typed leaf is supplied only with text-bearing drawings. Keep the raw
// controls separate from composition (currency, uppercase, integer bindings).
export function labelEditor(box, leaf, parameters, t, changed) {
  const pkg = window.r04.pkg;
  const panel = document.createElement("div");
  panel.className = "label-editor";
  const label = document.createElement("output");
  const zoom = document.createElement("button");
  zoom.type = "button";
  const preview = document.createElement("div");
  preview.className = "label-preview";
  preview.tabIndex = 0;
  preview.setAttribute("role", "img");
  const notice = document.createElement("small");
  const message = document.createElement("small");
  message.setAttribute("role", "alert");
  for (const [name, spec] of Object.entries(leaf.subject.parameters)) {
    if (name === "fontFamily" && spec.type === "enum") {
      const field = document.createElement("label");
      field.textContent = t("Font", "フォント");
      const select = document.createElement("select");
      select.name = name;
      for (const value of spec.values) select.add(new Option(value, value));
      select.value = parameters[name] ?? spec.default;
      select.onchange = () => {
        parameters[name] = select.value;
        changed();
      };
      field.append(select);
      panel.append(field);
      continue;
    }
    if (spec.type !== "text") continue;
    const field = document.createElement("label");
    field.textContent = name;
    const input = document.createElement("textarea");
    input.name = name;
    input.maxLength = spec.max;
    input.minLength = spec.min;
    input.rows = 2;
    input.value = parameters[name] ?? spec.default;
    input.oninput = () => {
      parameters[name] = input.value;
      changed();
    };
    field.append(input);
    panel.append(field);
  }
  panel.prepend(notice, label, preview, zoom);
  panel.append(message);
  box.prepend(panel);
  function resize(large) {
    zoom.setAttribute("aria-expanded", String(large));
    zoom.textContent = large
      ? t("Reduce preview", "縮小")
      : t("Enlarge preview", "拡大");
    preview.classList.toggle("large", large);
  }
  zoom.onclick = () => resize(!preview.classList.contains("large"));
  resize(false);
  return () => {
    try {
      const r = pkg.geometry(leaf, parameters);
      const full = r.nodes
        .filter((n) => n.kind === "text")
        .map((n) => n.text)
        .join("\n");
      const opts = {
        parameters,
        mode: document.documentElement.classList.contains("mono")
          ? "mono"
          : "color",
        theme: document.documentElement.dataset.theme || "light",
      };
      const svg = pkg.toSVG(leaf, opts);
      const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
      if (parsed.documentElement.localName !== "svg")
        throw Error("Invalid drawing");
      label.textContent = full;
      notice.textContent = full.trim()
        ? t(
            "Some letters may be unreadable at thumbnail size. Full label below.",
            "縮小表示では文字が読めない場合があります。全文は以下のとおりです。",
          )
        : "";
      preview.setAttribute(
        "aria-label",
        full || t("Empty label", "空のラベル"),
      );
      preview.replaceChildren(parsed.documentElement);
      const article = box.closest("article");
      for (const sample of (article ?? box).querySelectorAll(
        ".sample > svg,.sizes span > svg",
      )) {
        const copy = preview.firstChild.cloneNode(true);
        for (const key of ["width", "height"])
          copy.setAttribute(key, sample.getAttribute(key));
        sample.replaceWith(copy);
      }
      message.textContent = "";
      return { svg, jsx: () => pkg.toJSX(leaf, opts) };
    } catch {
      message.textContent = t(
        "Check the text and font before exporting.",
        "出力前に文字とフォントを確認してください。",
      );
      label.textContent = "";
      preview.replaceChildren();
      return null;
    }
  };
}
