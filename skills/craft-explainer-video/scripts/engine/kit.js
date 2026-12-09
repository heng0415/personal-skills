'use strict';
/* ============================================================
 * kit.js —— 现成页型：script.js 里给一幕写 type ＋ spec，就按这里的版式自动排，不用手写画面。
 *   与 PPT 逐幕一致：PPT 的每一页对应视频的一幕，内容相同、展示方式不同。
 *   出现时刻：每一条在配音「说到它」时出现（在字幕原文里找它的标题或其中的词，找不到就在前后之间均分），当前一条高亮。
 *
 * 页型：cover 封面 · keywords 关键词动效 · cards 卡片 · steps 步骤 · shot 截图聚光 · figure 整幅图聚光 ·
 *       facts 数字 · bars 条形图 · end 片尾留资
 * 加页型：KIT.名字 = (S, sp) => {...}；一幕要特别的画面就手写 scenes/<幕>.js（BUILD.<幕> 优先）。
 * 字号下限（1080p）：标题 ≥ 28px、正文 ≥ 22px、注释 ≥ 18px。
 * ========================================================== */
(() => {
  /** 配音里说到 key 的时刻（≥ after）；找不到返回 null */
  function cueOf(S, key, after) {
    const k = plainText(key);
    if (!k) return null;
    const segs = [k, ...k.split(/[　·、，,：:（）()／/＋+—\s]+/).filter(x => x.length >= 2)];
    let best = null;
    for (const seg of segs) {
      for (let L = Math.min(seg.length, 10); L >= 2; L--) {
        const sub = seg.slice(0, L); let hit = null;
        S.tm.beats.forEach(b => { let i = -1; while ((i = b.sub.indexOf(sub, i + 1)) >= 0) { const t = b.s + (b.ct[i] ?? 0); if (t >= after - 0.05 && (hit == null || t < hit)) hit = t; } });
        if (hit != null) { if (best == null || hit < best) best = hit; break; }
      }
      if (best != null && seg === k) break;
    }
    return best;
  }
  /** 给一串元素定出现时刻并登记动画；返回各条的时刻 */
  function timeline(S, items, { first = 0.5, hl = true } = {}) {
    if (!items.length) return [];
    const end = Math.max(first + 1, S.dur - 1.2), ts = [];
    let after = first;
    for (const it of items) { const t = it.at != null ? it.at : (it.key ? cueOf(S, it.key, after) : null); ts.push(t); if (t != null) after = t; }
    for (let i = 0; i < ts.length; i++) {
      if (ts[i] != null) continue;
      let j = i; while (j < ts.length && ts[j] == null) j++;
      const a = i === 0 ? first : ts[i - 1], b = j < ts.length ? ts[j] : Math.max(a + 0.6 * (j - i + 1), end);
      for (let k = i; k < j; k++) ts[k] = a + (b - a) * (k - i + 1) / (j - i + 1);
      i = j - 1;
    }
    for (let i = 1; i < ts.length; i++) ts[i] = Math.max(ts[i], ts[i - 1] + 0.18);
    items.forEach((it, i) => {
      // 第一条最晚 1.2 秒出现：开场白说得再长，画面也不空着等；高亮仍然跟着「说到它」的时刻走
      S.in(it.el, i === 0 && it.at == null ? Math.min(Math.max(0.25, ts[0] - 0.15), 1.2) : Math.max(0.25, ts[i] - 0.15), it.kind || 'up', 0.5);
      if (hl && it.hl !== false) S.hl(it.el, ts[i], i + 1 < ts.length ? ts[i + 1] - 0.1 : ts[i] + 2.6, 0.9);
    });
    return ts;
  }
  const div = (parent, cls, html, style) => { const e = document.createElement('div'); if (cls) e.className = cls; if (html != null) e.innerHTML = html; Object.assign(e.style, style || {}); parent.appendChild(e); return e; };
  const flowCard = (parent, cls, html, style) => div(parent, 'card ' + (cls || ''), html, Object.assign({ position: 'relative', left: 'auto', top: 'auto' }, style || {}));
  /** 内容多了整体缩小（不低于 0.8，再多就该回去删内容）；内容少了放大一些，不留大片空白 */
  function fit(S, wrap, x, y, w, maxH) {
    const h = wrap.getBoundingClientRect().height;
    let z = 1;
    if (h > maxH) { z = Math.max(0.8, maxH / h); if (maxH / h < 0.8) console.warn(`${S.id}：内容偏多（需要缩到 ${(maxH / h).toFixed(2)}），回讲稿或数据里减内容`); }
    else if (h < maxH * 0.5) z = Math.min(1.25, maxH * 0.62 / h);
    if (z !== 1) { wrap.style.zoom = z.toFixed(3); wrap.style.width = (w / z).toFixed(0) + 'px'; wrap.style.left = (x / z).toFixed(1) + 'px'; wrap.style.top = (y / z).toFixed(1) + 'px'; }
  }

  /* ---------- 封面：第一帧就是完整封面，不做入场动画 ---------- */
  KIT.cover = (S, sp) => {
    const b = SPEC.brand || {}, logos = [b.videoLogo || b.logo, b.videoLogo2 || b.logo2].filter(Boolean);
    const lines = Array.isArray(sp.title) ? sp.title : [sp.title];
    const big = Math.max(...lines.map(l => l.length)) > 12 ? 60 : 72;
    const left = S.box(130, 150, 900, null, '', `
      <div style="display:flex;align-items:center;gap:16px;height:40px">${logos.map(f => `<img src="${ROOT + f}" style="height:40px">`).join('<i style="width:2px;height:40px;background:var(--line)"></i>')}</div>
      ${sp.label ? `<div style="display:inline-block;margin-top:120px;font-size:24px;font-weight:700;color:#fff;background:var(--accent2);border-radius:8px;padding:6px 16px">${sp.label}</div>` : '<div style="height:120px"></div>'}
      <div style="font-size:${big}px;font-weight:800;margin-top:30px;line-height:1.3;white-space:nowrap">${lines.join('<br>')}</div>
      ${sp.sub ? `<div style="font-size:30px;color:var(--muted);margin-top:26px;line-height:1.55">${sp.sub}</div>` : ''}
      <div style="font-size:22px;color:var(--dim);margin-top:44px;line-height:1.6">${[b.sign, b.signEn].filter(Boolean).join('<br>')}</div>`);
    left.style.top = Math.round((H - left.getBoundingClientRect().height) / 2) + 'px';   // 封面内容垂直居中
    S.in(left, -1, 'fade', 0.01);
    const panel = S.box(1090, 0, 830, 1080, '', '', { background: 'var(--panel)' });
    S.in(panel, -1, 'fade', 0.01);
    if (sp.image) {
      const f = S.shot(sp.image, 1150, 0, 710, 640, { note: sp.note || '' });
      f.style.top = Math.round((H - f.getBoundingClientRect().height) / 2) + 'px';
      S.in(f, -1, 'fade', 0.01);
      S.kf(f, [[0, { s: 1.0 }], [S.dur, { s: 1.03 }]], 'lin');   // 轻微推近，封面不死板
    } else if (sp.points) {
      const p = S.box(1180, 0, 640, null, '', sp.points.map(x => `<div style="font-size:34px;color:#fff;line-height:1.4;margin:26px 0;display:flex;gap:18px;align-items:center"><i style="width:12px;height:12px;background:#fff;opacity:.8;flex:none"></i>${x}</div>`).join(''));
      p.style.top = Math.round((H - p.getBoundingClientRect().height) / 2) + 'px';
      S.in(p, -1, 'fade', 0.01);
    }
  };

  /* ---------- 关键词动效：文字是画面主体，讲理念、难处、价值的幕用。整句留给字幕 ----------
   * spec: { words: [{ t, size: 'xl' | 'l' | 'm', sub, fx: 'strike' | 'sink' | 'rise', key }], layout: 'stack' | 'row', keep }
   * fx 呼应词义：strike 被划掉（旧做法、痛点）· sink 下沉变暗（被压住、做不动）· rise 上扬变亮（价值、结果）
   */
  KIT.keywords = (S, sp) => {
    S.noCenter = true;
    const SZ = { xl: 150, l: 104, m: 68 }, words = sp.words, row = sp.layout === 'row';
    const host = S.box(0, 0, W, H, '', '');                       // 整组放进一个容器：词逐个出现时，容器平移让「已出现的那几个」保持居中
    const els = words.map(w => {
      const e = document.createElement('div'); e.className = 'abs kw';
      e.innerHTML = `${w.t}${w.fx === 'strike' ? '<i class="strike"></i>' : ''}${w.sub ? `<small>${w.sub}</small>` : ''}`;
      Object.assign(e.style, { fontSize: SZ[w.size || 'l'] + 'px', color: w.fx === 'rise' ? 'var(--accent)' : 'var(--text)' });
      host.appendChild(e); return e;
    });
    const sizes = els.map(e => e.getBoundingClientRect()), gap = row ? 90 : 60;
    const total = sizes.reduce((a, r) => a + (row ? r.width : r.height), 0) + gap * (els.length - 1);
    let cur = row ? (W - total) / 2 : (196 + 950 - total) / 2;
    const pos = [];
    els.forEach((e, i) => {
      const r = sizes[i];
      if (row) { e.style.left = cur + 'px'; e.style.top = ((196 + 950 - r.height) / 2) + 'px'; pos.push([cur, cur + r.width]); cur += r.width + gap; }
      else { e.style.left = ((W - r.width) / 2) + 'px'; e.style.top = cur + 'px'; pos.push([cur, cur + r.height]); cur += r.height + gap; }
    });
    const ts = timeline(S, els.map((el, i) => ({ el, key: words[i].key || words[i].t, kind: 'pop', hl: false })), { hl: false });
    // 第 k 个词出现后，前 k 个词这一组的中心对准画面中心
    const mid = row ? W / 2 : (196 + 950) / 2, shift = pos.map((p, k) => mid - (pos[0][0] + p[1]) / 2);
    S.on(t => {
      let v = shift[0];
      for (let k = 1; k < ts.length; k++) { const p = EASE.inout(clamp((t - (ts[k] - 0.35)) / 0.7)); v += (shift[k] - shift[k - 1]) * p; }
      host.style.transform = row ? `translateX(${v.toFixed(1)}px)` : `translateY(${v.toFixed(1)}px)`;
    });
    els.forEach((e, i) => {
      const w = words[i], next = i + 1 < ts.length ? ts[i + 1] : null;
      if (w.fx === 'strike') S.in(e.querySelector('.strike'), ts[i] + 0.7, 'growx', 0.35);
      if (w.fx === 'sink') S.kf(e, [[ts[i] + 0.7, { y: 0, o: 1, r: 0 }], [ts[i] + 1.5, { y: 14, o: 0.6, r: -2 }]]);
      if (w.fx === 'rise') S.kf(e, [[ts[i], { y: 18, s: 0.96 }], [ts[i] + 0.7, { y: 0, s: 1 }]], 'out');
      if (!sp.keep && next != null && w.fx !== 'sink') S.dim(e, next - 0.1, 0.38);   // 讲过的退到后面，视线跟着当前词
    });
  };

  /* ---------- 卡片：并列的几件事。spec: { items: [{ cap, t, d }], perRow } ---------- */
  KIT.cards = (S, sp) => {
    const n = sp.items.length, per = sp.perRow || (n <= 4 ? n : 3);
    const wrap = S.box(110, 214, 1700, null, '', '', { display: 'grid', gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))`, gap: '22px' });
    const items = sp.items.map(it => ({ key: it.key || it.t, el: flowCard(wrap, '', `${it.cap ? `<div class="acc" style="font-size:22px;font-weight:700;margin-bottom:8px">${md(it.cap)}</div>` : ''}<div class="t2">${md(it.t)}</div>${it.d ? `<div class="b" style="margin-top:10px">${md(it.d)}</div>` : ''}`, { padding: '26px 28px' }) }));
    fit(S, wrap, 110, 214, 1700, 720);
    timeline(S, items);
  };

  /* ---------- 步骤：落地路径、流程。spec: { items: [{ t, d }] } ---------- */
  KIT.steps = (S, sp) => {
    const n = sp.items.length;
    const wrap = S.box(110, 214, 1700, null, '', '', { display: 'grid', gridTemplateColumns: `repeat(${Math.min(n, 5)}, minmax(0, 1fr))`, gap: '20px' });
    const items = sp.items.map((it, i) => ({ key: it.key || it.t, kind: 'left', el: flowCard(wrap, '', `<div style="display:flex;align-items:center;gap:14px"><span class="num">${i + 1}</span><div class="t2">${md(it.t)}</div></div>${it.d ? `<div class="b" style="margin-top:14px">${md(it.d)}</div>` : ''}`, { padding: '24px 26px' }) }));
    fit(S, wrap, 110, 214, 1700, 720);
    timeline(S, items);
  };

  /* ---------- 截图聚光：左边讲解条目，右边整幅截图不动，讲到第几条，聚光框移到第几个标注 ----------
   * spec: { image, title, note, side: [{ t, d, key }], spots: 默认用截图同名 .marks.json（与 PPT 的编号框同一份）}
   */
  KIT.shot = (S, sp) => {
    const f = S.shot(sp.image, 668, 196, 1152, 754, { title: sp.title || '', note: sp.note || '', align: 'right' });
    S.in(f, 0.15, 'zoom', 0.6);
    const wrap = S.box(100, 214, 520, null, '', '', { display: 'flex', flexDirection: 'column', gap: '18px' });
    const items = (sp.side || []).map((it, i) => ({ key: it.key || it.t, kind: 'left', el: flowCard(wrap, 'row', `<span class="num">${i + 1}</span><div><div class="t2" style="font-size:28px">${md(it.t)}</div>${it.d ? `<div class="b" style="font-size:22px;margin-top:4px">${md(it.d)}</div>` : ''}</div>`, { padding: '18px 22px' }) }));
    fit(S, wrap, 100, 214, 520, 720);
    // 讲解条目相对截图垂直居中（不顶在上面）
    const z = parseFloat(wrap.style.zoom || 1), fr = f.getBoundingClientRect(), wh = wrap.getBoundingClientRect().height;
    wrap.style.top = ((fr.top + (fr.height - wh) / 2) / z).toFixed(1) + 'px';
    const ts = timeline(S, items);
    const marks = sp.spots === false ? [] : (Array.isArray(sp.spots) ? sp.spots : (SPEC.marks[sp.image] || []).map(m => [m.x, m.y, m.w, m.h]));
    if (marks.length && ts.length) {
      const keys = ts.slice(0, marks.length).map((t, i) => [t, marks[i], i + 1]);
      keys.push([S.dur - 0.9, null]);
      S.spot(f, keys);
    }
  };

  /* ---------- 整幅图聚光：架构图、流程图。整幅放好全程不动，按讲解逐块圈出 ----------
   * spec: { image, note, spots: [[x, y, w, h], ...]（0–1），cues: ['词', ...] 每块在说到哪个词时圈出；不给 cues 就一拍一块（第 0 拍看全图）}
   */
  KIT.figure = (S, sp) => {
    const f = S.shot(sp.image, 110, 206, 1700, 730, { bar: false, note: sp.note || '' });
    S.in(f, 0.15, 'zoom', 0.6);
    const marks = Array.isArray(sp.spots) ? sp.spots : (SPEC.marks[sp.image] || []).map(m => [m.x, m.y, m.w, m.h]);
    if (!marks.length) return;
    let after = 0.5;
    const keys = marks.map((r, i) => {
      let t = sp.cues && sp.cues[i] ? cueOf(S, sp.cues[i], after) : null;
      if (t == null) t = S.tm.beats.length > marks.length ? S.b(i + 1) + 0.2 : 0.8 + (S.dur - 2.4) * (i / marks.length);
      after = t; return [t, r, i + 1];
    });
    keys.push([S.dur - 0.9, null]);
    S.spot(f, keys);
  };

  /* ---------- 数字：至多四个硬信息，数到位。spec: { items: [{ big, cap, note, count: { to, from, suffix, prefix } }] } ---------- */
  KIT.facts = (S, sp) => {
    const n = sp.items.length;
    const wrap = S.box(110, 214, 1700, null, '', '', { display: 'grid', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: '22px' });
    const items = sp.items.map(it => ({ key: it.key || it.cap, kind: 'pop', it, el: flowCard(wrap, 'center', `<div class="acc big" style="font-size:${n > 3 ? 64 : 80}px;font-weight:800;line-height:1.2;white-space:nowrap">${md(it.big)}</div><div class="t2" style="margin-top:10px">${md(it.cap)}</div>${it.note ? `<div class="cap" style="margin-top:8px">${md(it.note)}</div>` : ''}`, { padding: '40px 20px' }) }));
    fit(S, wrap, 110, 214, 1700, 720);
    const ts = timeline(S, items);
    // count：数字从 from 数到 to（数到位后显示的就是 prefix ＋ to ＋ suffix，会取代 big 的文字，所以两处要写成同一个数）；decimals 小数位
    items.forEach((x, i) => { const c = x.it.count; if (c) S.count(x.el.querySelector('.big'), ts[i], 1.2, c.from || 0, c.to, v => (c.prefix || '') + v.toLocaleString('en-US', { minimumFractionDigits: c.decimals || 0, maximumFractionDigits: c.decimals || 0 }) + (c.suffix || '')); });
  };

  /* ---------- 条形图：一幕只讲清一个对比，条和数值跟着讲解依次出现。spec: { cap, bars: [{ lab, v, show, key }] } ---------- */
  KIT.bars = (S, sp) => {
    const mx = Math.max(...sp.bars.map(b => b.v));
    const box = S.card(210, 240, 1500, null, '', sp.cap ? `<div class="cap" style="margin-bottom:18px">${md(sp.cap)}</div>` : '', { padding: '34px 44px' });
    const items = [];
    sp.bars.forEach(b => {
      const row = div(box, '', null, { display: 'flex', alignItems: 'center', gap: '20px', margin: '16px 0' });
      const lab = div(row, 't2', md(b.lab), { flex: 'none', width: '300px' });
      const tr = div(row, '', null, { flex: '1', height: '44px', position: 'relative' });
      const pct = (b.v / mx * 84).toFixed(1);
      const bar = div(tr, 'vbar', null, { left: 0, top: 0, bottom: 0, width: pct + '%' });
      const v = div(tr, 'acc', md(b.show || String(b.v)), { position: 'absolute', left: `calc(${pct}% + 14px)`, top: '2px', fontSize: '28px', fontWeight: 700, whiteSpace: 'nowrap' });
      items.push({ el: lab, key: b.key || b.lab, kind: 'fade', hl: false }, { el: bar, key: null, kind: 'growx', hl: false }, { el: v, key: null, kind: 'fade', hl: false });
    });
    timeline(S, items, { hl: false });
  };

  /* ---------- 片尾：品牌口号 ＋ 留资，二维码与邮箱留到最后一帧。spec: { slogan: [行…], cta, mail, qr } ---------- */
  KIT.end = (S, sp) => {
    const b = SPEC.brand || {}, logo = b.videoLogo || b.logo, lines = Array.isArray(sp.slogan) ? sp.slogan : [sp.slogan || ''];
    const top = S.box(160, 300, 1600, null, '', `<div style="display:flex;align-items:center;justify-content:center;gap:50px">
      ${logo ? `<img src="${ROOT + logo}" style="height:110px"><i style="width:3px;height:170px;background:var(--line)"></i>` : ''}
      <div style="font-size:60px;line-height:1.45;font-weight:600;letter-spacing:2px;text-align:${logo ? 'left' : 'center'}">${lines.join('<br>')}</div></div>`);
    S.in(top, 0.4, 'zoom', 0.8);
    const sign = [b.sign, b.signEn].filter(Boolean).join('<br>');
    // 有二维码：二维码在左、文字在右；没有二维码：文字居中，邮箱放大（它是唯一的联系方式）
    const lead = S.box(460, 610, 1000, null, '', `<div style="display:flex;align-items:center;justify-content:center;gap:40px;border-top:2px solid var(--line);padding-top:40px;text-align:${sp.qr ? 'left' : 'center'}">
      ${sp.qr ? `<div style="width:180px;height:180px;flex:none;border-radius:12px;padding:10px;background:#fff"><img src="${ROOT + sp.qr}" style="width:100%;height:100%;display:block"></div>` : ''}
      <div>${sp.cta ? `<div style="font-size:32px;font-weight:700">${sp.cta}</div>` : ''}${sp.mail ? `<div class="acc" style="font-size:${sp.qr ? 28 : 40}px;font-weight:${sp.qr ? 500 : 700};margin-top:14px;white-space:nowrap">${sp.mail}</div>` : ''}
      ${sign ? `<div style="font-size:22px;color:var(--dim);margin-top:14px;line-height:1.5">${sign}</div>` : ''}</div></div>`);
    S.in(lead, 1.4, 'up', 0.6);
  };

  window.KITLIB = { cueOf, timeline, fit, flowCard, div };   // 手写的幕可以直接用这些工具
})();
