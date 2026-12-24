import { ScreenPortal } from "./screen-portal.js";

// One decoder owns the first frame, the flight and the moving screen track.
// Never swap between a live globe and a different rendered Earth on entry.
const template = document.getElementById("intro").cloneNode(true);
export function startFlight({ motion, onClose, replay = false }) {
  const page = document.querySelector("#ui"),
    canvas = document.querySelector("#stage");
  const previous = document.activeElement;
  const root = document.getElementById("intro") || template.cloneNode(true);
  root.hidden = false;
  const video = root.querySelector("video"),
    enter = root.querySelector(".enter"),
    skip = root.querySelector(".skip");
  let started = false,
    closed = false,
    portal,
    manifest,
    watch,
    lastTime = -1,
    advanced = performance.now();
  const controller = new AbortController();
  const signal = controller.signal;
  function finish() {
    if (closed) return;
    closed = true;
    controller.abort();
    clearInterval(watch);
    video.pause();
    portal?.finish();
    root.remove();
    if (video.src.startsWith("blob:")) URL.revokeObjectURL(video.src);
    video.removeAttribute("src");
    video.load();
    page.inert = canvas.inert = false;
    document.body.classList.remove("cinema");
    if (previous?.isConnected && previous !== document.body)
      previous.focus({ preventScroll: true });
    onClose();
  }
  function begin() {
    if (closed || started || !manifest) return;
    started = true;
    const film = root.querySelector(".film");
    const offset = film.getBoundingClientRect().top;
    if (video.readyState < 2) skip.firstChild.textContent = "Loading · Skip ";
    root.classList.add("playing");
    film.animate([{ translate: "0 " + offset + "px" }, { translate: "0 0" }], {
      duration: 850,
      easing: "ease-out",
    });
    root.querySelector(".titles").inert = true;
    root.focus({ preventScroll: true });
    portal = new ScreenPortal(video, manifest.portal);
    advanced = performance.now();
    video.playbackRate = 1.3;
    video.play().catch(() => {
      if (!document.hidden) finish();
    });
  }
  document.body.append(root);
  document.body.classList.add("cinema");
  page.inert = canvas.inert = true;
  enter.disabled = true;
  root.tabIndex = -1;
  root.focus({ preventScroll: true });
  skip.onclick = finish;
  enter.onclick = begin;
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        e.key === "Enter" &&
        document.activeElement === root &&
        !enter.disabled
      )
        begin();
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
      }
      if (e.key === "Tab") {
        e.preventDefault();
        (started || enter.disabled || document.activeElement === enter
          ? skip
          : enter
        ).focus();
      }
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      advanced = performance.now();
      if (started && !document.hidden && video.paused && !video.ended)
        video.play().catch(finish);
    },
    { signal },
  );
  video.onended = video.onerror = finish;
  video.onwaiting = () => {
    if (started) skip.firstChild.textContent = "Buffering · Skip ";
  };
  video.onplaying = () => {
    skip.firstChild.textContent = "Skip intro ";
  };
  video.onprogress = () => {
    advanced = performance.now();
    if (!started && enter.disabled && video.buffered.length && video.duration) {
      const percent = Math.floor(
        (100 * video.buffered.end(video.buffered.length - 1)) / video.duration,
      );
      enter.firstChild.textContent = "Loading " + percent + "% ";
    }
  };
  video.onloadedmetadata = () => {
    if (!closed && !started) {
      enter.disabled = false;
      enter.firstChild.textContent = "Start flight ";
    }
  };
  video.onloadeddata = () => {
    if (closed) return;
    root.classList.add("decoded");
    enter.disabled = false;
    enter.firstChild.textContent = "Start flight ";

    if (replay && !started) begin();
  };
  video.ontimeupdate = () => {
    if (!manifest) return;
    const u = Math.min(
      1,
      Math.max(0, (video.currentTime - manifest.portal.start + 4) / 4),
    );
    video.playbackRate = 1 + 0.3 * (1 - u * u * (3 - 2 * u));
  };
  watch = setInterval(() => {
    if (
      document.hidden ||
      video.currentTime !== lastTime ||
      (!started && !enter.disabled)
    ) {
      advanced = performance.now();
      lastTime = video.currentTime;
    } else if (performance.now() - advanced > 14000) {
      if (started) skip.firstChild.textContent = "Buffering · Skip ";
      else enter.firstChild.textContent = "Still loading ";
    }
  }, 500);
  const fetchStart = performance.now();
  fetch("/opening/intro.json", { signal, cache: "no-cache" })
    .then((r) => r.json())
    .then(async (data) => {
      if (closed) return;
      if (
        !/^\/opening\/intro-[a-f0-9]+\.mp4$/.test(data.src) ||
        !data.portal?.frames?.length
      )
        throw Error();
      manifest = data;
      video.muted = true;
      const frame = () => {
        const height = Math.max(innerHeight, (innerWidth * 9) / 16);
        const portrait = innerWidth <= 760 && innerHeight > innerWidth;
        const ratio = portrait
          ? Math.min(innerWidth * 0.86, innerHeight * 0.44)
          : Math.min(innerWidth * 0.47, innerHeight * 0.78);
        video.style.setProperty("--scale", ratio / (height * 0.77));
        video.style.setProperty("--width", (height * 16) / 9 + "px");
      };
      frame();
      window.addEventListener("resize", frame, { signal });
      const connection = navigator.connection;
      const slow =
        performance.now() - fetchStart > 1250 ||
        connection?.saveData ||
        (connection?.downlink > 0 && connection.downlink < 9);
      // Choose once, before playback. Never switch cameras mid-flight.
      if (slow && /^\/opening\/compact-[a-f0-9]+\.mp4$/.test(data.compact)) {
        const response = await fetch(data.compact, { signal });
        if (!response.ok) throw Error();
        const length = Number(response.headers.get("content-length"));
        const reader = response.body.getReader();
        const chunks = [];
        let received = 0;
        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          advanced = performance.now();
          if (length > 0)
            enter.firstChild.textContent =
              "Loading " +
              Math.min(99, Math.floor((100 * received) / length)) +
              "% ";
        }
        if (closed) return;
        video.src = URL.createObjectURL(
          new Blob(chunks, { type: "video/mp4" }),
        );
      } else video.src = data.src;
    })
    .catch(finish);
  motion.addEventListener("change", finish, { signal });
  return finish;
}
