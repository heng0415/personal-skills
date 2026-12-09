'use strict';
/* ============================================================
 * engine.js —— 画面引擎：每一幕按时间 t 渲染一帧（确定性），capture.js 逐帧调用 __frame(t) 截图。
 *
 * 为什么不用屏幕录制：录屏的时间不可控，配音对不上。这里所有动画都是 t 的函数，
 *   同一个 t 永远画出同一帧，画面与配音、字幕按 work/timing.js 的逐字时间严格对齐。
 * 写一幕：BUILD.s03 = S => { ... }（放在 scenes/s03.js），或在 script.js 里写 type ＋ spec 用 kit.js 的现成页型。
 *   S.b(i) 第 i 拍开始；S.c(i, '词') 第 i 拍里说到这个词的时刻 —— 让画面在「说到它」时出现，而不是按固定间隔。
 * 版面：每一拍的可见内容在标题下沿与字幕上沿之间垂直居中，拍间缓动（不头重脚轻）。
 * ========================================================== */
const W = 1920, H = 1080;
const TM = window.TIMING, SPEC = window.SPEC || { images: [], marks: {}, brand: {} };
const ROOT = '../';                                   // scenes.html 在 engine/ 下，素材路径相对工程根目录
const NAT = {};                                       // 图片原始尺寸（__load 时预载）
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, p) => a + (b - a) * p;
const EASE = {
  out: p => 1 - Math.pow(1 - p, 3),
  inout: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  lin: p => p,
  back: p => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
};
/** 分段线性时间轴：keys = [[t, 值], ...] */
const pw = (keys, t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) if (t < keys[i + 1][0]) return lerp(keys[i][1], keys[i + 1][1], (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
  return keys[keys.length - 1][1];
};
const md = s => String(s == null ? '' : s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/<em>/g, '<span class="acc">').replace(/<\/em>/g, '</span>');
const plainText = s => String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/\*\*/g, '').trim();

class Scene {
  constructor(id) {
    this.id = id;
    this.tm = TM.scenes.find(s => s.id === id);
    if (!this.tm) throw new Error('时间表里没有这一幕：' + id + '（先跑 tts.py）');
    this.dur = this.tm.dur;
    this.anims = []; this.hooks = [];
    this.root = document.createElement('div'); this.root.className = 'layer';
    this.svg = document.createElementNS(SVGNS, 'svg'); this.svg.setAttribute('class', 'svg'); this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.html = document.createElement('div'); this.html.className = 'layer';
    this.root.append(this.svg, this.html);
  }
  /* ---- 时间 */
  b(i) { return this.tm.beats[Math.min(i, this.tm.beats.length - 1)].s; }
  be(i) { const b = this.tm.beats[Math.min(i, this.tm.beats.length - 1)]; return b.s + b.d; }
  /** 第 i 拍里说到 str 的时刻（第 n 次出现）。找不到就报错：画面和讲稿对不上要在构建时发现 */
  c(i, str, n = 0) {
    const b = this.tm.beats[i];
    let idx = -1, from = 0;
    for (let k = 0; k <= n; k++) { idx = b.sub.indexOf(str, from); if (idx < 0) throw new Error(`讲稿里找不到这个词：${this.id} 第 ${i} 拍「${str}」`); from = idx + 1; }
    return b.s + b.ct[idx];
  }
  /* ---- 元素 */
  box(x, y, w, h, cls, html, style) {
    const e = document.createElement('div');
    e.className = 'abs ' + (cls || '');
    Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w == null ? 'auto' : w + 'px', height: h == null ? 'auto' : h + 'px' }, style || {});
    if (html != null) e.innerHTML = html;
    this.html.appendChild(e);
    return e;
  }
  card(x, y, w, h, cls, html, style) { return this.box(x, y, w, h, 'card ' + (cls || ''), html, style); }
  chip(cx, cy, w, cls, html) { return this.box(cx - w / 2, cy - 22, w, 44, 'chip ' + (cls || ''), html); }
  text(x, y, w, html, cls, style) { return this.box(x, y, w, null, cls || '', html, style); }
  el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (parent || this.svg).appendChild(e);
    return e;
  }
  path(d, { color = 'var(--line)', w = 3, dash, fill = 'none', opacity = 1 } = {}) {
    const p = this.el('path', { d, fill, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity });
    if (dash) p.setAttribute('stroke-dasharray', dash);
    return p;
  }
  /** 带箭头的线：返回 { p, head } */
  arrow(d, opt = {}) {
    const p = this.path(d, opt), len = p.getTotalLength();
    const a = p.getPointAtLength(len), b = p.getPointAtLength(Math.max(0, len - 10));
    const ang = Math.atan2(a.y - b.y, a.x - b.x) * 180 / Math.PI, s = opt.head || 13;
    const g = this.el('g', { transform: `translate(${a.x} ${a.y}) rotate(${ang})` });
    g.style.transformBox = 'view-box'; g.style.transformOrigin = '0 0';
    const head = this.el('path', { d: `M ${-s} ${-s * 0.62} L 2 0 L ${-s} ${s * 0.62} Z`, fill: opt.color || 'var(--line)' }, g);
    return { p, head };
  }
  /**
   * 截图或大图：窗口框 ＋ 整幅图，按原比例放进 (x, y, w, maxH)，不裁切。
   * 整幅大图不放大、不移动；讲到哪一块用 S.spot 圈出来。返回窗口元素（f.vp 为图片区域）。
   */
  shot(src, x, y, w, maxH, { title = '', note = '', bar = true, align = 'center' } = {}) {
    const nat = NAT[src]; if (!nat) throw new Error('图片未登记或不存在：' + src);
    const bh = bar ? 34 : 0;
    let iw = w, ih = iw * nat[1] / nat[0];
    if (ih + bh > maxH) { ih = maxH - bh; iw = ih * nat[0] / nat[1]; }
    const fx = align === 'center' ? x + (w - iw) / 2 : align === 'right' ? x + w - iw : x;
    const f = this.box(Math.round(fx), y, Math.round(iw), Math.round(ih + bh), 'frame',
      (bar ? `<div class="bar"><b></b><b></b><b></b><span>${title}</span></div>` : '') + `<div class="vp" style="height:${Math.round(ih)}px"><img src="${ROOT + src}"></div>` + (note ? `<div class="note">${note}</div>` : ''));
    f.vp = f.querySelector('.vp'); f.iw = iw; f.ih = ih;
    return f;
  }
  /**
   * 聚光框：keys = [[时刻, [x, y, w, h] | null, 编号?], ...]，坐标是 0–1 的相对位置（与 .marks.json 相同）。
   * 框从上一处平滑移到下一处，框外压暗；null 表示收起。
   */
  spot(f, keys) {
    const e = document.createElement('div'); e.className = 'spot'; e.innerHTML = '<b></b>';
    f.vp.appendChild(e);
    const lab = e.querySelector('b'), D = 0.55;
    this.on(t => {
      let i = -1; for (let k = 0; k < keys.length; k++) if (t >= keys[k][0]) i = k;
      if (i < 0 || (!keys[i][1] && t > keys[i][0] + 0.4)) { e.style.opacity = 0; return; }
      const cur = keys[i], prev = i > 0 ? keys[i - 1] : null, p = EASE.inout(clamp((t - cur[0]) / D));
      let r = cur[1], o = 1;
      if (!cur[1]) { r = prev && prev[1]; o = 1 - clamp((t - cur[0]) / 0.4); }
      else if (prev && prev[1]) r = cur[1].map((v, k) => lerp(prev[1][k], v, p));
      else o = clamp((t - cur[0]) / 0.35);
      if (!r) { e.style.opacity = 0; return; }
      Object.assign(e.style, { left: r[0] * f.iw + 'px', top: r[1] * f.ih + 'px', width: r[2] * f.iw + 'px', height: r[3] * f.ih + 'px', opacity: o.toFixed(3) });
      const n = (cur[1] ? cur : prev || cur)[2];
      lab.style.display = n == null ? 'none' : 'flex'; lab.textContent = n == null ? '' : n;
    });
    return e;
  }
  /* ---- 动画（都只是登记，frame(t) 时统一计算） */
  /** 出现：kind = fade | up | down | left | right | pop | zoom | growx | growy。at < 0 表示一开始就在（封面） */
  in(el, at, kind = 'up', d = 0.6, ease = 'out') { this.anims.push({ el, at, d, kind, ease, type: 'in' }); return el; }
  out(el, at, d = 0.45) { this.anims.push({ el, at, d, type: 'out' }); return el; }
  /** 压暗到 v（讲过的条目退到后面，不消失） */
  dim(el, at, v = 0.4, d = 0.5) { this.anims.push({ el, at, d, v, type: 'dim' }); return el; }
  draw(p, at, d = 0.8, ease = 'inout') { const len = p.getTotalLength(); p.style.strokeDasharray = `${len} ${len}`; this.anims.push({ el: p, at, d, type: 'draw', len, ease }); return p; }
  drawArrow(a, at, d = 0.7) { this.draw(a.p, at, d); this.in(a.head, at + d * 0.85, 'fade', 0.2); return a; }
  hl(el, at, until = 1e9, v = 1) { this.anims.push({ el, at, until, v, type: 'hl' }); return el; }
  count(el, at, d, from, to, fmt = v => Math.round(v).toLocaleString('en-US')) { this.anims.push({ el, at, d, from, to, fmt, type: 'count' }); return el; }
  /** 关键帧：keys = [[t, { x, y, s, o, r }], ...]，相对元素原位（r 为旋转角度） */
  kf(el, keys, ease = 'inout') { this.anims.push({ el, keys, ease, type: 'kf' }); return el; }
  on(fn) { this.hooks.push(fn); }
  /** 沿路径流动的光点（表示数据、请求在流动） */
  flow(p, at, until = 1e9, { n = 4, period = 2.2, r = 6, color = 'var(--accent)' } = {}) {
    const len = p.getTotalLength(), dots = [];
    for (let i = 0; i < n; i++) dots.push(this.el('circle', { r, fill: color, opacity: 0 }));
    this.on(t => {
      const g = clamp((t - at) / 0.4) * (1 - clamp((t - until) / 0.4));
      dots.forEach((c, i) => {
        if (g <= 0) { c.setAttribute('opacity', 0); return; }
        let ph = ((t - at) / period + i / n) % 1; if (ph < 0) ph += 1;
        const pt = p.getPointAtLength(ph * len);
        c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
        c.setAttribute('opacity', g * Math.min(1, Math.sin(Math.PI * ph) * 2.2));
      });
    });
  }
  frame(t) {
    const st = new Map(), hlv = new Map();
    const get = el => { let s = st.get(el); if (!s) { s = { o: 1, tx: 0, ty: 0, s: 1, sx: 1, sy: 1, r: 0 }; st.set(el, s); } return s; };
    for (const a of this.anims) {
      if (a.type === 'in') {
        const p = EASE[a.ease](clamp((t - a.at) / a.d)), s = get(a.el);
        s.o *= a.kind === 'growx' || a.kind === 'growy' ? clamp(p * 3) : p;
        if (a.kind === 'up') s.ty += (1 - p) * 30;
        else if (a.kind === 'down') s.ty -= (1 - p) * 30;
        else if (a.kind === 'left') s.tx -= (1 - p) * 50;
        else if (a.kind === 'right') s.tx += (1 - p) * 50;
        else if (a.kind === 'pop') s.s *= 0.82 + 0.18 * EASE.back(clamp((t - a.at) / a.d));
        else if (a.kind === 'zoom') s.s *= 1.06 - 0.06 * p;
        else if (a.kind === 'growx') s.sx *= Math.max(0.001, p);
        else if (a.kind === 'growy') s.sy *= Math.max(0.001, p);
      } else if (a.type === 'out') get(a.el).o *= 1 - EASE.inout(clamp((t - a.at) / a.d));
      else if (a.type === 'dim') get(a.el).o *= 1 - (1 - a.v) * EASE.inout(clamp((t - a.at) / a.d));
      else if (a.type === 'draw') a.el.style.strokeDashoffset = a.len * (1 - EASE[a.ease](clamp((t - a.at) / a.d)));
      else if (a.type === 'hl') { const v = a.v * clamp((t - a.at) / 0.35) * (1 - clamp((t - a.until) / 0.4)); hlv.set(a.el, Math.max(hlv.get(a.el) || 0, v)); }
      else if (a.type === 'count') a.el.textContent = a.fmt(a.from + (a.to - a.from) * EASE.out(clamp((t - a.at) / a.d)));
      else if (a.type === 'kf') {
        const k = a.keys; let v = k[0][1];
        if (t >= k[k.length - 1][0]) v = k[k.length - 1][1];
        else for (let i = 0; i < k.length - 1; i++) if (t >= k[i][0] && t < k[i + 1][0]) {
          const p = EASE[a.ease]((t - k[i][0]) / (k[i + 1][0] - k[i][0])), A = k[i][1], B = k[i + 1][1]; v = {};
          for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) { const d0 = key === 's' || key === 'o' ? 1 : 0; v[key] = lerp(A[key] ?? d0, B[key] ?? d0, p); }
          break;
        }
        const s = get(a.el); s.tx += v.x || 0; s.ty += v.y || 0; s.s *= v.s ?? 1; s.o *= v.o ?? 1; s.r += v.r || 0;
      }
    }
    for (const [el, v] of hlv) el.style.setProperty('--hl', v.toFixed(3));
    for (const [el, s] of st) {
      el.style.opacity = clamp(s.o).toFixed(3);
      el.style.transform = `translate(${s.tx.toFixed(2)}px, ${s.ty.toFixed(2)}px) rotate(${s.r.toFixed(2)}deg) scale(${(s.s * s.sx).toFixed(4)}, ${(s.s * s.sy).toFixed(4)})`;
    }
    for (const h of this.hooks) h(t);
    // 幕间淡入淡出。第一幕不淡入：视频第一帧就是完整封面（文件缩略图可辨）；最后一幕不淡出：留资信息留到最后一帧
    const first = TM.scenes[0].id === this.id, last = TM.scenes[TM.scenes.length - 1].id === this.id;
    const fi = first || this.keepIn ? 1 : clamp(t / 0.5), fo = last || this.keepOut ? 1 : 1 - clamp((t - (this.dur - 0.45)) / 0.45);
    this.root.style.opacity = (EASE.inout(fi) * EASE.inout(fo)).toFixed(3);
  }
}

/* ---------------------------------------------------------- 外框：标识、进度站点、标题、字幕 */
const Chrome = {
  init(tm) {
    this.tm = tm;
    const st = TM.stations || [], prog = document.getElementById('prog');
    const x0 = 560, x1 = 1780, step = st.length > 1 ? (x1 - x0) / (st.length - 1) : 0;
    this.xs = st.map((_, i) => x0 + i * step);
    prog.querySelectorAll('.st').forEach(e => e.remove());
    this.nodes = st.map((name, i) => { const e = document.createElement('div'); e.className = 'st'; e.style.left = this.xs[i] + 'px'; e.innerHTML = `<i></i>${name}`; prog.appendChild(e); return e; });
    Object.assign(document.getElementById('progline').style, { left: x0 + 'px', width: (x1 - x0) + 'px' });
    this.fill = document.getElementById('progfill'); this.fill.style.left = x0 + 'px';
    const idx = TM.scenes.findIndex(s => s.id === tm.id);
    this.prev = idx > 0 ? TM.scenes[idx - 1].station : -1;
    const hd = document.getElementById('headline');
    hd.querySelector('.k').textContent = tm.kicker || ''; hd.querySelector('.k').style.display = tm.kicker ? '' : 'none';
    hd.querySelector('.h').textContent = tm.head || '';
    this.hd = hd; this.prog = prog; this.subEl = document.querySelector('#subs span');
    // 标识：深色底用浅色标识，浅色底用深色标识；封面与片尾自己排标识，外框的收起
    const b = SPEC.brand || {}, lk = document.getElementById('lockup');
    const files = [b.videoLogo || b.logo, b.videoLogo2 || b.logo2].filter(Boolean);
    lk.innerHTML = files.map(f => `<img src="${ROOT + f}">`).join('<i></i>');
    lk.style.display = tm.station < 0 || !files.length ? 'none' : 'flex';
  },
  frame(t) {
    const tm = this.tm, cur = tm.station, n = this.xs.length;
    this.prog.style.opacity = cur >= 0 && n ? 1 : 0;
    if (n > 1) {
      const p = EASE.inout(clamp((t - 0.2) / 0.8)), from = Math.min(Math.max(this.prev, 0), n - 1), to = Math.min(Math.max(cur, 0), n - 1);
      const pos = this.prev < 0 ? to : from + (to - from) * p;
      this.fill.style.width = Math.max(0, pos * (this.xs[1] - this.xs[0])) + 'px';
      this.nodes.forEach((e, i) => { e.className = 'st' + (i === cur ? ' cur' : i < cur ? ' past' : ''); });
    }
    const hp = EASE.out(clamp((t - 0.25) / 0.6));
    this.hd.style.opacity = tm.head ? hp * (1 - clamp((t - (tm.dur - 0.45)) / 0.45)) : 0;
    this.hd.style.transform = `translateY(${(1 - hp) * 16}px)`;
    // 字幕：与配音逐句同步，一行
    const s = tm.subs.find(x => t >= x.s && t < x.e + 0.06);
    if (s) { this.subEl.textContent = s.t; this.subEl.style.opacity = clamp((t - s.s) / 0.12) * clamp((s.e + 0.06 - t) / 0.1); this.subEl.style.display = 'inline-block'; }
    else this.subEl.style.display = 'none';
  },
};

/* ---------------------------------------------------------- 载入一幕、渲染一帧 */
const BUILD = {};                                    // 手写的幕：scenes/<幕>.js 里 BUILD.s03 = S => {...}
const KIT = {};                                      // 现成页型：kit.js 登记
let CUR = null;
const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => { NAT[src] = [im.naturalWidth, im.naturalHeight]; res(); }; im.onerror = () => rej(new Error('图片加载失败：' + src)); im.src = ROOT + src; });

window.__load = async id => {
  const b = SPEC.brand || {};
  document.body.className = (SPEC.theme || 'dark') === 'light' ? 'light' : '';
  // 品牌色：videoAccent 一个值就整套跟随（强调色、角标与序号、封面面板）；要分开配就写 videoColors: { accent, accent2, panel }
  const vc = Object.assign({}, b.videoAccent ? { accent: b.videoAccent, accent2: b.videoAccent, panel: b.videoAccent } : {}, b.videoColors || {});
  for (const k of Object.keys(vc)) document.body.style.setProperty('--' + k, vc[k]);
  await Promise.all((SPEC.images || []).filter(s => !NAT[s]).map(loadImg));
  await document.fonts.ready;
  const host = document.getElementById('scene'); host.innerHTML = '';
  const S = new Scene(id); host.appendChild(S.root);
  const build = BUILD[id] || (S.tm.type && KIT[S.tm.type] && (s => KIT[S.tm.type](s, S.tm.spec || {})));
  if (!build) throw new Error(`这一幕没有画面：${id}（在 script.js 里写 type，或加 scenes/${id}.js）`);
  build(S);
  Chrome.init(S.tm); CUR = S; S.frame(0);
  await Promise.all([...document.images].map(im => (im.complete ? Promise.resolve() : new Promise(r => { im.onload = im.onerror = r; }))));
  const bad = [...document.images].filter(im => im.complete && !im.naturalWidth && im.getAttribute('src')).map(im => im.getAttribute('src'));
  if (bad.length) throw new Error('图片加载失败：' + bad.join(', '));
  // 逐拍居中：量出每一拍结束时可见内容的外框，在标题下沿（196）与字幕上沿（950）之间垂直居中；只往下移，拍间 0.9 秒缓动
  S.offs = null;
  if (S.tm.station >= 0 && !S.noCenter) {
    const TOP = 196, BOT = 950;
    const box = t => {
      S.frame(t);
      let y0 = Infinity, y1 = -Infinity;
      S.root.querySelectorAll('.layer > *, svg.svg > *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || (r.width > 1800 && r.height > 900) || r.bottom < 120 || r.top > 1000) return;
        let o = 1, e = el;
        while (e && e !== S.root) { o *= +getComputedStyle(e).opacity; e = e.parentElement || e.parentNode; }
        if (o < 0.05) return;
        y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom);
      });
      return [y0, y1];
    };
    const center = ([y0, y1]) => {
      if (!isFinite(y0)) return null;
      const lo = TOP - y0, hi = BOT - y1, want = ((TOP + BOT) - (y0 + y1)) / 2;
      return lo <= hi ? Math.max(0, Math.round(Math.max(lo, Math.min(hi, want)))) : 0;
    };
    const ends = S.tm.beats.map(b => b.s + b.d); ends[ends.length - 1] = Math.max(ends[ends.length - 1], S.dur - 0.05);
    const offs = [];
    for (const t of ends) { const c = center(box(t)); offs.push(c == null ? (offs.length ? offs[offs.length - 1] : 0) : c); }
    S.offs = offs; S.offStarts = S.tm.beats.map(b => b.s);
    // 内容超出安全区（压到标题或字幕）时报出来，回去减内容
    const [y0, y1] = box(S.dur - 0.05);
    if (isFinite(y0) && y1 - y0 > BOT - TOP + 4) S.overflow = Math.round(y1 - y0 - (BOT - TOP));
    S.frame(0);
  }
  return { dur: S.dur, overflow: S.overflow || 0 };
};
const offAt = (S, t) => {
  if (!S.offs) return 0;
  const o = S.offs, st = S.offStarts; let v = o[0];
  for (let k = 1; k < o.length; k++) {
    const a = st[k] - 0.3; if (t <= a) break;
    const p = Math.min(1, (t - a) / 0.9), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    v = o[k - 1] + (o[k] - o[k - 1]) * e;
    if (p < 1) break;
  }
  return v;
};
window.__frame = async t => {
  CUR.frame(t);
  CUR.root.style.transform = CUR.offs ? `translateY(${offAt(CUR, t).toFixed(1)}px)` : '';
  Chrome.frame(t);
};
