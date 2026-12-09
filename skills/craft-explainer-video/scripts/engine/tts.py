#!/usr/bin/env python3
"""tts.py —— 逐拍合成配音并对齐：讲稿（script.js）的每一拍单独合成，算出每拍、每条字幕、每个字的时刻。

输出：work/audio/<hash>.mp3（按读法文本与音色缓存，改一句只重合成一句）、work/timing.json、work/timing.js（画面读取）、work/subtitles.srt
用法：python3 engine/tts.py [--force] [--provider silent]

配音服务（script.js 的 META.voice.provider）：
  kokoro      本机开源 Kokoro v1.0（默认）。voice: {provider: 'kokoro', voice: 'zm_yunjian', speed: 1.36}；英文用 am_michael。
              需 Python 3.12 虚拟环境装 kokoro-onnx、soundfile、misaki[zh]==0.9.4；模型文件 kokoro-v1.0.onnx、voices-v1.0.bin 放在环境变量 KOKORO_DIR 指向的目录。
              没有回听识别，逐字时间按字数比例估。
  senseaudio  SenseAudio 语音合成，并用它的语音识别回听，取逐字时间（精确对齐）。密钥放环境变量 SENSEAUDIO_API_KEY，不写进文件。
  silent      不联网：按字数估时长、生成静音。用来先排画面、看版式；出成片前换成真配音。
  custom      工程根目录放 tts_provider.py，实现 synth(text, out_path, voice) -> None；可选 align(path) -> [[词, 起, 止], ...]
没有回听对齐时，逐字时间按字数匀分（画面出现时刻会略有偏差，字幕仍然逐句对应）。
"""
import difflib, hashlib, importlib.util, json, os, re, subprocess, sys, time, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORK = os.path.join(ROOT, 'work')
AUD = os.path.join(WORK, 'audio')
GAP, LEAD, TAIL = 0.28, 0.53, 0.73     # 拍间停顿、每幕开头留白、每幕结尾留白（秒）
SUB_MAX = 24                          # 字幕每条最多字数
SUB_EM = 44                           # 一行最多 44 个汉字宽（38px 字号、1920 宽）
PUNCT = '，。；：？！'
API = 'https://api.senseaudio.cn/v1'


def load_script():
    out = subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require('./script.js')))"], cwd=ROOT)
    return json.loads(out)


def post(path, body, headers):
    key = os.environ.get('SENSEAUDIO_API_KEY')
    if key:
        headers = dict(headers, authorization='Bearer ' + key)
    for attempt in range(5):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(API + path, data=body, headers=headers), timeout=180))
        except Exception as e:  # 网络抖动重试
            if attempt == 4:
                raise
            print('  retry', e, file=sys.stderr)
            time.sleep(2 ** (attempt + 1))


def sa_tts(text, out, voice):
    body = json.dumps({'model': voice.get('model', 'senseaudio-tts-1.5-260319'), 'text': text, 'stream': False,
                       'voice_setting': {'voice_id': voice['voice_id'], 'speed': voice.get('speed', 1.64), 'vol': 1, 'pitch': voice.get('pitch', 0)},
                       'audio_setting': {'format': 'mp3', 'sample_rate': 32000}}).encode()
    r = post('/t2a_v2', body, {'content-type': 'application/json'})
    if r.get('base_resp', {}).get('status_code', 0) != 0 or not r.get('data', {}).get('audio'):
        raise RuntimeError(f'合成失败：{r.get("base_resp")}')
    with open(out, 'wb') as f:
        f.write(bytes.fromhex(r['data']['audio']))


def sa_asr(path, voice):
    b = uuid.uuid4().hex
    parts = [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
             for k, v in [('model', voice.get('asr_model', 'senseaudio-asr-1.5-260319')), ('response_format', 'verbose_json'), ('timestamp_granularities[]', 'word')]]
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode())
    parts.append(open(path, 'rb').read())
    parts.append(f'\r\n--{b}--\r\n'.encode())
    r = post('/audio/transcriptions', b''.join(parts), {'content-type': f'multipart/form-data; boundary={b}'})
    return [[w['word'], w['start'], w['end']] for w in r.get('words', [])]


def silent_tts(text, out, voice):
    n = len(re.findall(r'[一-鿿]|[A-Za-z]+|\d', text)) + 0.6 * len(re.findall(r'[，。；：？！、]', text))
    d = max(1.2, n / (4.6 * voice.get('speed', 1.64)))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=32000:cl=mono', '-t', f'{d:.2f}', '-q:a', '9', out], check=True)


_KOK = None


def kokoro_tts(text, out, voice):
    """本机 Kokoro：中文段 misaki 转音素，英文词 espeak 美式音素，拼成一串音素一次合成"""
    global _KOK
    import soundfile as sf
    from kokoro_onnx import Kokoro
    from misaki import zh
    d = os.environ.get('KOKORO_DIR', '.')
    if _KOK is None:
        _KOK = (Kokoro(os.path.join(d, 'kokoro-v1.0.onnx'), os.path.join(d, 'voices-v1.0.bin')), zh.ZHG2P())
    k, g = _KOK
    if voice.get('lang', 'zh') == 'en':
        a, sr = k.create(text, voice=voice.get('voice', 'am_michael'), speed=voice.get('speed', 1.32), lang='en-us')
    else:
        ph = []
        for m in re.finditer(r'([A-Za-z][A-Za-z0-9.\-]*)|([^A-Za-z]+)', text):
            if m.group(1):
                ph.append(' ' + k.tokenizer.phonemize(m.group(1), 'en-us').strip() + ' ')
            else:
                r = g(m.group(2)); ph.append(r[0] if isinstance(r, tuple) else r)
        a, sr = k.create(re.sub(r'\s+', ' ', ''.join(ph)).strip(), voice=voice.get('voice', 'zm_yunjian'), speed=voice.get('speed', 1.36), is_phonemes=True)
    wav = out + '.wav'; sf.write(wav, a, sr)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-q:a', '3', out], check=True); os.remove(wav)


def provider(voice, override=None):
    name = override or voice.get('provider', 'kokoro')
    if name == 'kokoro':
        return name, kokoro_tts, None
    if name == 'senseaudio':
        return name, sa_tts, sa_asr
    if name == 'silent':
        return name, silent_tts, None
    if name == 'custom':
        spec = importlib.util.spec_from_file_location('tts_provider', os.path.join(ROOT, 'tts_provider.py'))
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        return name, m.synth, (lambda p, v: m.align(p)) if hasattr(m, 'align') else None
    sys.exit(f'不认识的配音服务：{name}')


def trim_lead(path):
    """裁掉配音开头的静音（合成服务常在每句前带 0.6–1.3 秒空白，一幕几拍加起来就是好几秒的冷场），保留 0.08 秒起音"""
    tmp = path + '.trim.mp3'
    r = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', path, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08', '-q:a', '3', tmp])
    if r.returncode == 0 and os.path.getsize(tmp) > 1000:
        os.replace(tmp, path)
    elif os.path.exists(tmp):
        os.remove(tmp)


def diff_words(say, words):
    """稿子与回听不一致的地方：[(稿, 听到)]。匹配率再高，读错一个词也要让人知道"""
    a, b = toks(say), [t for w, _, _ in words for t in toks(w)]
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes():
        if op == 'replace' and i2 - i1 <= 6:
            out.append((''.join(a[i1:i2]), ''.join(b[j1:j2])))
    return out


def duration(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).strip())


def toks(text):
    return re.findall(r'[一-鿿]|[a-z]+|\d+', text.lower())


class Aligner:
    """读法文本里的第 k 个词 → 配音里开始说它的时间（秒）。有回听结果就按回听对齐，没有就按字数匀分"""

    def __init__(self, say, words, dur):
        self.n = max(1, len(toks(say)))
        self.end = max([e for _, _, e in words], default=dur)
        self.map = {}
        if words:
            asr_t = [(t, s) for w, s, e in words for t in toks(w)]
            sm = difflib.SequenceMatcher(a=toks(say), b=[t for t, _ in asr_t], autojunk=False)
            for a, b, n in sm.get_matching_blocks():
                for i in range(n):
                    self.map[a + i] = asr_t[b + i][1]
            self.ratio = len(self.map) / self.n
        else:
            self.ratio = None
            self.end = max(0.2, dur - 0.15)

    def time(self, k):
        if k in self.map:
            return self.map[k]
        if k >= self.n:
            return self.end
        lo = max([i for i in self.map if i < k], default=None)
        hi = min([i for i in self.map if i > k], default=None)
        tl, il = (self.map[lo], lo) if lo is not None else (0.05, -1)
        th, ih = (self.map[hi], hi) if hi is not None else (self.end, self.n)
        return tl + (th - tl) * (k - il) / max(1, ih - il)


def width_em(p):
    """字幕宽度估算：中文 1，英文与数字约 0.56，空格 0.3"""
    return sum(0.3 if c == ' ' else (0.56 if c.isascii() else 1.0) for c in p)


PAIRS = {'「': '」', '“': '”', '（': '）', '《': '》'}


def tidy(p):
    """字幕保留标点，只去掉不需要的：行首标点、行尾的逗号句号分号冒号顿号、切行后落单的引号与括号；问号、感叹号与行内标点保留"""
    p = p.strip().lstrip('，。；：、').rstrip('，。；：、').strip()
    for o, c in PAIRS.items():
        if p.count(o) != p.count(c):
            p = p.replace(o, '').replace(c, '')
    return p.replace('；', ' ').strip()


def chunks(sub):
    """按句读切字幕：[(起始字位置, 显示文本)]。每条一行；分号处必断；邮箱、网址不拆；不在英文词或数字中间断开"""
    pieces, start = [], 0
    for i, ch in enumerate(sub):
        if ch in PUNCT:
            pieces.append((start, sub[start:i + 1])); start = i + 1
    if start < len(sub):
        pieces.append((start, sub[start:]))
    merged = []
    for at, p in pieces:
        if merged and len(merged[-1][1]) + len(p) <= SUB_MAX and not merged[-1][1].endswith(('。', '？', '！', '；')):
            merged[-1] = (merged[-1][0], merged[-1][1] + p)
        else:
            merged.append((at, p))
    out = []
    for at, p in merged:
        while len(p) > SUB_MAX + 2 and not (('@' in p or '://' in p) and width_em(p) <= 26):
            cands = [i for i, c in enumerate(p) if c == '、' and 6 <= i <= len(p) - 6]
            mid = len(p) // 2
            word = lambda c: c.isascii() and (c.isalnum() or c in ',.+@_')
            ok = [i for i in range(6, len(p) - 5) if not (word(p[i - 1]) and word(p[i]))]
            if not cands and not ok:
                break
            cut = min(cands, key=lambda i: abs(i - mid)) + 1 if cands else min(ok, key=lambda i: abs(i - mid))
            out.append((at, p[:cut])); at += cut; p = p[cut:]
        out.append((at, p))
    res = []
    for at, p in out:
        lead = len(p) - len(p.lstrip())
        res.append((at + lead, tidy(p)))
    return [(at, p) for at, p in res if p]


def say_of(text, table):
    for a, b in table:
        text = text.replace(a, b)
    return text


def main():
    force = '--force' in sys.argv
    override = sys.argv[sys.argv.index('--provider') + 1] if '--provider' in sys.argv else None
    s = load_script()
    voice = s['META'].get('voice', {})
    pname, synth, asr = provider(voice, override)
    table = sorted(s.get('SAY', []), key=lambda x: -len(x[0]))   # 读法替换：长的在前
    os.makedirs(AUD, exist_ok=True)
    cache_p = os.path.join(WORK, 'asr_cache.json')
    cache = json.load(open(cache_p)) if os.path.exists(cache_p) else {}
    scenes, total, srt, low, odd = [], 0.0, [], 0, 0
    for sc in s['SCENES']:
        lead, tail = sc.get('lead', LEAD), sc.get('tail', TAIL)
        t, beats, subs = lead, [], []
        for bi, sub in enumerate(sc['beats']):
            say = say_of(sub, table)
            key = hashlib.sha1(json.dumps([pname, voice, say, 'trim1'], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]
            mp3 = os.path.join(AUD, key + '.mp3')
            if force or not os.path.exists(mp3):
                synth(say, mp3, voice); cache.pop(key, None)
                if pname != 'silent':
                    trim_lead(mp3)
            if key not in cache:
                cache[key] = {'words': asr(mp3, voice) if asr else []}
                json.dump(cache, open(cache_p, 'w'), ensure_ascii=False)
            d = duration(mp3)
            al = Aligner(say, cache[key]['words'], d)
            if al.ratio is not None and al.ratio < 0.8:
                low += 1
                print(f'  ! {sc["id"]} 第 {bi} 拍回听只对上 {al.ratio:.0%}：可能有读错的词，听一下这句，必要时在 SAY 里加读法')
            for a_, b_ in diff_words(say, cache[key]['words'])[:3]:
                odd += 1
                print(f'  ? {sc["id"]} 第 {bi} 拍：稿子是「{a_}」，回听成「{b_}」（可能读错，也可能只是识别成了同音字：听一下 {os.path.relpath(mp3, ROOT)}）')
            ct = [round(al.time(len(toks(say_of(sub[:i], table)))), 3) for i in range(len(sub) + 1)]
            beats.append({'s': round(t, 3), 'd': round(d, 3), 'sub': sub, 'ct': ct, 'mp3': os.path.relpath(mp3, ROOT)})
            cs = chunks(sub)
            for _, text in cs:
                if width_em(text) > SUB_EM:
                    sys.exit(f'字幕过长会换行：{sc["id"]} 第 {bi} 拍「{text}」（把这句拆短，或在合适处加逗号）')
            for ci, (at, text) in enumerate(cs):
                a = t + ct[at]
                b = t + (ct[cs[ci + 1][0]] - 0.05 if ci + 1 < len(cs) else min(d, al.end + 0.25))
                subs.append({'s': round(a, 3), 'e': round(max(b, a + 0.4), 3), 't': text})
            t += d + (GAP if bi + 1 < len(sc['beats']) else 0)
        dur = round(t + tail, 3)
        keep = {k: sc.get(k) for k in ('id', 'station', 'kicker', 'head', 'type', 'spec', 'music')}
        keep['station'] = -1 if keep['station'] is None else keep['station']
        scenes.append(dict(keep, dur=dur, beats=beats, subs=subs))
        for x in subs:
            srt.append((total + x['s'], total + x['e'], x['t']))
        print(f'{sc["id"]} {dur:6.1f}s  ' + ' · '.join(f'{b["d"]:.1f}' for b in beats))
        total += dur
    out = {'fps': 30, 'provider': pname, 'stations': s.get('STATIONS', []), 'total': round(total, 3), 'scenes': scenes}
    json.dump(out, open(os.path.join(WORK, 'timing.json'), 'w'), ensure_ascii=False, indent=1)
    open(os.path.join(WORK, 'timing.js'), 'w').write('window.TIMING = ' + json.dumps(out, ensure_ascii=False) + ';\n')

    def ts(x):
        h, m, sec = int(x // 3600), int(x % 3600 // 60), x % 60
        return f'{h:02d}:{m:02d}:{int(sec):02d},{int(round((sec - int(sec)) * 1000)):03d}'
    with open(os.path.join(WORK, 'subtitles.srt'), 'w') as f:
        for i, (a, b, text) in enumerate(srt, 1):
            f.write(f'{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n')
    print(f'合计 {total:.1f}s（{total / 60:.1f} 分钟），字幕 {len(srt)} 条，配音服务 {pname}' + ('（静音占位，出成片前换真配音）' if pname == 'silent' else ''))
    if low:
        print(f'注意：{low} 拍回听匹配偏低，逐句听一遍')
    if odd:
        print(f'注意：{odd} 处稿子与回听不一致，逐处确认；确实读错的在 SAY 里加读法后重跑')


if __name__ == '__main__':
    main()
