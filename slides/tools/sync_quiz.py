"""quiz/api/quizzes.json の内容を、スライド原稿のクイズページに反映する。

    python -X utf8 slides/tools/sync_quiz.py

slides/<deck>/parts/*.html の <section data-quiz="..."> について、
問題文（<p class="q">）・選択肢（<ol class="choices">）・ノートの【答え】を quizzes.json に合わせて書き換える。
問題を直すときは quizzes.json だけを直し、このスクリプトを実行してから build.py で組み立てる。
"""
import html
import json
import pathlib
import re

import course

SLIDES = pathlib.Path(__file__).resolve().parent.parent
QUIZ_JSON = SLIDES.parent / 'quiz' / 'api' / 'quizzes.json'


def main():
    qs = {q['id']: q for q in json.loads(QUIZ_JSON.read_text(encoding='utf-8'))}
    for path in sorted(p for did in course.deck_ids(course.load()) for p in (SLIDES / did / 'parts').glob('*.html')):
        text = path.read_text(encoding='utf-8')
        changed = 0

        def fix(m):
            nonlocal changed
            head, inner = m.group(1), m.group(2)
            qid = re.search(r'data-quiz="([^"]+)"', head).group(1)
            q = qs.get(qid)
            if not q:
                print(f'  警告：{path.name} の {qid} は quizzes.json に無い')
                return m.group(0)
            lis = '\n'.join(f'    <li>{html.escape(c)}</li>' for c in q['choices'])
            new = re.sub(r'<p class="q">.*?</p>', lambda _: f'<p class="q">{html.escape(q["question"])}</p>', inner, flags=re.S)
            new = re.sub(r'<ol class="choices">.*?</ol>', lambda _: f'<ol class="choices">\n{lis}\n  </ol>', new, flags=re.S)
            new = re.sub(r'【答え】.*?（正解と解説は',
                         lambda _: f'【答え】{"ABCD"[q["answer"]]}。{html.escape(q["explanation"])}（正解と解説は', new, flags=re.S)
            if new != inner:
                changed += 1
            return head + new + '</section>'

        text2 = re.sub(r'(<section\b[^>]*data-quiz="[^"]+"[^>]*>)(.*?)</section>', fix, text, flags=re.S)
        if changed:
            path.write_text(text2, encoding='utf-8', newline='\n')
            print(f'{path.relative_to(SLIDES)}: {changed} 問を更新')


if __name__ == '__main__':
    main()
