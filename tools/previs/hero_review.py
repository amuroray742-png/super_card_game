"""Mix and compare the hero pickup. Run with a directory of im-0841.png … im-1080.png and an output directory."""

from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np
from imageio_ffmpeg import get_ffmpeg_exe
from scipy.io.wavfile import write

import review

SOURCE = Path(__file__).resolve().parents[2] / "artifacts/opening-cg-v2-kling-480p-clean.mp4"
FFMPEG = [get_ffmpeg_exe(), "-nostdin", "-loglevel", "error", "-n"]
START = 35
DURATION = 10
FRAMES = range(841, 1081)


def soundtrack():
    # Keep the original strike and the music on their existing beats.
    raw = subprocess.check_output(
        FFMPEG
        + [
            "-ss",
            str(START),
            "-i",
            SOURCE,
            "-t",
            str(DURATION),
            "-vn",
            "-ar",
            str(review.HZ),
            "-ac",
            "2",
            "-f",
            "f32le",
            "-",
        ]
    )
    music = np.frombuffer(raw, dtype="<f4").reshape(-1, 2).astype(float)
    review.mix.fill(0)
    review.rng.bit_generator.state = np.random.default_rng(888).bit_generator.state
    # Footfall, the drag of the rear boot and the sudden stop before the counter.
    review.impact(0.86, 93, 0.105)
    review.impact(1.958, 52, 0.21)
    review.breeze(2.10, 0.43, 200, 3400, 0.090, pan=-0.40)
    for _ in range(18):
        review.breeze(review.rf(2.17, 2.50), 0.064, 870, 4100, review.rf(0.017, 0.048), "hit", -0.4)
    review.impact(2.465, 87, 0.14)
    # The claw rolls off the right end of the blade. Leave room for the flag wipe.
    review.breeze(2.73, 0.57, 95, 940, 0.22, pan=0.1)
    review.breeze(2.93, 0.42, 1100, 5000, 0.095, pan=0.5)
    review.chime(3.053, 587, 0.094, 0.38)
    review.impact(3.077, 68, 0.21)
    review.breeze(4.46, 0.79, 128, 1850, 0.079, pan=-0.28)
    assert len(music) == DURATION * review.HZ
    music += review.mix[: len(music)]
    music[:2205] *= np.linspace(0, 1, 2205)[:, None]
    music[-4410:] *= np.linspace(1, 0, 4410)[:, None]
    return (music * (29500 / max(1, abs(music).max()))).astype(np.int16)


def encode(frames, dest):
    frames, dest = Path(frames).resolve(), Path(dest).resolve()
    dest.mkdir(exist_ok=True, parents=True)
    portrait = dest / "hero-take.mp4"
    comparison = dest / "hero-compare.mp4"
    for f in FRAMES:
        path = frames / f"im-{f:04d}.png"
        if not path.is_file():
            raise FileNotFoundError(path)
    font = Path("C:/Windows/Fonts/msyh.ttc")
    if not font.is_file():
        raise FileNotFoundError(font)
    video = ["-c:v", "libx264", "-preset", "fast", "-crf", "16", "-movflags", "+faststart", "-t", str(DURATION)]
    with tempfile.TemporaryDirectory() as tmp:
        cue = Path(tmp) / "mix.wav"
        write(cue, review.HZ, soundtrack())
        subprocess.run(
            FFMPEG
            + [
                "-framerate",
                "24",
                "-start_number",
                str(FRAMES.start),
                "-i",
                frames / "im-%04d.png",
                "-i",
                cue,
                "-map",
                "0:v",
                "-map",
                "1:a",
                "-vf",
                "eq=contrast=1.065:saturation=1.04,vignette=PI/6,format=yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            ]
            + video
            + [portrait],
            check=True,
        )
    layout = (
        "[0:v]setpts=PTS-STARTPTS,scale=540:960,setsar=1[a];[1:v]setpts=PTS-STARTPTS,setsar=1[b];"
        "[a][b]xstack=inputs=2:layout=0_0|548_0:fill=0x10171b,pad=1088:1024:0:64:color=0x10171b,"
        "drawtext=fontfile=msyh.ttc:text='原样片   /   可灵 4.5':x=20:y=17:fontsize=24:fontcolor=0xb5c7d4,"
        "drawtext=fontfile=msyh.ttc:text='正面接爪   /   Blender 动作预演':x=568:y=17:fontsize=24:fontcolor=0xf1bf72,"
        "format=yuv420p[v]"
    )
    subprocess.run(
        FFMPEG
        + [
            "-ss",
            str(START),
            "-i",
            SOURCE,
            "-i",
            portrait,
            "-filter_complex",
            layout,
            "-map",
            "[v]",
            "-map",
            "1:a",
            "-c:a",
            "copy",
            "-fps_mode",
            "cfr",
            "-r",
            "24",
        ]
        + video
        + [comparison],
        cwd=font.parent,
        check=True,
    )


if __name__ == "__main__":
    encode(*sys.argv[1:])
