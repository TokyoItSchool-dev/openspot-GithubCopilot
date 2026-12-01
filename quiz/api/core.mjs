// クイズの回答受付と集計（保存先に依存しない部分）。
// ローカル（local-server.mjs）と AWS Lambda（lambda.mjs）の両方からこの処理を呼ぶ。
//
// API（すべて JSON）
//   POST /api/answer   {cohort, quizId, nickname, choice}  回答（1人1問1回。2回目以降は最初の回答を返す）
//   GET  /api/stats?cohort=&quizId=&nickname=              その人の回答状況。回答済みなら正誤・解説・分布も返す
//   GET  /api/results?cohort=   ヘッダー x-admin-key 必須  講師用：全問の分布と受講者ごとの回答
//   GET  /api/health
//
// 正解と解説はサーバー側（quizzes.json）だけに持ち、回答するまで返さない。

const NICK_MAX = 20;
const COHORT_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function createApp({ store, quizzes, adminKey }) {
  const byId = new Map(quizzes.map((q) => [q.id, q]));

  const json = (status, body) => ({ status, body });
  const bad = (msg) => json(400, { error: msg });

  function cleanNick(s) {
    if (typeof s !== 'string') return null;
    const n = s.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return n.length >= 1 && n.length <= NICK_MAX ? n : null;
  }
  function distribution(quiz, rows) {
    const counts = quiz.choices.map(() => 0);
    for (const r of rows) if (r.choice >= 0 && r.choice < counts.length) counts[r.choice]++;
    return { counts, total: rows.length };
  }
  function reveal(quiz, rec, rows) {
    return {
      answered: true,
      yourChoice: rec.choice,
      correct: rec.choice === quiz.answer,
      answer: quiz.answer,
      explanation: quiz.explanation,
      ...distribution(quiz, rows),
    };
  }

  async function answer(body) {
    const { cohort, quizId, choice } = body || {};
    const nickname = cleanNick(body && body.nickname);
    const quiz = byId.get(quizId);
    if (!COHORT_RE.test(cohort || '')) return bad('cohort が不正です');
    if (!quiz) return bad('quizId が不正です');
    if (!nickname) return bad(`ニックネームは1〜${NICK_MAX}文字で入力してください`);
    if (!Number.isInteger(choice) || choice < 0 || choice >= quiz.choices.length) return bad('choice が不正です');
    const rec = { choice, correct: choice === quiz.answer, at: new Date().toISOString() };
    const saved = await store.putFirst(cohort, quizId, nickname, rec); // 既に回答があればそれを返す
    const rows = await store.list(cohort, quizId);
    return json(200, { ...reveal(quiz, saved.record, rows), firstTime: saved.created });
  }

  async function stats(q) {
    const quiz = byId.get(q.quizId);
    if (!COHORT_RE.test(q.cohort || '') || !quiz) return bad('cohort または quizId が不正です');
    const nickname = cleanNick(q.nickname);
    const rows = await store.list(q.cohort, q.quizId);
    const mine = nickname && rows.find((r) => r.nickname === nickname);
    if (!mine) return json(200, { answered: false, total: rows.length }); // 未回答の人には分布も正解も見せない
    return json(200, reveal(quiz, mine, rows));
  }

  async function results(q, headers) {
    if (!adminKey || headers['x-admin-key'] !== adminKey) return json(403, { error: '講師キーが違います' });
    if (!COHORT_RE.test(q.cohort || '')) return bad('cohort が不正です');
    const out = [];
    for (const quiz of quizzes) {
      const rows = await store.list(q.cohort, quiz.id);
      out.push({
        id: quiz.id, session: quiz.session, label: quiz.label, question: quiz.question,
        choices: quiz.choices, answer: quiz.answer, ...distribution(quiz, rows),
        answers: rows.map((r) => ({ nickname: r.nickname, choice: r.choice, correct: r.choice === quiz.answer, at: r.at })),
      });
    }
    return json(200, { cohort: q.cohort, quizzes: out });
  }

  return async function handle(method, path, query, body, headers) {
    try {
      const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
      if (method === 'POST' && path === '/api/answer') return await answer(body);
      if (method === 'GET' && path === '/api/stats') return await stats(query || {});
      if (method === 'GET' && path === '/api/results') return await results(query || {}, h);
      if (method === 'GET' && path === '/api/health') return json(200, { ok: true, quizzes: quizzes.length });
      return json(404, { error: 'not found' });
    } catch (e) {
      console.error(e);
      return json(500, { error: 'サーバーエラー' });
    }
  };
}

// メモリ上の保存先（ローカル試作・テスト用）
export function memoryStore() {
  const data = new Map(); // key: cohort#quizId → Map(nickname → rec)
  return {
    async putFirst(cohort, quizId, nickname, rec) {
      const k = `${cohort}#${quizId}`;
      if (!data.has(k)) data.set(k, new Map());
      const m = data.get(k);
      if (m.has(nickname)) return { created: false, record: m.get(nickname) };
      const r = { nickname, ...rec };
      m.set(nickname, r);
      return { created: true, record: r };
    },
    async list(cohort, quizId) {
      return [...(data.get(`${cohort}#${quizId}`) || new Map()).values()];
    },
    dump() { return Object.fromEntries([...data].map(([k, m]) => [k, [...m.values()]])); },
    load(obj) { for (const [k, arr] of Object.entries(obj || {})) data.set(k, new Map(arr.map((r) => [r.nickname, r]))); },
  };
}
