#!/usr/bin/env python3
"""build_doc.py —— 从 Markdown 章节与数字模型生成 Word 文档（方案建议书、白皮书、报价单），一份正文出多个版本。

用法：python3 build_doc.py <工程目录> [--only 版本key]
工程目录里：
  doc.json           标题、版本号、署名、读者、版本列表（如直销版、伙伴版）、口径规则文件
  chapters/NN_*.md   正文各章（两版共用）。可用占位：
                       {{报价表}}        由 model.js 生成的三档报价表（需要 model.js）
                       {{版本.字段名}}   各版本自己的字段（如提交方、落款）
                       <!-- 仅:key --> … <!-- 结束 -->   只在某个版本里出现的段落
  model.js           可选：唯一的数字来源
门禁（不过就中止，不出文件）：
  1 中文语境半角标点   2 口径规则（doc.json 的 terms）   3 正文里的金额必须都能从 model.js 算出来（有 model.js 时）
  4 没填的占位符       5 文件名带版本号
依赖：pandoc；python-docx（有的话统一中文字体与页边距，没有也能出）；node（用到 model.js 时）。
产物是可编辑的 .docx；渲染检查：soffice --headless --convert-to pdf 后逐页看。
"""
import json, os, re, subprocess, sys, glob, shutil, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HALF = re.compile(r'[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]\s*[,;:?!()]|[,;:?!()]\s*[\u4e00-\u9fff]')


def die(title, lines):
    print(f'\n[中止] {title}')
    for l in lines[:30]:
        print('  ' + l)
    sys.exit(1)


def strip_code(md):
    return re.sub(r'```.*?```', '', md, flags=re.S)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    proj = os.path.abspath(sys.argv[1])
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    if not shutil.which('pandoc'):
        sys.exit('需要 pandoc：先安装（apt install pandoc 或 brew install pandoc）')
    cfg = json.load(open(os.path.join(proj, 'doc.json'), encoding='utf-8'))
    chapters = sorted(glob.glob(os.path.join(proj, 'chapters', '*.md')))
    if not chapters:
        sys.exit('chapters/ 下没有章节文件')
    if not re.search(r'v\d+(\.\d+)*', cfg.get('file', '')):
        die('文件名', ['doc.json 的 file 要带版本号，如「方案建议书_{版本}_v1.0.docx」'])
    body = '\n\n'.join(open(c, encoding='utf-8').read().strip() for c in chapters)
    model = os.path.join(proj, 'model.js')
    has_model = os.path.exists(model)
    if '{{报价表}}' in body:
        if not has_model:
            die('报价表', ['正文用了 {{报价表}}，但工程里没有 model.js'])
        q = subprocess.run(['node', os.path.join(HERE, 'quote.js'), model], capture_output=True, text=True)
        if q.returncode:
            die('报价表生成失败', q.stderr.splitlines())
        table = re.sub(r'^# .*\n', '', q.stdout).replace('\n## ', '\n### ')   # 降一级标题，嵌进章节里
        body = body.replace('{{报价表}}', table.strip())
    variants = [v for v in cfg.get('variants', [{'key': 'std', 'name': ''}]) if not only or v['key'] == only]
    out_dir = os.path.join(proj, 'dist'); os.makedirs(out_dir, exist_ok=True)
    ref = reference_doc(cfg)
    for v in variants:
        text = body
        # 只在某个版本里出现的段落
        def keep(m):
            return m.group(2) if m.group(1) == v['key'] else ''
        text = re.sub(r'<!--\s*仅:(\w+)\s*-->(.*?)<!--\s*结束\s*-->', keep, text, flags=re.S)
        for k, val in v.items():
            text = text.replace('{{版本.%s}}' % k, str(val))
        bad = []
        left = re.findall(r'\{\{[^}]+\}\}', text)
        if left:
            bad += [f'没填的占位符：{x}' for x in sorted(set(left))]
        plain = strip_code(text)
        for i, ln in enumerate(plain.split('\n'), 1):
            if HALF.search(ln) and not re.search(r'https?:|\d:\d|^\s*\|[\s:|-]+\|\s*$', ln):
                bad.append(f'半角标点：{ln.strip()[:40]}')
        if cfg.get('terms'):
            rules = json.load(open(os.path.join(proj, cfg['terms']), encoding='utf-8'))
            aud = cfg.get('audience', 'external')
            for r in rules:
                if r.get('when', 'all') not in ('all', aud):
                    continue
                t = plain
                for a in r.get('allow', []):
                    t = t.replace(a, '〔放行〕')
                for m in re.finditer(r['re'], t):
                    if cfg.get('allow_price') and '价格' in r.get('why', ''):
                        continue
                    bad.append(f"口径：「{m.group(0)}」 {r['why']}")
        if bad:
            die(f"{v.get('name') or '文档'}：门禁 {len(bad)} 处", bad)
        tmp = tempfile.mkdtemp()
        src = os.path.join(tmp, 'doc.md')
        meta = f"---\ntitle: \"{cfg['title']}\"\nsubtitle: \"{cfg.get('subtitle', '')}{('（' + v['name'] + '）') if v.get('name') else ''}\"\nauthor: \"{v.get('sign', cfg.get('sign', ''))}\"\ndate: \"{cfg.get('date', '')}　{cfg.get('version', '')}\"\ntoc-title: \"目录\"\n---\n\n"
        open(src, 'w', encoding='utf-8').write(meta + text + '\n')
        if has_model:   # 正文里的金额都要对得上模型
            c = subprocess.run(['node', os.path.join(HERE, 'quote.js'), model, '--check', src], capture_output=True, text=True)
            if c.returncode:
                die(f"{v.get('name') or '文档'}：正文里有不是从 model.js 来的金额", [l.strip() for l in c.stdout.splitlines() if '对不上' in l])
        out = os.path.join(out_dir, cfg['file'].replace('{版本}', v.get('name', '')).replace('__', '_'))
        cmd = ['pandoc', src, '-o', out, '--toc', '--toc-depth=2', '--resource-path', proj, '-f', 'markdown+pipe_tables']
        if ref:
            cmd += ['--reference-doc', ref]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            die('pandoc 失败', r.stderr.splitlines())
        polish(out)
        print(f'[通过] {out}')
    print('下一步：soffice --headless --convert-to pdf <文件> 后逐页看版面；Word 实机打开是单独的一项验证')


def reference_doc(cfg):
    """样式模版：统一中文字体、字号与页边距。没有 python-docx 就用 pandoc 默认样式"""
    try:
        import docx
        from docx.shared import Pt, Cm
        from docx.oxml.ns import qn
    except ImportError:
        print('  提醒：没有 python-docx，使用 pandoc 默认样式（pip install python-docx 可统一中文字体）')
        return None
    tmp = os.path.join(tempfile.mkdtemp(), 'reference.docx')
    data = subprocess.run(['pandoc', '--print-default-data-file', 'reference.docx'], capture_output=True)
    open(tmp, 'wb').write(data.stdout)
    d = docx.Document(tmp)
    font = cfg.get('font', 'Microsoft YaHei')
    sizes = {'Normal': 11, 'Body Text': 11, 'First Paragraph': 11, 'Compact': 10.5, 'Title': 26, 'Subtitle': 15, 'Heading 1': 18, 'Heading 2': 14, 'Heading 3': 12, 'Table': 10.5}
    for st in d.styles:
        if st.type != 1:
            continue
        try:
            st.font.name = font
            st.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), font)
            if st.name in sizes:
                st.font.size = Pt(sizes[st.name])
            if st.name in ('Body Text', 'First Paragraph', 'Normal'):
                st.paragraph_format.line_spacing = 1.5
                st.paragraph_format.space_after = Pt(6)
            if st.name == 'Heading 1':
                st.paragraph_format.page_break_before = True   # 每章另起一页
            if st.name.startswith('Heading') or st.name in ('Title',):
                st.font.color.rgb = docx.shared.RGBColor(0x0B, 0x1B, 0x33)
        except Exception:
            pass
    for s in d.sections:
        s.left_margin = s.right_margin = Cm(2.6); s.top_margin = s.bottom_margin = Cm(2.4)
    d.save(tmp)
    return tmp


def polish(path):
    """表格加边框、表头加粗底色（pandoc 默认表格没有边线，打印出来看不清）"""
    try:
        import docx
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn
    except ImportError:
        return
    d = docx.Document(path)
    for t in d.tables:
        pr = t._tbl.tblPr
        for old in pr.findall(qn('w:tblW')):
            pr.remove(old)
        w = OxmlElement('w:tblW'); w.set(qn('w:w'), '5000'); w.set(qn('w:type'), 'pct'); pr.append(w)   # 表格撑满版心
        b = OxmlElement('w:tblBorders')
        for e in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
            x = OxmlElement(f'w:{e}'); x.set(qn('w:val'), 'single'); x.set(qn('w:sz'), '4'); x.set(qn('w:color'), 'B8C2CF'); b.append(x)
        pr.append(b)
        for c in t.rows[0].cells:
            sh = OxmlElement('w:shd'); sh.set(qn('w:val'), 'clear'); sh.set(qn('w:fill'), 'EEF3FE'); c._tc.get_or_add_tcPr().append(sh)
            for p in c.paragraphs:
                for r in p.runs:
                    r.font.bold = True
    d.save(path)


if __name__ == '__main__':
    main()
