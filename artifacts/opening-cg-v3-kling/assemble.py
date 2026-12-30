"""本地剪辑《待旦》收帆。raw/ 下三段可灵样片依次命名为 A、B、C.mp4。"""
from pathlib import Path
import os
import subprocess
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from imageio_ffmpeg import get_ffmpeg_exe

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
os.chdir(HERE)
sys.path.insert(0, str(ROOT / "tools" / "previs"))
import review_v3
import review

FF = get_ffmpeg_exe()
WORK = Path("work")
WORK.mkdir(exist_ok=True)
HZ = review.HZ
LENGTHS = [25, 18, 17]
FILES = [Path("raw") / (x + ".mp4") for x in "ABC"]
MUSIC = Path(os.getenv("SGW_AUDIO_LAB", Path.home() / "sgw-audio-lab")) / "loops/battle-a0.wav"


def ff(*args, read=False):
    p = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-nostdin", *map(str, args)],
                       check=True, stdout=subprocess.PIPE if read else None)
    return p.stdout


def decode(path, start=0, length=60):
    pcm = ff("-ss", start, "-i", path, "-vn", "-t", length, "-ac", "2", "-ar", HZ,
             "-f", "f32le", "-", read=True)
    return np.frombuffer(pcm, dtype="<f4").reshape(-1, 2)


def env(length, pairs):
    x, y = zip(*pairs)
    return np.interp(np.arange(length) / HZ, x, y).astype("f")[:, None]


def rms(x):
    return np.sqrt(np.mean(x * x) + 1e-10)


def inspect(src, name, start, length, fps=2, cols=10, w=128):
    count = int(length * fps + .5)
    rows = (count + cols - 1) // cols
    ff("-y", "-ss", start, "-i", src, "-an", "-vf",
       f"fps={fps},trim=end_frame={count},scale={w}:-2,tile={cols}x{rows}:padding=1",
       "-frames:v", "1", "-q:v", "2", WORK / f"{name}.jpg")


def analyse(src):
    duration = LENGTHS[FILES.index(src)]
    p = subprocess.run([FF,"-hide_banner","-i",str(src)], stderr=subprocess.PIPE)
    for l in p.stderr.decode("utf-8", "replace").splitlines():
        if "Duration" in l or "Stream #" in l:
            print(l[:210])
    inspect(src, src.stem, 0, duration)
    # Detect abrupt cuts by downsampled luma changes.
    lum = ff("-i", src, "-vf", "fps=24,scale=48:84", "-pix_fmt", "gray", "-an",
             "-f", "rawvideo", "-", read=True)
    x = np.frombuffer(lum, dtype="uint8").astype("f").reshape(-1, 84, 48)
    changes = abs(np.diff(x, axis=0)).mean(axis=(1,2))
    cuts = []
    for i in np.argsort(-changes):
        if changes[i] < 15 or len(cuts) == 15:
            break
        if all(abs(i-j) > 6 for j in cuts):
            cuts.append(i)
    print(src.stem, len(x), "frames, cuts", " ".join(f"{(i+1)/24:.2f}({changes[i]:.0f})" for i in sorted(cuts)))
    if b"Audio:" in p.stderr:
        native = decode(src)
        print("native levels per second (dBFS)", [round(20*np.log10(rms(t))) for t in np.array_split(native, duration)])


def prepare():
    # Preserve the V3 caption styles, dialogue-free sound bed and timings.
    (WORK / "story.ass").write_text(review_v3.CUES, encoding="utf8")
    if not (WORK / "foley.wav").exists():
        wavfile.write(WORK / "foley.wav", HZ, review_v3.score())


def music_bed():
    if not (WORK / "strings.wav").exists():
        # Keep a lossless excerpt of the instrumental, excluding the dance section.
        ff("-n", "-i", MUSIC, "-ar", HZ, "-ac", 2, "-t", 36.78, "-c:a", "pcm_s16le", WORK / "strings.wav")
    m = np.zeros((HZ*60, 2), dtype="f")
    # Accent the arrival, release, flag strike and counterattack every four bars.
    lead = round(23.82 * HZ)
    part = decode(WORK / "strings.wav", 0, 36.18)
    m[lead:lead+len(part)] = part
    m *= env(len(m), [(23.82,0), (24.6,.21), (27,.28), (29.7,.47), (30.7,.51),
                      (30.98,.055), (31.3,.08), (33.7,.53), (35.6,.39), (37.45,.18),
                      (38.33,.06), (39.75,.34), (40.6,.4), (42.95,.46), (45.7,.37),
                      (46.05,.68), (48.9,.58), (50,.74), (53.2,.67), (54.5,.78),
                      (57.9,.64), (59.4,.32), (59.93,0)])
    return m


# Timeline coordinates are in seconds. The original clips stay unmodified.
FPS = 24
# Exclusive out points. The first frame of B and first two of C are reference sheets.
# These three trims leave exactly 1440 frames. Keep the original cadence for every shot.
EDITS = [(0, 601), (1, 433), (2, 409)]
ANCHORS = [(0, 0), (4.25, 4.25), (7.5, 7.58), (11,11.04), (14.5,14.58),
           (17,17.08), (19.165,20.21), (21.5,21.625), (23.678,23.05), (25,25),
           (29.75,29.71), (31.52,30.5), (32,31.04), (33.684,34.04), (35.38,35.58),
           (36.25,36.21), (38.417,38.38), (39.9167,40.125), (41.9167,41.54),
           (43,43), (46,45.54), (47.4,47.4), (49.5,49.5), (52.25,52.21),
           (53.3333,53.79), (54.54,54.8), (55.5,55.5), (57.92,57.92), (60,60)]


def charge_steps():
    # Stagger the weight and distance of the ranks using the boots from the ladder.
    bed = np.zeros((60*HZ, 2), dtype="f")
    boots = [decode(FILES[0], s, .26) for s in (.34, .85, 1.52)]
    rng = np.random.default_rng(1021)
    for rank in range(4):
        stride = .358 + rng.uniform(-.021,.018)
        for i,t in enumerate(np.arange(49.52+rank*.063, 59.65, stride)):
            sample = boots[(i + 2*rank) % 3]
            src = sample[np.arange(0, len(sample), rng.uniform(.72,1.12)).astype(int)]
            start = int((t+rng.uniform(-.028,.028))*HZ)
            n = min(len(src), len(bed)-start)
            pan = rng.uniform(-.74,.74)
            scale = (.029 / (1+.52*rank)) * (1 if i%2==0 else .81)
            fade = env(n, [(0,0),(.015,1),(.11,.97),(n/HZ,0)])
            bed[start:start+n] += src[:n]*fade*scale/rms(src)*np.sqrt([1-pan,1+pan])
    bed *= env(len(bed), [(49.5,.62),(50.4,1),(52.17,.84),(52.42,.13),
                          (54.76,.15),(55.57,1),(57.45,.69),(59.8,0)])
    return sosfilt(butter(2,[46,2600],fs=HZ,btype="bandpass",output="sos"),bed,axis=0).astype("f")


def sync_guide(guide):
    orig, new = zip(*ANCHORS)
    frames = np.arange(60 * HZ)
    src = np.interp(frames, np.array(new)*HZ, np.array(orig)*HZ)
    return np.stack([np.interp(src, frames, v) for v in guide.T], axis=1).astype("f")


def game():
    # Keep every picture packet. Only use instrumental music and synthesized effects in-game.
    target = ROOT / "public/opening/daidan-v3-60s.mp4"
    source = HERE / target.name
    if not source.exists():
        source = target
    if not source.is_file():
        raise FileNotFoundError("请先用 render 生成带字幕的 60 秒样片")
    score = review_v3.score("music").astype("f") / 32768
    effects = review_v3.score("sfx").astype("f") / 32768
    music = score * env(len(score), [(0,.46),(21,.46),(25,.35),(30,.19),(60,.18)]) + music_bed()
    sfx = sync_guide(effects) * env(len(score), [
        (0,.62),(4,.63),(5,1.25),(10,1.25),(11,.65),(24,.62),(29,.61),
        (30.91,.52),(31,.8),(31.5,.68),(37,.64),(38.3,.9),(40.3,.7),
        (45.52,.85),(47,.68),(49.55,.52),(53.7,.67),(56,.53),(60,.5)])
    fade = env(len(score), [(0,0),(.07,1),(59.55,1),(59.985,0)])
    for name, samples in (("music", music), ("sfx", sfx), ("mix", music + sfx)):
        stem = WORK / f"game-{name}.wav"
        wavfile.write(stem, HZ, (np.tanh(samples * fade * 1.49) * 30100).astype("<i2"))
        if name != "mix":
            ff("-y", "-i", stem, "-ac", 1, "-ar", 32000, "-b:a", "64k",
               ROOT / "public/audio" / f"opening-v3-{name}.mp3")
    # A clean checkout has just the published film. Never mux over the input file.
    output = WORK / "game-export.mp4"
    ff("-y", "-i", source, "-i", WORK / "game-mix.wav",
       "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
       "-movflags", "+faststart", output)
    output.replace(target)


def sound_mix():
    # Re-time just the guide effects between visual hits. The string pulse stays steady.
    guide = decode(WORK / "foley.wav")
    foley = sync_guide(guide)
    foley *= env(len(guide), [(0,.48),(4.3,.39),(5.18,.065),(9.28,.055),(9.57,.38),
                               (11,.46), (17,.34), (22,.36),
                               (25,.38), (30,.23), (32,.36), (34,.32), (36,.2),
                               (38,.29), (40,.34), (43,.24), (46,.30), (48,.17),
                               (53,.27), (56,.18), (58,.30), (60,.24)])
    ambience = np.zeros_like(guide)
    cursor = 0
    for path, (a,b) in zip(FILES, EDITS):
        seconds = (b-a)/FPS
        x = decode(path, a/FPS, seconds)
        x = sosfilt(butter(2, 32, "highpass", fs=HZ, output="sos"), x, axis=0).astype("f")
        at = round(cursor*HZ/FPS)
        cursor += b-a
        n = round(cursor*HZ/FPS)-at
        x = x[:n]
        x *= min(2.4, (.067 if at == 0 else .088) / rms(x))
        x *= env(len(x), [(0,0), (.035 if at==0 else .09,1), (seconds-.14,1), (seconds,0)])
        ambience[at:at+len(x)] = x
        # A short outdoor echo outlives the picture cut.
        for dt, gain in ((.087,.11),(.146,.062),(.227,.032)):
            start = at + int(dt*HZ)
            tail = ambience[start:start+len(x)]
            tail += gain * x[:len(tail), ::-1]
    # Avoid generated shouts; bridge them with the original V3 feet and arrow effects.
    ambience *= env(len(guide),[(0,1),(10.9,1),(11.24,.63),(14.5,.67),(14.7,1),
                              (30.56,1),(30.88,.53),(31,1.14),(31.27,1),
                              (33.48,1),(33.67,.04),(34.48,.04),(34.56,1),
                              (38.53,1),(38.79,.38),(39.83,.55),(40.04,1),
                              (47.71,1),(47.83,.06),(48.5,.06),(48.69,1),
                              (49.60,1),(49.79,0),(52.15,0),(52.27,1),
                              (53.11,1),(53.23,0),(53.64,0),(53.72,.82),
                              (55.23,1),(55.52,.0),(57.99,.0),(58.63,.5),(60,.26)])
    foley *= env(len(guide),[(49,1),(49.75,2.3),(52.17,2.2),(52.43,1),(54.9,1),
                             (55.5,2.1),(58.4,1.8),(59.4,1)])
    master = foley + ambience + music_bed() + charge_steps()
    master *= env(len(master), [(0,0),(.07,1), (59.55,1),(59.985,0)])
    wavfile.write(WORK / "mix.wav", HZ, (np.tanh(master*1.49)*30100).astype("<i2"))


def render():
    prepare()
    sound_mix()
    chain = []
    args = []
    assert sum(b-a for a,b in EDITS) == 60*FPS
    for i,(path,(a,b)) in enumerate(zip(FILES,EDITS)):
        args.extend(["-i",path])
        chain.append(f"[{i}:v]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS,"
                     f"setsar=1,format=yuv420p[part{i}]")
    chain.append("[part0][part1][part2]concat=n=3:v=1:a=0,settb=1/24,setpts=N,split=3[base][glow][grit]")
    # Carry the light and dust across the edits using the footage itself.
    chain.append("[glow]trim=start_frame=596:end_frame=601,setpts=N,crop=320:576:80:150,"
                 "scale=480:848,gblur=sigma=32,format=yuva420p,colorchannelmixer=aa=0.72,"
                 "fade=out:s=0:n=5:alpha=1,settb=1/24,setpts=N+601[light]")
    chain.append("[grit]trim=start_frame=1000:end_frame=1029,setpts=N,crop=292:334:40:244,"
                 "scale=480:848,gblur=sigma=16,format=yuva420p,colorchannelmixer=aa=0.84,"
                 "fade=in:s=0:n=16:alpha=1,fade=out:s=17:n=12:alpha=1,settb=1/24,setpts=N+1016[dust]")
    chain.append("[base][light]overlay=eof_action=pass:repeatlast=0[front]")
    chain.append("[front][dust]overlay=eof_action=pass:repeatlast=0,setsar=1[film]")
    chain.append("[film]split=2[clean][caption];[caption]ass=work/story.ass[v]")
    common = ["-map","3:a","-map_metadata","-1","-c:v","libx264","-preset","medium",
              "-crf","15","-pix_fmt","yuv420p","-color_primaries","bt709","-color_trc","bt709",
              "-colorspace","bt709","-r",FPS,"-c:a","aac","-b:a","192k","-movflags","+faststart","-t",60]
    ff("-y",*args,"-i",WORK / "mix.wav","-filter_complex",";".join(chain),
       "-map","[clean]",*common,"daidan-v3-clean.mp4","-map","[v]",*common,"daidan-v3-60s.mp4")


def compare():
    # Both movies start together at frame 1. The review uses the final mix only.
    labels = r"""[Script Info]
ScriptType: v4.00+
PlayResX: 980
PlayResY: 914
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Head,Microsoft YaHei,24,&H00E5E9ED,&H00FFFFFF,&HFF000000,&HFF000000,0,0,0,0,100,100,1.5,0,1,0,0,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:01:00.00,Head,,0,0,0,,{\pos(240,33)}Blender   /   动作预演
Dialogue: 0,0:00:00.00,0:01:00.00,Head,,0,0,0,,{\pos(740,33)\c&H9AD9EE&}待旦   /   可灵 4.5 样片
"""
    (WORK / "compare.ass").write_text(labels, encoding="utf8")
    ff("-y", "-i", "../opening-cg-v3-review.mp4", "-i", "daidan-v3-60s.mp4",
       "-filter_complex", "[0:v]scale=478:848,setsar=1,pad=500:848:0:0:0x11171a[l];"
       "[l][1:v]hstack=inputs=2,pad=980:914:0:66:0x11171a,ass=work/compare.ass[duo]",
       "-map", "[duo]", "-map", "1:a", "-c:v", "libx264", "-crf", "19", "-preset", "fast",
       "-pix_fmt", "yuv420p", "-c:a", "copy", "-t", 60, "-movflags", "+faststart",
       "daidan-v3-comparison.mp4")


if __name__ == "__main__":
    if "prepare" in sys.argv:
        prepare()
    if "inspect" in sys.argv:
        for path in FILES:
            if path.is_file() and (len(sys.argv)==2 or path.stem in sys.argv[2:]):
                analyse(path)
    if "render" in sys.argv:
        render()
    if "compare" in sys.argv:
        compare()
    if "game" in sys.argv:
        game()
