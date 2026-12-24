"""Join the native renders using the frame clock shared by the browser.
Run after dawn-orbit.mjs --full and soho.py --width 1280 --samples 16 --frames 52:240 --prefix soho.
Use --publish to install both checked encodes and refresh asset hashes.
"""

import argparse
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

site = Path(__file__).resolve().parents[1]
out = site.parent / "output"
public = site / "public"
plates = site / "media/continuous/exterior-rebuild-1"
args = argparse.ArgumentParser()
args.add_argument("--publish", action="store_true")
args.add_argument("--preview", action="store_true", help="Render only the approach")
options = args.parse_args()
if options.preview and options.publish:
    args.error("Preview cannot be published")
fps = 24
start = 108 + 198 + 96
track = json.loads((out / "soho-screen.json").read_text())
assert len(track) == 144
end = 96 if options.preview else 240
for i in range(52, end):
    if not (out / f"soho-{i:03}.png").is_file():
        raise FileNotFoundError(f"Missing loft frame {i}")


def sequence(path, number=1):
    return ["-framerate", "24", "-start_number", str(number), "-i", path]


def encode(name, filters, flags, size):
    path = out / (name + ".mp4")
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-y",
            "-loglevel",
            "error",
            "-i",
            out / "orbit.mp4",
            *sequence(plates / "descent-%04d.png"),
            *sequence(plates / "city-%04d.png"),
            *sequence(out / "soho-%03d.png", 52),
            "-filter_complex",
            filters,
            "-map",
            "[film]",
            "-an",
            "-c:v",
            "libx264",
            "-threads",
            "5",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            *flags,
            path,
        ],
        check=True,
        timeout=360,
    )
    metadata = subprocess.check_output(
        [
            "ffprobe",
            "-loglevel",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,nb_frames,r_frame_rate",
            "-of",
            "json",
            path,
        ],
        timeout=15,
    )
    stream = json.loads(metadata)["streams"][0]
    assert (stream["width"], stream["height"]) == size
    assert stream["r_frame_rate"] == "24/1"
    assert int(stream["nb_frames"]) == 108 + 198 + end, stream
    print(name, stream, path.stat().st_size)
    return path


# The facade enters the frame from below. Composite only where the Cycles
# camera sees through to the city. Continue the same camera into the room.
graph = """
[0:v]fps=24,format=yuv420p[earth];
[1:v]trim=end_frame=198,format=yuv420p[descent];
[2:v]split[early][late];
[early]trim=end_frame=52,format=yuv420p[city];
[late]trim=start_frame=52:end_frame=96,setpts=PTS-STARTPTS[block];
[3:v]trim=end_frame=END,split[raw][mask];
[mask]alphaextract[alpha];
[raw]curves=master='0/.014 .11/.08 .32/.24 .65/.59 .88/.86 1/.977':r='0/0 .45/.488 1/1':b='0/.012 .42/.345 1/.945',vignette=PI/5.4,noise=alls=3:allf=t+u[gold];
[gold][alpha]alphamerge,split[front][back];
[front]trim=end_frame=44[facade];
[block][facade]overlay=shortest=1[window];
[back]trim=start_frame=44,setpts=PTS-STARTPTS,format=yuv420p[room];
[earth][descent][city][window][room]concat=n=5:v=1:a=0,setsar=1,setpts=N/(24*TB)"""
if options.preview:
    graph = (
        graph.replace("split[front][back]", "null[front]")
        .replace(
            "[back]trim=start_frame=44,setpts=PTS-STARTPTS,format=yuv420p[room];", ""
        )
        .replace("[room]concat=n=5", "concat=n=4")
    )
graph = graph.replace("END", str(end - 52))
full = encode(
    "approach" if options.preview else "intro",
    graph + "[film]",
    ["-crf", "19", "-preset", "fast" if options.preview else "slow"],
    (1280, 720),
)
if options.preview:
    raise SystemExit()
compact = encode(
    "compact",
    graph + ",scale=768:432:flags=lanczos[film]",
    ["-crf", "25", "-maxrate", "1200k", "-bufsize", "1700k", "-preset", "slow"],
    (768, 432),
)
if options.publish:
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-y",
            "-i",
            out / "orbit.mp4",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            public / "opening/cover.jpg",
        ],
        check=True,
        timeout=30,
    )
    lock = site / "presentation-assets.json"
    metadata = json.loads(lock.read_text())
    manifest = {
        "seconds": (start + len(track)) / fps,
        "portal": {"fps": fps, "start": start / fps, "frames": track},
    }
    assets = ["opening/cover.jpg", "plex.ttf", "plex-license.txt"]
    for key, source in (("src", full), ("compact", compact)):
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        path = f"opening/{source.stem}-{digest[:10]}.mp4"
        shutil.copyfile(source, public / path)
        manifest[key] = "/" + path
        assets.append(path)
    files = [
        f
        for f in metadata["files"]
        if f["path"] not in assets
        and not f["path"].startswith(("opening/intro-", "opening/compact-"))
    ]
    for path in assets:
        data = (public / path).read_bytes()
        files.append(
            {
                "path": path,
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "tracked": True,
            }
        )
    metadata["files"] = files
    lock.write_text(json.dumps(metadata, indent=2) + "\n")
    (public / "opening/intro.json").write_text(
        json.dumps(manifest, separators=(",", ":")) + "\n"
    )
