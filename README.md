# 研修スライドテンプレート（training-slide-kit）

Google Codelabs 風の「ページをめくる」研修スライド。左にセッション単位の目次、→／← でめくる。講師ビュー・演習タイマー・段階表示・Mermaid 図・確認クイズ付き。CDN を使わずオフラインで動き、受講者用 PDF と配布版（講師ノートを除いた HTML 一式）を作れる。

AI駆動開発 実践編（2026-11）のスライドから、研修に依存しない部分を取り出したもの。

## 新しい研修を始める
1. このリポジトリをテンプレートにして新しいリポジトリを作る（GitHub の「Use this template」）
2. `slides/course.json` を書き換える（研修名・顧客名・ロゴ・回の一覧・ステータス行・配布版の名前）
3. `slides/assets/img/` にロゴを置く。色を変えるなら `slides/assets/css/theme.css` の `--brand-primary`・`--brand-accent`
4. 見本の `slides/day1/parts/` を参考に原稿を書く（書き方は `docs/authoring.md`）。回を増やすときは `course.json` の `decks` に足し、`slides/<id>/parts/` を作る
5. 組み立てて表示する

```powershell
python -X utf8 slides/tools/build.py
python -m http.server 8123 --bind 127.0.0.1 --directory slides
```
`http://localhost:8123/day1/` を開く（`#s1-2-01` のようにページ ID で直接開ける）。

## 操作
| キー | 動作 |
|---|---|
| → ／ ← | めくる（段階表示を含む） |
| B | 目次の表示・非表示 |
| S | 講師ビュー（別ウィンドウ。ノート・次のページ・経過時間。画面共有しない） |
| N | ノートをページの下に表示（リハーサル用） |
| T | 演習タイマーの開始・一時停止 |
| F | 全画面 |

## 受講者に渡すもの
| 作るもの | コマンド | 出力先 |
|---|---|---|
| PDF（受講者用・講師用） | `python -X utf8 slides/tools/export_pdf.py` | `slides/pdf/` |
| 配布版 ZIP（講師ノート・講師専用ページを除いた HTML 一式） | `python -X utf8 slides/tools/make_dist.py` | `slides/dist/` |

- 受講者用は `data-handout="hide"` のページと講師ノートを除く。講師用 PDF は全ページ＋ノート。
- PDF は Edge か Chrome のヘッドレス印刷で作る。手で作るなら `<id>/index.html?handout`（または `?notes`）を開いて Ctrl＋P → A4 横・「ヘッダーとフッター」オフ。
- 演習の答えが出るページがあるなら、受講者用 PDF・配布版は研修後に渡す。

## 確認クイズ（任意）
スライドで回答し、その場で正誤と全員の回答分布を出す。回答を集めるサーバーが要る（`quiz/README.md`。ローカルで試す `local-server.mjs` と、AWS Lambda の入口 `lambda.mjs` がある）。使わない研修はクイズのページを置かなければよい。

- 問題と正解は `quiz/api/quizzes.json` だけに書き、`python -X utf8 slides/tools/sync_quiz.py` で原稿に反映する
- Web に置く一式（スライド＋講師用集計画面）が要るときは `course.json` の `quiz.enabled` を `true` にすると、`make_dist.py` が `slides/dist/web/` も作る

## フォルダ
| パス | 内容 |
|---|---|
| `slides/course.json` | **研修ごとの設定**（研修名・顧客名・ロゴ・回の一覧・ステータス行・配布版の名前・クイズ） |
| `slides/<id>/parts/*.html` | **原稿**。直すのはここ |
| `slides/<id>/index.html` | 生成物（build.py が作る。コミットしない） |
| `slides/assets/` | テーマ（`css/theme.css`）、`js/deck.js`（表示の仕組み）、`js/quiz-config.js`、ロゴ |
| `slides/vendor/` | Mermaid 11.4.1、highlight.js（reveal.js 5.2.1 同梱版。highlight だけ使う） |
| `slides/tools/` | `build.py`（組み立て＋警告）、`make_dist.py`（配布版）、`export_pdf.py`（PDF）、`sync_quiz.py`（クイズ反映）、`course.py`（設定の読み込み） |
| `slides/quiz-admin/` | クイズの講師用集計画面 |
| `quiz/` | クイズの回答サーバー |
| `docs/authoring.md` | 原稿の書き方（部品・属性・ノートの見出し・1ページの量・色の意味） |

## build.py の警告
- `id が重複`：ページ ID を直す
- `ノートなし`：`<aside class="notes">` を足す（講師ビューが空になる）
- `data-kind なし`：表紙・扉以外は `data-kind` を付ける
- `quizzes.json に無いクイズ`／`選択肢が違う`：`sync_quiz.py` を実行する

## ライセンス
同梱ライブラリ：Mermaid 11.4.1（MIT）、highlight.js（reveal.js 5.2.1 同梱版、BSD-3-Clause / MIT）。ライセンス文は `slides/vendor/` 以下。
