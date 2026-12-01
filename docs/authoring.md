# 原稿の書き方

スライドの原稿は `slides/<deck>/parts/*.html` に書く。ファイル名の順に連結され、`build.py` が `slides/<deck>/index.html` を作る。部品の見本は `slides/day1/parts/`（このテンプレートの見本デッキ）にそろっている。

## 1. ページの基本
**`<section>` 1つ＝1ページ。** ページの下に必ず講師ノート `<aside class="notes">` を置く（無いと build.py が警告する）。

```html
<section id="s1-2-01" data-kind="lecture" data-ac data-gate="G1" data-toc="目次に出す短い名前">
  <h2>見出しは「主張」を書く</h2>
  …
  <aside class="notes">
    【時間】3分。
    【話すこと】話し言葉で2〜4行。
  </aside>
</section>
```

| 属性 | 意味 |
|---|---|
| `id` | ページ ID。`s<日>-<セッション>-<連番>`（例 `s1-2-01`）。目次の番号・URL の `#s1-2-01`・設計書の ID がそろう。重複すると警告 |
| `data-session` / `data-title` / `data-phase` | 扉（セッションの最初のページ）に書くと、次の扉まで後続ページに引き継ぐ。目次のグループとステータス行に使う |
| `data-toc` | 目次に出すページ名（省略時は見出しの文） |
| `data-kind` | `lecture`／`demo`／`exercise`／`quiz`。右上のバッジと目次の札になる。表紙・扉以外は必須（無いと警告） |
| `data-ac` / `data-gate="G1 G2"` | ステータス行の目印・ゲートを点灯する |
| `data-handout="hide"` | 受講者用 PDF と配布版から除く（答え合わせなど） |
| `data-footer="off"` | ステータス行を出さない |

ステータス行に何を並べるかは `slides/course.json` の `status` で研修ごとに決める。

```json
"status": {
  "phases": [["intro", "導入"], ["basic", "基礎"]],   // data-phase のキーと表示名
  "gates": ["G1", "G2"],                             // data-gate で点灯
  "mark": "AC"                                       // data-ac で点灯する目印。"" なら出さない
}
```
どれも空にすれば、ステータス行にはセッション名だけが出る。

## 2. 部品
| 部品 | 書き方 | 見本 |
|---|---|---|
| 表紙 | `<section class="cover">`＋`img.logo`・`p.client`・`h1`・`p.subtitle`・`.orange-line`・`ul.check-list`・`p.meta` | `00_cover.html` |
| 研修の地図 | `.gate-track`（ゲートの帯）、`.ac-thread`（糸：工程をまたぐつながり） | `00_cover.html` |
| セッション扉 | `<section class="divider" data-session data-title data-phase>`＋`.no`・`h1`・`p.aim`（ねらい）・`.facts` | `01_lecture.html` |
| 2カラム | `.cols` > `.box` ×2（`.cols.c64` で 6:4） | `01_lecture.html` |
| 段階表示 | `class="fragment"`。→ キーで1つずつ出る | `01_lecture.html` |
| コード | `<div class="code-title">パス</div><pre><code class="language-xx" data-line-numbers data-steps="|1-3|5-7">` | `01_lecture.html` |
| 図 | `<pre class="mermaid-src">`（Mermaid 記法） | `01_lecture.html` |
| ポイント | `<section class="points">`＋`ul.point-list` | `01_lecture.html` |
| 演習カード | `<section class="exercise-card" data-kind="exercise">`＋`.ex-head`（`.timer data-min`）・`.ex-grid`・`.goal` | `02_exercise.html` |
| デモ | `data-kind="demo"`＋`ol.demo-steps`・`.watch`（見るところ） | `02_exercise.html` |
| クイズ | `<section class="quiz" data-kind="quiz" data-quiz="<id>">`＋`p.q`・`ol.choices`（正解は書かない） | `02_exercise.html` |
| 講師専用 | `data-handout="hide"` | `02_exercise.html` |

### コードの書き方
- `data-steps` は → キーで進む行ハイライト（`|` 区切り。最初の段は空＝強調なし）。固定で強調するだけなら `data-mark="3-6"`。
- 字下げは自動で除く。コードの上に必ずファイルパスを出し、抜粋元（`ブランチ:パス`）をノートの【出典】に書く。
- 複数行にまたがる色付け（複数行コメントなど）は途切れることがある。抜粋を短くして避ける。

### 図の書き方
- 横（`LR`）5段まで。超えるなら縦（`TB`）にするかノードをまとめる。ラベルは全角10字程度まで。
- ラベルの改行は `<br/>`。図は起動時に SVG になり、PDF にも出る。

## 3. 講師ノートの見出し
| 見出し | 書く内容 |
|---|---|
| 【時間】 | このページで使う分数。演習カードは演習時間 |
| 【話すこと】 | 話し言葉で2〜4行。ページに無い補足 |
| 【問いかけ】 | 受講者への質問・チャット投稿のお題 |
| 【操作】 | デモ手順（コマンド・開くファイル） |
| 【講師の動き】 | 演習中に巡回で拾うこと |
| 【答え】 | 演習・クイズの答え（受講者用 PDF・配布版には出ない） |
| 【失敗時】 | デモや演習が動かないときの代わり |
| 【伏線】【回収】 | 研修をまたぐ糸がどこにつながるか |
| 【出典】 | 抜粋元（`ブランチ:パス`）・参考資料 |
| 【要リハーサル】 | 未確認の振る舞い。当日までに確かめる |

ノートは講師ビュー（S キー）に出る。受講者に渡すもの（受講者用 PDF・配布版）からは自動で除かれるので、答えを書いてよい。

## 4. 1ページの量
| 項目 | 上限・基準 |
|---|---|
| 箇条書き | 5行まで（1行は全角40字程度まで） |
| 文字 | 本文 22px。注記でも 17px 以上 |
| 高さ | スクロールなしで収まる量（1600×900 の画面で）。収まらなければ2ページに分ける |
| 表 | 5行×5列まで |
| コード | 15行まで。超えるなら「抜粋」と明記して行ハイライトで段階表示 |
| メッセージ | 1ページ1メッセージ。見出しは主張（×「受け入れ基準」○「受け入れ基準とテストケースは別の成果物」） |
| 話す時間 | 講義は1ページ 2〜4分 |

- 体言止め・短文の箇条書き。話し言葉はノートに書く。
- 「〜が重要です」のような評価語だけの文は書かない。判断基準・数値・ファイル名・ID で書く。
- 演習は「演習カード」1枚を作業中ずっと映す（枚数は少なく、時間は長い）。

## 5. 色の意味（theme.css）
| 用途 | 変数 | 既定 |
|---|---|---|
| 見出し・表紙タイトル | `--brand-primary` | #0b224e |
| 表紙の線・チェック | `--brand-accent` | #ff6600 |
| 扉の帯・工程 | `--c-primary` | #1f3a5f |
| ゲート | `--c-gate` | #0e7c86 |
| 目印（AC など） | `--c-ac` | #b7791f |
| 講義／デモ／演習 | `--c-lecture`／`--c-demo`／`--c-exercise` | #2563eb／#7c3aed／#d9480f |
| NG／OK | `--c-ng`／`--c-ok` | #c92a2a／#2b8a3e |

研修のブランドに合わせるときは `--brand-primary`・`--brand-accent` とロゴ（`course.json` の `logo`）だけを変える。ほかの色は意味が付いているので、研修をまたいで変えない。
