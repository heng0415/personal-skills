#!/usr/bin/env node
'use strict';
/**
 * capture.js —— 逐帧录制：每一幕在 Chromium 里按时间 t 渲染，截图直接送进 ffmpeg，编成这一幕的无声片段。
 *
 * 用法：node engine/capture.js [--qa] [--only s03,s04] [--workers 3]
 *   --qa   只截定格（每拍中段与结尾）到 work/qa/ 并拼联系表：整片录制前先逐幕看一遍，改起来便宜
 * 输出 work/clips/<幕>.mp4。按「引擎 ＋ 本幕内容 ＋ 时间表 ＋ 用到的图片」缓存：没变的幕不重录。
 * 依赖：playwright（Chromium）、ffmpeg、中文字体（Noto Sans CJK）。
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright');

const HERE = __dirname, ROOT = path.dirname(HERE), WORK = path.join(ROOT, 'work');
const CLIPS = path.join(WORK, 'clips'), QA = path.join(WORK, 'qa');
const FPS = 30;
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const ONLY = opt('--only') ? new Set(opt('--only').split(',')) : null;
const QA_MODE = args.includes('--qa');
const WORKERS = Number(opt('--workers') || 3);

if (!fs.existsSync(path.join(WORK, 'timing.json'))) { console.error('先跑 python3 engine/tts.py 生成时间表'); process.exit(1); }
const TIMING = JSON.parse(fs.readFileSync(path.join(WORK, 'timing.json'), 'utf8'));
const SCRIPT = require(path.join(ROOT, 'script.js'));

/* 画面相关的字段（页型、内容、标题、站点、配乐）以 script.js 为准：改了画面不用重跑配音。
   讲稿（beats）改了则必须重跑 tts.py，否则画面时间和声音对不上 —— 这里检查并拦住。 */
{
  const ids = SCRIPT.SCENES.map(s => s.id).join(','), tids = TIMING.scenes.map(s => s.id).join(',');
  if (ids !== tids) { console.error(`[中止] 幕的顺序或数量变了（讲稿 ${ids} ／ 时间表 ${tids}）：先重跑 python3 engine/tts.py`); process.exit(1); }
  SCRIPT.SCENES.forEach((sc, i) => {
    const tm = TIMING.scenes[i];
    if (JSON.stringify(sc.beats) !== JSON.stringify(tm.beats.map(b => b.sub))) { console.error(`[中止] ${sc.id} 的讲稿改过：先重跑 python3 engine/tts.py（只会重新合成改过的那几句）`); process.exit(1); }
    Object.assign(tm, { type: sc.type, spec: sc.spec, kicker: sc.kicker, head: sc.head, music: sc.music, station: sc.station == null ? -1 : sc.station });
  });
  TIMING.stations = SCRIPT.STATIONS || [];
  fs.writeFileSync(path.join(WORK, 'timing.json'), JSON.stringify(TIMING, null, 1));
  fs.writeFileSync(path.join(WORK, 'timing.js'), 'window.TIMING = ' + JSON.stringify(TIMING) + ';\n');
}

/* 准备：把讲稿里用到的图片、截图标注、品牌与手写的幕，整理成页面能读的两个文件 */
const customDir = path.join(ROOT, 'scenes');
const customSrc = fs.existsSync(customDir) ? fs.readdirSync(customDir).filter(f => f.endsWith('.js')).sort().map(f => `/* ${f} */\n` + fs.readFileSync(path.join(customDir, f), 'utf8')).join('\n') : '';
const images = new Set();
const walk = v => { if (typeof v === 'string') { if (/\.(png|jpe?g|webp|svg)$/i.test(v)) images.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
SCRIPT.SCENES.forEach(s => walk(s.spec));
const brand = SCRIPT.META.brand || {};
[brand.videoLogo || brand.logo, brand.videoLogo2 || brand.logo2].filter(Boolean).forEach(f => images.add(f));
for (const m of customSrc.matchAll(/['"`]([\w./-]+\.(?:png|jpe?g|webp|svg))['"`]/gi)) images.add(m[1]);
const missing = [...images].filter(f => !fs.existsSync(path.join(ROOT, f)));
if (missing.length) { console.error('缺图片：\n  ' + missing.join('\n  ')); process.exit(1); }
const marks = {};
for (const f of images) { const m = path.join(ROOT, f.replace(/\.(png|jpe?g|webp)$/i, '.marks.json')); if (fs.existsSync(m)) marks[f] = JSON.parse(fs.readFileSync(m, 'utf8')); }
const SPEC = { theme: SCRIPT.META.theme || 'dark', brand, images: [...images], marks };
fs.writeFileSync(path.join(WORK, 'spec.js'), 'window.SPEC = ' + JSON.stringify(SPEC) + ';\n');
fs.writeFileSync(path.join(WORK, 'custom.js'), customSrc + '\n');

const URL = 'file://' + path.join(HERE, 'scenes.html');
const ENGINE_HASH = ['scenes.html', 'engine.js', 'kit.js'].reduce((h, f) => h.update(fs.readFileSync(path.join(HERE, f))), crypto.createHash('sha1')).update(customSrc).update(JSON.stringify({ theme: SPEC.theme, brand })).digest('hex');

async function openScene(browser, id) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errs = [], warns = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); if (m.type() === 'warning') warns.push(m.text()); });
  await page.goto(URL, { waitUntil: 'load' });
  const info = await page.evaluate(id => window.__load(id), id);
  if (errs.length) throw new Error(`${id}: ${errs.join(' | ')}`);
  if (info.overflow) warns.push(`${id}：内容比安全区高 ${info.overflow}px，会压到标题或字幕，减内容`);
  return { page, info, errs, warns };
}

const allWarns = [];
async function qa(browser, sc) {
  const { page, errs, warns } = await openScene(browser, sc.id);
  fs.mkdirSync(QA, { recursive: true });
  const ts = [];
  sc.beats.forEach((b, i) => { ts.push([`b${i}m`, b.s + b.d * 0.55]); ts.push([`b${i}e`, b.s + b.d - 0.05]); });
  ts.push(['zend', sc.dur - 0.5]);
  if (sc.id === TIMING.scenes[0].id) ts.unshift(['a0', 0]);   // 第一帧：必须是完整封面
  for (const [tag, t] of ts) {
    await page.evaluate(t => window.__frame(t), t);
    await page.screenshot({ path: path.join(QA, `${sc.id}_${tag}.jpg`), type: 'jpeg', quality: 80 });
  }
  if (errs.length) throw new Error(`${sc.id}: ${errs.join(' | ')}`);
  allWarns.push(...warns);
  await page.close();
  console.log('定格', sc.id, ts.length, '张');
}

async function record(browser, sc) {
  fs.mkdirSync(CLIPS, { recursive: true });
  const out = path.join(CLIPS, sc.id + '.mp4'), keyf = out + '.key';
  const h = crypto.createHash('sha1').update(ENGINE_HASH).update(JSON.stringify(sc));
  const txt = JSON.stringify(sc.spec || {}) + customSrc;
  for (const f of SPEC.images) if (txt.includes(f) || f === (brand.videoLogo || brand.logo) || f === (brand.videoLogo2 || brand.logo2)) h.update(f).update(fs.readFileSync(path.join(ROOT, f)));
  const key = h.digest('hex');
  if (fs.existsSync(out) && fs.existsSync(keyf) && fs.readFileSync(keyf, 'utf8') === key) { console.log('跳过（没变）', sc.id); return; }
  const { page, errs, warns } = await openScene(browser, sc.id);
  allWarns.push(...warns);
  const cdp = await page.context().newCDPSession(page);
  const n = Math.round(sc.dur * FPS);
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', c => (c === 0 ? res() : rej(new Error('ffmpeg ' + c)))));
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    await page.evaluate(t => window.__frame(t), f / FPS);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true });
    if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done;
  if (errs.length) throw new Error(`${sc.id}: ${errs.join(' | ')}`);
  await page.close();
  fs.writeFileSync(keyf, key);
  console.log('录制', sc.id, n, '帧', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}

(async () => {
  const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--allow-file-access-from-files'] });
  const todo = TIMING.scenes.filter(s => !ONLY || ONLY.has(s.id));
  if (QA_MODE && fs.existsSync(QA) && !ONLY) fs.readdirSync(QA).forEach(f => fs.unlinkSync(path.join(QA, f)));
  let i = 0, failed = null;
  const worker = async () => { while (i < todo.length && !failed) { const sc = todo[i++]; try { await (QA_MODE ? qa(browser, sc) : record(browser, sc)); } catch (e) { failed = e; } } };
  await Promise.all(Array.from({ length: QA_MODE ? 4 : WORKERS }, worker));
  await browser.close();
  if (failed) { console.error('\n[中止] ' + failed.message); process.exit(1); }
  [...new Set(allWarns)].forEach(w => console.log('  提醒：' + w));
  if (QA_MODE) { spawnSync('python3', [path.join(HERE, 'qa_sheet.py'), QA], { stdio: 'inherit' }); console.log(`定格在 work/qa/：逐幕看 contact-*.jpg（版面是否居中、字是否够大、有没有压字、第一帧是不是完整封面），没问题再录制`); }
  else console.log('下一步：python3 engine/assemble.py');
})();
