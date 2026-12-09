'use strict';
/**
 * 后处理：pptxgenjs 3.12 给表格（graphicFrame）分配的 cNvPr id 会与同页形状重复，PowerPoint 打开时提示「需要修复」。
 * 本脚本打开生成的 .pptx，对每张幻灯片（含备注页）的 <p:cNvPr id> 重新按出现顺序编号（spTree 保持 1），原地写回。
 * 同时做 OOXML 数值检查：<a:alpha> 等百分比值必须是 0–100000 的整数，坐标与字号必须是整数；
 * 不合格即中止（pptxgenjs 会原地改写共用的 shadow / transparency 对象，第二次起写出 1e+24 之类的值，PowerPoint 打不开）。
 * 用法：node fix_ids.js <pptx 路径>
 */
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');

// 百分比类取值（千分之一百分点）：0–100000 的整数；坐标、尺寸、字号：整数
function checkNumbers(name, xml, bad) {
  // 每个文本框至少一个段落：空字符串的单元格或文本会写出没有 <a:p> 的 txBody，PowerPoint 提示修复或打不开
  const tb = /<(a|p):txBody>([\s\S]*?)<\/\1:txBody>/g;
  let t;
  while ((t = tb.exec(xml))) { if (!/<a:p[\s>\/]/.test(t[2])) bad.push(`${name}: <${t[1]}:txBody> 没有段落 <a:p>`); }
  const pct = /<a:(alpha|alphaMod|lumMod|lumOff|tint|shade|satMod)\b[^>]*\bval="([^"]*)"/g;
  let m;
  while ((m = pct.exec(xml))) {
    const v = m[2];
    if (!/^-?\d+$/.test(v) || Math.abs(+v) > 100000) bad.push(`${name}: <a:${m[1]} val="${v}">`);
  }
  const ints = /\s(x|y|cx|cy|blurRad|dist|dir)="([^"]*)"/g;
  while ((m = ints.exec(xml))) {
    if (!/^-?\d+$/.test(m[2])) bad.push(`${name}: ${m[1]}="${m[2]}"`);
  }
  // 线宽、表格列宽与行高（<a:headEnd w="med"> 是枚举，不查）
  const wh = /<a:(ln|gridCol|tr)\b[^>]*\s(w|h)="([^"]*)"/g;
  while ((m = wh.exec(xml))) {
    if (!/^\d+$/.test(m[3])) bad.push(`${name}: <a:${m[1]} ${m[2]}="${m[3]}">`);
  }
  // 字号只查文字属性（<p:ph sz="quarter"> 是占位符尺寸，不是数字）
  const sz = /<a:(rPr|defRPr|endParaRPr)\b[^>]*\ssz="([^"]*)"/g;
  while ((m = sz.exec(xml))) {
    if (!/^\d+$/.test(m[2])) bad.push(`${name}: <a:${m[1]} sz="${m[2]}">`);
  }
}

async function fixIds(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const names = Object.keys(zip.files).filter((n) => /^ppt\/(slides|notesSlides)\/[^/]+\.xml$/.test(n));
  let fixedSlides = 0, dupTotal = 0; const bad = [];
  for (const n of names) {
    let xml = await zip.file(n).async('string');
    const seen = new Set(); let next = 2; let dups = 0;
    // 第一个 cNvPr 属于 spTree（id=1），保持不动；其余按顺序重新编号
    let first = true;
    const out = xml.replace(/<p:cNvPr\b([^>]*?)\bid="(\d+)"/g, (m, pre, id) => {
      if (first) { first = false; seen.add(id); return m; }
      if (seen.has(id)) dups++;
      while (seen.has(String(next))) next++;
      const nid = String(next); seen.add(nid); next++;
      return `<p:cNvPr${pre}id="${nid}"`;
    });
    if (out !== xml) { zip.file(n, out); fixedSlides++; dupTotal += dups; }
    checkNumbers(n, out, bad);
  }
  if (bad.length) throw new Error('OOXML 数值检查未通过（PowerPoint 会打不开）：\n  ' + bad.slice(0, 12).join('\n  ') + (bad.length > 12 ? `\n  …共 ${bad.length} 处` : ''));
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  fs.writeFileSync(file, buf);
  return { files: names.length, fixedSlides, dupTotal };
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) { console.error('用法：node fix_ids.js <pptx>'); process.exit(2); }
  fixIds(file).then((r) => console.log(`[通过] 形状 ID 重编号：${r.files} 页，重写 ${r.fixedSlides} 页，消除重复 ${r.dupTotal} 处 → ${path.basename(file)}`)).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { fixIds };
