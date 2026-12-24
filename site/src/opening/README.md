# The opening sequence

The intro runs from Earth through Manhattan, into an apartment and onto a laptop. The laptop screen contains the live page. At the end, that page fills the viewport and becomes interactive. Skip and Escape return directly to the page.

## Render pipeline

The published film combines an Earth render, saved Google Photorealistic 3D Tiles footage and a Blender apartment. The six-second room and four-second exterior approach share a lighting setup and meet at the same camera pose. The final laptop screen becomes the live page.

## Present the published version

```sh
npm run assets:fetch
npm run assets:check
npm run check
npm run build
npm run preview
```

The asset fetch restores the checksum-locked published film and textures. It
does not call a model or map API or generate new media. The portal check uses
the screen track in the tracked public manifest, so it needs no ignored render
inputs. The full native render pipeline below is separate from presentation.

## Rebuild the flight locally

Run from the repository root on a Mac with Blender 4.5.3's bpy module,
Metal, Georgia Bold, Chrome for Testing and FFmpeg. The original plates,
camera.json and scene assets live in the ignored site/media/continuous
directory. These commands reuse that local material without contacting the
imagery service. A fresh clone can present the film without those inputs.

```sh
mkdir -p output
node site/scripts/dawn-orbit.mjs --full
python3.11 site/scripts/soho.py --width 1280 --samples 16 --frames 52:240 --prefix soho
python3 site/scripts/assemble-soho.py --preview
python3 site/scripts/assemble-soho.py
```

The renderer resumes existing soho frames. Archive those PNGs first if
changing geometry, lights or camera. Inspect output/approach.mp4 for the
roofline and window entry. Check output/intro.mp4 and output/compact.mp4
for the room. The panel is empty in standalone video. Browser playback
puts the working page inside it.

The timeline has 108 orbit frames, 198 descent frames, 96 approach frames
and 144 room frames at 24 fps. The facade enters over the city at frame 358.
The screen track starts at frame 402. All frame numbers start at zero.

```sh
python3 site/scripts/assemble-soho.py --publish
cd site
npm run assets:check && npm run check && npm run build
npm run check:browser
COMPACT=1 npm run check:browser
```

The publish flag writes local files only. Stage both hash-named films
explicitly with git add -f, retire the previous pair and include the cover,
intro.json and presentation-assets.json. After review, scripts/deploy.sh
builds locally, validates asset references and pushes to gh-pages.

## City rendering and credits

`render-city-bridge.mjs` renders the descent and exterior background. `soho.py` renders the apartment facade with transparency. These tools do not extract Google's meshes. A map render requires an enabled Map Tiles API key and a same-day check of the account's no-cash billing condition. The CLI date flag records that check; it does not establish billing status by itself. Keys stay in an ignored environment file.

Map provider metadata is retained with the local render outputs. The published film has no bottom text overlay. See [Google's Map Tiles policies](https://developers.google.com/maps/documentation/tile/policies). Native scene asset sources and licences are recorded in `scripts/scene-assets.json`.

## Live laptop screen

`screen-portal.js` projects the existing page into the laptop's four screen corners using the exported camera track. It moves the actual DOM nodes, including the WebGL canvas, into a temporary stage. A matching hole in the video reveals them. The final transform becomes the viewport's identity transform, then the nodes return to their original positions.

The manifest carries the two film paths, duration and screen track. Missing assets, load errors, stalled playback and timeouts return control to the page. Reduced-motion preferences bypass the film.
