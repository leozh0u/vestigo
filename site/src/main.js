// Keep the frame-by-frame Blender pipeline independent from real-time playback.
if (new URLSearchParams(location.search).has("render")) {
  document.getElementById("intro").remove();
  const [{ Globe }, { installRenderMode }, { TraceLoader }] = await Promise.all(
    [
      import("./globe/globe.js"),
      import("./render-mode.js"),
      import("./sequence/loader.js"),
    ],
  );
  document.querySelector("#ui").hidden = true;
  document.querySelector(".field").style.opacity = ".35";
  const canvas = document.querySelector("#stage");
  canvas.classList.add("ready");
  const globe = new Globe(canvas);
  installRenderMode({
    globe,
    loadTrace: (file) => new TraceLoader().load(file),
  });
} else {
  await import("./app.js");
}
