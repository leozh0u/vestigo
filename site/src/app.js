import { mountField } from "./ui/field.js";
import { mountTyping } from "./ui/typing.js";
import { Atlas } from "./globe/atlas.js";
import { startFlight } from "./opening/opening.js";
import { TraceLoader } from "./sequence/loader.js";
import { names } from "./regions.js";

const $ = (id) => document.getElementById(id);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const loader = new TraceLoader();
const gallery = $("gallery"),
  details = $("details"),
  status = $("status");
const gold = 0xffbc60,
  cyan = 0x68edff;
const pad = (i) => String(i).padStart(2, "0");
const percent = (n) => Math.round(n * 100) + "%";
const coords = (lat, lon) =>
  Math.abs(lat).toFixed(2) +
  "° " +
  (lat < 0 ? "S" : "N") +
  "   " +
  Math.abs(lon).toFixed(2) +
  "° " +
  (lon < 0 ? "W" : "E");
const json = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("Unavailable");
  return response.json();
};
let atlas,
  entries = [],
  captures = {},
  revision = 0,
  finishFlight,
  worker,
  preview,
  timer,
  selected = -1;
let last = 0,
  stamp = 0,
  animate,
  visible = true;
function unavailable() {
  atlas = null;
  $("stage").hidden = true;
  document.querySelector(".controls").hidden = true;
  status.textContent = "3D unavailable. You can still investigate photographs.";
}
try {
  atlas = new Atlas($("stage"), motion);
  atlas.ready.catch(unavailable);
  $("stage").addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    unavailable();
  });
} catch {
  unavailable();
}
function frame(now) {
  const dt = Math.min(0.08, (now - last) / 1000);
  last = now;
  animate?.(dt);
  if (
    atlas &&
    visible &&
    (!finishFlight || document.querySelector(".opening-live-stage"))
  ) {
    const pos = atlas.update(dt);
    if (now - stamp > 120) {
      $("position").textContent = coords(...pos);
      stamp = now;
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.onvisibilitychange = () => {
  visible = !document.hidden;
  last = performance.now();
};
function rotate(paused) {
  if (atlas) atlas.paused = paused;
  $("pause").textContent = paused ? "▶" : "Ⅱ";
  $("pause").setAttribute(
    "aria-label",
    paused ? "Resume rotation" : "Pause rotation",
  );
}
$("pause").onclick = () => rotate(!atlas?.paused);
$("in").onclick = () => atlas?.scale(1.18);
$("out").onclick = () => atlas?.scale(1 / 1.18);
function preference() {
  $("pause").hidden = motion.matches;
  $("replay").hidden = motion.matches;
}
preference();
motion.addEventListener("change", preference);
function flight(replay) {
  if (motion.matches || finishFlight) return;
  finishFlight = startFlight({
    motion,
    replay,
    onClose: () => {
      finishFlight = null;
      // The canvas never changes size during the handoff. Calling setSize
      // here clears its drawing buffer for a frame.
    },
  });
}
$("replay").onclick = () => flight(true);
if (!motion.matches && !$("intro").hidden) flight(false);
else $("intro").remove();

function reset() {
  revision++;
  animate = null;
  loader.controller?.abort();
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  if (preview) URL.revokeObjectURL(preview);
  preview = null;
  atlas?.clear();
  if (atlas) atlas.selected = false;
  for (const item of gallery.children)
    item.setAttribute("aria-pressed", "false");
  $("subject").removeAttribute("src");
  $("viewer").querySelector("img").removeAttribute("src");
  details.replaceChildren();
  $("reading").scrollTop = 0;
  $("case").hidden = true;
  document.querySelector(".welcome").hidden = false;
}
function home() {
  const previous = gallery.children[selected];
  reset();
  selected = -1;
  atlas?.fly(null, 1);
  (previous || $("home")).focus({ preventScroll: true });
}
$("home").onclick = $("back").onclick = home;
function openCase(photo, kind, index = -1) {
  reset();
  selected = index;
  $("enlarge").hidden = false;
  if (atlas) atlas.selected = true;
  atlas?.fly(null, 1);
  document.querySelector(".welcome").hidden = true;
  $("case").hidden = false;
  $("kind").textContent = kind;
  $("answer").textContent = "Examining the scene…";
  if (photo) $("subject").src = photo;
  if (index >= 0) {
    const item = gallery.children[index];
    item.setAttribute("aria-pressed", "true");
    item.scrollIntoView({
      inline: "nearest",
      block: "nearest",
      behavior: motion.matches ? "instant" : "smooth",
    });
  }
  return revision;
}
function add(tag, text, parent = details) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function distance(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(Math.min(h, 1)));
  return km < 1
    ? Math.round(km * 1000) + " m"
    : Math.round(km).toLocaleString("en-US") + " km";
}
function receipt(trace, entry) {
  const { answer, candidates } = trace.final;
  const capture = captures[entry.subject];
  const candidate = candidates[0];
  const precise =
    candidate && answer && ["point", "district", "city"].includes(answer.level);
  $("answer").textContent = answer?.value || "No location claimed";
  $("kind").textContent = answer
    ? "Recorded " +
      answer.level +
      " · " +
      percent(answer.confidence) +
      " evidence score"
    : "Recorded · insufficient evidence";
  details.replaceChildren();
  if (!answer) add("p", "The evidence was too weak to support a location.");
  const captureLine = add("p", "Recorded capture · " + capture.label);
  captureLine.className = "capture";
  if (candidate && answer) {
    add(
      "p",
      "Top candidate · " +
        (candidate.label || coords(candidate.lat, candidate.lon)) +
        " · " +
        distance(candidate, capture) +
        " from capture",
    );
    if (answer.value === "China")
      add("p", "The country claim conflicts with the top candidate in India.");
    if (precise) atlas?.mark(candidate, gold);
  }
  atlas?.mark(capture, cyan);
  atlas?.fly(precise ? candidate : capture, precise ? 1.52 : 1.18);
  if (atlas) {
    add("button", "Show capture").onclick = () => atlas?.fly(capture, 1.65);
    if (precise)
      add("button", "Show candidate").onclick = () =>
        atlas?.fly(candidate, 1.65);
  }
  const record = add("details", "");
  add("summary", "Inspect all " + trace.steps.length + " steps", record);
  const list = add("ol", "", record);
  for (const step of trace.steps) {
    const row = add("li", "", list);
    add(
      "strong",
      step.id + " · " + (step.source || step.kind).replaceAll("_", " ") + " ",
      row,
    );
    row.append(step.summary || step.kind);
    if (step.cites?.length) add("small", "Cites " + step.cites.join(", "), row);
  }
  $("reading").scrollTop = 0;
  announce($("answer").textContent + ". Recorded capture in " + capture.label);
}
function announce(message) {
  $("announce").textContent = message;
}
async function choose(index) {
  const entry = entries[index];
  const id = openCase(entry.photo, "Recording " + pad(index + 1), index);
  try {
    const trace = await loader.load(entry.file);
    if (
      trace &&
      (!Array.isArray(trace.final.candidates) ||
        trace.subject !== entry.subject)
    )
      throw Error();
    if (id !== revision || !trace) return;
    const progress = add("progress", "");
    const clue = add("p", "");
    const skip = add("button", "Show result →");
    let elapsed = 0;
    const steps = trace.steps.filter((s) => s.source === "observe");
    const finish = () => {
      if (id !== revision) return;
      animate = null;
      receipt(trace, entry);
    };
    skip.onclick = finish;
    animate = (dt) => {
      elapsed += dt;
      const t = elapsed / 4.2;
      if (motion.matches || t >= 1) {
        finish();
        return;
      }
      progress.value = t;
      clue.textContent =
        steps[Math.floor(t * 3)]?.summary || "Checking the available evidence…";
    };
  } catch {
    if (id !== revision) return;
    $("answer").textContent = "Recording unavailable";
    details.replaceChildren();
    add("button", "Try again").onclick = () => choose(index);
  }
}
function rail() {
  const remaining =
    gallery.scrollWidth - gallery.clientWidth - gallery.scrollLeft;
  $("prev").disabled = gallery.scrollLeft <= 1;
  $("next").disabled = remaining <= 1;
}
for (const [key, dir] of [
  ["prev", -1],
  ["next", 1],
]) {
  $(key).onclick = () =>
    gallery.scrollBy({
      left: dir * innerWidth * 0.72,
      behavior: motion.matches ? "instant" : "smooth",
    });
}
gallery.onscroll = rail;
window.addEventListener("resize", () => {
  atlas?.resize();
  rail();
});
async function load() {
  gallery.replaceChildren();
  try {
    [entries, captures] = await Promise.all([
      json("/traces/index.json"),
      json("/captures.json"),
    ]);
    if (
      !entries.length ||
      entries.some(
        (e) => !captures[e.subject] || !/^\/photos\/[\w-]+\.jpg$/.test(e.photo),
      )
    )
      throw Error();
    $("count").textContent = pad(entries.length);
    entries.forEach((entry, i) => {
      const button = add("button", "", gallery);
      button.className = "photo";
      button.setAttribute("aria-label", "Investigate photograph " + (i + 1));
      button.setAttribute("aria-pressed", "false");
      const img = add("img", "", button);
      img.alt = "";
      img.src = entry.photo;
      add("span", pad(i + 1), button);
      button.onclick = () => choose(i);
    });
  } catch {
    add("button", "Reload investigations", gallery).onclick = load;
  }
  rail();
}
load();

let typing = [];
function ambient() {
  typing.forEach((line) => line.stop());
  document.querySelector(".field-typed").replaceChildren();
  typing = mountTyping();
}
motion.addEventListener("change", ambient);
document.fonts
  .load('13px "IBM Plex Mono"')
  .catch(() => [])
  .then(() => {
    mountField();
    ambient();
  });

const regions = () => json("/regions.json");
$("about").onclick = async () => {
  $("info").showModal();
  try {
    const { metrics: m } = await regions();
    $("metrics").textContent =
      "On " +
      m.test.toLocaleString("en-US") +
      " held-out photos, the first choice matched the region " +
      percent(m.accuracy) +
      " of the time. Only " +
      m.accepted +
      " cleared the " +
      percent(m.cutoff) +
      " threshold. Of those, " +
      percent(m.accepted_accuracy) +
      " matched. The median distance to the predicted region centre was " +
      Math.round(m.accepted_median_km) +
      " km in that group.";
  } catch {
    $("metrics").textContent = "Evaluation unavailable.";
  }
};
$("enlarge").onclick = () => {
  $("viewer").querySelector("img").src = $("subject").src;
  $("viewer").showModal();
};
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
}
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !finishFlight &&
    !document.querySelector("dialog[open]") &&
    !$("case").hidden
  )
    home();
});
function prediction(scores, { cells, metrics }) {
  if (scores.length !== names.length || !scores.every(Number.isFinite))
    throw Error();
  const ranking = scores
    .map((score, i) => ({
      score,
      name: names[i],
      lat: cells[i][0],
      lon: cells[i][1],
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const best = ranking[0],
    confident = best.score >= metrics.cutoff;
  $("answer").textContent = confident ? best.name : "No clear region";
  $("kind").textContent = "On this device · 48 regions";
  details.replaceChildren();
  add(
    "p",
    confident
      ? "A broad estimate. The ring marks the region’s centre."
      : "All scores fell below " +
          percent(metrics.cutoff) +
          ". Try a street scene with distinctive buildings or road markings.",
  );
  const locate = (place) => {
    atlas?.clear();
    atlas?.mark(place, gold, true);
    atlas?.fly(place, 1.42);
  };
  if (confident) locate(best);
  for (const place of ranking) {
    const row = add(
      atlas ? "button" : "p",
      place.name + " · " + percent(place.score),
    );
    row.className = "region";
    row.style.setProperty("--score", percent(place.score));
    if (atlas) row.onclick = () => locate(place);
  }
  add(
    "p",
    "Scores describe visual similarity to the training regions. No GPS data was used.",
  );
  announce($("answer").textContent);
}
async function analyse(file) {
  const valid =
    /^image\/(jpeg|png|webp|avif)$/.test(file.type) &&
    file.size <= 20 * 1024 ** 2;
  const url = valid ? URL.createObjectURL(file) : null;
  const id = openCase(url, "On this device");
  preview = url;
  const fail = (message) => {
    if (id !== revision) return;
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    $("answer").textContent = "Couldn’t analyse this photo";
    details.replaceChildren();
    add("p", message);
    add("button", "Choose another photo").onclick = () => $("file").click();
  };
  if (!valid) {
    $("enlarge").hidden = true;
    $("subject").removeAttribute("src");
    fail("Choose a JPEG, PNG, WebP or AVIF up to 20 MB.");
    return;
  }
  try {
    const bitmap = await createImageBitmap(file);
    if (id !== revision) {
      bitmap.close();
      return;
    }
    const size = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      160,
      160,
    );
    bitmap.close();
    const pixels = ctx.getImageData(0, 0, 160, 160).data;
    const data = new Uint8Array(160 * 160 * 3);
    for (let i = 0, j = 0; i < pixels.length; i++)
      if (i % 4 !== 3) data[j++] = pixels[i];
    const loading = add("p", "Loading the model on this device…");
    let loaded = 0;
    const offline = () =>
      fail(
        "The local model couldn’t load. Check your connection and try again.",
      );
    worker = new Worker(new URL("./inference.js", import.meta.url), {
      type: "module",
    });
    const job = worker;
    timer = setTimeout(offline, 180000);
    job.onerror = offline;
    job.onmessage = async (e) => {
      if (job !== worker) return;
      if (e.data.loaded) {
        loaded += e.data.loaded;
        clearTimeout(timer);
        timer = setTimeout(offline, 90000);
        loading.textContent =
          "Loading on this device · " + (loaded / 1e6).toFixed(1) + " MB";
        return;
      }
      try {
        if (!e.data.scores) throw Error();
        const meta = await regions();
        if (job !== worker) return;
        clearTimeout(timer);
        job.terminate();
        worker = null;
        prediction(e.data.scores, meta);
      } catch {
        offline();
      }
    };
    job.postMessage(data, [data.buffer]);
  } catch {
    $("enlarge").hidden = true;
    fail("This file couldn’t be opened. Try a different photograph.");
  }
}
for (const button of document.querySelectorAll(".upload"))
  button.onclick = () => $("file").click();
$("file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file) analyse(file);
};
