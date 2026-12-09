#!/usr/bin/env node
'use strict';
/**
 * check.js —— 讲稿与画面文字门禁（配音之前跑：改字便宜，重录贵）
 *
 * 查什么：
 *   1 标点：讲稿与画面文字的中文语境全角标点          2 口径：META.terms 指向的规则文件（与 PPT 用同一份）
 *   3 结构：第一幕是封面（type: cover，station: -1）；最后一幕是片尾（type: end）；二维码只在最后一幕；文件名带版本号
 *   4 讲稿：每一拍不超过 90 字（太长一口气读不完，画面也跟不上）；读法表 SAY 里的词确实在讲稿里出现
 *   5 画面：不出现「AI 合成」「由 AI 生成」之类字样；手写的幕里字号不低于 18px
 * 用法：node engine/check.js
 */
const fs = require('fs'), path = require('path');
const ROOT = path.dirname(__dirname);
const { scanText } = require('./qa_punct');
const { loadRules, check } = require('./qa_terms');
const S = require(path.join(ROOT, 'script.js'));
const bad = [], warn = [];

const strs = (v, out = []) => { if (typeof v === 'string') { if (!/\.(png|jpe?g|webp|svg)$/i.test(v)) out.push(v); } else if (Array.isArray(v)) v.forEach(x => strs(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach(x => strs(x, out)); return out; };
const customDir = path.join(ROOT, 'scenes');
const custom = fs.existsSync(customDir) ? fs.readdirSync(customDir).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(customDir, f), 'utf8')).join('\n') : '';
const customText = [...custom.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^'\n]*[一-鿿][^'\n]*)'|`([^`]*[一-鿿][^`]*)`/g)].map(m => (m[1] || m[2]).replace(/\$\{[^}]*\}/g, ' ').replace(/<[^>]+>/g, ' '));
const text = [...S.SCENES.flatMap(s => [s.kicker, s.head, ...s.beats, ...strs(s.spec)]), ...customText].filter(Boolean).map(t => String(t).replace(/\*\*/g, '').replace(/<[^>]+>/g, '')).join('\n');

scanText(text).forEach(h => bad.push(`标点："${h.ch}" 应为 "${h.want}"   …${h.ctx}…`));
if (S.META.terms) check(text, loadRules(path.resolve(ROOT, S.META.terms)), S.META.audience || 'external').forEach(h => bad.push(`口径：「${h.hit}」 ${h.why}   …${h.ctx}…`));
else warn.push('META.terms 未配置，没有跑口径门禁');

const first = S.SCENES[0], last = S.SCENES[S.SCENES.length - 1];
if (first.type !== 'cover') bad.push('第一幕应是封面（type: cover）：视频第一帧就是完整封面，文件缩略图才认得出');
if (last.type !== 'end') warn.push('最后一幕不是片尾（type: end）：对外视频以品牌口号与留资收尾');
S.SCENES.forEach((s, i) => { if (i !== S.SCENES.length - 1 && JSON.stringify(s.spec || {}).includes('"qr"')) bad.push(`${s.id} 有二维码：二维码只放最后一幕，其余只留邮箱与「片尾扫码」`); });
if (!/v\d+(\.\d+)*/i.test(S.META.file || '')) bad.push('META.file 要带版本号（如 _v1.0.mp4）');
const ids = new Set();
S.SCENES.forEach(s => {
  if (ids.has(s.id)) bad.push(`幕 id 重复：${s.id}`); ids.add(s.id);
  if (!s.beats || !s.beats.length) bad.push(`${s.id} 没有讲稿（beats）`);
  (s.beats || []).forEach((b, i) => { if (b.length > 90) bad.push(`${s.id} 第 ${i} 拍 ${b.length} 字，太长：拆成两拍`); });
  if (!s.type && !new RegExp(`BUILD\\.${s.id}\\b`).test(custom)) bad.push(`${s.id} 没有画面：写 type，或加 scenes/${s.id}.js`);
});
const all = S.SCENES.flatMap(s => s.beats || []).join('\n');
(S.SAY || []).forEach(([a]) => { if (!all.includes(a)) warn.push(`读法表里的「${a}」讲稿里没出现，可以删掉`); });
if (/AI\s*合成|由\s*AI\s*(生成|合成)|AI\s*生成/.test(text)) bad.push('画面与讲稿里不要出现「AI 合成」「由 AI 生成」之类字样（合成语音的说明只写进文件信息）');
for (const m of custom.matchAll(/font-?[sS]ize\s*:\s*['"]?(\d+)px/g)) if (+m[1] < 18) bad.push(`手写的幕里有 ${m[1]}px 的字：1080p 画面最小 18px`);

warn.forEach(w => console.log('  提醒：' + w));
if (bad.length) { console.error(`\n[中止] 讲稿与画面门禁 ${bad.length} 处：`); bad.forEach(b => console.error('  ' + b)); process.exit(1); }
// 预估时长：说话时间（约每秒 4.6 字，随语速变）＋ 每幕开头结尾的留白 ＋ 拍间停顿。配音出来后以 tts.py 报的为准
const chars = all.replace(/[\s，。；：？！、「」（）]/g, '').length, speed = (S.META.voice && S.META.voice.speed) || 1.64;
const nb = S.SCENES.reduce((a, s) => a + s.beats.length, 0);
const pad = S.SCENES.reduce((a, s) => a + (s.lead ?? 0.53) + (s.tail ?? 0.73) + 0.28 * (s.beats.length - 1), 0);
const est = chars / (4.6 * speed) + nb * 0.3 + pad;
console.log(`[通过] ${S.SCENES.length} 幕，${nb} 拍，${chars} 字；预估约 ${Math.round(est)} 秒（其中留白与停顿 ${Math.round(pad)} 秒）。超了就删内容或合并幕，不要在默认语速之上再加快`);
