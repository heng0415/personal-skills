#!/usr/bin/env node
'use strict';
/**
 * qa_terms.js —— 口径门禁：把「不能出现在这份材料里的说法」写成规则，构建时自动拦。
 *
 * 规则文件（JSON 数组），每条：
 *   { "re": "正则", "flags": "g", "why": "为什么不能写、应该怎么写", "when": "external | internal | all", "allow": ["放行的写法"] }
 * when：这条规则对哪类材料生效（external ＝ 对客、对伙伴；internal ＝ 对内；默认 all）。
 * 口径每定一条（用户说「以后都这样写」），就在规则文件里加一条 —— 规则比记性可靠。
 * 用法：node qa_terms.js --rules terms.json [--audience external] <文本文件 ...>
 */
const fs = require('fs');

function loadRules(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).map(r => ({ ...r, rx: new RegExp(r.re, (r.flags || 'g').includes('g') ? r.flags || 'g' : (r.flags || '') + 'g') }));
}
function check(text, rules, audience = 'external') {
  const hits = [];
  const lines = text.split('\n');
  rules.filter(r => !r.when || r.when === 'all' || r.when === audience).forEach(r => lines.forEach((ln, i) => {
    let s = ln;
    (r.allow || []).forEach(a => { s = s.split(a).join('〔放行〕'); });
    for (const m of s.matchAll(r.rx)) hits.push({ line: i + 1, hit: m[0], why: r.why, ctx: s.slice(Math.max(0, m.index - 20), m.index + 24) });
  }));
  return hits;
}
if (require.main === module) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : null; };
  const rulesFile = opt('--rules'), audience = opt('--audience') || 'external';
  if (!rulesFile || !a.length) { console.error('用法：node qa_terms.js --rules terms.json [--audience external|internal] <文件 ...>'); process.exit(2); }
  const rules = loadRules(rulesFile); let n = 0;
  for (const f of a) {
    const text = fs.readFileSync(f, 'utf8').replace(/<[^>]+>/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    check(text, rules, audience).forEach(h => { n++; console.log(`  [口径] 「${h.hit}」 ${h.why}\n         …${h.ctx}…`); });
  }
  console.log(n ? `[失败] 口径门禁命中 ${n} 处` : '[通过] 口径门禁');
  process.exit(n ? 1 : 0);
}
module.exports = { loadRules, check };
