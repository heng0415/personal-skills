#!/usr/bin/env node
'use strict';
/**
 * capture_shots.js —— 给原型逐页自查并截图，同时量出关键区域的位置（给 PPT 画编号标注、给视频打聚光）
 *
 * 用法：node capture_shots.js <原型目录> <输出目录> <路由,路由,…> [--check-only] [--label 演示数据]
 *   例：node capture_shots.js prototype assets/shots ask,kb
 * 产物：<输出目录>/<路由>.jpg（视口 1440 × 900，1.5 倍）＋ 同名 .marks.json（[{ n, x, y, w, h }]，0–1 相对截图）＋ manifest.json
 * 自查（任何一条不过即中止，不留有问题的截图）：
 *   页面报错 · 中文语境半角标点 · 缺「演示数据」标注 · 内容超出视口（横向）· 截图红线词（--deny 文件，一行一个：真实客户名、同事姓名等）
 * 依赖：playwright（Chromium）。原型用 hash 路由（#/名字），页面里给关键区域写 data-mark="编号"。
 */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const a = process.argv.slice(2);
const flag = k => { const i = a.indexOf(k); if (i < 0) return null; const v = a[i + 1]; a.splice(i, 2); return v; };
const checkOnly = a.includes('--check-only'); if (checkOnly) a.splice(a.indexOf('--check-only'), 1);
const label = flag('--label') || '演示数据';
const denyFile = flag('--deny');
const [proto, outDir, routesArg] = a;
if (!proto || !outDir || !routesArg) { console.error('用法：node capture_shots.js <原型目录> <输出目录> <路由,…> [--check-only] [--label 演示数据] [--deny 红线词.txt]'); process.exit(2); }
const deny = denyFile ? fs.readFileSync(denyFile, 'utf8').split('\n').map(s => s.trim()).filter(Boolean) : [];
const HALF = /[一-鿿　-〿＀-￯]\s*[,;:?!()]|[,;:?!()]\s*[一-鿿]/;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const url = 'file://' + path.resolve(proto, 'index.html');
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = [], problems = [];
  for (const route of routesArg.split(',')) {
    await page.goto(`${url}#/${route}`); await page.waitForTimeout(300);
    const info = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight;
      const marks = [...document.querySelectorAll('[data-mark]')].map(e => { const r = e.getBoundingClientRect(); return { n: Number(e.dataset.mark) || e.dataset.mark, x: r.left / W, y: r.top / H, w: r.width / W, h: r.height / H }; })
        .filter(m => m.w > 0 && m.y < 1).sort((p, q) => p.n - q.n);
      return { text: document.body.innerText, title: (document.querySelector('header h2') || {}).textContent || document.title, marks, overflowX: document.documentElement.scrollWidth > W + 2 };
    });
    if (errs.length) problems.push(`${route}：页面报错 ${errs.splice(0).join(' | ')}`);
    if (!info.text.includes(label)) problems.push(`${route}：页面上没有「${label}」标注`);
    if (info.overflowX) problems.push(`${route}：内容横向超出 1440 视口`);
    info.text.split('\n').forEach(l => { if (HALF.test(l) && !/https?:|\d:\d/.test(l)) problems.push(`${route}：中文语境半角标点「${l.trim().slice(0, 30)}」`); });
    deny.forEach(w => { if (info.text.includes(w)) problems.push(`${route}：出现红线词「${w}」`); });
    if (!checkOnly) {
      const file = path.join(outDir, `${route.replace(/-/g, '_')}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
      // 标注框向外留一点边，并夹在画面内
      const pad = 0.006, mk = info.marks.map(m => ({ n: m.n, x: Math.max(0.004, m.x - pad), y: Math.max(0.004, m.y - pad), w: Math.min(0.992 - Math.max(0.004, m.x - pad), m.w + 2 * pad), h: Math.min(0.992 - Math.max(0.004, m.y - pad), m.h + 2 * pad) }));
      if (mk.length) fs.writeFileSync(file.replace(/\.jpg$/, '.marks.json'), JSON.stringify(mk, null, 1));
      manifest.push({ name: path.basename(file, '.jpg'), file: path.basename(file), route: `#/${route}`, title: info.title, marks: mk.length });
      console.log(`截图 ${file}（标注 ${mk.length} 处）`);
    }
  }
  await browser.close();
  if (problems.length) { console.error('\n[中止] 原型自查未通过：'); problems.forEach(p => console.error('  ' + p)); process.exit(1); }
  if (!checkOnly) fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  console.log(`[通过] ${routesArg.split(',').length} 页自查通过` + (checkOnly ? '' : `，截图在 ${outDir}/`));
})().catch(e => { console.error(e.message); process.exit(1); });
