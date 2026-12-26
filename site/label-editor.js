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
  let controller, timer;
  const arc = leaf.cell.regions.text?.arc;
  function cancel() {
    controller?.abort();
    clearTimeout(timer);
  }
  const samples = () =>
    (box.closest("article") ?? box).querySelectorAll(
      ".sample > svg,.sizes span > svg",
    );
  function pending() {
    preview.replaceChildren();
    preview.removeAttribute("aria-label");
    for (const sample of samples()) sample.setAttribute("visibility", "hidden");
  }
  function show(svg, jsx, full, plan) {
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
    if (plan) {
      panel.dataset.layout = plan.mode;
      const fallback = plan.mode === "box-fallback";
      notice.textContent +=
        (fallback
          ? t(" Rectangular fallback. ", " 長方形に代替しました。 ") +
            plan.text.reason
          : " " + plan.mode) +
        t(" · Fitted sizes ", " · 実際の文字サイズ ") +
        plan.text.fittedSize +
        " / " +
        plan.innerText.fittedSize;
    }
    preview.setAttribute("aria-label", full || t("Empty label", "空のラベル"));
    preview.replaceChildren(parsed.documentElement);
    for (const sample of samples()) {
      const copy = preview.firstChild.cloneNode(true);
      for (const key of ["width", "height"])
        copy.setAttribute(key, sample.getAttribute(key));
      sample.replaceWith(copy);
    }
    message.textContent = "";
    return { svg, jsx };
  }
  function render() {
    cancel();
    try {
      const r = pkg.geometry(leaf, parameters);
      const full = r.nodes
        .filter((n) => n.kind === "text")
        .map((n) => n.text)
        .join("\n");
      const options = () => ({
        parameters,
        mode: document.documentElement.classList.contains("mono")
          ? "mono"
          : "color",
        theme: document.documentElement.dataset.theme || "light",
      });
      const opts = options();

      if (!arc)
        return show(pkg.toSVG(leaf, opts), () => pkg.toJSX(leaf, opts), full);
      if (
        Object.entries(leaf.subject.parameters).every(
          ([k, s]) => r.values[k] === s.default,
        )
      )
        return show(
          pkg.toSVG(leaf, opts),
          () => pkg.toJSX(leaf, opts),
          full,
          leaf.lettering,
        );
      panel.dataset.layout = "loading";
      notice.textContent = t("Preparing lettering…", "文字を配置しています…");
      label.textContent = full;
      message.textContent = "";
      pending();
      controller = new AbortController();
      const { signal } = controller;
      return new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(null), { once: true });
        timer = setTimeout(async () => {
          if (signal.aborted || !panel.isConnected) return resolve(null);
          try {
            const { plan, svg, jsx } = await pkg.prepareSVG(leaf, opts, signal);
            if (signal.aborted || !panel.isConnected) return resolve(null);
            if (!svg) throw Error(plan.field + " · " + plan.reason);
            // Palette changes only affect serialization, never shaping.
            const prepared = { ...leaf, lettering: plan };
            function repaint() {
              const current = options();
              const same =
                current.mode === opts.mode && current.theme === opts.theme;
              return {
                ...show(
                  same ? svg : pkg.toSVG(prepared, current),
                  () => (same ? jsx : pkg.toJSX(prepared, current)),
                  full,
                  plan,
                ),
                repaint,
              };
            }
            resolve(repaint());
          } catch (error) {
            if (!signal.aborted) {
              panel.dataset.layout = "unrenderable";
              notice.textContent = "";
              message.textContent =
                t(
                  "Unable to render. Export disabled. ",
                  "描画できないため出力できません。",
                ) + error.message;
            }
            resolve(null);
          }
        }, 120);
      });
    } catch {
      message.textContent = t(
        "Check the text and font before exporting.",
        "出力前に文字とフォントを確認してください。",
      );
      label.textContent = arc
        ? [parameters.text, parameters.innerText].join("\n")
        : "";
      if (arc) {
        pending();
        panel.dataset.layout = "unrenderable";
        notice.textContent = "";
      } else preview.replaceChildren();
      return null;
    }
  }
  render.cancel = cancel;
  return render;
}
