'use strict';
/**
 * lib.js —— 文本度量、富文本与字号门禁（与品牌无关，可直接复用）
 *
 * 为什么要自己估算：pptxgenjs 不会告诉你一段文字渲染后占几行。不估算就只能靠肉眼看渲染图，
 * 文字溢出、标题换行、名称折成两行这类问题会一再出现。这里按字宽表估算行数与高度，
 * 构建时就能拦住大部分溢出；LibreOffice 渲染抽检作为复核。
 */
const MIN = { foot: 8.5, card: 9.5, list: 10, concl: 11 };   // 渲染后字号下限（pt）：脚注 / 卡片正文 / 列表正文 / 结论条
const LS = 1.5;                                               // 正文默认 1.5 倍行距
const LH = 1.18;                                              // CJK 字体自然行高系数（微软雅黑 / Noto Sans CJK 实测）

function charW(ch) {
  const c = ch.codePointAt(0);
  if (c === 32) return 0.3;
  if ((c >= 0x2E80 && c <= 0x9FFF) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFF00 && c <= 0xFFEF) || (c >= 0x3000 && c <= 0x303F) || (c >= 0x2010 && c <= 0x2027) || c === 0x00B7) return 1.0;
  if (c >= 0x2460 && c <= 0x24FF) return 1.0;
  if (c >= 0x30 && c <= 0x39) return 0.56;
  if (c >= 0x41 && c <= 0x5A) return 0.66;
  if (c >= 0x61 && c <= 0x7A) return 0.54;
  if (c === 0x2713 || c === 0x2715 || c === 0x2192 || c === 0x2265 || c === 0x00D7 || c === 0x2194) return 0.9;
  return 0.5;
}
/** 去掉 **加粗** 与 <em> 标记后的纯文本 */
function plain(t) { return (Array.isArray(t) ? t.join('') : String(t == null ? '' : t)).replace(/\*\*/g, '').replace(/<\/?em>/g, ''); }
/** 单行文字宽度（英寸） */
function textW(t, pt) { return [...plain(t)].reduce((a, ch) => a + charW(ch), 0) * pt / 72 * 1.04; }
/**
 * 折行模拟：返回 { lines, n（最后一行的字数）, perLine（一行大约能放几个汉字）}。
 * 中西文交界处渲染端会自动加间距，按每处 0.25em 计入。
 * 标点禁则：收尾标点（，。、；：？！）」》等）不能出现在行首，渲染端会把前一个字一起带到下一行，
 *   所以「刚好差一个句号放不下」时，下一行是两个字而不是一个标点。不模拟这一条，落单行就拦不住。
 */
const NOSTART = new Set([...'，。、；：？！）」』》〉】〕…—%％']);
const isCJK = c => /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/.test(c);
const isLat = c => /[A-Za-z0-9]/.test(c);
function wrap(text, pt, widthIn) {
  const maxW = Math.max(0.2, widthIn) / (pt / 72);
  let lines = 1, cur = 0, n = 0, prev = '', prevW = 0;
  for (const ch of plain(text)) {
    if (ch === '\n') { lines++; cur = 0; n = 0; prev = ''; prevW = 0; continue; }
    let w = charW(ch) * 1.04;
    if (prev && ((isCJK(prev) && isLat(ch)) || (isLat(prev) && isCJK(ch)))) w += 0.25;
    if (cur + w > maxW) {
      lines++;
      if (NOSTART.has(ch) && n > 1) { cur = prevW + charW(ch) * 1.04; n = 2; }   // 前一个字跟着标点一起下来
      else { cur = charW(ch) * 1.04; n = 1; }
    } else { cur += w; n++; }
    prev = ch; prevW = w;
  }
  return { lines, n, perLine: Math.floor(maxW / 1.04) };
}
function estLines(text, pt, widthIn) { return wrap(text, pt, widthIn).lines; }
/** 最后一行有几个字（用来拦「单字或标点落单」的行） */
function lastLineChars(text, pt, widthIn) { return wrap(text, pt, widthIn); }
/** 多段文字的高度（英寸） */
function estHeight(paras, pt, widthIn, opts = {}) {
  const ls = opts.ls || LS, after = opts.after || 0;
  let h = 0;
  for (const p of paras) h += estLines(p, pt, widthIn) * pt * ls * LH / 72 + after / 72;
  return h + 0.03;
}
/** 富文本：**加粗** 与 <em>强调</em> → pptxgenjs runs。每个 run 的 options 都是新对象（pptxgenjs 会原地改写选项对象，共用会写坏文件） */
function runs(text, base, opts = {}) {
  const out = []; const re = /(\*\*[^*]+\*\*|<em>[^<]+<\/em>)/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), options: { ...base } });
    const tok = m[0];
    if (tok.startsWith('**')) out.push({ text: tok.slice(2, -2), options: { ...base, bold: true, color: opts.boldColor || base.color } });
    else out.push({ text: tok.slice(4, -5), options: { ...base, bold: true, color: opts.emColor || base.color } });
    last = m.index + tok.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), options: { ...base } });
  return out;
}
function assertMin(role, pt, where) {
  const min = MIN[role];
  if (min && pt < min) throw new Error(`字号门禁：${where} 使用 ${pt}pt，低于「${role}」下限 ${min}pt`);
}
module.exports = { MIN, LS, LH, charW, plain, textW, wrap, estLines, lastLineChars, estHeight, runs, assertMin };
