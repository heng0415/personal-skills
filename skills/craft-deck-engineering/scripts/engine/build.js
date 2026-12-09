#!/usr/bin/env node
'use strict';
/**
 * build.js —— 构建入口：门禁 → 渲染 → 写出 → 修 ID ／ OOXML 检查 → 报告
 *
 * 用法：node engine/build.js <data.js> [--out dist] [--lenient]
 *   data.js 导出 { meta: { title, file, version, theme, audience, brand, nav, terms }, pages: [...] }
 * 顺序（任何一步不过就中止，不写出半成品）：
 *   0 字段检查（缺必填、写错字段名）  1 标点门禁（中文语境全角）  2 口径门禁（meta.terms 指向的规则文件）  3 结构检查（封面开场、二维码只在末页、版本号）
 *   4 渲染（字号下限、溢出估算、标题一行、名称不换行、空文本框）  5 fix_ids（形状 ID 重编号 ＋ OOXML 数值检查）
 * 之后跑 qa_render.sh 出渲染图逐页看 —— 门禁通过只说明没有已知的错，不说明好看。
 */
const fs = require('fs'), path = require('path');
const { Deck } = require('./deck');
const { scanText } = require('./qa_punct');
const { loadRules, check } = require('./qa_terms');
const { fixIds } = require('./fix_ids');

const args = process.argv.slice(2);
const dataFile = args.find(a => !a.startsWith('--'));
if (!dataFile) { console.error('用法：node build.js <data.js> [--out dist] [--lenient]'); process.exit(2); }
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const lenient = args.includes('--lenient');
const dataPath = path.resolve(dataFile), base = path.dirname(dataPath);
const D = require(dataPath);

/** 收集全部文字（含讲者备注），图片路径等不算 */
const SKIP = new Set(['type', 'image', 'logo', 'qr', 'nav', 'sid', 'key', 'window_id', 'marks', 'widths', 'perRow', 'size', 'mail']);
function collect(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(x => collect(x, out));
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) if (!SKIP.has(k)) collect(v[k], out);
  return out;
}
const fail = (title, lines) => { console.error(`\n[中止] ${title}`); lines.slice(0, 40).forEach(l => console.error('  ' + l)); if (lines.length > 40) console.error(`  …共 ${lines.length} 处`); process.exit(1); };

(async () => {
  // 0 字段：缺必填、写错字段名，先说清楚
  const fe = new Deck(D, base).validate();
  if (fe.length) fail('字段检查（页型与字段见 references/page-types.md）', fe);
  const texts = D.pages.map(p => collect(p, []).map(s => s.replace(/\*\*/g, '').replace(/<\/?em>/g, '')).join('\n'));
  // 1 标点（逐页扫，报错带页码）
  const ph = texts.flatMap((t, i) => scanText(t).map(h => `第 ${i + 1} 页 "${h.ch}" 应为 "${h.want}"   …${h.ctx}…`));
  if (ph.length) fail('标点门禁：中文语境要用全角标点', ph);
  // 2 口径
  if (D.meta.terms) {
    const rules = loadRules(path.resolve(base, D.meta.terms));
    const th = texts.flatMap((t, i) => check(t, rules, D.meta.audience || 'external').map(h => `第 ${i + 1} 页「${h.hit}」 ${h.why}   …${h.ctx}…`));
    if (th.length) fail('口径门禁', th);
  } else console.log('  提醒：meta.terms 未配置，没有跑口径门禁（对外材料建议配置）');
  // 3 结构
  const st = [];
  if (D.pages[0].type !== 'cover') st.push('第一页应是封面（cover）');
  D.pages.forEach((p, i) => { if (p.qr && i !== D.pages.length - 1) st.push(`第 ${i + 1} 页有二维码：二维码只放最后一页，其余页只留邮箱与指引`); });
  if (!/v\d+(\.\d+)*/i.test(D.meta.file || '')) st.push('meta.file 要带版本号（如 _v1.0.pptx）：改版升小版本，不覆盖旧版');
  if (st.length) fail('结构检查', st);
  // 4 渲染
  const deck = new Deck(D, base);
  const pres = deck.render();
  if (deck.issues.length && !lenient) fail(`排版门禁：${deck.issues.length} 处（先改数据层：缩短文字、减条目、拆页；不要靠缩小字号硬塞）`, deck.issues);
  const out = path.resolve(outDir || path.join(base, 'dist'), D.meta.file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const existed = fs.existsSync(out);
  await pres.writeFile({ fileName: out });
  // 5 修 ID ＋ OOXML 数值
  const r = await fixIds(out);
  console.log(`[通过] ${D.pages.length} 页 → ${out}`);
  console.log(`       形状 ID 重编号 ${r.fixedSlides} 页；标点、口径、字号、溢出、标题一行、名称不换行门禁通过`);
  (deck.warn || []).forEach(w => console.log('  提醒：' + w));
  if (existed) console.log('  提醒：覆盖了同名文件。还没交付过的反复构建不用升版本；已经交付过的，改动要升版本号（meta.file），旧版移到 dist/历史版本/');
  if (deck.issues.length) deck.issues.forEach(i => console.log('  [未过，--lenient 放行] ' + i));
  console.log('下一步：bash engine/qa_render.sh ' + path.relative(process.cwd(), out) + '   # 渲染成图，逐页看');
})().catch(e => { console.error('\n[中止] ' + e.message); process.exit(1); });
