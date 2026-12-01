"""Day ごとのスライドを組み立てる。

    python -X utf8 slides/tools/build.py           # course.json の decks をすべて組み立てる
    python -X utf8 slides/tools/build.py day1      # slides/day1/parts/*.html → slides/day1/index.html

原稿は slides/<day>/parts/ の断片（<section> を並べただけの HTML）。ファイル名順に連結する。
index.html は生成物なので直接編集しない（直すのは parts/ の断片）。
組み立て時に、section の id 重複・notes の無いページ・扉以外の data-kind 漏れを警告する。
"""
import html as htmllib
import json
import pathlib
import re
import sys

import course

ROOT = course.ROOT  # slides/
COURSE = course.load()

TEMPLATE = """<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <!-- 生成物：slides/tools/build.py が {day}/parts/*.html から作る。直接編集しない -->
  <link rel="stylesheet" href="../assets/css/theme.css">
</head>
<body>
<div id="deck">
{body}
</div>
<script src="../vendor/mermaid-11.4.1/mermaid.min.js"></script>
<script src="../vendor/reveal.js-5.2.1/plugin/highlight/highlight.js"></script>
<script src="../assets/js/quiz-config.js"></script>
<script src="../assets/js/deck.js"></script>
<script>startDeck({opts});</script>
</body>
</html>
"""


def check(text, name, seen):
    warns = []
    sections = re.findall(r'<section\b([^>]*)>(.*?)</section>', text, flags=re.S)
    ids = [m.group(1) for attrs, _ in sections for m in [re.search(r'\bid="([^"]+)"', attrs)] if m]
    for i in ids:
        if i in seen:
            warns.append(f'{name}: id が重複 {i}')
        seen.add(i)
    for attrs, inner in sections:
        sid = (re.search(r'\bid="([^"]+)"', attrs) or [None, '(id なし)'])[1]
        if '<aside class="notes"' not in inner:
            warns.append(f'{name}: ノートなし {sid}')
        if 'divider' not in attrs and 'cover' not in attrs and 'data-kind' not in attrs:
            warns.append(f'{name}: data-kind なし {sid}')
    return len(sections), warns


QUIZ_JSON = ROOT.parent / 'quiz' / 'api' / 'quizzes.json'


def check_quizzes(text, name):
    """クイズのページ（HTML）と、サーバーの問題ファイル（quiz/api/quizzes.json）の問題文・選択肢が一致するか"""
    if not QUIZ_JSON.exists():
        return []
    qs = {q['id']: q for q in json.loads(QUIZ_JSON.read_text(encoding='utf-8'))}
    warns = []
    for m in re.finditer(r'<section\b[^>]*data-quiz="([^"]+)"[^>]*>(.*?)</section>', text, flags=re.S):
        qid, inner = m.group(1), m.group(2)
        q = qs.get(qid)
        if not q:
            warns.append(f'{name}: quizzes.json に無いクイズ {qid}')
            continue
        lis = [htmllib.unescape(re.sub(r'<[^>]+>', '', x)).strip() for x in re.findall(r'<li>(.*?)</li>', inner, flags=re.S)]
        qtext = re.search(r'<p class="q">(.*?)</p>', inner, flags=re.S)
        if lis != q['choices']:
            warns.append(f'{name}: {qid} の選択肢が quizzes.json と違う')
        if not qtext or htmllib.unescape(qtext.group(1)).strip() != q['question']:
            warns.append(f'{name}: {qid} の問題文が quizzes.json と違う')
    return warns


def build(day):
    parts = sorted((ROOT / day / 'parts').glob('*.html'))
    if not parts:
        sys.exit(f'{day}/parts/*.html がありません')
    chunks, total, warns, seen = [], 0, [], set()
    for p in parts:
        text = p.read_text(encoding='utf-8').strip()
        n, w = check(text, p.name, seen)
        w += check_quizzes(text, p.name)
        total += n
        warns += w
        chunks.append(f'<!-- ===== {p.name} ===== -->\n{text}\n')
    out = ROOT / day / 'index.html'
    d = course.deck(COURSE, day)
    html = TEMPLATE.format(title=htmllib.escape(d['title']), day=day, opts=course.start_opts(COURSE, d), body='\n'.join(chunks))
    out.write_text(html, encoding='utf-8', newline='\n')
    print(f'{out.relative_to(ROOT.parent)}: {len(parts)} ファイル / {total} ページ')
    for w in warns:
        print('  警告:', w)


if __name__ == '__main__':
    for d in sys.argv[1:] or course.deck_ids(COURSE):
        build(d)
