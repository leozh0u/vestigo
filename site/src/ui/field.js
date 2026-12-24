// A small selection of candidate coordinates, scores and step summaries from
// the recorded investigations in public/traces. Both layers can start without
// downloading case histories while the opening film is buffering.
export const readings = [
  "31.5885, 74.3106  0.313",
  "31.5880, 74.3150  0.125",
  "observe  Clear, light blue sky",
  "claim  Badshahi Mosque, Lahore (point)",
  "39.2126, -76.0658  0.238",
  "39.1582, -75.5244  0.095",
  "alternative  Kent, England civic building",
  "claim  Chestertown, Maryland (city)",
  "-34.6037, -58.3816  0.398",
  "-34.6037, -58.3900  0.159",
  "alternative  Diagonal Norte, Buenos Aires",
  "claim  Buenos Aires (city)",
  "24.3830, 121.4000  0.238",
  "23.8517, 120.9151  0.095",
  "claim  Taiwan (country)",
  "claim  Cuifeng Lake (翠峰湖) (city)",
  "37.5013, 127.0243  0.313",
  "37.5115, 127.0595  0.125",
  "alternative  COEX Mall, Samseong-dong, Seoul",
  "claim  Seoul (city)",
  "42.6507, 18.0944  0.455",
  "45.4408, 12.3155  0.182",
  "alternative  Venice, Italy",
  "claim  Croatia (country)",
  "claim  France (country)",
  "claim  Paris (region)",
  "-33.9285, 18.4636  0.366",
  "-33.9268, 18.4676  0.147",
  "observe  Overcast white/gray sky",
  "claim  Woodstock, Cape Town (region)",
  "52.2320, 21.0100  0.455",
  "50.0647, 19.9450  0.182",
  "alternative  Kraków, Poland",
  "claim  Warsaw (region)",
  "-22.9000, -47.0000  0.455",
  "-21.1775, -47.8103  0.182",
  "alternative  Campinas, São Paulo, Brazil",
  "claim  Brazil (country)",
];

// tile: how large a patch is painted before it repeats. scale: font size in
// that patch. alpha: how bright. Near layers are larger, brighter, faster.
const LAYERS = {
  1: { tile: 900, scale: 13, alpha: 0.115, rows: 12, speed: 150 },
  2: { tile: 760, scale: 10, alpha: 0.075, rows: 15, speed: 220 },
  3: { tile: 620, scale: 8, alpha: 0.05, rows: 19, speed: 320 },
  4: { tile: 520, scale: 6, alpha: 0.04, rows: 24, speed: 460 },
};

/* A repeatable shuffle, so the layout is identical on every load. A background
   that rearranges itself on refresh reads as noise rather than as a place. */
export function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/* One tile, painted once. It has to repeat seamlessly, so anything drawn near
   an edge is drawn again on the opposite side. */
function paintTile(lines, spec, rand) {
  const size = spec.tile;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.font = `400 ${spec.scale}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textBaseline = "middle";

  for (let i = 0; i < spec.rows; i++) {
    const text = lines[Math.floor(rand() * lines.length)];
    const x = rand() * size;
    const y = (i + rand() * 0.6) * (size / spec.rows);
    ctx.fillStyle = `rgba(143, 185, 200, ${spec.alpha * (0.5 + rand())})`;
    ctx.fillText(text, x, y);
    // Wrapped copies, so the tile joins itself without a visible seam.
    const width = ctx.measureText(text).width;
    if (x + width > size) ctx.fillText(text, x - size, y);
  }
  return canvas.toDataURL("image/png");
}

export function mountField() {
  const rand = seeded(20260904);

  for (const el of document.querySelectorAll(".field-layer")) {
    const spec = LAYERS[Number(el.dataset.depth)];
    if (!spec) continue;
    el.style.backgroundImage = `url(${paintTile(readings, spec, rand)})`;
    el.style.backgroundRepeat = "repeat";
    el.style.animationDuration = `${spec.speed}s`;
  }
}
