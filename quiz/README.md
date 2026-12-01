# クイズ機能（回答・集計）

スライドの「確認クイズ」ページで受講者が回答し、その場で正誤・解説・全員の回答分布を表示する。講師は集計画面で問題ごとの分布と、受講者ごとの回答（○×）を見る。

## しくみ
```
受講者のブラウザ ─▶ スライド（受講者版）の quiz ページ ─POST /api/answer─▶ 回答 API ─▶ 保存先
講師のブラウザ   ─▶ /quiz-admin/（講師キー） ──────────GET /api/results─▶ 回答 API
```
- 正解と解説は **サーバー側の `quiz/api/quizzes.json` にだけ**ある。スライドの HTML には問題文と選択肢しか無い（ソースを見ても答えは分からない）。
- 回答者はニックネームで区別する（ブラウザに保存。1人1問1回、最初の回答だけが記録される）。
- 研修ごとに `cohort` で回答を分ける（`slides/assets/js/quiz-config.js`、URL の `?cohort=xxx` で上書き可）。
- 未回答の人には分布も正解も返さない。回答後は分布を5秒ごとに更新する。

| ファイル | 役割 |
|---|---|
| `api/quizzes.json` | 問題（問題文・選択肢・正解・解説）。ここが正 |
| `api/core.mjs` | 回答受付・集計の処理（保存先に依存しない） |
| `api/lambda.mjs` | AWS Lambda の入口（保存先 DynamoDB） |
| `infra/` | AWS に載せる CDK アプリ（CloudFront＋S3＋API Gateway＋Lambda＋DynamoDB） |
| `api/local-server.mjs` | ローカル試作用サーバー（slides/ の配信＋API。保存先は quiz/local-data.json） |
| `../slides/quiz-admin/index.html` | 講師用の集計画面（CSV 保存可） |

## 問題を足す・直す
- **直す**：`api/quizzes.json` だけを直し、`python -X utf8 slides/tools/sync_quiz.py` でスライド原稿の問題文・選択肢・ノートの【答え】に反映 → `build.py` で組み立て。
- **足す**：`api/quizzes.json` に問題を足し（id は `q<セッション>-<連番>`）、原稿に `<section class="quiz" data-kind="quiz" data-quiz="<id>"><h2>…</h2><p class="q"></p><ol class="choices"></ol><aside class="notes">【時間】… 【答え】（正解と解説は…）</aside></section>` の枠を置いて `sync_quiz.py` を実行。
- `build.py` は HTML と quizzes.json の問題文・選択肢が違うと警告を出す。
- 正解の位置は A〜D にばらす。

## ローカルで試す（AWS 不要）
```powershell
node quiz/api/local-server.mjs
```
- スライド：http://localhost:8124/day1/#s1-3-q1 （`?cohort=test` で試験用の回答に分けられる）
- 講師用集計：http://localhost:8124/quiz-admin/ （講師キー：`local-admin`）
- 回答の消去：`quiz/local-data.json` を削除

## AWS に載せる（ap-northeast-1）
構成：CloudFront → S3（受講者版スライド＋集計画面）／`/api/*` → API Gateway HTTP API → Lambda（Node.js 22）→ DynamoDB（回答は30日で自動削除）。スタック名とリソース名はすべて `-c name=` で決めた名前で始まる（既定 `training-quiz`）。同じアカウントのほかの環境とぶつからないよう、研修ごとに名前を変える。

```powershell
python -X utf8 slides/tools/build.py
python -X utf8 slides/tools/make_dist.py          # course.json の quiz.enabled が true なら slides/dist/web を作る
cd quiz/infra
npm install
npx cdk deploy -c name=<研修名-quiz> -c adminKey=<12文字以上の講師キー> [-c basicAuth=<ユーザー>:<パスワード>]
```
- `aws login` でログインした場合、この版の CDK はその認証情報を直接読めない（「Unable to resolve AWS account」で止まる）。Git Bash で `eval "$(aws configure export-credentials --format env)"` を実行し、`export CDK_DEFAULT_ACCOUNT=<アカウントID>` してから `npx cdk deploy` する。
- 講師キーはランダムに作り、リポジトリに入れない（例：`quiz/infra/admin-key.local.txt` に置いて `.gitignore` 済み）。Lambda の環境変数に入るので、研修ごとに変える。
- 出力の `SlidesUrl` を受講者に配る。`AdminUrl` が講師用集計画面。
- `basicAuth` は任意。付けるとスライドと API の両方にベーシック認証がかかる（URL を知っている第三者に見られないようにする）。
- 片付け：`npx cdk destroy -c name=<同じ名前> -c adminKey=dummy-key-for-destroy`（回答データも削除される）。認証なしで公開している場合は、研修後すぐに片付ける。

## 注意
- 回答 API に認証は無い（ニックネームのみ）。いたずら防止は API Gateway の流量制限（毎秒20件）とベーシック認証で行う。
- 受講者版 ZIP（ファイルを直接開く使い方）ではサーバーが無いため回答できず、「研修中のみ受け付けます」と表示する。
