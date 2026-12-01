"""course.json の decks を PDF に出力する（Edge または Chrome のヘッドレス印刷）。

    python -X utf8 slides/tools/export_pdf.py            # 受講者用（?handout）と講師用（?notes）
    python -X utf8 slides/tools/export_pdf.py handout    # 受講者用だけ

先に build.py で組み立てておく。出力先は slides/pdf/（コミットしない）。
受講者用は講師専用ページ（data-handout="hide"）を除き、ノートなし。講師用は全ページ＋ノート。
Mermaid の図が描かれてから印刷するよう、--virtual-time-budget で待つ。
"""
import functools
import http.server
import os
import pathlib
import shutil
import subprocess
import sys
import threading

import course

SLIDES = course.ROOT
C = course.load()
MODES = {'handout': '受講者用', 'notes': '講師用'}
CANDIDATES = [
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]


def find_browser():
    for p in CANDIDATES:
        if os.path.exists(p):
            return p
    for name in ('msedge', 'microsoft-edge', 'google-chrome', 'chromium', 'chrome'):
        p = shutil.which(name)
        if p:
            return p
    raise SystemExit('Edge または Chrome が見つかりません')


def main():
    modes = [m for m in sys.argv[1:] if m in MODES] or list(MODES)
    browser = find_browser()
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=str(SLIDES))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    out = SLIDES / 'pdf'
    out.mkdir(exist_ok=True)
    profile = SLIDES / 'pdf' / '.browser-profile'
    try:
        for d in C['decks']:
            if not (SLIDES / d['id'] / 'index.html').exists():
                raise SystemExit(f"{d['id']}/index.html がありません。先に build.py を実行してください")
            for m in modes:
                pdf = out / f"{d['title']}_{MODES[m]}.pdf"
                subprocess.run([browser, '--headless=new', '--no-pdf-header-footer', '--virtual-time-budget=20000',
                                '--run-all-compositor-stages-before-draw', f'--user-data-dir={profile}',
                                f'--print-to-pdf={pdf}', f"http://127.0.0.1:{port}/{d['id']}/?{m}"],
                               check=True, capture_output=True)
                print(f'{pdf.relative_to(SLIDES.parent)}: {pdf.stat().st_size // 1024} KB')
    finally:
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    main()
