"""ACE-Step 候选生成：每首三种配器方向 × 四个种子。可续跑，可在参数里指定候选名。"""
import os, sys, json, shutil, time
LAB = os.environ.get('SGW_AUDIO_LAB', r'C:\Users\wepie\sgw-audio-lab')
ROOT = os.path.join(LAB, 'ACE-Step-1.5')
sys.path.insert(0, ROOT); os.chdir(ROOT)
from acestep.handler import AceStepHandler
from acestep.inference import GenerationParams, GenerationConfig, generate_music
OUT = os.path.join(os.path.dirname(ROOT), 'bgm-raw'); os.makedirs(OUT, exist_ok=True)
BASE = 'instrumental video game battle music, no vocals, seamless steady groove, consistent energy, clean mix'
CALM = 'instrumental video game background music, no vocals, seamless steady loop, consistent energy, gentle dynamics, clean warm mix'
JOBS = {
 'battle': (132, 'D minor', {
   'a': 'cinematic hybrid, big taiko drums, driving low string ostinato, pipa plucks, determined and adventurous',
   'b': 'folk-orchestral, frame drums and hand percussion, dizi flute melody over staccato cellos, hopeful expedition mood',
   'c': 'post-apocalyptic, metallic scrap percussion, distorted bass pulse, guzheng riffs, gritty and tense'}),
 'boss': (150, 'C minor', {
   'a': 'epic boss fight, thunderous war drums, aggressive low brass, fast string ostinato, looming threat',
   'b': 'dark hybrid boss fight, industrial metal percussion, heavy synth bass, erhu lead cutting through, relentless',
   'c': 'grand orchestral boss fight, pounding timpani, urgent violins, pipa tremolo, heroic counter melody'}),
 'duel': (140, 'E minor', {
   'a': 'arena duel, tight taiko and woodblock rhythm, sharp pipa riffs, staccato strings, competitive and focused',
   'b': 'arena duel, energetic hybrid drums, plucked shamisen-like lute, pulsing synth bass, stylish and confident',
   'c': 'arena duel, martial snare and big drums, bold brass stabs, driving cellos, ceremonial and proud'}),
 'lobby': (80, 'D minor', {
   'a': 'calm travelling camp at dusk, warm guzheng and xiao flute, soft hand drum, mellow strings, quiet hope after hardship',
   'b': 'laid back post-apocalyptic folk, fingerpicked acoustic guitar with pipa, light shaker, soft upright bass, campfire warmth',
   'c': 'spacious ambient fusion, gentle felt piano, distant dizi flute, soft analog synth pads, slow brushed percussion, waiting for dawn'}),
 'gacha': (104, 'D minor', {
   'a': 'mysterious ritual anticipation, shimmering bells, pipa tremolo, soft taiko pulse, rising strings, sense of wonder',
   'b': 'elegant fortune reveal, sparkling guzheng arpeggios, light percussion, plucked strings and celesta, bright and expectant',
   'c': 'cosmic summoning, pulsing synth arpeggio, airy pads, chimes, deep steady drums, magical and stylish'}),
}
h = AceStepHandler()
msg, ok = h.initialize_service(project_root=ROOT, config_path='acestep-v15-turbo', device='cuda', offload_to_cpu=True, offload_dit_to_cpu=True)
print(msg, ok, flush=True)
if not ok: sys.exit(1)
only = sys.argv[1:] 
for track, (bpm, key, styles) in JOBS.items():
  for v, style in styles.items():
    for n, seed in enumerate((1101, 2207, 3313, 4421)):
      name = f'{track}-{v}{n}'
      dst = os.path.join(OUT, name + '.flac')
      if os.path.exists(dst) or (only and name not in only): continue
      t = time.time()
      p = GenerationParams(caption=f'{style}, {CALM if track in ('lobby', 'gacha') else BASE}', lyrics='[Instrumental]', instrumental=True, bpm=bpm, keyscale=key,
        timesignature='4', duration=110, inference_steps=8, shift=3.0, seed=seed, thinking=False,
        use_cot_metas=False, use_cot_caption=False, use_cot_language=False)
      r = generate_music(h, None, p, GenerationConfig(batch_size=1, use_random_seed=False, seeds=[seed], audio_format='flac'), save_dir=OUT + '/tmp')
      if not r.success: print(name, 'FAILED', r.error, flush=True); continue
      shutil.copy(r.audios[0]['path'], dst)
      json.dump(dict(caption=p.caption, bpm=bpm, key=key, seed=seed), open(dst[:-5] + '.json', 'w'), ensure_ascii=False)
      print(name, round(time.time() - t, 1), 's', flush=True)
