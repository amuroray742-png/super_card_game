"""把选定的音乐和音效压缩到 public/audio，并写出 src/core/config/audio-sprite.ts。"""
import json, os, re, subprocess, numpy as np, soundfile as sf, imageio_ffmpeg
LAB = os.environ.get('SGW_AUDIO_LAB', r'C:\Users\wepie\sgw-audio-lab')
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'audio'); os.makedirs(OUT, exist_ok=True); SR = 48000
# 玩家试听后选定的版本
CHOSEN = {'battle': 'battle-c2', 'boss': 'boss-c3', 'duel': 'duel-a1'}
def mp3(src, dst, rate):
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-ar', '44100' if rate != '80k' else '48000', '-b:a', rate, dst], check=True)
loops = {r['name']: r for r in json.load(open(os.path.join(LAB, 'loops', 'index.json')))}
for key, name in CHOSEN.items(): mp3(os.path.join(LAB, 'loops', name + '.wav'), os.path.join(OUT, f'bgm-{key}.mp3'), '96k')
# 合集开头放一个对位脉冲。各浏览器解码 mp3 时去掉的编码补白不同，播放端找到脉冲后校正偏移。
MARK, GAP = .1, .08
parts = [np.zeros(int(.3 * SR))]; parts[0][int(MARK * SR)] = .9; at = len(parts[0]); table = {}
for item in json.load(open(os.path.join(LAB, 'sfx-game', 'index.json'), encoding='utf8')):
    x, _ = sf.read(os.path.join(LAB, 'sfx-game', item['name'] + '.wav')); m = re.match(r'(.+)-\d$', item['name'])
    table.setdefault(m[1] if m else item['name'], []).append([round(at / SR, 4), round(len(x) / SR, 4)])
    parts += [x, np.zeros(int(GAP * SR))]; at += len(x) + int(GAP * SR)
tmp = os.path.join(LAB, 'sprite.wav'); sf.write(tmp, np.concatenate(parts), SR, subtype='PCM_16'); mp3(tmp, os.path.join(OUT, 'battle-sfx.mp3'), '80k')
ts = ['/** 由 tools/audiogen/publish.py 生成，不要手改。 */', '', '/** 对位脉冲在合集里的时刻（秒） */', f'export const SFX_MARK = {MARK}', '',
      '/** 每种音效的变体：[起点秒, 时长秒] */', 'export const SFX_SPRITE = {']
ts += [f"  '{k}': [{', '.join(f'[{a}, {d}]' for a, d in v)}]," for k, v in table.items()]
ts += ['} as const satisfies Record<string, readonly (readonly [number, number])[]>', '', '/** 循环段长度（秒）。文件前后各多录了一小段循环内容，编码补白不影响接缝。 */', 'export const BGM_LOOP = {']
ts += [f"  {k}: {round(loops[n]['loop'], 5)}," for k, n in CHOSEN.items()] + ['} as const', '']
open(os.path.join(ROOT, 'src', 'core', 'config', 'audio-sprite.ts'), 'w', encoding='utf8', newline='\n').write('\n'.join(ts))
print(sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1e6, 'MB', at / SR, 's')
