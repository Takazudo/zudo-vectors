// The chapter list supplies the sidebar, mobile index, breadcrumb and pager.
function Articles(data) {
  const {
    path,
    base,
    lang,
    t,
    subjects,
    docArt,
    families,
    recipes,
    variant,
    leaves,
    ids,
    exampleSVG,
  } = data;
  const root = base + (lang === "ja" ? "ja/" : "");
  const project = path === "license/" || path === "credits/";
  const chapters = project
    ? [
        [
          "license/",
          t("MIT License", "MIT ライセンス"),
          "file-text",
          t(
            "zudo-vectors is distributed under the MIT License. Keep the copyright and permission notice with copies of the work.",
            "zudo-vectors は MIT ライセンスで配布しています。複製時は著作権表示と許諾文を含めてください。",
          ),
        ],
        [
          "credits/",
          t("Credits", "クレジット"),
          "team",
          t(
            "zudo-vectors is an open source collection by the zudo-vectors contributors.",
            "zudo-vectors はコントリビューターによるオープンソースのベクター集です。",
          ),
        ],
      ]
    : [
        [
          "guide/",
          t("Getting started", "はじめに"),
          "rocket",
          t(
            "Choose a drawing style, try it on a few vectors, and add the result to your project.",
            "スタイルを選んで、いくつかのベクターで見え方を確かめてから、プロジェクトに取り入れましょう。",
          ),
        ],
        [
          "guide/using-vectors/",
          t("Using vectors", "ベクターの使い方"),
          "shapes",
          t(
            "Use one drawing in HTML, React, or a custom renderer. Each format below uses the same vector and style.",
            "同じベクターを HTML、React、独自の描画処理で使い分ける方法を紹介します。",
          ),
        ],
        [
          "guide/appearance/",
          t("Color & accessibility", "配色とアクセシビリティ"),
          "palette",
          t(
            "Choose how vectors pick up color, then check that their purpose is clear in every theme.",
            "色の継承方法を選び、どのテーマでも意味が伝わるかを確認します。",
          ),
        ],
        [
          "api/",
          t("API reference", "API リファレンス"),
          "code",
          t(
            "Look up subjects, import individual drawings, or resolve a subset at build time.",
            "ベクターの検索、個別の読み込み、ビルド時の一括取得に使う API です。",
          ),
        ],
        [
          "guide/creating-vectors/",
          t("Make your own vector", "自分のベクターを作る"),
          "pen",
          t(
            "Can’t find the vector you need? You can draw your own SVG or ask an AI assistant to make one. Use it alongside zudo-vectors in your app without adding it to the package.",
            "欲しいベクターが見つからなければ、自分で描いた SVG も、AI に描いてもらった SVG も、zudo-vectors と一緒に使えます。パッケージに登録する必要はありません。",
          ),
        ],
      ];
  const current = chapters.findIndex(
    ([key]) =>
      key === (variant && path !== "guide/using-vectors/" ? "guide/" : path),
  );
  const [key, title, , lead] = chapters[current];
  const group = project ? t("Project", "プロジェクト") : t("Guide", "ガイド");
  function glyph(id, size = 18, family = "rounded") {
    return draw(docArt[family + "/" + id], size);
  }
  function nav(list, heading) {
    return (
      <div class="navGroup">
        <b>{heading}</b>
        {list.map(([route, label, symbol]) => (
          <a
            href={root + route}
            aria-current={key === route ? "page" : undefined}
          >
            {glyph(symbol, 19)}
            <span>{label}</span>
          </a>
        ))}
      </div>
    );
  }
  const index = project ? (
    nav(chapters, group)
  ) : (
    <>
      {nav(chapters.slice(0, 3), t("Essentials", "基本"))}
      {nav(chapters.slice(3), t("Reference", "リファレンス"))}
    </>
  );
  const step = (entry, prev = false) =>
    entry ? (
      <a href={root + entry[0]}>
        <small>
          {prev ? t("Previous", "前のページ") : t("Next", "次のページ")}
        </small>
        <b>{entry[1]}</b>
      </a>
    ) : (
      <span />
    );
  const blocks = [];
  function section(id, heading, body) {
    blocks.push({ id, heading, body });
  }
  function listing(name, block, example = "") {
    // Only trusted site/highlight.js output supplies HTML. JSX escapes every other example.
    return (
      <div class="listing" data-example={example || undefined}>
        <div class="spread">
          <span>{name}</span>
          <span role="status"></span>
          <button hidden class="plain" data-doc-copy="">
            {glyph("copy")}
            {t("Copy", "コピー")}
          </button>
        </div>
        {block.html ? (
          <div rawHtml={block.html} />
        ) : (
          <pre tabindex="0">
            <code>{block.source ?? block}</code>
          </pre>
        )}
      </div>
    );
  }
  function study() {
    return (
      <div class="lab">
        <div class="labHead">
          <label class="field" hidden>
            <span>
              {glyph("layers", 17)}
              {t("Drawing style", "描画スタイル")}
            </span>
            <div class="selectBox">
              <select data-choice="recipe">
                {Object.entries(families).map(([id, name]) => (
                  <option value={id} selected={id === "rounded"}>
                    {name}
                  </option>
                ))}
              </select>
              {glyph("chevron-down", 16)}
            </div>
          </label>
          <span>
            {t(
              "Select a vector to compare styles.",
              "選ぶと全スタイルを比較できます。",
            )}
          </span>
        </div>
        {Object.keys(families).map((family) => (
          <div
            class="artStrip"
            data-recipe={family}
            hidden={family !== "rounded"}
          >
            {(recipes
              ? recipes.families
                  .find((entry) => entry.id === family)
                  .references.map((ref) => ref.id)
              : [
                  "banking-swallow",
                  "hanging-wisteria",
                  "comet-trail",
                  "ribbon-folded",
                  "guilloche-lace",
                ]
            ).map((id) => (
              <a
                href={root + "browse/" + family + "/#vector-" + id}
                data-compare={id}
                data-style={family}
                aria-label={id + " · " + families[family]}
              >
                {glyph(id, 46, family)}
                <code>{id}</code>
              </a>
            ))}
          </div>
        ))}
      </div>
    );
  }
  if (key === "guide/") {
    section(
      "style",
      t("Choose a style", "スタイルを選ぶ"),
      <>
        <p>
          {t(
            "All ten styles share the same 300 IDs. Switch styles below and watch how the drawings change while their names stay the same.",
            "10のスタイルで共通の300種類の ID を使います。下のメニューで切り替えると、ID はそのままで絵柄だけが変わります。",
          )}
        </p>
        {study()}
        <p>
          {t("Open the ", "")}
          <a
            class="textlink"
            data-gallery-example=""
            href={root + "browse/rounded/#vector-banking-swallow"}
          >
            {t("Gallery", "ギャラリー")}
          </a>
          {t(
            " to search by name, ID, or keyword.",
            "では名前、ID、キーワードで検索できます。",
          )}
        </p>
      </>,
    );
    section(
      "paste",
      t("Copy a vector", "ベクターをコピーする"),
      <>
        <p>
          {t(
            "Use Copy SVG for HTML or Copy JSX for a React element. Copy TSX gives you a typed component with SVG props. You can paste any of these directly into your project.",
            "HTML には「SVG をコピー」、React の要素には「JSX をコピー」を使います。「TSX をコピー」では SVG のプロパティを受け取れる型付きコンポーネントを取得できます。",
          )}
        </p>
        {listing("HTML · banking-swallow / Rounded", exampleSVG, "SVG")}
        <a class="textlink" href={root + "guide/using-vectors/"}>
          {t("Compare export formats", "書き出し形式を比較する")}
        </a>
      </>,
    );
    section(
      "install",
      t("Install the package", "パッケージを導入する"),
      <>
        <p>
          {t(
            "If you manage a set of vectors in code, install the package and import each drawing by its ID.",
            "複数のベクターをコードで管理する場合は、パッケージをインストールし、ID で読み込みます。",
          )}
        </p>
        {listing("Terminal", "npm install @takazudo/zudo-vectors")}
        {listing(
          "JavaScript",
          'import vector from "@takazudo/zudo-vectors/styles/rounded/vectors/banking-swallow";',
          "Import",
        )}
        <p>
          {t(
            "The import gives you structured drawing data. Use your own SVG renderer to display it.",
            "読み込んだデータは図形の構造を表しています。表示には SVG 描画処理を用意してください。",
          )}
        </p>
        <p>
          {t(
            "To try unreleased changes, run these commands in a checkout of the repository. Then install the archive in a separate project, replacing /path/to with the checkout directory.",
            "未リリースの変更を試すには、リポジトリのチェックアウトで次のコマンドを実行します。別のプロジェクトで /path/to をチェックアウトの絶対パスに置き換えてアーカイブをインストールします。",
          )}
        </p>
        {listing("Terminal", data.prepare)}
        {listing("Terminal", data.install)}
      </>,
    );
    const labels = [
      title,
      t("Guides", "ガイド"),
      t("Components", "部品"),
      t("Quick start", "クイックスタート"),
    ];
    section(
      "reuse",
      t("Reuse an ID", "ID を再利用する"),
      <>
        <p>
          {t(
            "These four entries use three unique drawings. Switch to Off to hide the artwork while keeping each assignment.",
            "4項目に3種類のベクターを割り当てた例です。「無効」にすると割り当てを保持したまま図形を非表示にできます。",
          )}
        </p>
        <div class="lab">
          <div class="labHead">
            <nav class="choices seg" aria-label={t("Example style", "表示例")}>
              {["rounded", "folded", "off"].map((id) => (
                <a
                  href={
                    root +
                    "guide/" +
                    (id === "rounded" ? "" : id + "/") +
                    "#reuse"
                  }
                  aria-current={variant === id ? "page" : undefined}
                >
                  {families[id] ?? t("Off", "無効")}
                  {variant === id && (
                    <span class="current-mark" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </a>
              ))}
            </nav>
          </div>
          <div class="tree demoList">
            {ids.map((id, i) => {
              const leaf = leaves.find((item) => item.id === id);
              return (
                <details open data-id={id}>
                  <summary class="flex">
                    {leaf ? draw(leaf, 18) : "›"}
                    {labels[i]}
                    <code>{id}</code>
                  </summary>
                  <div class="rail">
                    <a
                      class="textlink"
                      href={
                        root +
                        "browse/" +
                        (leaf?.family ?? "rounded") +
                        "/#vector-" +
                        id
                      }
                    >
                      {t("Inspect", "詳細")} · {id}
                    </a>
                  </div>
                </details>
              );
            })}
            <div class="flex">
              › {t("Archive · Unassigned", "アーカイブ · 未割り当て")}
            </div>
          </div>
        </div>
        {listing("JavaScript", data.resolver)}
      </>,
    );
  }
  if (key === "guide/using-vectors/") {
    const formats = {
      SVG: t(
        "Inline markup for HTML. Choose Mono to inherit text color.",
        "HTML に貼り付けます。単色では文字色を継承します。",
      ),
      JSX: t(
        "Paste this element into the return value of a React component.",
        "React コンポーネントの戻り値に貼り付けます。",
      ),
      TSX: t(
        "Save the component in a .tsx file and pass any standard SVG props.",
        "コンポーネントを .tsx ファイルに保存し、SVG のプロパティを渡します。",
      ),
      Import: t(
        "Import structured drawing data for your own renderer.",
        "独自の描画処理用に構造化された図形データを取得します。",
      ),
    };
    section(
      "format",
      t("Choose a format", "形式を選ぶ"),
      <>
        <div class="lab">
          <div class="labHead">
            <div class="flex">
              {glyph("label-price-tag", 38, "fine-line")}
              <b>{t("Price tag", "値札")}</b>
            </div>
            <a
              class="textlink"
              href={root + "browse/fine-line/#vector-label-price-tag"}
            >
              {t("Change vector", "ベクターを変更")}
            </a>
          </div>
          <div class="formatDemo">
            <div class="seg" hidden>
              {Object.keys(formats).map((fmt) => (
                <button data-syntax={fmt} aria-pressed={String(fmt === "SVG")}>
                  {fmt}
                </button>
              ))}
            </div>
            {Object.entries(formats).map(([fmt, label]) => (
              <p data-format={fmt} hidden={fmt !== "SVG"}>
                {label}
              </p>
            ))}
          </div>
        </div>
        {listing(
          "SVG · label-price-tag / Fine line",
          exampleSVG,
          "label-price-tag",
        )}
      </>,
    );
    section(
      "size",
      t("Set the size", "サイズを決める"),
      <>
        <p>
          {t(
            "Keep the original viewBox. Set the width and let the height follow the natural ratio.",
            "viewBox を保ち、幅を指定して元の比率に合わせて高さを自動調整します。",
          )}
        </p>
        <div class="lab realSize">
          <div class="sizes">
            {[14, 16, 18, 24, 32].map((n) => (
              <span>
                {glyph("label-price-tag", n, "fine-line")}
                {n}
              </span>
            ))}
          </div>
        </div>
      </>,
    );
    section(
      "files",
      t("Use an SVG file", "SVG ファイルを使う"),
      <>
        <p>
          {t(
            "For an external image, download the SVG in the Gallery and place it in your public assets. Give a decorative image an empty alt attribute.",
            "ギャラリーから SVG を保存し、公開用のディレクトリに置きます。装飾用画像には空の alt 属性を指定します。",
          )}
        </p>
        {listing(
          "HTML",
          '<img src="/label-price-tag-fine-line.svg" width="160" height="56" alt="">',
        )}
      </>,
    );
  }
  if (key === "guide/appearance/") {
    section(
      "inherit",
      t("Inherit text color", "文字色を引き継ぐ"),
      <>
        <p>
          {t("Mono SVG uses ", "単色 SVG は ")}
          <code>currentColor</code>
          {t(
            " for its main ink. Copper adds a warm detail. Prism overlaps translucent faces. Choose Mono to make every layer inherit the text color.",
            " で文字色を継承します。Copper は銅色、Prism は半透明の面を重ねます。単色にすると全レイヤーが文字色を継承します。",
          )}
        </p>
        <div class="lab">
          <div class="labHead">
            <b>{t("Appearance", "配色")}</b>
            <div class="seg" hidden>
              <button data-doc-mode="color" aria-pressed="true">
                {t("Color", "カラー")}
              </button>
              <button data-doc-mode="mono" aria-pressed="false">
                {t("Mono", "単色")}
              </button>
            </div>
          </div>
          <div class="artStrip">
            {["rounded", "copper", "prism"].map((f) => (
              <a
                href={root + "browse/" + f + "/#vector-banking-swallow"}
                data-compare="banking-swallow"
                data-style={f}
              >
                {glyph("banking-swallow", 52, f)}
                {families[f]}
              </a>
            ))}
          </div>
        </div>
      </>,
    );
    section(
      "theme",
      t("Check both themes", "両方のテーマで確認する"),
      <>
        <p>
          {t(
            "Colored snippets use the current theme’s accent values. Check them on the final surface. External SVG images have their own foreground color.",
            "カラーのコードは現在のテーマに合わせた差し色を使います。実際の背景で確認してください。外部 SVG は独自の前景色を使います。",
          )}
        </p>
        {listing("CSS", data.appearance)}
        <p>
          {t(
            "Copy the exported file at build time.",
            "ビルド時に書き出したファイルをコピーします。",
          )}{" "}
          <code>
            @takazudo/zudo-vectors/styles/rounded/vectors/banking-swallow.svg
          </code>
        </p>
        <div class="flex">
          <img
            src={base + "banking-swallow.svg"}
            alt=""
            width="32"
            height="32"
          />
          {t("Getting started", "はじめに")}
        </div>
      </>,
    );
    section(
      "labels",
      t("Name the control", "操作に名前を付ける"),
      <>
        <p>
          {t(
            "Keep the visible text next to decorative artwork. When a button only contains a vector, give the button an accessible name.",
            "装飾ベクターには説明のテキストを添えます。ベクターだけのボタンには、ボタン自体に名前を付けます。",
          )}
        </p>
        {listing(
          "HTML",
          '<button aria-label="' +
            t("Search", "検索") +
            '">\n  <img src="/search-rounded.svg" alt="">\n</button>',
        )}
        <p>
          {t(
            "Keep a visible label for low contrast layers. Forced colors use system text.",
            "淡い部分があるのでラベルは常に表示します。強制カラーではシステムの文字色を使います。",
          )}
        </p>
      </>,
    );
  }
  if (key === "api/") {
    section(
      "metadata",
      t("Metadata & validation", "メタデータと検証"),
      <>
        <p>
          {t(
            "Read bilingual labels and aliases without loading artwork. Check IDs and styles before looking them up.",
            "図形を読み込まずに日英の名前と別名を取得します。参照前に ID とスタイルを検証します。",
          )}
        </p>
        {listing("JavaScript", data.api)}
        {listing(
          "JavaScript",
          'search("つばめ");\ngetSubject("label-price-tag");\nisId("banking-swallow");\nisFamily("rounded");\nisDrawable("banking-swallow");',
        )}
      </>,
    );
    section(
      "drawings",
      t("Drawings & registries", "図形とレジストリ"),
      <p>
        {t(
          "A leaf contains its subject, family, id, cell and viewBox. Call geometry to resolve nodes, dimensions, anchors and regions. A registry maps all 300 IDs in one style to their drawings.",
          "図形には subject、family、id、cell、viewBox が含まれます。geometry で描画順、寸法、接続点、領域を取得します。レジストリは1スタイル分の全300件を ID に対応付けます。",
        )}
      </p>,
    );
    section(
      "svg",
      t("Render SVG", "SVG の描画"),
      <>
        <p>
          {t(
            "toSVG returns one drawing as an SVG string at its natural size. Keep the natural dimensions and viewBox.",
            "toSVG が図形を SVG の文字列に変換します。基準寸法と viewBox を保ちます。",
          )}
        </p>
        {listing(
          "JavaScript",
          'import drawing from "@takazudo/zudo-vectors/styles/prism/vectors/banking-swallow";\nimport { geometry, toSVG } from "@takazudo/zudo-vectors/svg";\n\nconst { width, height, anchors, regions } = geometry(drawing);\ntoSVG(drawing, { size: 160, theme: "dark" });',
        )}
        <p>
          {t(
            "The SVG is hidden from assistive technology, so keep a visible label beside it.",
            "SVG は支援技術から隠されるため、横に説明のテキストを添えてください。",
          )}
        </p>
      </>,
    );
    section(
      "resolve",
      t("Build-time resolution", "ビルド時の解決"),
      <>
        <p>
          {t(
            "Pass the IDs you use to resolve at build time. Duplicate IDs produce one drawing. Disabling vectors returns an empty array.",
            "ビルド時に resolve に必要な ID を渡します。重複する ID は1件にまとめられ、無効時には空の配列を返します。",
          )}
        </p>
        {listing(
          "JavaScript",
          'import { resolve } from "@takazudo/zudo-vectors/build";\n\nconst vectors = await resolve({\n  enabled: true,\n  family: "rounded",\n  ids: ["banking-swallow", "hanging-wisteria", "sailing-dinghy", "banking-swallow"]\n});',
        )}
        <p>
          {t(
            "The resolver sorts the results and rejects invalid explicit choices.",
            "結果は並べ替えられ、不正な指定は拒否されます。",
          )}
        </p>
      </>,
    );
  }
  if (recipes) {
    const description = t(
      "Draw a metronome for the tempo button in my music app. Give it a wide base and a tilted arm with a sliding weight so I can tell it apart from a timer.",
      "音楽アプリのテンポを設定するボタンに使う、メトロノームを描いてください。タイマーと見分けられるように、幅の広い台座と、おもりの付いた斜めの振り子を描いてください。",
    );
    const guide = recipes[lang];
    function instructions(entry) {
      // Substitute the editable brief for the template line, keeping the recipe rules verbatim.
      return [
        t(
          "Match the " +
            families[entry.id] +
            " style of zudo-vectors. Draw an original SVG for my project. Do not trace the references or register an ID.",
          "zudo-vectors の " +
            families[entry.id] +
            " スタイルに合わせて、私のプロジェクト用にオリジナルの SVG を1点作ってください。作例のトレースや公式IDの登録はしないでください。",
        ),
        ...entry[lang].prompt.split("\n").slice(1),
      ].join("\n");
    }
    const steps = (list) => (
      <ol>
        {list.map((item) => (
          <li>{item}</li>
        ))}
      </ol>
    );
    function prompt(text, name) {
      return (
        <details class="prompt">
          <summary>
            {t("View prompt", "プロンプトを表示")} · {name}
          </summary>
          <button hidden class="btn" data-doc-copy="">
            {t("Copy prompt", "プロンプトをコピー")}
          </button>
          <span role="status"></span>
          <pre tabindex="0">{text}</pre>
        </details>
      );
    }
    section(
      "reference",
      t("Pick a style", "スタイルを選ぶ"),
      <>
        <p>
          {t(
            "Suppose you’re building a music app. You’ve picked a music note for the library, but you still need a metronome for the tempo button. Choose the style you use in your app and the prompt below will include two examples to match.",
            "たとえば音楽アプリで、ライブラリには音符のベクターを使い、テンポの設定にはメトロノームを使いたいとします。アプリで使っているスタイルを選ぶと、下のプロンプトにお手本が2つ入ります。",
          )}
        </p>
        {study()}
      </>,
    );
    section(
      "brief",
      t("Try this prompt", "プロンプトを試す"),
      <>
        <p>
          {t(
            "Paste this prompt into an AI assistant that can read GitHub files and write SVG. Try the metronome as it is, or replace the description with your own idea. Include one detail you want people to recognize at a glance.",
            "まずはメトロノームの例をそのまま、GitHub のファイルを読んで SVG を書ける AI に貼り付けてみましょう。自分のベクターを作るときは、下の説明文を書き換えます。ひと目で見分けるための特徴を1つ入れるのがコツです。",
          )}
        </p>
        <div class="workshop">
          <div class="editorTop spread">
            <label for="idea">{t("Your vector", "作りたいベクター")}</label>
            <button hidden class="plain" data-reset-idea="">
              {glyph("refresh")}
              {t("Reset example", "作例に戻す")}
            </button>
          </div>
          <textarea
            id="idea"
            rows="4"
            maxlength="2400"
            required
            placeholder={t(
              "What should the vector show? Where will you use it?",
              "何を描きますか？ どこで使いますか？",
            )}
          >
            {description}
          </textarea>
          <details class="notes">
            <summary>
              {t("Style instructions included", "一緒にコピーする作画指示")} ·{" "}
              <strong>Rounded</strong>
            </summary>
            {recipes.families.map((entry) => (
              <pre
                tabindex="0"
                hidden={entry.id !== "rounded"}
                data-recipe={entry.id}
              >
                {instructions(entry)}
              </pre>
            ))}
          </details>
          <div class="spread promptActions" hidden>
            <button class="btn primary" data-copy-idea="">
              {glyph("copy")}
              {t("Copy prompt", "プロンプトをコピー")}
            </button>
            <span role="status">
              {t(
                "Includes your description and both references.",
                "説明文と2つの作例へのリンクも含まれます。",
              )}
            </span>
          </div>
          <pre class="manual" hidden tabindex="0"></pre>
        </div>
      </>,
    );
    section(
      "review",
      t("Try it at button size", "ボタンの大きさで見てみる"),
      <>
        <p>
          {t(
            "Check the SVG source before opening it. Keep only the drawing shapes and their attributes. Remove scripts, event handlers and external references.",
            "SVG を開く前にソースを確認しましょう。図形と描画に必要な属性だけを残し、スクリプトやイベントハンドラー、外部参照は取り除きます。",
          )}
        </p>
        <p>
          {t(
            "Put your vector beside the two examples at 64 px. Can you still see the gap between the arm and the case? If the shapes run together, ask for one small change and compare again.",
            "作例と新しいベクターを64pxで並べてみましょう。振り子と本体の隙間は見えますか？ くっついて見えたら、一か所だけ直すように頼んで、もう一度比べてみてください。",
          )}
        </p>
        <div>
          {recipes.families.map((entry) => (
            <blockquote
              class="revision"
              data-recipe={entry.id}
              hidden={entry.id !== "rounded"}
            >
              {entry[lang].metronome}
            </blockquote>
          ))}
        </div>
      </>,
    );
    section(
      "local",
      t("Use your SVG", "自分の SVG を使う"),
      <>
        <p>
          {t("Save the file as ", "アプリの画像フォルダーに ")}
          <code>metronome.svg</code>
          {t(
            " alongside your app’s other images. Here the word “Tempo” labels the button, so the vector can use an empty ",
            " として保存します。ボタンに「テンポ」と書いてあるので、ベクターの ",
          )}
          <code>alt</code>
          {t(" attribute.", " は空にできます。")}
        </p>
        {listing(
          "HTML",
          '<button type="button">\n  <img src="./metronome.svg" width="20" height="20" alt="">\n  ' +
            t("Tempo", "テンポ") +
            "\n</button>",
        )}
        <p>
          {t(
            "Use a fixed ink color in an image file. If you want the drawing to follow the button’s text color, paste the SVG inline and use ",
            "画像ファイルとして使うときは、線や塗りの色を指定してください。ボタンの文字色に合わせたいときは、SVG を HTML に直接貼り付けて ",
          )}
          <code>currentColor</code>
          {t(". See ", " を使います。詳しくは ")}
          <a class="textlink" href={root + "guide/using-vectors/"}>
            {chapters[1][1]}
          </a>
          {t(".", " をご覧ください。")}
        </p>
        <details class="advanced">
          <summary>
            {t(
              "Drawing checks and contribution rules",
              "作画の確認とコレクションへの提案",
            )}
          </summary>
          {steps(guide.local)}
          {steps(guide.checks)}
          {steps(guide.official)}
          {prompt(guide.prompt, t("Any family", "全スタイル共通"))}
          {recipes.families.map((entry) => (
            <div id={entry.id}>
              <h3>{families[entry.id]}</h3>
              <p>{entry[lang].metronome}</p>
              {entry.references.map((ref) => (
                <a class="textlink" href={ref.url}>
                  {ref.id}{" "}
                </a>
              ))}
              {prompt(entry[lang].prompt, families[entry.id])}
            </div>
          ))}
        </details>
      </>,
    );
  }
  if (key === "license/")
    section(
      "terms",
      t("License text", "ライセンス条文"),
      <div class="terms" lang="en">
        {data.license
          .trim()
          .split("\n\n")
          .map((text) => (
            <p>{text}</p>
          ))}
      </div>,
    );
  if (key === "credits/") {
    section(
      "project",
      t("Project direction", "プロジェクトの方針"),
      <>
        <p>
          {t(
            "AI agents generated zudo-vectors and its vector collection under project direction.",
            "zudo-vectors とそのベクターコレクションは、プロジェクトの方針に沿って AI エージェントが生成しました。",
          )}
        </p>
        <a class="textlink" href="https://x.com/Takazudo">
          @Takazudo
        </a>
      </>,
    );
    section(
      "source",
      t("Artwork & source", "作画とソース"),
      <>
        <p>
          {t(
            "Each vector has an original drawing in ten styles. Try making a vector of your own in the same style.",
            "ベクターごとに10スタイルのオリジナルの図形を用意しています。同じスタイルで自分のベクターも作れます。",
          )}
        </p>
        <p>
          {t(
            "The interface uses MIT-licensed controls from ",
            "操作用の図形には MIT ライセンスの ",
          )}
          <a
            class="textlink"
            href="https://github.com/Takazudo/zudo-icons/tree/3b94806b47a28afb730e543f965e0c4a33eb87e5"
          >
            zudo-icons
          </a>
          {t(". The bundled font is ", " を使っています。同梱フォントは ")}
          <a class="textlink" href={base + "fonts/jost/OFL.txt"}>
            Jost (OFL)
          </a>
          {t(".", " です。")}
        </p>
        <div class="flex">
          <a class="textlink" href="https://github.com/Takazudo/zudo-vectors">
            GitHub
          </a>
          <a class="textlink" href={root + "guide/creating-vectors/"}>
            {t("Make your own vector", "自分のベクターを作る")}
          </a>
          <a class="textlink" href={root + "license/"}>
            MIT License
          </a>
        </div>
      </>,
    );
  }
  return (
    <div class="docLayout wrap">
      <nav class="chapters" aria-label={group}>
        {index}
      </nav>
      <article class="reader">
        <details class="compactNav">
          <summary>
            {glyph("menu", 17)}
            {group}
            {glyph("chevron-down", 15)}
          </summary>
          {index}
        </details>
        <div class="crumb">
          <a class="textlink" href={root + (project ? "" : "guide/")}>
            {project ? "zudo-vectors" : group}
          </a>
          {glyph("chevron-right", 13)}
          {title}
        </div>
        <h1>{title}</h1>
        <p class="lede">{lead}</p>
        {blocks.map(({ id, heading, body }) => (
          <section>
            <h2 id={id}>{heading}</h2>
            {body}
          </section>
        ))}
        <div class="pager">
          {step(chapters[current - 1], true)}
          {step(chapters[current + 1])}
        </div>
      </article>
      <nav class="outline" aria-label={t("On this page", "このページの目次")}>
        {blocks.map(({ id, heading }, i) => (
          <a href={"#" + id} aria-current={i === 0 ? "location" : undefined}>
            {heading}
          </a>
        ))}
      </nav>
    </div>
  );
}
