export const tiles = [
  {
    id: "banking-swallow",
    family: "pixel",
    tone: 0,
    repeat: 1,
  },
  {
    id: "hanging-wisteria",
    family: "rounded",
    tone: 1,
    repeat: 1,
  },
  {
    id: "faceted-rosette",
    family: "solid",
    tone: 3,
    repeat: 30,
  },
  {
    id: "ribbon-folded",
    family: "folded",
    tone: 2,
    repeat: 1,
  },
  {
    id: "label-price-tag",
    family: "rounded",
    tone: 7,
    repeat: 1,
  },
  {
    id: "comet-trail",
    family: "prism",
    tone: 5,
    repeat: 20,
  },
  {
    id: "sailing-dinghy",
    family: "solid",
    tone: 4,
    repeat: 1,
  },
  {
    id: "curled-fox",
    family: "rounded",
    tone: 6,
    repeat: 1,
  },
  {
    id: "ringed-planet",
    family: "solid",
    tone: 2,
    repeat: 1,
  },
  {
    id: "paper-kite",
    family: "folded",
    tone: 4,
    repeat: 1,
  },
  {
    id: "guilloche-lace",
    family: "rounded",
    tone: 3,
    repeat: 1,
  },
  {
    id: "pine-islet",
    family: "pixel",
    tone: 1,
    repeat: 1,
  },
  {
    id: "air-balloon",
    family: "fine-line",
    tone: 6,
    repeat: 1,
  },
  {
    id: "citrus-cross-section",
    family: "rounded",
    tone: 7,
    repeat: 1,
  },
  {
    id: "moth-at-rest",
    family: "rounded",
    tone: 0,
    repeat: 1,
  },
  {
    id: "foldout-map",
    family: "folded",
    tone: 2,
    repeat: 20,
  },
  {
    id: "lotus-pond",
    family: "solid",
    tone: 5,
    repeat: 30,
  },
  {
    id: "sea-arch",
    family: "solid",
    tone: 1,
    repeat: 1,
  },
  {
    id: "jellyfish-drift",
    family: "folded",
    tone: 6,
    repeat: 1,
  },
  {
    id: "olive-spray",
    family: "rounded",
    tone: 3,
    repeat: 1,
  },
  {
    id: "railway-platform",
    family: "rounded",
    tone: 7,
    repeat: 1,
  },
];
export const features = {
  "fine-line": {
    examples: [
      "banking-swallow",
      "hanging-wisteria",
      "faceted-rosette",
      "ribbon-folded",
    ],
    description: [
      "Use open contours and intentional air inside the form. Simplify crowded details.",
      "細い輪郭の内側に余白を作ります。細部を整理し、穴の周りに十分な隙間を取ります。",
    ],
  },
  rounded: {
    examples: [
      "label-price-tag",
      "comet-trail",
      "sailing-dinghy",
      "curled-fox",
    ],
    description: [
      "Carry the outer radius through joins and interior type space.",
      "線の端と角から内側の余白まで滑らかに丸めます。矢先の位置は保ちます。",
    ],
  },
  chisel: {
    examples: ["ringed-planet", "paper-kite", "guilloche-lace", "pine-islet"],
    description: [
      "Cut straight diagonal bites into both the silhouette and its counterforms.",
      "輪郭と内側の抜きに斜めの切れ目を入れます。陰影を使わずに角を見せます。",
    ],
  },
  solid: {
    examples: [
      "air-balloon",
      "citrus-cross-section",
      "moth-at-rest",
      "foldout-map",
    ],
    description: [
      "Balance a heavy primary silhouette with large through cuts.",
      "大きなシルエットを塗り、穴や段差を広く抜きます。",
    ],
  },
  duotone: {
    examples: ["lotus-pond", "sea-arch", "jellyfish-drift", "olive-spray"],
    description: [
      "Separate two value planes by depth. Give the rear plane a distinct role or opacity.",
      "手前と奥の面で色や不透明度を変え、重なりを表します。",
    ],
  },
  folded: {
    examples: [
      "railway-platform",
      "banking-swallow",
      "hanging-wisteria",
      "faceted-rosette",
    ],
    description: [
      "Draw a return, its shadow and a visible front as separate faces.",
      "折り返し、影、手前の面を描き分け、折り目の端を揃えます。",
    ],
  },
  pixel: {
    examples: [
      "ribbon-folded",
      "label-price-tag",
      "comet-trail",
      "sailing-dinghy",
    ],
    description: [
      "Build filled integer rectangles and orthogonal stair paths. Keep both caps fixed and repeat whole center tiles for length changes.",
      "整数座標で長方形や直角の段差を塗ります。伸縮時は両端を保ち中央のタイルを繰り返します。",
    ],
  },
  reverse: {
    examples: ["curled-fox", "ringed-planet", "paper-kite", "guilloche-lace"],
    description: [
      "Cut a legible light figure out of a large ground. Declare transparent sample regions.",
      "大きな地から形を透明に切り抜きます。背景を変えて抜きの輪郭を確認します。",
    ],
  },
  copper: {
    examples: [
      "pine-islet",
      "air-balloon",
      "citrus-cross-section",
      "moth-at-rest",
    ],
    description: [
      "Redraw a clasp, tip or edge as one small metallic highlight using role spot.",
      "留め具、先端、縁など一か所を銅色の spot で描き、形の特徴を引き出します。",
    ],
  },
  prism: {
    examples: ["foldout-map", "lotus-pond", "sea-arch", "jellyfish-drift"],
    description: [
      "Overlap transparent planes and draw an intermediate face. Keep clear space behind type.",
      "透明な面を重ねて中間の面を描きます。文字の後ろには余白を保ちます。",
    ],
  },
};
