#!/usr/bin/env python3
"""music.py —— 视频铺底音乐：代码合成的原创音乐，不用任何第三方版权素材。

为什么自己合成：版权干净，而且能按画面编排，哪一小节用什么编制、哪里上扬、哪里落重音，都跟着时间表走。
三个入口：
  make_music(seconds, style)                 一种风格铺到底（bp / bright / drive / sunny / anthem / summit / apex）
  make_music_plan(seconds, plan, hits)       按小节编排强弱
  make_music_story(seconds, bars, hits, bpm) 按章节换编制与调（assemble.py 用这个）：
      intro 前奏 / tension 难处（小调压着走）/ reflect 复盘 / build 推起 / full 满编 / cinema 电影感重鼓 /
      tech 偏科技 / explain 平稳讲解 / deal 轻快 / resolve 收住
听感原则：不用慢速长音和弦铺底（持续低频听着发闷、嗡嗡响）；贝斯短促、和弦按拍起伏、轻鼓点；说话时由 assemble.py 侧链压低。
"""
import math

import numpy as np

SR = 48000
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)

STYLES = {
    'bp': {'bpm': 116, 'prog': [([62, 66, 69, 74], 38), ([61, 64, 69, 73], 33), ([59, 62, 66, 71], 35), ([59, 62, 67, 71], 31)], 'seed': 1},
    'bright': {'bpm': 112, 'prog': [([60, 64, 67, 72], 36), ([59, 62, 67, 71], 31), ([60, 64, 69, 72], 33), ([60, 65, 69, 72], 29)], 'seed': 2},
    'drive': {'bpm': 120, 'prog': [([57, 60, 64, 69], 33), ([57, 60, 65, 69], 29), ([55, 60, 64, 67], 36), ([55, 59, 62, 67], 31)], 'seed': 3},
    # G 大调 I–V–vi–IV、124 BPM；和弦铺底几乎拿掉（正弦长音是「嗡」的来源），律动段就加拍手，满编段加五声音阶的钟琴旋律钩子
    'sunny': {'bpm': 124, 'prog': [([62, 67, 71, 74], 43), ([62, 66, 69, 74], 38), ([64, 67, 71, 76], 40), ([60, 64, 67, 72], 36)], 'seed': 4,
              'bed': (0.035, 0.02), 'clap1': True, 'arp': 0.6,
              'lead': [[79, 0, 83, 86, 0, 83, 81, 79], [78, 0, 81, 86, 0, 81, 78, 74], [79, 0, 83, 88, 0, 86, 83, 79], [76, 0, 79, 84, 0, 83, 79, 76]]},
    'anthem': {'bpm': 126, 'prog': [([62, 66, 69, 74], 38), ([61, 64, 69, 73], 33), ([59, 62, 66, 71], 35), ([59, 62, 67, 71], 31)], 'seed': 5,
               'bed': (0.03, 0.015), 'clap1': True, 'arp': 0.7, 'epic': True,
               'lead': [[74, 0, 78, 81, 0, 78, 76, 74], [73, 0, 76, 81, 0, 76, 73, 69], [71, 0, 74, 78, 0, 76, 74, 71], [71, 0, 74, 79, 0, 78, 76, 74]]},
    'summit': {'bpm': 128, 'prog': [([64, 67, 71, 76], 40), ([60, 64, 67, 72], 36), ([62, 67, 71, 74], 43), ([62, 66, 69, 74], 38)], 'seed': 6,
               'bed': (0.03, 0.015), 'clap1': True, 'arp': 0.75, 'epic': True,
               'lead': [[76, 0, 79, 83, 0, 79, 78, 76], [76, 0, 79, 84, 0, 83, 79, 76], [74, 0, 79, 83, 0, 81, 79, 74], [74, 0, 78, 81, 0, 78, 76, 74]]},
}
STYLES['apex'] = {'bpm': 128, 'prog': [([64, 68, 71, 76], 40), ([63, 66, 71, 75], 47), ([61, 64, 68, 73], 49), ([61, 64, 69, 73], 45)], 'seed': 8,
                  'bed': (0.03, 0.012), 'clap1': True, 'arp': 0.8, 'epic': True,
                  'lead': [[76, 0, 80, 83, 0, 80, 78, 76], [75, 0, 78, 83, 0, 78, 75, 71], [73, 0, 76, 80, 0, 78, 76, 73], [73, 0, 76, 81, 0, 80, 78, 76]]}
ARP = [0, 1, 2, 3, 2, 1, 2, 3]
ARP16 = [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 4, 6, 4, 2, 1, 3]   # 两个八度上行下行的十六分音符琶音（数字脉冲感）


def _noise(n, seed):
    return np.random.default_rng(seed).standard_normal(n)


def _hp_noise(n, seed):
    w = _noise(n, seed)
    return w - np.concatenate(([0.0], w[:-1]))


def _kick():
    n = int(0.22 * SR); t = np.arange(n) / SR
    f = 62 + 90 * np.exp(-t * 38)
    return np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t * 16)


def _hat(seed=7):
    n = int(0.05 * SR); t = np.arange(n) / SR
    return _hp_noise(n, seed) * np.exp(-t * 80) * 0.32


def _clap():
    n = int(0.16 * SR); t = np.arange(n) / SR
    return (_hp_noise(n, 11) * 0.6 + _noise(n, 13) * 0.2) * np.exp(-t * 24) * (1 + 0.6 * (t < 0.012)) * 0.42


def _pluck(f, dur, bright=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    tone = np.sin(2 * math.pi * f * t) + 0.35 * bright * np.sin(2 * math.pi * 2 * f * t) + 0.12 * bright * np.sin(2 * math.pi * 3 * f * t)
    return tone * np.exp(-t * 14) * np.minimum(1, t / 0.004)


def _bell(f, dur):
    """钟琴感旋律音：明亮泛音快衰减，不留长音"""
    n = int(dur * SR); t = np.arange(n) / SR
    tone = np.sin(2 * math.pi * f * t) + 0.45 * np.sin(2 * math.pi * 2 * f * t) * np.exp(-t * 6) + 0.2 * np.sin(2 * math.pi * 3 * f * t) * np.exp(-t * 10)
    return tone * np.exp(-t * 4.5) * np.minimum(1, t / 0.003)


def _bass(f, dur):
    """短促拨弦贝斯：快衰减，不留长音"""
    n = int(dur * SR); t = np.arange(n) / SR
    saw = sum(np.sin(2 * math.pi * k * f * t) / k for k in range(1, 5))
    return saw * np.exp(-t * 9) * np.minimum(1, t / 0.006)


def _piano(notes, dur):
    """钢琴感和弦短音：多谐波 ＋ 快衰减"""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for m in notes:
        f = hz(m)
        out += sum((0.6 ** (k - 1)) * np.sin(2 * math.pi * k * f * t) * np.exp(-t * (5 + 3 * k)) for k in range(1, 6))
    return out * np.minimum(1, t / 0.003) / len(notes)


def _kick2():
    """有冲击的底鼓：从 180 Hz 扫到 58 Hz ＋ 起音咔嗒，80 Hz 高通后仍听得到"""
    n = int(0.26 * SR); t = np.arange(n) / SR
    f = 58 + 122 * np.exp(-t * 30)
    body = np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t * 11)
    click = _hp_noise(n, 21) * np.exp(-t * 600) * 0.5
    return body + click


def _snare(seed=31):
    n = int(0.2 * SR); t = np.arange(n) / SR
    return (_hp_noise(n, seed) * 0.55 * np.exp(-t * 22) + np.sin(2 * math.pi * 190 * t) * 0.5 * np.exp(-t * 30)) * np.minimum(1, t / 0.002)


def _ohat(seed=41):
    n = int(0.2 * SR); t = np.arange(n) / SR
    return _hp_noise(n, seed) * np.exp(-t * 18) * 0.28


def _crash(seed=51):
    n = int(1.8 * SR); t = np.arange(n) / SR
    w = _hp_noise(n, seed)
    w = w - np.concatenate(([0.0], w[:-1]))   # 更亮
    return w * np.exp(-t * 2.4) * np.minimum(1, t / 0.003) * 0.22


def _tom(f0=150):
    n = int(0.4 * SR); t = np.arange(n) / SR
    f = f0 * (0.62 + 0.38 * np.exp(-t * 12))
    return np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t * 8)


def _riser(dur, seed=61):
    """一小节上扬：噪声由暗到亮、由弱到强 ＋ 轻的上行扫频，在小节末尾收住"""
    n = int(dur * SR); t = np.arange(n) / SR; p = t / dur
    w = _hp_noise(n, seed)
    w = (1 - p) * np.convolve(w, np.ones(6) / 6, mode='same') + p * w
    sweep = np.sin(2 * math.pi * np.cumsum(320 + 1300 * p ** 2) / SR) * 0.25
    return (w * 0.6 + sweep) * p ** 2.2 * np.minimum(1, (dur - t) / 0.03)


def _stab(notes, dur):
    """锯齿和弦「刺」：五路微失谐锯齿 ＋ 快衰减，明亮有力、不留长音"""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for m in notes:
        for d in (-0.006, -0.003, 0.0, 0.003, 0.006):
            f = hz(m) * (1 + d)
            out += sum(np.sin(2 * math.pi * k * f * t) / k for k in range(1, 7))
    env = np.minimum(1, t / 0.004) * np.exp(-t * 7)
    return out * env / (len(notes) * 5)


def _bed(notes, dur, beat):
    """和弦铺底：按拍起伏（每拍开头压低再回来），高于 200 Hz，不出低频长音"""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for m in notes:
        f = hz(m + 12 if m < 60 else m)
        out += np.sin(2 * math.pi * f * t) + 0.25 * np.sin(2 * math.pi * 2 * f * t)
    ph = (t % beat) / beat
    pump = 0.35 + 0.65 * np.minimum(1, ph / 0.55)
    env = np.minimum(1, t / 0.2) * np.minimum(1, (dur - t) / 0.2)
    return out * pump * env / len(notes)


def _render_loop(st, level, rise=False):
    """八小节一轮。level：0 前奏 · 1 律动段 A · 2 满编段 B；rise：最后一小节做上扬（epic 编制的律动段 A 恒做）"""
    if st.get('epic'):
        return _render_epic(st, level, rise or level == 1)
    beat = 60 / st['bpm']; bar = 4 * beat
    n = int(8 * bar * SR)
    out = np.zeros(n)

    def put(sig, at, g):
        i = int(at * SR); j = min(n, i + len(sig))
        if i < n:
            out[i:j] += g * sig[: j - i]

    kick, hat, clap = _kick(), _hat(st['seed'] + 6), _clap()
    for b in range(8):
        notes, root = st['prog'][b // 2]
        b0 = b * bar
        bg = st.get('bed', (0.10, 0.07))
        put(_bed(notes, bar, beat), b0, bg[1] if level else bg[0])
        for q in range(4):
            t0 = b0 + q * beat
            if level >= 1:
                put(kick, t0, 0.36)
            put(hat, t0 + beat / 2, 0.45 if level else 0.3)
            if level >= 2:
                put(hat, t0 + beat * 0.75, 0.18)
                if q in (1, 3):
                    put(clap, t0, 0.45)
            elif level == 1 and st.get('clap1') and q in (1, 3):
                put(clap, t0, 0.32)
            if q in (1, 3) or level == 0:   # 反拍的钢琴和弦短音
                put(_piano([m + 12 for m in notes[:3]], beat * 0.9), t0 + beat / 2, 0.22)
        if level >= 1:
            for e in range(8):
                f = hz(root + 12 + (12 if e % 4 == 2 else 0))   # 高八度，小音箱也清楚，不出低频嗡声
                put(_bass(f, beat / 2 * 0.8), b0 + e * beat / 2, 0.15)
        if level >= 2:
            for s in range(16):
                m = notes[ARP[s % 8]] + 12
                put(_pluck(hz(m), beat / 4 * 1.5), b0 + s * beat / 4, 0.1 * st.get('arp', 1.0) * (1.0 if s % 4 == 0 else 0.7))
            for e, m in enumerate(st.get('lead', [[]] * 4)[b // 2]):   # 旋律钩子（只在满编段）；第二小节最后两拍换成长一点的收尾音
                if m and not (b % 2 and e >= 6):
                    put(_bell(hz(m), beat * 0.9), b0 + e * beat / 2, 0.16)
            if st.get('lead') and b % 2:
                put(_bell(hz(st['lead'][b // 2][0]), beat * 1.8), b0 + 6 * beat / 2, 0.16)
    return out


def _render_epic(st, level, rise):
    """epic 编制（anthem · summit）：前奏 → 律动段 A（末小节上扬）→ 满编段 B（落镲进入）"""
    beat = 60 / st['bpm']; bar = 4 * beat
    n = int(8 * bar * SR)
    out = np.zeros(n)

    def put(sig, at, g):
        i = int(at * SR); j = min(n, i + len(sig))
        if i < n:
            out[i:j] += g * sig[: j - i]

    kick, hat, ohat, clap, snare = _kick2(), _hat(st['seed'] + 6), _ohat(st['seed'] + 7), _clap(), _snare(st['seed'] + 8)
    if level >= 2:   # 满编段第一拍：镲片 ＋ 通鼓
        put(_crash(st['seed'] + 9), 0, 0.75)
        put(_tom(110), 0, 0.3)
    for b in range(8):
        notes, root = st['prog'][b // 2]
        b0 = b * bar
        last = rise and b == 7
        bg = st.get('bed', (0.10, 0.07))
        put(_bed(notes, bar, beat), b0, bg[1] if level else bg[0])
        for q in range(4):
            t0 = b0 + q * beat
            if level >= 1 and not (last and q >= 2):
                put(kick, t0, 0.42)
            elif level == 0 and q == 0 and b % 2 == 0:
                put(kick, t0, 0.22)   # 前奏只在每两小节第一拍轻落一下
            put(hat, t0 + beat / 2, 0.4 if level else 0.26)
            if level >= 2:
                put(ohat, t0 + beat / 2, 0.5)
                put(hat, t0 + beat * 0.75, 0.16)
            if level >= 1 and q in (1, 3) and not last:
                put(clap, t0, 0.4)
                put(snare, t0, 0.3 if level >= 2 else 0.2)
        for off in ((0, 1.5, 3) if level >= 1 else (0.5, 1.5, 2.5, 3.5)):   # 钢琴和弦：律动段按 3-3-2 切分，前奏落反拍
            put(_piano([m + 12 for m in notes[:3]], beat * 0.85), b0 + off * beat, 0.24)
        if level >= 1:
            for e in range(8):
                f = hz(root + 12 + (12 if e % 2 else 0))   # 八分音符八度跳动的推进贝斯（高八度，不出低频嗡声）
                put(_bass(f, beat / 2 * 0.75), b0 + e * beat / 2, 0.17)
        if level >= 2:
            for off in (0, 1.5):   # 和弦「刺」
                put(_stab([m + 12 for m in notes], beat * 1.2), b0 + off * beat, 0.11)
            for s in range(16):
                m = notes[ARP[s % 8]] + 24
                put(_pluck(hz(m), beat / 4 * 1.4), b0 + s * beat / 4, 0.085 * st.get('arp', 1.0) * (1.0 if s % 4 == 0 else 0.65))
            for e, m in enumerate(st['lead'][b // 2]):
                if m and not (b % 2 and e >= 6):
                    put(_bell(hz(m), beat * 0.9), b0 + e * beat / 2, 0.17)
            if b % 2:
                put(_bell(hz(st['lead'][b // 2][0]), beat * 1.8), b0 + 6 * beat / 2, 0.17)
        if last:   # 上扬：后两拍军鼓十六分滚奏渐强 ＋ 噪声上扬，前两拍通鼓
            put(_tom(170), b0, 0.25); put(_tom(130), b0 + beat, 0.25)
            for s in range(8):
                put(snare, b0 + 2 * beat + s * beat / 4, 0.12 + 0.05 * s)
            put(_riser(bar), b0, 0.32)
    return out


def make_music(seconds, style='bp'):
    st = STYLES[style]
    loops = {lv: _render_loop(st, lv) for lv in (0, 1, 2)}
    if st.get('epic'):
        loops[3] = _render_loop(st, 0, rise=True)   # 开头的前奏末尾也上扬进入律动段；结尾的前奏不上扬
    L = len(loops[0])
    n = int(seconds * SR)
    k = math.ceil(n / L)
    plan = [0] + [[1, 2, 2][i % 3] for i in range(max(0, k - 2))] + ([0] if k > 1 else [])
    if st.get('epic') and len(plan) > 1:
        plan[0] = 3
        if len(plan) > 2 and plan[-2] == 1:
            plan[-2] = 2   # 不让上扬冲进结尾的前奏
    y = np.concatenate([loops[lv] for lv in plan])[:n]
    y = 0.85 * y + 0.15 * np.convolve(y, np.ones(24) / 24, mode='same')
    fi, fo = int(2.5 * SR), int(4 * SR)
    y[:fi] *= np.linspace(0, 1, fi)
    y[-fo:] *= np.linspace(1, 0, fo)
    if st.get('epic'):   # 按律动段的平均响度定电平（比 bright 高约 1 dB），镲片与上扬的峰值软限幅，不让个别峰值把整体压小
        body = y[fi:-fo] if n > fi + fo + SR else y
        y = y * (0.056 / (np.sqrt(np.mean(body ** 2)) + 1e-9))
        return (0.5 * np.tanh(y / 0.5)).astype(np.float32)
    return (0.5 * y / (np.max(np.abs(y)) + 1e-9)).astype(np.float32)


def _digi(f, dur):
    """数字拨弦：方波感（奇次谐波）＋ 轻 FM，快衰减"""
    n = int(dur * SR); t = np.arange(n) / SR
    mod = np.sin(2 * math.pi * f * 2 * t) * 0.6 * np.exp(-t * 30)
    tone = sum(np.sin(2 * math.pi * k * f * t + mod) / k for k in (1, 3, 5, 7))
    return tone * np.exp(-t * 18) * np.minimum(1, t / 0.002)


def _blip(f):
    """高频数字闪点：很短的正弦啁啾"""
    n = int(0.06 * SR); t = np.arange(n) / SR
    return np.sin(2 * math.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t * 60))) / SR) * np.exp(-t * 55)


def _boom():
    """重音的低频冲击：68 Hz 落到 42 Hz，短（约 0.7 秒），不留长音"""
    n = int(0.75 * SR); t = np.arange(n) / SR
    f = 42 + 26 * np.exp(-t * 6)
    return np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t * 5.5) * np.minimum(1, t / 0.004)


def _swell(dur, seed=71):
    """反向镲：由弱到强的亮噪声，在重音前收住"""
    n = int(dur * SR); t = np.arange(n) / SR; p = t / dur
    w = _hp_noise(n, seed)
    w = w - np.concatenate(([0.0], w[:-1]))
    return w * p ** 3 * np.minimum(1, (dur - t) / 0.01) * 0.25


def make_music_plan(seconds, plan, hits=(), style='apex'):
    """按小节编排：plan 是每一小节的 (level, rise)；level：0 前奏 · 1 律动 · 2 满编 · 3 收尾（只有琶音与钢琴）；
    hits 是重音时刻（秒）：落镲片、通鼓与低频冲击，前面带半拍反向镲。返回单声道 float32。"""
    st = STYLES[style]
    beat = 60 / st['bpm']; bar = 4 * beat
    n = int(seconds * SR) + SR
    out = np.zeros(n)

    def put(sig, at, g):
        i = int(round(at * SR))
        if i < 0:
            sig = sig[-i:]; i = 0
        j = min(n, i + len(sig))
        if i < n and j > i:
            out[i:j] += g * sig[: j - i]

    kick, hat, ohat, clap, snare = _kick2(), _hat(st['seed'] + 6), _ohat(st['seed'] + 7), _clap(), _snare(st['seed'] + 8)
    rnd = np.random.default_rng(st['seed'])
    prev = None
    for b, (level, rise) in enumerate(plan):
        notes, root = st['prog'][(b // 2) % 4]
        b0 = b * bar
        if level == 2 and prev is not None and prev < 2:
            put(_crash(st['seed'] + 9 + b), b0, 0.7); put(_tom(110), b0, 0.3)
        prev = level
        for q in range(4):
            t0 = b0 + q * beat
            last2 = rise and q >= 2
            if level in (1, 2) and not last2:
                put(kick, t0, 0.46)
            elif level == 0 and q in (0, 2):
                put(kick, t0, 0.2)
            if level != 3:
                put(hat, t0 + beat / 2, 0.42 if level else 0.26)
            if level == 2:
                put(ohat, t0 + beat / 2, 0.42)
                put(hat, t0 + beat * 0.25, 0.12); put(hat, t0 + beat * 0.75, 0.16)
            if level in (1, 2) and q in (1, 3) and not last2:
                put(clap, t0, 0.42)
                put(snare, t0, 0.28 if level == 2 else 0.18)
        # 琶音：每一编制都有（AI Native 的数字脉冲），收尾与前奏轻一些
        g_arp = {0: 0.06, 1: 0.07, 2: 0.085, 3: 0.055}[level]
        ext = notes + [m + 12 for m in notes]
        for k in range(16):
            m = ext[ARP16[k] % len(ext)] + 12
            put(_digi(hz(m), beat / 4 * 1.3), b0 + k * beat / 4, g_arp * (1.0 if k % 4 == 0 else 0.7))
        if level in (0, 3):
            for off in (0.5, 1.5, 2.5, 3.5):
                put(_piano([m + 12 for m in notes[:3]], beat * 0.85), b0 + off * beat, 0.2)
        else:
            for off in (0, 1.5, 3):
                put(_piano([m + 12 for m in notes[:3]], beat * 0.85), b0 + off * beat, 0.22)
            for e in range(8):
                f = hz(root + 12 + (12 if e % 2 else 0))
                put(_bass(f, beat / 2 * 0.75), b0 + e * beat / 2, 0.2)
        if level == 2:
            for off in (0, 1.5, 3):
                put(_stab([m + 12 for m in notes], beat * 1.0), b0 + off * beat, 0.1)
            lead = st['lead'][(b // 2) % 4]
            for e, m in enumerate(lead):
                if m and not (b % 2 and e >= 6):
                    put(_bell(hz(m), beat * 0.9), b0 + e * beat / 2, 0.15)
            if b % 2:
                put(_bell(hz(lead[0]), beat * 1.8), b0 + 6 * beat / 2, 0.15)
            for k in range(16):
                if rnd.random() < 0.18:
                    put(_blip(hz(96 + int(rnd.integers(0, 12)))), b0 + k * beat / 4, 0.05)
        if rise:
            put(_tom(170), b0, 0.22); put(_tom(130), b0 + beat, 0.22)
            for k in range(8):
                put(snare, b0 + 2 * beat + k * beat / 4, 0.1 + 0.045 * k)
            put(_riser(bar), b0, 0.3)
    for h in hits:
        h, g = h if isinstance(h, (tuple, list)) else (h, 1.0)
        put(_swell(beat / 2), h - beat / 2, 0.8 * g)
        put(_crash(st['seed'] + 99), h, 0.6 * g); put(_tom(100), h, 0.32 * g); put(_boom(), h, 0.55 * g)
    y = out[: int(seconds * SR)]
    y = 0.85 * y + 0.15 * np.convolve(y, np.ones(24) / 24, mode='same')
    fi = int(0.6 * SR)
    y[:fi] *= np.linspace(0, 1, fi)
    body = y[int(2 * SR):-int(4 * SR)] if len(y) > 8 * SR else y
    y = y * (0.06 / (np.sqrt(np.mean(body ** 2)) + 1e-9))
    return (0.5 * np.tanh(y / 0.5)).astype(np.float32)



# ============================================================
#   痛点、弯路用 B 小调（Bm–G–Em–F#）：稀疏的脉冲、钢琴小调短音、没有拍手，压着走；
#   「AI 全栈」揭开时转到 D 大调（D–A–Bm–G），从 build 推到 full：四拍底鼓、拍手、十六分琶音、钟琴钩子；
#   片尾 resolve：钢琴 ＋ 轻琶音收住。120 BPM，与画面同一拍网；仍是代码合成的原创音乐，不用持续长音铺底。
# ============================================================
KEYS = {
    'minor': [([59, 62, 66, 71], 35), ([55, 59, 62, 67], 31), ([52, 55, 59, 64], 28), ([54, 58, 61, 66], 30)],   # Bm G Em F#
    'major': [([62, 66, 69, 74], 38), ([61, 64, 69, 73], 33), ([59, 62, 66, 71], 35), ([59, 62, 67, 71], 31)],   # D A Bm G
    'emin': [([55, 59, 64, 67], 28), ([55, 60, 64, 67], 36), ([55, 59, 62, 67], 31), ([57, 62, 66, 69], 38)],    # Em C G D：架构与部署，偏科技
    'gmaj': [([55, 59, 62, 67], 31), ([57, 62, 66, 69], 38), ([55, 59, 64, 67], 28), ([55, 60, 64, 67], 36)],    # G D Em C：选型，平稳讲解
    'amaj': [([57, 61, 64, 69], 33), ([56, 59, 64, 68], 28), ([57, 61, 66, 69], 30), ([57, 62, 66, 69], 38)],    # A E F#m D：采购，轻快
}
LEAD_D = [[74, 0, 78, 81, 0, 78, 76, 74], [73, 0, 76, 81, 0, 76, 73, 69], [71, 0, 74, 78, 0, 76, 74, 71], [71, 0, 74, 79, 0, 78, 76, 74]]
SECT = {   # 编制：调式 · 底鼓 · 拍手 · 琶音 · 钢琴 · 低音 · 和弦刺 · 旋律
    'intro':   dict(key='minor', kick=0.0, clap=0, arp=0.05, piano=0.14, bass=0.0, stab=0.0, lead=0),
    'tension': dict(key='minor', kick=0.22, clap=0, arp=0.06, piano=0.18, bass=0.14, stab=0.0, lead=0),
    'reflect': dict(key='minor', kick=0.26, clap=0, arp=0.07, piano=0.2, bass=0.16, stab=0.0, lead=0, snare4=True),
    'build':   dict(key='major', kick=0.42, clap=0.3, arp=0.075, piano=0.2, bass=0.18, stab=0.05, lead=0),
    'full':    dict(key='major', kick=0.46, clap=0.42, arp=0.085, piano=0.2, bass=0.2, stab=0.09, lead=0.14, ohat=True),
    'cinema':  dict(key='major', kick=0.5, clap=0, arp=0.08, piano=0.16, bass=0.2, stab=0.12, lead=0, half=True),
    'resolve': dict(key='major', kick=0.0, clap=0, arp=0.05, piano=0.2, bass=0.0, stab=0.0, lead=0),
    'tech':    dict(key='emin', kick=0.4, clap=0, arp=0.1, piano=0.12, bass=0.2, stab=0.06, lead=0),
    'explain': dict(key='gmaj', kick=0.3, clap=0, arp=0.06, piano=0.22, bass=0.15, stab=0.0, lead=0),
    'deal':    dict(key='amaj', kick=0.44, clap=0.38, arp=0.08, piano=0.2, bass=0.2, stab=0.08, lead=0, ohat=True),
}


def make_music_story(seconds, bars, hits=(), bpm=120, seed=11):
    """bars：每小节 (段落名, 是否上扬)；hits：[(秒, 力度)] 重音。返回单声道 float32。"""
    beat = 60 / bpm; bar = 4 * beat
    n = int(seconds * SR) + SR
    out = np.zeros(n)

    def put(sig, at, g):
        i = int(round(at * SR))
        if i < 0:
            sig = sig[-i:]; i = 0
        j = min(n, i + len(sig))
        if i < n and j > i:
            out[i:j] += g * sig[: j - i]

    kick, hat, ohat, clap, snare = _kick2(), _hat(seed + 6), _ohat(seed + 7), _clap(), _snare(seed + 8)
    rnd = np.random.default_rng(seed)
    prev = None
    for b, (name, rise) in enumerate(bars):
        c = SECT[name]
        notes, root = KEYS[c['key']][(b // 2) % 4]
        b0 = b * bar
        if prev is not None and prev != name and name in ('full', 'cinema') and SECT[prev]['kick'] < c['kick'] + 0.01:
            put(_crash(seed + 9 + b), b0, 0.55)
        prev = name
        for q in range(4):
            t0 = b0 + q * beat
            last2 = rise and q >= 2
            if c['kick'] and not last2:
                if c.get('half'):
                    if q in (0, 2):
                        put(kick, t0, c['kick'])
                    if q == 3:
                        put(kick, t0 + beat / 2, c['kick'] * 0.6)
                elif name in ('tension', 'reflect'):
                    if q in (0, 2):
                        put(kick, t0, c['kick'])
                else:
                    put(kick, t0, c['kick'])
            if name not in ('resolve',):
                put(hat, t0 + beat / 2, 0.22 if name in ('intro', 'tension', 'reflect') else 0.38)
            if c.get('ohat'):
                put(ohat, t0 + beat / 2, 0.36)
                put(hat, t0 + beat * 0.25, 0.1); put(hat, t0 + beat * 0.75, 0.14)
            if c['clap'] and q in (1, 3) and not last2:
                put(clap, t0, c['clap']); put(snare, t0, c['clap'] * 0.6)
            if c.get('half') and q == 2 and not last2:
                put(snare, t0, 0.36); put(_tom(120), t0, 0.12)
            if c.get('snare4') and q == 3:
                put(snare, t0, 0.12)
        # 十六分琶音（数字脉冲）；小调段落只走八分音符，稀一些
        ext = notes + [m + 12 for m in notes]
        step = 2 if name in ('intro', 'tension') else 1
        for k in range(0, 16, step):
            m = ext[ARP16[k] % len(ext)] + 12
            put(_digi(hz(m), beat / 4 * 1.3), b0 + k * beat / 4, c['arp'] * (1.0 if k % 4 == 0 else 0.7))
        offs = (0, 2) if name in ('intro', 'tension', 'resolve') else (0, 1.5, 3) if name != 'reflect' else (0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5)
        for off in offs:
            ch = [m + 12 for m in notes[:3]] if name != 'reflect' else [notes[int(off * 2) % 3] + 12]
            put(_piano(ch, beat * 0.9), b0 + off * beat, c['piano'] * (0.8 if name == 'reflect' else 1))
        if c['bass']:
            for e in range(0, 8, 1 if name in ('build', 'full', 'cinema', 'tech', 'deal') else 4):
                put(_bass(hz(root + 12 + (12 if e % 2 else 0)), beat / 2 * 0.75), b0 + e * beat / 2, c['bass'])
        if c['stab']:
            for off in ((0, 2) if c.get('half') else (0, 1.5, 3)):
                put(_stab([m + 12 for m in notes], beat), b0 + off * beat, c['stab'])
        if c['lead']:
            lead = LEAD_D[(b // 2) % 4]
            for e, m in enumerate(lead):
                if m and not (b % 2 and e >= 6):
                    put(_bell(hz(m), beat * 0.9), b0 + e * beat / 2, c['lead'])
            for k in range(16):
                if rnd.random() < 0.15:
                    put(_blip(hz(96 + int(rnd.integers(0, 12)))), b0 + k * beat / 4, 0.045)
        if rise:
            put(_tom(170), b0, 0.2); put(_tom(130), b0 + beat, 0.2)
            for k in range(8):
                put(snare, b0 + 2 * beat + k * beat / 4, 0.08 + 0.04 * k)
            put(_riser(bar), b0, 0.28)
    for h in hits:
        h, g = h if isinstance(h, (tuple, list)) else (h, 1.0)
        put(_swell(beat / 2), h - beat / 2, 0.7 * g)
        put(_crash(seed + 99), h, 0.5 * g); put(_tom(100), h, 0.28 * g); put(_boom(), h, 0.55 * g)
    y = out[: int(seconds * SR)]
    y = 0.85 * y + 0.15 * np.convolve(y, np.ones(24) / 24, mode='same')
    fi = int(0.6 * SR)
    y[:fi] *= np.linspace(0, 1, fi)
    body = y[int(2 * SR):-int(4 * SR)] if len(y) > 8 * SR else y
    y = y * (0.06 / (np.sqrt(np.mean(body ** 2)) + 1e-9))
    return (0.5 * np.tanh(y / 0.5)).astype(np.float32)


if __name__ == '__main__':
    import sys, wave
    style = sys.argv[1] if len(sys.argv) > 1 else 'bp'
    sec = float(sys.argv[2]) if len(sys.argv) > 2 else 40
    y = make_music(sec, style)
    with wave.open(sys.argv[3] if len(sys.argv) > 3 else f'music_{style}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
