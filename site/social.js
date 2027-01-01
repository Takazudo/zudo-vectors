export const imageDigest =
  "758b7ff89e9df432b69eb2ccfb4c03a2cf725407f953b293a93ae953fb0e4b5b";
export const imagePath =
  imageDigest && "og/" + imageDigest.slice(0, 20) + ".jpg";
export const origin = "https://zudo-vectors.zudolab.dev";

export function social(lang, path, family) {
  const ja = lang === "ja",
    t = (en, jp) => (ja ? jp : en);
  const descriptions = {
    "": t(
      "Explore 300 vectors in ten drawing styles. Compare designs, copy SVG or React code and learn how to use zudo-vectors.",
      "300種類のベクターを10のスタイルで見比べて、SVGやReactのコードをコピーできます。zudo-vectorsの使い方も紹介します。",
    ),
    "concept/": t(
      "See how a single zudo-vectors ID works across ten styles, from Fine line to Prism.",
      "zudo-vectorsのひとつのIDを、Fine lineからPrismまで10のスタイルで描き分ける考え方を紹介します。",
    ),
    "guide/": t(
      "Install zudo-vectors and try a small set of vectors in a navigation tree.",
      "zudo-vectorsを導入し、ナビゲーションツリーにベクターを表示してみましょう。",
    ),
    "guide/folded/": t(
      "Try Folded vectors in the zudo-vectors navigation example and inspect the build settings.",
      "zudo-vectorsのナビゲーション例でFoldedスタイルを試し、ビルド設定を確認できます。",
    ),
    "guide/off/": t(
      "See how the navigation example works with zudo-vectors disabled and no drawings loaded.",
      "zudo-vectorsを無効にし、ベクターを読み込まずにナビゲーションを表示する例です。",
    ),
    "guide/using-vectors/": t(
      "Use zudo-vectors in HTML and React, or import a single drawing as structured data.",
      "HTMLやReactでzudo-vectorsを使う方法と、個別の描画データを読み込む方法を紹介します。",
    ),
    "guide/appearance/": t(
      "Choose colors, check contrast and give vector buttons accessible names with zudo-vectors.",
      "zudo-vectorsの配色やコントラストの確認方法と、ベクターボタンに名前を付ける方法を紹介します。",
    ),
    "guide/creating-vectors/": t(
      "Draw a metronome SVG or adapt a prompt for your own vector to use alongside zudo-vectors.",
      "メトロノームを例に、SVGを自分で描く方法やAIに依頼する方法を学び、zudo-vectorsと一緒に使ってみましょう。",
    ),
    "api/": t(
      "Look up zudo-vectors metadata, validation helpers, build options and individual drawing imports.",
      "zudo-vectorsのメタデータ、検証関数、ビルド設定、個別のベクターの読み込み方を確認できます。",
    ),
    "license/": t(
      "Read the MIT License and copyright notice for zudo-vectors.",
      "zudo-vectorsのMITライセンスと著作権表示を確認できます。",
    ),
    "credits/": t(
      "Learn who made zudo-vectors and how the vector collection was created.",
      "zudo-vectorsの制作者とベクターコレクションの制作過程を紹介します。",
    ),
  };
  const description = family
    ? t(
        "Browse 300 " +
          family +
          " vectors in zudo-vectors. Search by name, compare styles and copy SVG, JSX or TSX.",
        "zudo-vectorsの" +
          family +
          "スタイルの300種類を検索し、ほかのスタイルとの比較やSVG、JSX、TSXのコピーができます。",
      )
    : descriptions[path];
  if (!description) throw Error("Missing social description for " + path);
  return {
    description,
    canonical: origin + "/" + (ja ? "ja/" : "") + path,
    alternates: [
      ["en", origin + "/" + path],
      ["ja", origin + "/ja/" + path],
      ["x-default", origin + "/" + path],
    ],
    image: origin + "/" + imagePath,
    alt: t(
      "The zudo-vectors logo in cream and peach on a dark background.",
      "黒い背景にクリーム色とオレンジ色の zudo-vectors のロゴ。",
    ),
  };
}
