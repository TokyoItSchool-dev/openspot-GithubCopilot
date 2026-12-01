"""受講者配布用の HTML 一式を作る。

    python -X utf8 slides/tools/make_dist.py

course.json の decks（build.py で組み立て済みの <id>/index.html）から、
  - 講師ノート（<aside class="notes">）を取り除く（演習の答えが書かれているため）
  - 講師専用ページ（data-handout="hide"。答え合わせのページなど）を取り除く
  - HTML コメント（作業用のメモ）を取り除く
  - 講師用の操作（S 講師ビュー・N ノート）を無効にする（startDeck の student: true）
したものを slides/dist/<dist.name>/ に置き、必要な CSS・JS・ロゴ・ライブラリだけを一緒にコピーして ZIP にする。
サーバー不要。展開して index.html をダブルクリックすれば開ける。
クイズを使う研修（quiz.enabled: true）では、Web に置く一式（スライド＋quiz-admin）を slides/dist/web/ にも作る。
"""
import html as htmllib
import re
import shutil
import zipfile

import course

SLIDES = course.ROOT
C = course.load()
NAME = C['dist']['name']
OUT = SLIDES / 'dist' / NAME

COPY = [
    'assets/css/theme.css',
    'assets/js/deck.js',
    'assets/js/quiz-config.js',
    'vendor/mermaid-11.4.1/mermaid.min.js',
    'vendor/mermaid-11.4.1/LICENSE',
    'vendor/reveal.js-5.2.1/plugin/highlight/highlight.js',
    'vendor/reveal.js-5.2.1/LICENSE',
] + ([C['logo']] if C.get('logo') else [])

TOP = """<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} スライド</title>
  <link rel="stylesheet" href="assets/css/theme.css">
  <style>
    #deck {{ display: block; }}
    body {{ padding: 40px 16px; }}
    .page {{ display: block; }}
    .days {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 24px; margin-top: 28px; }}
    .days a {{ display: block; text-decoration: none; color: inherit; border: 2px solid var(--c-line); border-radius: 10px; padding: 18px 22px; background: var(--c-soft); }}
    .days a:hover {{ border-color: #1a73e8; }}
    .days b {{ display: block; font-size: 1.2em; color: var(--brand-primary); }}
  </style>
</head>
<body>
<section class="page cover">
  {logo}
  <p class="client">{client}</p>
  <h1>{title}</h1>
  <p class="subtitle">{subtitle}</p>
  <div class="orange-line"></div>
  <div class="days">
{links}
  </div>
  <p class="meta">操作：← → でページをめくる ／ B で目次の表示・非表示 ／ F で全画面。サーバーは不要で、このフォルダのまま開けます（インターネット接続も不要）。</p>
</section>
</body>
</html>
"""

README = """{title} 研修スライド

{note}

■ 開き方
  1. この ZIP を任意の場所に展開する
  2. 展開したフォルダの index.html をダブルクリック（Chrome または Edge 推奨）
  3. 見たい回を選ぶ
  インターネット接続やサーバーは不要です。フォルダの中のファイル構成は変えないでください。

■ 操作
  → / ←      ページをめくる（段階表示がある場合は1つずつ出る）
  B          左の目次の表示・非表示
  F          全画面
  Ctrl＋＋   文字を大きくする

■ 印刷・PDF
  各回を開いて Ctrl＋P →「PDF に保存」、用紙 A4 横、オプションの「ヘッダーとフッター」はオフ。

■ 同梱ライブラリ
  Mermaid 11.4.1（MIT License）、highlight.js（reveal.js 5.2.1 同梱版、BSD-3-Clause / MIT）。
  ライセンス文は vendor/ 以下の LICENSE を参照。
"""


def strip(text):
    before = len(re.findall(r'<section\b', text))
    text = re.sub(r'<section\b[^>]*data-handout="hide"[^>]*>.*?</section>\s*', '', text, flags=re.S)
    text = re.sub(r'\s*<aside class="notes".*?</aside>', '', text, flags=re.S)
    text = re.sub(r'<!--.*?-->\s*', '', text, flags=re.S)
    text = text.replace('startDeck({', 'startDeck({"student": true, ', 1)
    return text, before, len(re.findall(r'<section\b', text))


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    links = []
    for d in C['decks']:
        src = SLIDES / d['id'] / 'index.html'
        if not src.exists():
            raise SystemExit(f'{src} がありません。先に build.py を実行してください')
        text, before, after = strip(src.read_text(encoding='utf-8'))
        assert 'class="notes"' not in text and 'data-handout="hide"' not in text
        assert '"student": true' in text
        dst = OUT / d['id'] / 'index.html'
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(text, encoding='utf-8', newline='\n')
        print(f"{d['id']}: {before} → {after} ページ（講師ノート・講師専用ページを除去）")
        e = htmllib.escape
        links.append(f'    <a href="{d["id"]}/index.html"><b>{e(d.get("label", d["title"]))}</b>{e(d.get("desc", ""))}（{after}ページ）</a>')
    for rel in COPY:
        dst = OUT / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(SLIDES / rel, dst)
    e = htmllib.escape
    logo = f'<img class="logo" src="{e(C["logo"])}" alt="{e(C.get("logoAlt", ""))}">' if C.get('logo') else ''
    (OUT / 'index.html').write_text(TOP.format(
        title=e(C.get('title', '')), subtitle=e(C.get('subtitle', '')), client=e(C.get('client', '')),
        logo=logo, links='\n'.join(links)), encoding='utf-8', newline='\n')
    (OUT / 'README.txt').write_text(README.format(title=C.get('title', ''), note=C['dist'].get('note', '')),
                                    encoding='utf-8-sig', newline='\r\n')
    zpath = SLIDES / 'dist' / f'{NAME}.zip'
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted(OUT.rglob('*')):
            if f.is_file():
                z.write(f, f.relative_to(OUT.parent).as_posix())
    print(f'{zpath.relative_to(SLIDES.parent)}: {zpath.stat().st_size // 1024} KB')

    if C['quiz'].get('enabled'):
        web = SLIDES / 'dist' / 'web'
        if web.exists():
            shutil.rmtree(web)
        shutil.copytree(OUT, web)
        shutil.copytree(SLIDES / 'quiz-admin', web / 'quiz-admin')
        print(f'{web.relative_to(SLIDES.parent)}: Web 配置用（スライド＋quiz-admin）')


if __name__ == '__main__':
    main()
