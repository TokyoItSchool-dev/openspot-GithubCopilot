"""slides/course.json（研修ごとの設定）を読む。build.py・make_dist.py・export_pdf.py が共通で使う。"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent  # slides/


def load():
    c = json.loads((ROOT / 'course.json').read_text(encoding='utf-8'))
    c.setdefault('decks', [])
    c.setdefault('status', {})
    c.setdefault('quiz', {'enabled': False})
    c.setdefault('dist', {})
    c['dist'].setdefault('name', c.get('title', 'slides') + '_スライド')
    return c


def deck_ids(c):
    return [d['id'] for d in c['decks']]


def deck(c, did):
    for d in c['decks']:
        if d['id'] == did:
            return d
    raise SystemExit(f'course.json の decks に {did} がありません')


def start_opts(c, d, prefix='../'):
    """startDeck() に渡す設定（JSON）。prefix は index.html から slides/ への相対パス"""
    o = {'deckName': d['title'], 'status': c['status'], 'logoAlt': c.get('logoAlt', '')}
    if c.get('logo'):
        o['logo'] = prefix + c['logo']
    return json.dumps(o, ensure_ascii=False)
