#!/usr/bin/env python3
"""assemble.py —— 合成成片：各幕无声片段（画面已含字幕）＋ 逐拍配音（放到各自时刻）＋ 铺底音乐 → dist/<META.file>

用法：python3 engine/assemble.py [--no-music] [--crf 28]
顺序：python3 engine/tts.py → node engine/capture.js --qa（看定格）→ node engine/capture.js → python3 engine/assemble.py
声音：配音整轨响度 −16 LUFS；配乐按章节换编制（script.js 每幕的 music 字段，不写就沿用上一幕），
      80 Hz 高通、说话时侧链压低、开头淡入结尾淡出。配乐是代码合成的原创音乐（music.py），没有第三方版权素材。
"""
import json, math, os, subprocess, sys, wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORK = os.path.join(ROOT, 'work')
CLIPS = os.path.join(WORK, 'clips')
SR, BPM = 48000, 120
sys.path.insert(0, HERE)
from music import make_music_story, SECT  # noqa: E402


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, **kw)
    if r.returncode != 0:
        sys.exit('失败：\n' + ' '.join(cmd) + '\n' + r.stderr.decode(errors='ignore')[-3000:])
    return r.stdout


def probe(path):
    return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).strip())


def decode(path):
    return np.frombuffer(run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-']), dtype=np.float32)


def write_wav(path, y):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())


def music_plan(tm, starts, total):
    """每小节用哪种编制：跟着各幕的 music 字段走；换段前一小节上扬；换章节（station 变化）处落一记重音"""
    bar = 4 * 60 / BPM
    marks, cur, hits, prev_st = [], 'intro', [], None
    for sc, s0 in zip(tm['scenes'], starts):
        m = sc.get('music')
        if m:
            if m not in SECT:
                sys.exit(f'{sc["id"]} 的 music 写了「{m}」，可用：{" · ".join(SECT)}')
            cur = m
        marks.append((s0, cur))
        if prev_st is not None and sc['station'] != prev_st and sc['station'] >= 0:
            hits.append((s0 + 0.05, 0.7))
        prev_st = sc['station']
    marks[-1] = (marks[-1][0], tm['scenes'][-1].get('music') or 'resolve')
    nb = math.ceil(total / bar) + 1
    plan = [[m for tt, m in marks if tt <= b * bar + bar * 0.5][-1] for b in range(nb)]
    return [(plan[b], b + 1 < nb and plan[b + 1] != plan[b]) for b in range(nb)], hits


def main():
    a = sys.argv[1:]
    music = '--no-music' not in a
    crf = a[a.index('--crf') + 1] if '--crf' in a else '28'
    tm = json.load(open(os.path.join(WORK, 'timing.json')))
    meta = json.loads(subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require('./script.js').META))"], cwd=ROOT))
    if tm.get('provider') == 'silent':
        print('! 时间表来自静音占位（--provider silent）：这是排版用的草稿，不是成片。换真配音后重跑 tts.py 与 capture.js')
    dist = os.path.join(ROOT, 'dist'); os.makedirs(dist, exist_ok=True)
    lst, starts, T = os.path.join(WORK, 'clips.txt'), [], 0.0
    with open(lst, 'w') as f:
        for sc in tm['scenes']:
            p = os.path.join(CLIPS, sc['id'] + '.mp4')
            if not os.path.exists(p):
                sys.exit(f'缺片段 {sc["id"]}：先运行 node engine/capture.js')
            if abs(probe(p) - sc['dur']) > 0.1:
                sys.exit(f'{sc["id"]} 片段时长与时间表不一致（改过讲稿后没重录）：重跑 node engine/capture.js')
            f.write(f"file '{p}'\n"); starts.append(T); T += round(sc['dur'] * 30) / 30
    total = T
    video = os.path.join(WORK, 'video.mp4')
    run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst,
         '-c:v', 'libx264', '-preset', 'medium', '-tune', 'animation', '-crf', crf, '-pix_fmt', 'yuv420p', '-r', '30', '-g', '120', video])
    voice = np.zeros(int((total + 1) * SR), dtype=np.float32)
    for sc, s0 in zip(tm['scenes'], starts):
        for b in sc['beats']:
            y = decode(os.path.join(ROOT, b['mp3'])); i = int(round((s0 + b['s']) * SR))
            voice[i:i + len(y)] += y[:len(voice) - i]
    vw, mw = os.path.join(WORK, 'voice.wav'), os.path.join(WORK, 'music.wav')
    write_wav(vw, voice[:int(total * SR)])
    args = ['ffmpeg', '-y', '-v', 'error', '-i', video, '-i', vw]
    silent = tm.get('provider') == 'silent'
    filt = ['[1:a]' + ('' if silent else 'loudnorm=I=-16:TP=-1.5:LRA=11,') + 'aresample=48000,aformat=channel_layouts=stereo,asplit=2[vo][vk]']
    if music:
        bars, hits = music_plan(tm, starts, total)
        write_wav(mw, make_music_story(total + 1, bars, hits, bpm=BPM)[:int(total * SR)])
        args += ['-i', mw]
        filt.append('[2:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=80,volume=-5dB[bgraw]')
        filt.append('[bgraw][vk]sidechaincompress=threshold=0.03:ratio=4:attack=40:release=700[bgd]')   # 说话时配乐让位
        filt.append(f'[bgd]afade=t=in:st=0:d=2,afade=t=out:st={max(0, total - 3.5):.3f}:d=3.5[bg]')
        filt.append('[vo][bg]amix=inputs=2:normalize=0[aout]')
    else:
        filt += ['[vo]anull[aout]', '[vk]anullsink']
    out = os.path.join(dist, meta['file'])
    args += ['-filter_complex', ';'.join(filt), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
             '-t', f'{total:.3f}', '-movflags', '+faststart', '-metadata', 'title=' + meta.get('title', ''),
             '-metadata', 'comment=配音为合成语音', out]   # 合成语音的说明只写进文件信息，不在画面上显示
    run(args)
    subprocess.run(['cp', os.path.join(WORK, 'subtitles.srt'), out[:-4] + '.srt'])
    size = os.path.getsize(out) / 1e6
    print(f'完成 {out}  {total:.1f}s  {size:.1f} MB')
    lim = meta.get('maxMB')
    if lim and size > lim:
        print(f'! 超过 {lim} MB：调高 --crf（如 30）后重跑 assemble.py')


if __name__ == '__main__':
    main()
