'use strict';
/**
 * deck.js —— 通用 PPT 引擎（pptxgenjs）：设计系统 ＋ 页型 ＋ 排版门禁
 *
 * 设计原则（改引擎前先读 references/design-rules.md）：
 *   · 两色：一种墨色（深色底为白）＋ 一种强调色 ＋ 中性灰面。不用渐变、光晕、满页图标与堆叠卡片。
 *   · 一页一件事：眉题 ＋ 一句白话标题（单色、一行）＋ 少量正文；细节进讲者备注。
 *   · 截图是主角：功能页左侧大截图，截图上画编号标注框，编号与右侧「怎么做」一一对应。
 *   · 名称类文字一行放下：放不下先缩字号（fit1），再回数据层改短；正文 1.5 倍行距。
 * 门禁（构建时即中止或记入 issues）：字号下限、溢出估算、标题一行、名称不换行、空文本框。
 * PowerPoint 兼容：选项对象每次新建（不共用 shadow）；细线用细矩形；不写空字符串；写出后跑 fix_ids.js。
 *
 * 页型：cover · toc · chapter · story · problems · feature · figure · cards · steps · table · facts · logos · end
 * 加新页型：在 Deck.prototype 上加同名方法，签名 (s) => void，先调 this.frame(s) 取 { slide, top, bottom }。
 */
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');
const isz = require('image-size');
const sizeOf = isz.imageSize || isz.default || isz;
const { estLines, lastLineChars, estHeight, textW, assertMin, plain, LS } = require('./lib');

const W = 13.333, H = 7.5, M = 0.62, CW = W - 2 * M;
const TOP = 1.6, BOTTOM = 6.72;

const THEMES = {
  // 浅色：产品介绍、白天投屏、打印
  light: { bg: 'FFFFFF', ink: '0B1B33', text: '1C2A42', text2: '44536B', text3: '7A889E', accent: '2459E8', accentDeep: '17388F',
    tint: 'EEF3FE', tint2: 'F5F7FA', line: 'DCE3EC', onAccent: 'FFFFFF', onAccent2: 'DCE7FF', bar: 'F1F4F8', shot: 'FFFFFF' },
  // 深色：对外方案、与视频配套、大屏
  dark: { bg: '081326', ink: 'FFFFFF', text: 'E8EEF8', text2: 'B8C5DA', text3: '8496B2', accent: '4C8DFF', accentDeep: '1B3F8F',
    tint: '12264A', tint2: '0E1D3A', line: '27416E', onAccent: 'FFFFFF', onAccent2: 'DCE7FF', bar: '1A2B4D', shot: '0E1D3A' },
};

class Deck {
  constructor(D, baseDir) {
    this.D = D; this.base = baseDir;
    const b = D.meta.brand || {};
    this.K = { ...THEMES[D.meta.theme || 'light'], ...(b.colors || {}) };
    this.F = b.font || 'Microsoft YaHei';
    this.brand = b;
    this.pres = new pptxgen();
    this.pres.layout = 'LAYOUT_WIDE';
    this.pres.author = b.sign || '';
    this.pres.company = b.signEn || '';
    this.pres.title = D.meta.title;
    this.n = 0; this.total = D.pages.length; this.issues = [];
  }
  abs(p) { return path.isAbsolute(p) ? p : path.join(this.base, p); }
  dims(f) { const d = sizeOf(fs.readFileSync(f)); return [d.width, d.height]; }
  need(file, what) { const f = this.abs(file); if (!fs.existsSync(f)) throw new Error(`第 ${this.n} 页 缺${what || '图片'}：${file}`); return f; }

  /* ---------------- 基本绘制 ---------------- */
  /** 文本框。o.role 字号门禁（默认 list ≥ 10pt）；o.one 名称类一行放下；默认估算溢出 */
  t(slide, text, box, o = {}) {
    const K = this.K;
    if (!plain(text).trim()) throw new Error(`第 ${this.n} 页 空文本框（PowerPoint 会判为损坏）：${o.where || ''}`);
    const size = o.size || 13, ls = o.ls || (o.one ? 1.0 : LS);
    assertMin(o.role || 'list', size, `第 ${this.n} 页 ${o.where || plain(text).slice(0, 16)}`);
    const paras = Array.isArray(text) ? text : [text];
    const rr = [];
    paras.forEach((p, i) => {
      const base = { fontFace: this.F, fontSize: size, color: o.color || K.text2, bold: !!o.bold };
      const r = [];
      const re = /(\*\*[^*]+\*\*|<em>[^<]+<\/em>)/g; let last = 0, m; const s = String(p);
      while ((m = re.exec(s))) {
        if (m.index > last) r.push({ text: s.slice(last, m.index), options: { ...base } });
        const tok = m[0];
        if (tok.startsWith('**')) r.push({ text: tok.slice(2, -2), options: { ...base, bold: true, color: o.boldColor || K.ink } });
        else r.push({ text: tok.slice(4, -5), options: { ...base, bold: true, color: o.emColor || K.accent } });
        last = m.index + tok.length;
      }
      if (last < s.length) r.push({ text: s.slice(last), options: { ...base } });
      r.forEach(x => { x.options.lineSpacingMultiple = ls; x.options.paraSpaceAfter = o.after || 0; });
      if (i < paras.length - 1 && r.length) r[r.length - 1].options.breakLine = true;
      rr.push(...r);
    });
    slide.addText(rr, { x: box.x, y: box.y, w: box.w, h: box.h, margin: 0, align: o.align || 'left', valign: o.valign || 'top',
      isTextBox: true, fit: 'none', autoFit: false, shrinkText: false, charSpacing: o.charSpacing });
    // 留 4% 余量：PowerPoint 里的字宽比估算略宽
    if (o.one) paras.forEach(p => plain(String(p)).split('\n').forEach(l => {
      if (estLines(l, size, box.w * 0.96) > 1) this.issues.push(`第 ${this.n} 页 ${o.where || ''} 换行：「${l.slice(0, 18)}」（名称类文字要一行放下：这里一行约 ${lastLineChars('字', size, box.w * 0.96).perLine} 个汉字，现在 ${l.length} 字）`);
    }));
    else if (o.check !== false) {
      const need = estHeight(paras.map(String), size, box.w * 0.96, { ls, after: o.after || 0 });
      if (need > box.h + 0.03) {
        const per = lastLineChars('字', size, box.w * 0.96).perLine, can = Math.max(1, Math.floor((box.h + 0.03) / (size * ls * 1.18 / 72)));
        this.issues.push(`第 ${this.n} 页 ${o.where || ''}「${plain(paras[0]).slice(0, 16)}」溢出：每行约 ${per} 个汉字、放得下 ${can} 行（约 ${per * can} 字），现在 ${plain(paras.join('')).length} 字`);
      }
    }
    // 不留单字或标点落单的行。估算的每行字数与真实渲染可能差一个字，所以按三种行宽各算一遍，任何一种落单都报
    if (!o.one && o.orphan !== false && (o.align || 'left') === 'left') paras.forEach(p => {
      const rs = [0.96, 1.0, 1.04].map(f => lastLineChars(String(p), size, box.w * f)), r = rs.find(x => x.lines > 1 && x.n <= 2);
      if (r) this.issues.push(`第 ${this.n} 页 ${o.where || ''}「${plain(String(p)).slice(0, 14)}…」最后一行可能只剩 ${r.n} 个字（落单）：每行约 ${rs[0].perLine}–${rs[2].perLine} 个汉字，现在 ${plain(String(p)).length} 字，删两三个字或多写四五个字`);
    });
  }
  /** 文字高度估算（英寸） */
  h(text, size, w, ls = LS, after = 0) { return estHeight((Array.isArray(text) ? text : [text]).map(String), size, w * 0.96, { ls, after }); }
  /** 一组名称里最长的一条放进一行的字号（从 size 往下缩到 min） */
  fit1(texts, size, w, min = 10.5) {
    let s = size;
    while (s > min && texts.filter(Boolean).some(t => estLines(plain(String(t)), s, w * 0.96) > 1)) s -= 0.5;
    return s;
  }
  rect(slide, box, fill, o = {}) {
    const opt = { x: box.x, y: box.y, w: box.w, h: box.h, fill: fill ? { color: fill } : { type: 'none' }, line: o.line ? { color: o.line, width: o.lw || 0.75 } : { type: 'none' } };
    // 阴影对象每次新建：pptxgenjs 会原地改写它，共用时第二个形状起写出非法数值，PowerPoint 打不开
    if (o.shadow) opt.shadow = { type: 'outer', blur: 10, offset: 3, angle: 90, color: '0B1B33', opacity: 0.14 };
    if (o.r) { opt.rectRadius = o.r; slide.addShape(this.pres.ShapeType.roundRect, opt); } else slide.addShape(this.pres.ShapeType.rect, opt);
  }
  oval(slide, box, fill, o = {}) {
    slide.addShape(this.pres.ShapeType.ellipse, { x: box.x, y: box.y, w: box.w, h: box.h, fill: { color: fill }, line: o.line ? { color: o.line, width: o.lw || 1 } : { type: 'none' } });
  }
  /** 细线一律用细矩形（零宽线段在 PowerPoint for Mac 上表现不稳定） */
  hl(slide, x, y, w, color, t = 0.012) { this.rect(slide, { x, y: y - t / 2, w, h: t }, color || this.K.line); }
  vl(slide, x, y, h, color, t = 0.012) { this.rect(slide, { x: x - t / 2, y, w: t, h }, color || this.K.line); }
  badge(slide, cx, cy, n, d = 0.3, fill) {
    this.oval(slide, { x: cx - d / 2, y: cy - d / 2, w: d, h: d }, fill || this.K.accent, { line: 'FFFFFF', lw: 1.25 });
    this.t(slide, String(n), { x: cx - d / 2, y: cy - d / 2, w: d, h: d }, { size: d >= 0.3 ? 11.5 : 10.5, color: 'FFFFFF', bold: true, align: 'center', valign: 'middle', one: true, where: '编号' });
  }
  /** 图片等比放进 box（contain），返回实际区域 */
  img(slide, file, box) {
    const f = this.need(file); const [iw, ih] = this.dims(f);
    const k = Math.min(box.w / iw, box.h / ih), w = iw * k, h = ih * k;
    const x = box.x + (box.w - w) / 2, y = box.y + (box.h - h) / 2;
    slide.addImage({ path: f, x, y, w, h });
    return { x, y, w, h };
  }
  /** 截图：窗口框（顶栏三点 ＋ 窗口名）＋ 浅阴影；同名 .marks.json 存在时画编号标注框 */
  shot(slide, file, box, o = {}) {
    const K = this.K, f = this.need(file, '截图');
    const [iw, ih] = this.dims(f), bar = o.bar === false ? 0 : 0.26;
    let w = box.w, h = w * ih / iw;
    if (h + bar > box.h) { h = box.h - bar; w = h * iw / ih; }
    const x = o.align === 'center' ? box.x + (box.w - w) / 2 : box.x, y = o.valign === 'middle' ? box.y + (box.h - h - bar) / 2 : box.y;
    this.rect(slide, { x, y, w, h: h + bar }, K.shot, { line: K.line, lw: 0.75, shadow: true });
    if (bar) {
      this.rect(slide, { x, y, w, h: bar }, K.bar);
      ['F2A3A3', 'F5D28A', '9FD9B5'].forEach((c, i) => this.oval(slide, { x: x + 0.12 + i * 0.15, y: y + bar / 2 - 0.045, w: 0.09, h: 0.09 }, c));
      if (o.window) this.t(slide, o.window, { x: x + 0.7, y, w: w - 1.4, h: bar }, { size: 9, color: K.text3, align: 'center', valign: 'middle', role: 'foot', one: true, where: '窗口名' });
    }
    slide.addImage({ path: f, x, y: y + bar, w, h });
    const r = { x, y: y + bar, w, h };
    this.marks(slide, r, this.loadMarks(file, o.marks));
    return { ...r, top: y, bottom: y + bar + h };
  }
  /** 标注：页面里 marks: [...] 直接给，或读截图同名的 .marks.json（[{ n, x, y, w, h }]，0–1 相对截图）；marks: false 不画 */
  loadMarks(img, given) {
    if (given === false) return [];
    if (Array.isArray(given)) return given;
    const f = this.abs(img).replace(/\.(jpg|jpeg|png)$/i, '.marks.json');
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  }
  marks(slide, r, marks) {
    marks.forEach(m => {
      const bx = r.x + m.x * r.w, by = r.y + m.y * r.h, bw = m.w * r.w, bh = m.h * r.h;
      slide.addShape(this.pres.ShapeType.roundRect, { x: bx, y: by, w: bw, h: bh, rectRadius: 0.04, fill: { type: 'none' }, line: { color: this.K.accent, width: 1.75 } });
      const d = 0.28, cx = Math.min(Math.max(bx, r.x + d / 2 + 0.02), r.x + r.w - d / 2 - 0.02), cy = Math.min(Math.max(by, r.y + d / 2 + 0.02), r.y + r.h - d / 2 - 0.02);
      this.badge(slide, cx, cy, m.n, d);
    });
  }
  /** 色带：一句结论或提示（每页至多一条） */
  band(slide, b, x, y, w) {
    const K = this.K, lw = b.label ? textW(b.label, 13.5) + 0.3 : 0;
    const h = Math.max(0.6, this.h(b.text, 13.5, w - 0.5 - lw) + 0.28);
    this.rect(slide, { x, y, w, h }, K.tint);
    this.rect(slide, { x, y, w: 0.06, h }, K.accent);
    if (b.label) this.t(slide, b.label, { x: x + 0.26, y: y + 0.14, w: lw, h: h - 0.24 }, { size: 13.5, color: K.accent, bold: true, check: false, orphan: false, where: '色带标签' });   // 与正文同字号同行距，基线对齐
    this.t(slide, b.text, { x: x + 0.26 + lw, y: y + 0.14, w: w - 0.5 - lw, h: h - 0.24 }, { size: 13.5, color: K.ink, role: 'concl', where: '色带' });
    return h;
  }
  bandH(b, w) { const lw = b.label ? textW(b.label, 13.5) + 0.3 : 0; return Math.max(0.6, this.h(b.text, 13.5, w - 0.5 - lw) + 0.28); }

  /* ---------------- 页框 ---------------- */
  /** 标识：一到两个标识等高并排（可见内容高度相同，竖线分隔）。标识图请先裁掉四周透明边 */
  logos(slide, xRight, y, h) {
    const files = [this.brand.logo, this.brand.logo2].filter(Boolean).map(f => this.abs(f)).filter(f => fs.existsSync(f));
    if (!files.length) return 0;
    const ws = files.map(f => { const [w, hh] = this.dims(f); return h * w / hh; });
    const g = 0.2, total = ws.reduce((a, b) => a + b, 0) + (files.length - 1) * 2 * g;
    let x = xRight - total;
    files.forEach((f, i) => {
      slide.addImage({ path: f, x, y, w: ws[i], h });
      x += ws[i];
      if (i < files.length - 1) { this.vl(slide, x + g, y + h * 0.05, h * 0.9, this.K.line, 0.014); x += 2 * g; }
    });
    return total;
  }
  footer(slide, s) {
    const K = this.K, y = 7.0, nav = this.D.meta.nav || [];
    this.hl(slide, M, y - 0.07, CW, K.line, 0.01);
    let x = M;
    nav.forEach(it => {
      const cur = it.key === s.nav, w = textW(it.label, 9.5) + 0.08;
      if (cur) this.rect(slide, { x, y: y - 0.085, w, h: 0.035 }, K.accent);
      this.t(slide, it.label, { x, y, w: w + 0.1, h: 0.26 }, { size: 9.5, color: cur ? K.accent : K.text3, bold: cur, valign: 'middle', role: 'foot', one: true, where: '导航' });
      x += w + 0.36;
    });
    this.t(slide, `${String(this.n).padStart(2, '0')} / ${this.total}`, { x: W - M - 1.0, y, w: 1.0, h: 0.26 }, { size: 9.5, color: K.text3, align: 'right', valign: 'middle', role: 'foot', one: true, where: '页码' });
    if (this.brand.sign) this.t(slide, this.brand.sign, { x: W - M - 5.2, y, w: 4.1, h: 0.26 }, { size: 9, color: K.text3, align: 'right', valign: 'middle', role: 'foot', one: true, where: '署名' });
  }
  /** 内容页框：眉题 ＋ 标题（单色、一行）＋ 可选导语 ＋ 标识 ＋ 页脚 ＋ 讲者备注；返回可用区域 */
  frame(s) {
    const K = this.K, slide = this.pres.addSlide(); this.n++;
    slide.background = { color: K.bg };
    this.logos(slide, W - M, 0.36, 0.24);
    if (s.label) {
      this.rect(slide, { x: M, y: 0.45, w: 0.09, h: 0.09 }, K.accent);
      this.t(slide, s.label, { x: M + 0.2, y: 0.36, w: 7.5, h: 0.28 }, { size: 11, color: K.accent, bold: true, valign: 'middle', one: true, where: '眉题' });
    }
    this.t(slide, s.title, { x: M, y: 0.7, w: CW, h: 0.6 }, { size: 26, color: K.ink, bold: true, valign: 'middle', one: true, where: '标题' });
    let top = TOP;
    if (s.lead) {
      const lw = Math.min(CW, 11.2), lh = this.h(s.lead, 14, lw);
      this.t(slide, s.lead, { x: M, y: 1.36, w: lw, h: lh }, { size: 14, color: K.text2, where: '导语' });
      top = 1.36 + lh + 0.22;
    }
    this.footer(slide, s);
    this.notes(slide, s);
    return { slide, top, bottom: BOTTOM };
  }
  /** 讲者备注 ＝ 这一页的讲稿（做配套视频时就是旁白）。没写备注的页会记一条提醒 */
  notes(slide, s) {
    const parts = [s.label, plain(Array.isArray(s.title) ? s.title.join('') : s.title), s.notes].filter(Boolean);
    slide.addNotes(parts.join('\n'));
    if (!s.notes && !['cover', 'toc', 'chapter', 'end'].includes(s.type)) this.warn = (this.warn || []).concat(`第 ${this.n} 页没有讲者备注（notes）`);
  }
  /** 一组等高的块在 [top, bottom] 里垂直居中，返回起始 y */
  mid(top, bottom, h) { return top + Math.max(0, (bottom - top - h) / 2) * 0.9; }

  /**
   * 版面饱满：内容少的页整体放大一些（最多 1.3 倍），不留大片空白；内容多的页保持原字号。
   * heightAt(k) 返回放大 k 倍时这组内容的总高；从 1.3 往下找第一个不超过可用高度 78% 的倍数。
   */
  fill(heightAt, avail) {
    for (let k = 1.3; k > 1.001; k -= 0.05) if (heightAt(k) <= avail * 0.78) return k;
    return 1;
  }

  /* ---------------- 页型 ---------------- */
  /** 封面：{ label, title: [行…], sub, date, image? }。第一页就要让人知道这是什么、给谁看 */
  cover(s) {
    const K = this.K, slide = this.pres.addSlide(); this.n++;
    slide.background = { color: K.bg };
    const px = 7.9;
    this.rect(slide, { x: px, y: 0, w: W - px, h: H }, this.D.meta.theme === 'dark' ? K.tint : K.accentDeep);
    this.logos(slide, M + this.logosW(0.34), 0.5, 0.34);
    const lines = Array.isArray(s.title) ? s.title : [s.title];
    const tw = px - M - 0.5, size = this.fit1(lines, 40, tw, 28), lh = size * 1.32 / 72;
    let y = 2.15;
    if (s.label) { this.t(slide, s.label, { x: M, y, w: tw, h: 0.34 }, { size: 13, color: K.accent, bold: true, valign: 'middle', one: true, charSpacing: 1, where: '封面标签' }); y += 0.62; }
    lines.forEach(l => { this.t(slide, l, { x: M, y, w: tw, h: lh }, { size, color: K.ink, bold: true, valign: 'middle', one: true, where: '封面标题' }); y += lh; });
    if (s.sub) { const sh = this.h(s.sub, 16, tw); this.t(slide, s.sub, { x: M, y: y + 0.28, w: tw, h: sh }, { size: 16, color: K.text2, where: '封面副标题' }); }
    const foot = [this.brand.sign, this.brand.signEn, s.date].filter(Boolean);
    if (foot.length) this.t(slide, foot, { x: M, y: H - 0.5 - foot.length * 0.3, w: tw, h: foot.length * 0.3 }, { size: 11, color: K.text3, ls: 1.35, role: 'list', check: false, where: '封面署名' });
    if (s.image) this.shot(slide, s.image, { x: px + 0.55, y: 1.5, w: W - px - 1.1, h: 4.5 }, { align: 'center', valign: 'middle', marks: false });
    else if (s.points) {   // 没有图时右侧放三四个要点，不留空面板
      let yy = (H - s.points.length * 0.62) / 2; const pw = W - px - 1.4;
      s.points.forEach(p => { this.rect(slide, { x: px + 0.7, y: yy + 0.13, w: 0.09, h: 0.09 }, K.onAccent2);
        this.t(slide, p, { x: px + 0.95, y: yy, w: pw - 0.25, h: 0.36 }, { size: this.fit1(s.points, 16, pw - 0.25, 12), color: K.onAccent, valign: 'middle', one: true, where: '封面要点' }); yy += 0.62; });
    }
    slide.addNotes([plain(lines.join('')), s.notes].filter(Boolean).join('\n'));
  }
  logosW(h) {
    const files = [this.brand.logo, this.brand.logo2].filter(Boolean).map(f => this.abs(f)).filter(f => fs.existsSync(f));
    return files.map(f => { const [w, hh] = this.dims(f); return h * w / hh; }).reduce((a, b) => a + b, 0) + Math.max(0, files.length - 1) * 0.4;
  }
  /** 目录：竖列，一行一部分（序号 ＋ 名称 ＋ 一句说明）。items: [{ t, d }] */
  toc(s) {
    const K = this.K, { slide, top, bottom } = this.frame({ ...s, title: s.title || '目录' });
    const n = s.items.length, rh = Math.min(1.2, (bottom - top) / n), y0 = this.mid(top, bottom, rh * n);
    const ns = this.fit1(s.items.map(i => i.t), rh > 1 ? 22 : 19, 4.2, 13);
    s.items.forEach((it, i) => {
      const y = y0 + i * rh;
      if (i) this.hl(slide, M, y, CW, K.line);
      this.t(slide, String(i + 1).padStart(2, '0'), { x: M, y, w: 0.9, h: rh }, { size: 20, color: K.accent, bold: true, valign: 'middle', one: true, where: '目录序号' });
      this.t(slide, it.t, { x: M + 1.0, y, w: 4.2, h: rh }, { size: ns, color: K.ink, bold: true, valign: 'middle', one: true, where: '目录名称' });
      if (it.d) this.t(slide, it.d, { x: M + 5.5, y, w: CW - 5.5, h: rh }, { size: this.fit1(s.items.map(i => i.d), rh > 1 ? 15 : 13.5, CW - 5.5, 11), color: K.text2, valign: 'middle', one: true, where: '目录说明' });
    });
  }
  /** 章节页：{ n, title, lead, points: [短名…] }。给节奏：大序号 ＋ 本部分看什么 */
  chapter(s) {
    const K = this.K, slide = this.pres.addSlide(); this.n++;
    slide.background = { color: K.bg };
    const pw = 5.3;
    this.rect(slide, { x: 0, y: 0, w: pw, h: H }, this.D.meta.theme === 'dark' ? K.tint : K.accentDeep);
    this.t(slide, String(s.n).padStart(2, '0'), { x: M, y: 2.0, w: pw - M - 0.4, h: 1.5 }, { size: 88, color: K.onAccent, bold: true, valign: 'middle', one: true, where: '章节序号' });
    this.t(slide, s.title, { x: M, y: 3.7, w: pw - M - 0.4, h: 0.7 }, { size: this.fit1([s.title], 28, pw - M - 0.4, 18), color: K.onAccent, bold: true, valign: 'middle', one: true, where: '章节名' });
    const x = pw + 0.75, w = W - M - x; let y = 2.1;
    if (s.lead) { const lh = this.h(s.lead, 17, w); this.t(slide, s.lead, { x, y, w, h: lh }, { size: 17, color: K.ink, where: '章节导语' }); y += lh + 0.4; }
    (s.points || []).forEach(p => {
      this.rect(slide, { x, y: y + 0.15, w: 0.09, h: 0.09 }, K.accent);
      this.t(slide, p, { x: x + 0.28, y, w: w - 0.28, h: 0.4 }, { size: this.fit1(s.points, 15, w - 0.28, 12), color: K.text2, valign: 'middle', one: true, where: '章节要点' });
      y += 0.56;
    });
    this.logos(slide, W - M, 0.36, 0.24);
    slide.addNotes([s.title, s.notes].filter(Boolean).join('\n'));
  }
  /** 场景开场：一个人、一个时间点、一连串事。items: [{ time, t, d }]，可配 image。客户一看就认得自己 */
  story(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const lw = s.image ? 5.3 : Math.min(CW, 9.6), n = s.items.length;
    const hsAt = k => s.items.map(it => 0.36 * k + (it.d ? this.h(it.d, 12.5 * k, lw - 1.75 * k) : 0) + 0.2 * k);
    // 没有图时整体放大，不留半页空白；有图时保持原字号
    const k = s.image ? 1 : this.fill(kk => hsAt(kk).reduce((a, b) => a + b, 0), bottom - top), hs = hsAt(k);
    const dW = lw - 1.75 * k, total = hs.reduce((a, b) => a + b, 0); let y = this.mid(top, bottom, total);
    const ts = this.fit1(s.items.map(i => i.t), 15 * k, dW, 12);
    this.vl(slide, M + 1.28 * k, y + 0.18 * k, total - hs[n - 1], K.line, 0.02);
    s.items.forEach((it, i) => {
      this.t(slide, it.time, { x: M, y, w: 1.05 * k, h: 0.36 * k }, { size: 13 * k, color: K.accent, bold: true, align: 'right', valign: 'middle', one: true, where: '时间' });
      this.oval(slide, { x: M + 1.2 * k, y: y + 0.1 * k, w: 0.16 * k, h: 0.16 * k }, K.accent, { line: K.bg, lw: 1.5 });
      this.t(slide, it.t, { x: M + 1.6 * k, y, w: dW, h: 0.36 * k }, { size: ts, color: K.ink, bold: true, valign: 'middle', one: true, where: '事件' });
      if (it.d) this.t(slide, it.d, { x: M + 1.6 * k, y: y + 0.38 * k, w: dW, h: hs[i] - 0.56 * k + 0.04 }, { size: 12.5 * k, color: K.text2, where: '事件说明' });
      y += hs[i];
    });
    if (s.image) this.shot(slide, s.image, { x: M + lw + 0.5, y: top, w: CW - lw - 0.5, h: bottom - top }, { window: s.window, valign: 'middle', marks: s.marks });
  }
  /** 卡点：三到四个难处，说人话。items: [{ t, d }]，可带 band */
  problems(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const n = s.items.length, g = 0.3, cw = (CW - g * (n - 1)) / n, pad = 0.32;
    const bh = s.band ? this.bandH(s.band, CW) + 0.3 : 0;
    const chAt = k => Math.max(...s.items.map(it => 1.3 * k + this.h(it.d, 13 * k, cw - 2 * pad))) + 2 * pad;
    const k = this.fill(chAt, bottom - top - bh), ch = chAt(k);
    const ts = this.fit1(s.items.map(i => i.t), 18 * k, cw - 2 * pad, 13);
    const y = this.mid(top, bottom - bh, ch);
    s.items.forEach((it, i) => {
      const x = M + i * (cw + g);
      this.rect(slide, { x, y, w: cw, h: ch }, K.tint2, { r: 0.06 });
      this.t(slide, String(i + 1).padStart(2, '0'), { x: x + pad, y: y + pad, w: 1.4, h: 0.5 * k }, { size: 24 * k, color: K.accent, bold: true, valign: 'middle', one: true, where: '卡点序号' });
      this.t(slide, it.t, { x: x + pad, y: y + pad + 0.66 * k, w: cw - 2 * pad, h: 0.42 * k }, { size: ts, color: K.ink, bold: true, valign: 'middle', one: true, where: '卡点' });
      this.t(slide, it.d, { x: x + pad, y: y + pad + 1.3 * k, w: cw - 2 * pad, h: ch - 2 * pad - 1.3 * k + 0.06 }, { size: 13 * k, color: K.text2, where: '卡点说明' });
    });
    if (s.band) this.band(slide, s.band, M, y + ch + 0.3, CW);
  }
  /** 功能页：左侧截图（带编号标注），右侧「场景 · 怎么做 · 带来什么」。{ image, window, scene, how: [..], value } */
  feature(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const sw = 7.35, r = this.shot(slide, s.image, { x: M, y: top, w: sw, h: bottom - top }, { window: s.window, marks: s.marks });
    const x = M + sw + 0.5, w = W - M - x;
    const cap = (label, y) => { this.t(slide, label, { x, y, w, h: 0.28 }, { size: 11, color: K.accent, bold: true, valign: 'middle', one: true, charSpacing: 1, where: '小标题' }); return y + 0.36; };
    let y = top;
    if (s.scene) { y = cap('场景', y); const hh = this.h(s.scene, 13, w); this.t(slide, s.scene, { x, y, w, h: hh }, { size: 13, color: K.text, where: '场景' }); y += hh + 0.24; }
    if (s.how && s.how.length) {
      y = cap('怎么做', y);
      s.how.forEach((it, i) => {
        const hh = this.h(it, 12.5, w - 0.44);
        this.badge(slide, x + 0.14, y + 0.17, i + 1, 0.28);
        this.t(slide, it, { x: x + 0.44, y, w: w - 0.44, h: hh }, { size: 12.5, color: K.text2, where: `怎么做 ${i + 1}` });
        y += hh + 0.12;
      });
      y += 0.14;
    }
    if (s.value) {
      const hh = this.h(s.value, 13, w - 0.5) + 0.62;
      this.rect(slide, { x, y, w, h: hh }, K.tint, { r: 0.05 });
      this.t(slide, '带来什么', { x: x + 0.25, y: y + 0.14, w: w - 0.5, h: 0.26 }, { size: 11, color: K.accent, bold: true, valign: 'middle', one: true, charSpacing: 1, where: '小标题' });
      this.t(slide, s.value, { x: x + 0.25, y: y + 0.46, w: w - 0.5, h: hh - 0.56 }, { size: 13, color: K.ink, where: '带来什么' });
      y += hh;
    }
    if (y > bottom + 0.03) this.issues.push(`第 ${this.n} 页 功能页右栏溢出 ${(y - bottom).toFixed(2)}in：减少「怎么做」条数或改短`);
    const mk = this.loadMarks(s.image, s.marks);
    if (mk.length && s.how && mk.length !== s.how.length) this.issues.push(`第 ${this.n} 页 截图标注 ${mk.length} 个，「怎么做」${s.how.length} 条：编号要一一对应`);
    return r;
  }
  /** 整幅图：架构图、流程图、整页截图。{ image, caption, band } */
  figure(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const bh = s.band ? this.bandH(s.band, CW) + 0.24 : 0, ch = s.caption ? 0.34 : 0;
    const r = this.img(slide, s.image, { x: M, y: top, w: CW, h: bottom - top - bh - ch });
    if (s.caption) this.t(slide, s.caption, { x: M, y: r.y + r.h + 0.08, w: CW, h: 0.26 }, { size: 10, color: K.text3, align: 'center', valign: 'middle', role: 'foot', one: true, where: '图注' });
    if (s.band) this.band(slide, s.band, M, bottom - bh + 0.24, CW);
    this.marks(slide, r, this.loadMarks(s.image, s.marks));
  }
  /** 卡片组：items [{ cap, t, d }]，perRow 默认按数量取 2–4。只在内容确实并列时用，不要每页都是卡片 */
  cards(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const n = s.items.length, per = s.perRow || (n <= 4 ? n : n <= 6 ? 3 : 4), rows = Math.ceil(n / per);
    const g = 0.28, cw = (CW - g * (per - 1)) / per, pad = 0.3, bh = s.band ? this.bandH(s.band, CW) + 0.28 : 0;
    const hasCap = s.items.some(i => i.cap);
    const chAt = k => Math.max(...s.items.map(it => (hasCap ? 0.36 * k : 0) + 0.52 * k + (it.d ? this.h(it.d, 12.5 * k, cw - 2 * pad) : 0))) + 2 * pad;
    const k = this.fill(kk => rows * chAt(kk) + (rows - 1) * g, bottom - top - bh), ch = chAt(k);
    const ts = this.fit1(s.items.map(i => i.t), 17 * k, cw - 2 * pad, 12.5);
    const y0 = this.mid(top, bottom - bh, rows * ch + (rows - 1) * g);
    s.items.forEach((it, i) => {
      const x = M + (i % per) * (cw + g), y = y0 + Math.floor(i / per) * (ch + g);
      this.rect(slide, { x, y, w: cw, h: ch }, K.tint2, { r: 0.06 });
      let yy = y + pad;
      if (hasCap) { if (it.cap) this.t(slide, it.cap, { x: x + pad, y: yy, w: cw - 2 * pad, h: 0.28 * k }, { size: 11 * k, color: K.accent, bold: true, valign: 'middle', one: true, where: '卡片眉题' }); yy += 0.36 * k; }
      this.t(slide, it.t, { x: x + pad, y: yy, w: cw - 2 * pad, h: 0.42 * k }, { size: ts, color: K.ink, bold: true, valign: 'middle', one: true, where: '卡片标题' });
      if (it.d) this.t(slide, it.d, { x: x + pad, y: yy + 0.52 * k, w: cw - 2 * pad, h: ch - (yy - y) - 0.52 * k - pad + 0.06 }, { size: 12.5 * k, color: K.text2, role: 'card', where: '卡片正文' });
    });
    if (s.band) this.band(slide, s.band, M, y0 + rows * ch + (rows - 1) * g + 0.28, CW);
  }
  /** 步骤：横向 3–6 步，items [{ t, d }]。讲落地路径、流程 */
  steps(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const n = s.items.length, g = 0.3, cw = (CW - g * (n - 1)) / n, bh = s.band ? this.bandH(s.band, CW) + 0.3 : 0;
    const chAt = k => 1.2 * k + Math.max(...s.items.map(it => it.d ? this.h(it.d, 12.5 * k, cw - 0.1) : 0));
    const k = this.fill(chAt, bottom - top - bh), ch = chAt(k), d = 0.42 * k;
    const ts = this.fit1(s.items.map(i => i.t), 16.5 * k, cw - 0.1, 12);
    const y = this.mid(top, bottom - bh, ch);
    this.hl(slide, M + d / 2, y + d / 2, CW - cw, K.line, 0.02);
    s.items.forEach((it, i) => {
      const x = M + i * (cw + g);
      this.badge(slide, x + d / 2, y + d / 2, i + 1, d);
      this.t(slide, it.t, { x, y: y + 0.66 * k, w: cw - 0.1, h: 0.42 * k }, { size: ts, color: K.ink, bold: true, valign: 'middle', one: true, where: '步骤名' });
      if (it.d) this.t(slide, it.d, { x, y: y + 1.2 * k, w: cw - 0.1, h: ch - 1.2 * k + 0.06 }, { size: 12.5 * k, color: K.text2, where: '步骤说明' });
    });
    if (s.band) this.band(slide, s.band, M, y + ch + 0.3, CW);
  }
  /** 表格：{ head: [..], rows: [[..]], widths: [比例…] }。对比、清单、分工。空单元格留空字符串即可（引擎不画空文本框） */
  table(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const nc = s.head.length, ws = (s.widths || Array(nc).fill(1)), sum = ws.reduce((a, b) => a + b, 0), cw = ws.map(w => CW * w / sum);
    const pad = 0.18, base = s.size || 12;
    const rhAt = k => s.rows.map(r => Math.max(...r.map((c, j) => this.h(c || '　', base * k, cw[j] - 2 * pad, 1.35))) + 0.22 * k);
    const k = this.fill(kk => 0.46 * kk + rhAt(kk).reduce((a, b) => a + b, 0), bottom - top), size = base * k, hh = 0.46 * k, rh = rhAt(k);
    const total = hh + rh.reduce((a, b) => a + b, 0), y0 = this.mid(top, bottom, total);
    if (total > bottom - top + 0.03) this.issues.push(`第 ${this.n} 页 表格高 ${total.toFixed(2)}in，超出 ${(total - (bottom - top)).toFixed(2)}in：减行或拆页`);
    this.rect(slide, { x: M, y: y0, w: CW, h: hh }, this.D.meta.theme === 'dark' ? K.accentDeep : K.ink);
    let x = M;
    s.head.forEach((c, j) => { if (plain(c).trim()) this.t(slide, c, { x: x + pad, y: y0, w: cw[j] - 2 * pad, h: hh }, { size: 12 * k, color: 'FFFFFF', bold: true, valign: 'middle', one: true, where: '表头' }); x += cw[j]; });
    let y = y0 + hh;
    s.rows.forEach((r, i) => {
      if (i % 2 === 1) this.rect(slide, { x: M, y, w: CW, h: rh[i] }, K.tint2);
      x = M;
      r.forEach((c, j) => { if (plain(c || '').trim()) this.t(slide, c, { x: x + pad, y, w: cw[j] - 2 * pad, h: rh[i] }, { size, color: j === 0 ? K.ink : K.text2, bold: j === 0, valign: 'middle', ls: 1.35, role: 'card', check: false, where: '表格' }); x += cw[j]; });
      y += rh[i];
      this.hl(slide, M, y, CW, K.line);
    });
  }
  /** 数字：至多四个硬信息。items [{ big, cap, note }]。数字必须有出处，写不出出处就不要放 */
  facts(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const n = s.items.length, g = 0.3, cw = (CW - g * (n - 1)) / n, bh = s.band ? this.bandH(s.band, CW) + 0.3 : 0;
    const bs = this.fit1(s.items.map(i => i.big), 44, cw - 0.2, 24), ch = 2.3, y = this.mid(top, bottom - bh, ch);
    s.items.forEach((it, i) => {
      const x = M + i * (cw + g);
      if (i) this.vl(slide, x - g / 2, y + 0.1, ch - 0.2, K.line);
      this.t(slide, it.big, { x, y, w: cw - 0.2, h: 1.0 }, { size: bs, color: K.accent, bold: true, valign: 'middle', one: true, where: '数字' });
      this.t(slide, it.cap, { x, y: y + 1.1, w: cw - 0.2, h: 0.4 }, { size: this.fit1(s.items.map(i => i.cap), 15, cw - 0.2, 12), color: K.ink, bold: true, valign: 'middle', one: true, where: '数字说明' });
      if (it.note) this.t(slide, it.note, { x, y: y + 1.56, w: cw - 0.2, h: ch - 1.56 }, { size: 11, color: K.text3, check: false, where: '数字注' });
    });
    if (s.band) this.band(slide, s.band, M, y + ch + 0.3, CW);
  }
  /** 客户墙：cols [{ industry, items: [{ name, logo? }] }]。只放名称与标识，不带案例细节与数据 */
  logos_wall(s) {
    const K = this.K, { slide, top, bottom } = this.frame(s);
    const n = s.cols.length, g = 0.22, cw = (CW - g * (n - 1)) / n, rows = Math.max(...s.cols.map(c => c.items.length));
    const hh = 0.46, th = Math.min(0.86, (bottom - top - hh - 0.16 - (rows - 1) * 0.14) / rows), y0 = this.mid(top, bottom, hh + 0.16 + rows * th + (rows - 1) * 0.14);
    s.cols.forEach((c, i) => {
      const x = M + i * (cw + g);
      this.rect(slide, { x, y: y0, w: cw, h: hh }, K.accent, { r: 0.05 });
      this.t(slide, c.industry, { x, y: y0, w: cw, h: hh }, { size: this.fit1(s.cols.map(c => c.industry), 13, cw - 0.2, 10.5), color: 'FFFFFF', bold: true, align: 'center', valign: 'middle', one: true, where: '行业' });
      c.items.forEach((it, j) => {
        const y = y0 + hh + 0.16 + j * (th + 0.14);
        this.rect(slide, { x, y, w: cw, h: th }, 'FFFFFF', { line: K.line, r: 0.05 });
        const f = it.logo && this.abs(it.logo);
        if (f && fs.existsSync(f)) this.img(slide, it.logo, { x: x + cw * 0.12, y: y + th * 0.18, w: cw * 0.76, h: th * 0.64 });
        else this.t(slide, it.name, { x: x + 0.08, y, w: cw - 0.16, h: th }, { size: this.fit1([it.name], 12.5, cw - 0.16, 10), color: '1C2A42', bold: true, align: 'center', valign: 'middle', one: true, where: '客户名' });
      });
    });
  }
  /** 结尾：{ title, cta, mail, qr }。二维码只放最后一页；不写「我们会联系您」之类的承诺 */
  end(s) {
    const K = this.K, slide = this.pres.addSlide(); this.n++;
    slide.background = { color: K.bg };
    this.logos(slide, M + this.logosW(0.34), 0.5, 0.34);
    const qr = s.qr && fs.existsSync(this.abs(s.qr)) ? this.abs(s.qr) : null, tw = qr ? 7.4 : CW;
    const lines = Array.isArray(s.title) ? s.title : [s.title], size = this.fit1(lines, 34, tw, 22), lh = size * 1.35 / 72;
    let y = 2.5;
    lines.forEach(l => { this.t(slide, l, { x: M, y, w: tw, h: lh }, { size, color: K.ink, bold: true, valign: 'middle', one: true, where: '结尾标题' }); y += lh; });
    if (s.cta) { this.t(slide, s.cta, { x: M, y: y + 0.3, w: tw, h: 0.4 }, { size: 16, color: K.text2, valign: 'middle', one: true, where: '行动' }); y += 0.7; }
    if (s.mail) this.t(slide, s.mail, { x: M, y: y + 0.2, w: tw, h: 0.4 }, { size: 16, color: K.accent, bold: true, valign: 'middle', one: true, where: '邮箱' });
    if (qr) { this.rect(slide, { x: 9.3, y: 2.2, w: 2.9, h: 2.9 }, 'FFFFFF', { line: K.line, r: 0.06 }); slide.addImage({ path: qr, x: 9.5, y: 2.4, w: 2.5, h: 2.5 }); }
    const foot = [this.brand.sign, this.brand.signEn].filter(Boolean);
    if (foot.length) this.t(slide, foot, { x: M, y: H - 0.5 - foot.length * 0.3, w: tw, h: foot.length * 0.3 }, { size: 11, color: K.text3, ls: 1.35, check: false, where: '结尾署名' });
    slide.addNotes([plain(lines.join('')), s.notes].filter(Boolean).join('\n'));
  }

  /** 字段校验：缺必填字段、写了不认识的字段，都在构建时说清是第几页、哪个字段（写错字段名不会被静默吃掉） */
  validate() {
    const COMMON = ['type', 'label', 'title', 'lead', 'nav', 'notes', 'sid'];
    const F = {
      cover: { req: ['title'], opt: ['sub', 'date', 'image', 'points'] },
      toc: { req: ['items'], opt: [], item: ['t', 'd'], itemReq: ['t'] },
      chapter: { req: ['n', 'title'], opt: ['points'] },
      story: { req: ['title', 'items'], opt: ['image', 'window', 'marks'], item: ['time', 't', 'd'], itemReq: ['time', 't'] },
      problems: { req: ['title', 'items'], opt: ['band'], item: ['t', 'd'], itemReq: ['t', 'd'] },
      feature: { req: ['title', 'image'], opt: ['window', 'scene', 'how', 'value', 'marks'] },
      figure: { req: ['title', 'image'], opt: ['caption', 'band', 'marks'] },
      cards: { req: ['title', 'items'], opt: ['perRow', 'band'], item: ['cap', 't', 'd'], itemReq: ['t'] },
      steps: { req: ['title', 'items'], opt: ['band'], item: ['t', 'd'], itemReq: ['t'] },
      table: { req: ['title', 'head', 'rows'], opt: ['widths', 'size'] },
      facts: { req: ['title', 'items'], opt: ['band'], item: ['big', 'cap', 'note'], itemReq: ['big', 'cap'] },
      logos: { req: ['title', 'cols'], opt: [] },
      end: { req: ['title'], opt: ['cta', 'mail', 'qr'] },
    };
    const errs = [];
    this.D.pages.forEach((s, i) => {
      const f = F[s.type], at = `第 ${i + 1} 页（${s.type}）`;
      if (!f) { errs.push(`${at} 不认识的页型。可用：${Object.keys(F).join(' · ')}`); return; }
      f.req.forEach(k => { if (s[k] == null || s[k] === '' || (Array.isArray(s[k]) && !s[k].length)) errs.push(`${at} 缺字段 ${k}`); });
      const ok = new Set([...COMMON, ...f.req, ...f.opt]);
      Object.keys(s).forEach(k => { if (!ok.has(k)) errs.push(`${at} 不认识的字段 ${k}（这个页型可用：${[...f.req, ...f.opt].join(' · ')}；通用：${COMMON.slice(1).join(' · ')}）`); });
      if (f.item && Array.isArray(s.items)) s.items.forEach((it, j) => {
        (f.itemReq || []).forEach(k => { if (!it[k]) errs.push(`${at} 第 ${j + 1} 条缺字段 ${k}`); });
        Object.keys(it).forEach(k => { if (!f.item.includes(k)) errs.push(`${at} 第 ${j + 1} 条有不认识的字段 ${k}（可用：${f.item.join(' · ')}）`); });
      });
      if (s.band && (!s.band.text)) errs.push(`${at} band 要写成 { label, text }`);
    });
    return errs;
  }

  render() {
    for (const s of this.D.pages) {
      const fn = s.type === 'logos' ? 'logos_wall' : s.type;
      if (typeof this[fn] !== 'function' || ['render', 'frame', 'footer', 'notes'].includes(fn)) throw new Error(`不认识的页型：${s.type}`);
      this[fn](s);
    }
    return this.pres;
  }
}

module.exports = { Deck, THEMES, W, H, M, CW };
