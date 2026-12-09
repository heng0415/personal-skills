#!/usr/bin/env node
'use strict';
/**
 * quote.js —— 从 model.js 生成报价表（Markdown），并检查其它文件里有没有手抄的、对不上的数字。
 *
 * 用法：
 *   node quote.js <model.js>                      输出三档对照的报价表（Markdown，可直接转 Word）
 *   node quote.js <model.js> --check <文件 ...>    在这些文件里找金额，凡是模型算不出来的都列出来
 * 规则：单价为 null 的项输出「按选型询价」，不计入合计，并在表下注明；合计低于起售下限时按下限。
 */
const fs = require('fs'), path = require('path');
const [, , modelFile, ...rest] = process.argv;
if (!modelFile) { console.error('用法：node quote.js <model.js> [--check <文件 ...>]'); process.exit(2); }
const M = require(path.resolve(modelFile));
const fmt = n => n.toLocaleString('en-US');

function tierTotal(t) {
  let sum = 0; const rows = [], pending = [];
  for (const [k, qty] of Object.entries(t.items)) {
    const p = M.prices[k]; if (!p) throw new Error(`配置里用了单价表没有的项：${k}`);
    if (p.price == null) { pending.push(p.name); rows.push([p.name, `${fmt(qty)} ${p.unit}`, '按选型询价', '—']); continue; }
    const amt = qty * p.price; sum += amt;
    rows.push([p.name, `${fmt(qty)} ${p.unit}`, fmt(p.price), fmt(amt)]);
  }
  const total = M.floor && sum < M.floor ? M.floor : sum;
  return { rows, sum, total, floored: total !== sum, pending };
}
const T = M.tiers.map(t => ({ t, r: tierTotal(t) }));

if (rest[0] === '--check') {
  // 模型能算出来的所有数：单价、数量、各项金额、合计、下限
  const known = new Set();
  Object.values(M.prices).forEach(p => p.price != null && known.add(p.price));
  if (M.floor) known.add(M.floor);
  T.forEach(({ t, r }) => { known.add(r.sum); known.add(r.total); Object.entries(t.items).forEach(([k, q]) => { known.add(q); const p = M.prices[k].price; if (p != null) known.add(q * p); }); });
  let bad = 0;
  for (const f of rest.slice(1)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万)?\s*元/g)) {
      const v = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 10000 : 1);
      if (!known.has(v)) { bad++; console.log(`  [对不上] ${f}：「${m[0]}」不在模型里 …${text.slice(Math.max(0, m.index - 16), m.index + 20).replace(/\n/g, ' ')}…`); }
    }
  }
  console.log(bad ? `[失败] ${bad} 处金额不是从模型来的：改成从 model.js 生成，或先更新模型` : '[通过] 文件里的金额都对得上模型');
  process.exit(bad ? 1 : 0);
}

const out = [];
out.push(`# 参考报价`, '', `> ${M.note || ''}`, '', '## 三档对照', '', `| 档位 | 适合 | 合计（${M.currency}） |`, '| --- | --- | --- |');
T.forEach(({ t, r }) => out.push(`| ${t.name} | ${t.fit} | ${fmt(r.total)}${r.floored ? '（按起售下限）' : ''}${r.pending.length ? ' ＋ 询价项' : ''} |`));
T.forEach(({ t, r }) => {
  out.push('', `## ${t.name}`, '', `| 项目 | 数量 | 单价（${M.currency}） | 金额（${M.currency}） |`, '| --- | --- | --- | --- |');
  r.rows.forEach(x => out.push(`| ${x.join(' | ')} |`));
  out.push(`| **合计** | | | **${fmt(r.total)}** |`);
  if (r.floored) out.push('', `按配置计算为 ${fmt(r.sum)} ${M.currency}，低于起售下限，按下限 ${fmt(M.floor)} ${M.currency}计。`);
  if (r.pending.length) out.push('', `未计入合计、按选型询价：${r.pending.join('、')}。`);
});
out.push('', '## 说明', '', '- 数量与单价来自同一份配置模型；本表由脚本生成，请勿手工改数。', '- 标注「按选型询价」的项目在确认型号后另行报价。');
console.log(out.join('\n'));
