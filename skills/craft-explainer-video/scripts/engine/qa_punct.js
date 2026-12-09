#!/usr/bin/env node
'use strict';
/**
 * qa_punct.js —— 标点门禁：中文语境出现半角 , ; : ? ! ( ) 即中止。
 * 放行：英文专有名词内部标点、数字与小数点、URL、时间、斜杠、间隔点、破折号、省略号、直角引号。
 * 用法：node qa_punct.js <文本或 HTML 文件 ...>；或 require('./qa_punct').scanText(text)
 */
const fs = require('fs');
const CJK_IDEO = /[一-鿿㐀-䶿]/, CJK_PUNCT = /[　-〿＀-￯]/;
const HALF = { ',': '，', ';': '；', ':': '：', '?': '？', '!': '！', '(': '（', ')': '）' };

function inTechToken(line, i) {
  const Wc = /[A-Za-z0-9._:/\-@#?=&%~+]/;
  let a = i, b = i;
  while (a > 0 && Wc.test(line[a - 1])) a--;
  while (b < line.length - 1 && Wc.test(line[b + 1])) b++;
  const tok = line.slice(a, b + 1);
  return /^https?:\/\//i.test(tok) || /[A-Za-z0-9]\.[A-Za-z]{2,}/.test(tok) || /^\d{1,2}:\d{2}/.test(tok);
}
function scanText(text) {
  const hits = [];
  text.split('\n').forEach((line, ln) => {
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (!(ch in HALF) || inTechToken(line, i)) continue;
      let p = i - 1, n = i + 1;
      while (p >= 0 && /[ \t]/.test(line[p])) p--;
      while (n < line.length && /[ \t]/.test(line[n])) n++;
      const prev = p >= 0 ? line[p] : '', next = n < line.length ? line[n] : '';
      if (!(CJK_IDEO.test(prev) || CJK_IDEO.test(next) || CJK_PUNCT.test(prev) || CJK_PUNCT.test(next))) continue;
      hits.push({ line: ln + 1, ch, want: HALF[ch], ctx: line.slice(Math.max(0, i - 20), i + 20) });
    }
  });
  return hits;
}
const strip = html => html.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('用法：node qa_punct.js <文件 ...>'); process.exit(2); }
  let bad = 0;
  for (const f of files) {
    const hits = scanText(strip(fs.readFileSync(f, 'utf8')));
    hits.forEach(h => console.log(`  [标点] ${f} 行 ${h.line}  "${h.ch}" 应为 "${h.want}"   …${h.ctx}…`));
    bad += hits.length;
  }
  console.log(bad ? `[失败] 中文语境半角标点 ${bad} 处` : '[通过] 中文语境标点全角');
  process.exit(bad ? 1 : 0);
}
module.exports = { scanText, strip };
