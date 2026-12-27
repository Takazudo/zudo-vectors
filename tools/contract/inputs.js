// Public v1 interface. Limits and presets are local design choices.
const interfaces = `cta-pill 240 64 label bg fg fontSize
cta-outlined 220 56 label borderColor textColor borderWidth fontSize
icon-badge 64 64 icon label bg fg shape
label-badge 80 28 label bg fg fontSize
pill-badge 72 24 label bg fg fontSize
tag 140 48 label bg fg fontSize
label-rounded-pill 120 36 label bg textColor fontSize showDot dotColor
label-sharp-rect 130 36 label bg textColor fontSize uppercase
label-price-tag 160 56 price currency bg textColor fontSize strikethrough
label-folder-tab 140 44 label bg textColor fontSize angle
label-corner-tag 90 90 label bg textColor position
label-overline-kicker 200 28 label color fontSize lineLength
burst-spiky 160 160 text bg textColor points depth fontSize
seal-scalloped 160 160 text bg textColor bumps innerBorder fontSize
stamp-circular 160 160 text innerText color fontSize
badge-new-burst 100 100 text bg textColor fontSize
seal-free-pro 160 160 text bg textColor bannerText bannerBg bannerTextColor fontSize
badge-verified-check 80 80 bg checkColor bumps
step-circle-filled 64 64 number bg textColor fontSize
step-circle-outline 64 64 number borderColor textColor thickness fontSize
step-fraction-badge 96 40 current total bg textColor
step-chapter-tab 120 80 label number bg accentColor textColor
step-episode-badge 96 40 prefix number bg textColor
step-checklist-row 240 40 label checkColor textColor fontSize state
info-box 400 160 title body accentColor bgColor textColor
quote-block 400 180 quote attribution accentColor textColor bgColor
speech-bubble 280 120 text bg textColor borderColor tailPosition
bubble-rounded-comic 280 130 text bg border textColor tailPosition
bubble-rect-caption 280 120 text bg textColor pointerPosition
bubble-burst 220 220 text bg textColor spikes depth
bubble-thought 280 180 text bg textColor tailDirection
bubble-outline 280 130 text color thickness tailPosition
bubble-pointer-label 260 80 text bg textColor lineLength lineDirection
quote-mark-giant 200 180 color variant weight
quote-card 420 220 quote attribution bg textColor accentColor
quote-side-bar 400 160 quote attribution accentColor textColor bg
quote-ribbon 500 140 quote bg borderColor textColor
quote-bubble 320 150 quote attribution bg textColor tailPosition
quote-attribution-chip 260 64 name role avatarColor textColor bg
fukidashi 300 200 style text fontSize textColor bgColor borderColor borderWidth tailPosition
arrow 120 40 direction color thickness
arrow-straight 200 80 direction color thickness
arrow-curved 200 160 direction curvature color thickness
arrow-elbow 200 160 startDir endDir color thickness
arrow-loop 120 120 direction color thickness
arrow-scribble 200 80 direction color thickness
arrow-chevron 120 80 direction count gap color thickness
highlight-bar 300 32 text bg fg height borderRadius
highlight-circle 120 120 color thickness dashed
highlight-oval 160 100 color thickness
highlight-box 160 100 color thickness radius dashed
highlight-corners 160 120 color thickness cornerLength
highlight-underline 200 40 color thickness style
highlight-swipe 240 60 text color textColor fontSize
ribbon-flat 400 80 text bg textColor fontSize height
ribbon-folded 400 80 text bg shadowColor textColor fontSize
ribbon-double 400 120 primary secondary primaryBg secondaryBg textColor
ribbon-corner 200 200 text bg textColor position
ribbon-bookmark-tab 80 160 text bg textColor pointDepth fontSize
ribbon-ticket 400 100 text bg textColor notchRadius fontSize
frame-rounded 400 300 color thickness radius
frame-dashed 400 300 color thickness radius dashLength gapLength
frame-polaroid 320 360 caption bg accentColor
frame-browser-window 480 320 url chromeColor bg dotsStyle
frame-speech-bubble 320 240 border borderColor bg tailPosition
frame-corner-brackets 400 300 color thickness bracketLength radius
note-sticky 240 240 text bg textColor fontFamily
note-folded-corner 240 240 text bg textColor foldSize
note-tape 240 200 text bg tapeColor textColor
note-memo-card 280 200 header body headerBg bg textColor
note-clipboard 240 280 text bg clipColor showLines textColor
note-scribble-ring 200 140 color thickness jitter`
  .split("\n")
  .map((row) => row.split(" "));

const numeric = {
  fontSize: [8, 14, 48],
  borderWidth: [0, 2, 8],
  angle: [0, 15, 40],
  lineLength: [4, 28, 80],
  points: [4, 10, 24],
  depth: [0.05, 0.2, 0.45],
  bumps: [6, 12, 24],
  number: [0, 1, 99],
  thickness: [1, 3, 12],
  current: [0, 1, 99],
  total: [1, 5, 99],
  spikes: [5, 12, 24],
  curvature: [-1, 0.5, 1],
  count: [1, 3, 6],
  gap: [0, 3, 10],
  borderRadius: [0, 4, 8],
  radius: [0, 8, 40],
  cornerLength: [4, 16, 48],
  pointDepth: [2, 16, 48],
  notchRadius: [1, 8, 24],
  dashLength: [1, 8, 32],
  gapLength: [1, 4, 32],
  bracketLength: [8, 40, 120],
  foldSize: [4, 32, 80],
  jitter: [0, 3, 10],
};
const direction = "right down left up";
const tail = "bottom-left bottom-right top-left top-right";
const enums = {
  shape: "circle square diamond",
  position: tail,
  state: "checked unchecked pending",
  tailPosition: tail,
  pointerPosition: tail,
  tailDirection: tail,
  lineDirection: direction,
  variant: "open close",
  weight: "regular bold",
  direction,
  startDir: direction,
  endDir: direction,
  dotsStyle: "color mono none",
  fontFamily: "sans-serif serif monospace",
  style: "straight wave double",
  icon: "star check heart",
};
function descriptor(id, key, h) {
  if (key === "height")
    return { type: "number", min: h / 2, default: h, max: h * 2 };
  if (Object.hasOwn(numeric, key)) {
    const [min, value, max] = numeric[key];
    return {
      type: "points bumps number current total spikes count"
        .split(" ")
        .includes(key)
        ? "integer"
        : "number",
      min,
      default: value,
      max,
    };
  }
  if (Object.hasOwn(enums, key)) {
    const values = (
      key === "style" && id === "fukidashi"
        ? "round box cloud burst oval"
        : enums[key]
    ).split(" ");
    return { type: "enum", values, default: values[0] };
  }
  if (
    [
      "showDot",
      "uppercase",
      "strikethrough",
      "innerBorder",
      "dashed",
      "showLines",
    ].includes(key)
  )
    return { type: "boolean", default: false };
  if (
    /Color$|Bg$|^(color|bg|fg|border)$/.test(key) &&
    !(key === "border" && id === "frame-speech-bubble")
  )
    return {
      type: "color",
      default: /^bg|Bg$/.test(key) ? "#f7f6f3" : "#332e28",
    };
  if (key === "border") return { type: "number", min: 1, default: 3, max: 12 };
  return {
    type: "text",
    min: 0,
    max: ["body", "quote"].includes(key) ? 512 : 96,
    default:
      { currency: "¥", price: "100", label: "OK", text: "Hi" }[key] ?? "",
  };
}

export function inputs(id, width, height) {
  const row = interfaces.find(([name]) => name === id);
  if (!row) return {};
  const [, w, h, ...keys] = row;
  if (width !== Number(w) || height !== Number(h))
    throw new Error("Wrong dimensions for " + id);
  return Object.fromEntries(
    keys.map((key) => [key, descriptor(id, key, height)]),
  );
}

export const functionalIds = Object.freeze(interfaces.map(([id]) => id));
