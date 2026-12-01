/* =========================================================================
   研修スライド共通スクリプト（ページ送り＋サイドバー目次 / Google Codelabs 風）
   原稿: <div id="deck"> の直下に <section> を1ページずつ並べる（reveal.js と同じ書き方）
   - 左サイドバーの目次はセッション（data-session）単位で自動生成
   - →/← キー・下部ボタンでページをめくる。.fragment と code[data-steps] は → で1段ずつ出す
   - 上部ステータス: セッション・工程・目印・ゲート（data-phase / data-ac / data-gate）
     中身は startDeck の status（course.json の status）で研修ごとに決める。空なら出さない
   - 演習タイマー（T）、講師ビュー（S）、ノート表示（N）、目次の開閉（B）
   - 印刷（Ctrl+P）: 全ページを A4 横で出力。?notes でノート付き、?handout で講師専用ページを除外
   依存（ローカル同梱）: vendor/mermaid-11.4.1, vendor/reveal.js-5.2.1/plugin/highlight（highlight.js のみ利用）
   ========================================================================= */
(function () {
  'use strict';

  // startDeck({ status: { phases: [[キー, 表示名], …], gates: [...], mark: '目印の表示名' } }) で上書きする
  var PHASES = [], GATES = [], MARK = '';
  var KIND_LABEL = { lecture: '講義', demo: 'デモ', exercise: '演習', quiz: 'クイズ' };
  var Q = window.location.search;
  var HAS = function (k) { return new RegExp('[?&]' + k + '\\b', 'i').test(Q); };

  var pages = [], cur = -1, steps = [], stepAt = 0, opts = {};
  var ui = {}, presenterWin = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pageTitle(p) {
    if (p.dataset.toc) return p.dataset.toc;
    var h = p.querySelector('h1, h2');
    return h ? h.textContent.replace(/\s+/g, ' ').trim() : '（無題）';
  }

  /* ---- 1. セッション情報を後続ページへ引き継ぐ ---- */
  function propagate() {
    var c = {};
    pages.forEach(function (s) {
      if (s.dataset.session) c = { session: s.dataset.session, title: s.dataset.title || '', phase: s.dataset.phase || '' };
      if (!s.dataset.session && c.session) s.dataset.session = c.session;
      if (!s.dataset.title && c.title) s.dataset.title = c.title;
      if (!s.dataset.phase && c.phase) s.dataset.phase = c.phase;
    });
  }

  /* ---- 2. Mermaid（画面外で描いて SVG に置き換える） ---- */
  async function renderMermaid() {
    var nodes = document.querySelectorAll('#deck pre.mermaid-src');
    if (!window.mermaid || !nodes.length) return;
    window.mermaid.initialize({
      startOnLoad: false, theme: 'base', securityLevel: 'strict',
      fontFamily: '"BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif',
      themeVariables: {
        fontFamily: '"BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif', fontSize: '20px',
        primaryColor: '#e6f6f7', primaryBorderColor: '#0e7c86', primaryTextColor: '#1f2933',
        lineColor: '#52606d', secondaryColor: '#fdf6e3', tertiaryColor: '#f5f7fa'
      },
      flowchart: { htmlLabels: true, curve: 'basis', rankSpacing: 36, nodeSpacing: 28, padding: 10 }
    });
    var stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;left:-10000px;top:0;width:1100px;visibility:hidden;';
    document.body.appendChild(stage);
    for (var i = 0; i < nodes.length; i++) {
      var out = document.createElement('div');
      out.className = 'diagram';
      // 原稿中の <br/> はブラウザが要素として解釈してしまうため、文字に戻してから Mermaid に渡す
      nodes[i].querySelectorAll('br').forEach(function (br) { br.replaceWith('<br/>'); });
      try { out.innerHTML = (await window.mermaid.render('mmd-' + i, nodes[i].textContent, stage)).svg; }
      catch (e) { out.innerHTML = '<pre style="color:#c92a2a">Mermaid エラー: ' + esc(e.message || e) + '</pre>'; }
      nodes[i].replaceWith(out);
    }
    stage.remove();
  }

  /* ---- 3. コード: 字下げを除去 → 色付け → 行に分割（行番号・行ハイライト用） ---- */
  function dedent(text) {
    var lines = text.replace(/^\s*\n/, '').replace(/\n\s*$/, '').split('\n');
    var ind = Math.min.apply(null, lines.filter(function (l) { return l.trim(); }).map(function (l) { return l.match(/^ */)[0].length; }));
    return lines.map(function (l) { return l.slice(ind); }).join('\n');
  }
  function parseLines(spec) { // "3-6,9" -> [3,4,5,6,9]
    var out = [];
    (spec || '').split(',').forEach(function (part) {
      var m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (m) for (var n = +m[1]; n <= +(m[2] || m[1]); n++) out.push(n);
    });
    return out;
  }
  function markLines(code, spec) {
    var ls = parseLines(spec);
    code.classList.toggle('has-mark', ls.length > 0);
    code.querySelectorAll('.line').forEach(function (el, i) { el.classList.toggle('mark', ls.indexOf(i + 1) >= 0); });
  }
  // 色付け後の HTML を行に分ける。改行をまたぐ <span> は行末で閉じ、次の行頭で開き直す
  function splitLines(html) {
    var lines = [], cur = '', stack = [];
    html.replace(/<span[^>]*>|<\/span>|\n|[^<\n]+|<[^>]*>/g, function (t) {
      if (t === '\n') {
        lines.push(cur + stack.map(function () { return '</span>'; }).join(''));
        cur = stack.join('');
      } else {
        if (/^<span/.test(t)) stack.push(t);
        else if (t === '</span>') stack.pop();
        cur += t;
      }
      return t;
    });
    lines.push(cur);
    return lines;
  }
  function prepareCode() {
    var hljs = window.RevealHighlight ? window.RevealHighlight().hljs : null;
    document.querySelectorAll('#deck pre > code').forEach(function (code) {
      code.textContent = dedent(code.textContent);
      if (hljs && /language-/.test(code.className)) hljs.highlightElement(code);
      code.innerHTML = splitLines(code.innerHTML).map(function (l) { return '<span class="line">' + (l || ' ') + '</span>'; }).join('');
      if (code.hasAttribute('data-line-numbers')) code.classList.add('numbered');
      var first = (code.dataset.steps || code.dataset.mark || '').split('|')[0];
      markLines(code, first);
    });
  }

  /* ---- 4. 形式バッジ・印刷用フッター ---- */
  function decorate() {
    pages.forEach(function (s, i) {
      s.classList.add('page');
      var k = s.dataset.kind;
      if (k && KIND_LABEL[k]) {
        s.classList.add('kind-' + k);
        var b = document.createElement('div');
        b.className = 'kind-badge'; b.textContent = KIND_LABEL[k];
        s.appendChild(b);
      }
      if (!s.classList.contains('cover')) {
        var f = document.createElement('div');
        f.className = 'print-foot';
        f.innerHTML = '<span>' + esc(s.dataset.session ? s.dataset.session + ' ' + s.dataset.title : '') + '</span><span>' + esc(opts.deckName || '') + '　' + (i + 1) + '</span>';
        var notes = s.querySelector('aside.notes');
        notes ? s.insertBefore(f, notes) : s.appendChild(f);
      }
    });
  }

  /* ---- 5. 画面の枠（上部バー・目次・ステータス・ページ送り） ---- */
  function buildShell() {
    document.body.insertAdjacentHTML('afterbegin',
      '<header class="topbar"><button class="menu" title="目次の表示/非表示（B）">☰</button>' +
      (opts.logo ? '<img class="logo" src="' + esc(opts.logo) + '" alt="' + esc(opts.logoAlt || '') + '">' : '') +
      '<div class="deck-title">' + esc(opts.deckName || document.title) + '</div><div class="count"></div></header>' +
      '<nav class="toc" aria-label="目次"></nav>' +
      '<main class="stage"><div class="status"><span class="session"></span>' +
      (PHASES.length ? '<span class="phases">' + PHASES.map(function (p) { return '<span data-p="' + esc(p[0]) + '">' + esc(p[1]) + '</span>'; }).join('') + '</span>' : '') +
      (MARK ? '<span class="ac">' + esc(MARK) + '</span>' : '') +
      (GATES.length ? '<span class="gates">' + GATES.map(function (g) { return '<span data-g="' + esc(g) + '">' + esc(g) + '</span>'; }).join('') + '</span>' : '') +
      '</div></main>' +
      '<footer class="pager"><button class="back">← 戻る</button><span class="hint">' + (opts.student ? '← → でめくる ／ B 目次 ／ F 全画面' : '← → でめくる ／ B 目次 ／ S 講師ビュー ／ N ノート ／ T タイマー') + '</span><button class="next">次へ →</button></footer>');
    ui.toc = document.querySelector('.toc');
    ui.stage = document.querySelector('.stage');
    ui.status = document.querySelector('.status');
    ui.count = document.querySelector('.topbar .count');
    ui.back = document.querySelector('.pager .back');
    ui.next = document.querySelector('.pager .next');
    pages.forEach(function (p) { ui.stage.appendChild(p); });
    document.getElementById('deck').remove();

    // 目次（セッション単位のグループ）
    var groups = [], g = null;
    pages.forEach(function (p, i) {
      var key = p.dataset.session || p.dataset.tocGroup || 'はじめに';
      if (!g || g.key !== key) { g = { key: key, title: p.dataset.session ? p.dataset.title : '', items: [] }; groups.push(g); }
      g.items.push(i);
    });
    ui.toc.innerHTML = groups.map(function (gr, gi) {
      return '<div class="grp" data-g="' + gi + '"><button class="grp-head"><span class="sno">' + esc(gr.key) + '</span><span>' + esc(gr.title) + '</span></button><ol>' +
        gr.items.map(function (i) {
          var k = pages[i].dataset.kind;
          return '<li><a href="#' + (pages[i].id || (i + 1)) + '" data-i="' + i + '" title="' + esc(pages[i].id || '') + '"><span class="n">' + tocNo(pages[i], i) + '</span><span>' + esc(pageTitle(pages[i])) + '</span>' +
            (k === 'exercise' || k === 'demo' || k === 'quiz' ? '<span class="k ' + k + '">' + KIND_LABEL[k] + '</span>' : '') + '</a></li>';
        }).join('') + '</ol></div>';
    }).join('');
    ui.toc.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-i]');
      if (a) { e.preventDefault(); go(+a.dataset.i); if (window.innerWidth <= 1100) document.body.classList.add('toc-closed'); return; }
      var h = e.target.closest('.grp-head');
      if (h) h.parentNode.classList.toggle('open');
    });
    document.querySelector('.topbar .menu').addEventListener('click', toggleToc);
    ui.back.addEventListener('click', prev);
    ui.next.addEventListener('click', next);
    if (window.innerWidth <= 1100) document.body.classList.add('toc-closed');
  }
  // 目次の丸の番号：ページ id の末尾（s1-2-05 → 5）＝設計書の ID と同じ番号。id が無ければ通し番号
  function tocNo(p, i) {
    if (p.classList.contains('cover')) return '表';
    var q = p.id && p.id.match(/-q(\d+)$/);
    if (q) return 'Q' + q[1];
    var m = p.id && p.id.match(/-(\d+)$/);
    return m ? String(+m[1]) : String(i + 1);
  }
  function toggleToc() { document.body.classList.toggle('toc-closed'); }

  /* ---- 6. ページ送り ---- */
  function buildSteps(p) {
    var list = [];
    p.querySelectorAll('.fragment, pre > code[data-steps]').forEach(function (el) {
      if (el.classList.contains('fragment')) {
        list.push({ on: function () { el.classList.add('shown'); }, off: function () { el.classList.remove('shown'); } });
      } else {
        var specs = el.dataset.steps.split('|');
        specs.slice(1).forEach(function (spec, j) {
          list.push({ on: function () { markLines(el, spec); }, off: function () { markLines(el, specs[j]); } });
        });
      }
    });
    return list;
  }
  function go(i, atEnd) {
    if (i < 0 || i >= pages.length) return;
    if (cur >= 0) pages[cur].classList.remove('cur');
    cur = i;
    var p = pages[cur];
    p.classList.add('cur');
    steps = buildSteps(p);
    steps.slice().reverse().forEach(function (s) { s.off(); });
    stepAt = 0;
    if (atEnd) while (stepAt < steps.length) steps[stepAt++].on();
    window.scrollTo(0, 0);
    history.replaceState(null, '', '#' + (p.id || (cur + 1)));
    update();
  }
  function next() {
    if (stepAt < steps.length) { steps[stepAt++].on(); sync(); return; }
    go(cur + 1);
  }
  function prev() {
    if (stepAt > 0) { steps[--stepAt].off(); sync(); return; }
    go(cur - 1, true);
  }
  function update() {
    var p = pages[cur];
    ui.count.textContent = (p.id ? p.id.replace(/^s/, '') + '　' : '') + (cur + 1) + ' / ' + pages.length;
    ui.back.disabled = cur === 0;
    ui.next.disabled = cur === pages.length - 1;
    // ステータス
    var plain = p.classList.contains('cover') || p.dataset.footer === 'off';
    ui.status.classList.toggle('hidden', plain);
    ui.status.querySelector('.session').textContent = p.dataset.session ? p.dataset.session + ' ' + (p.dataset.title || '') : '';
    var ph = (p.dataset.phase || '').split(' '), gt = (p.dataset.gate || '').split(' ');
    ui.status.querySelectorAll('.phases span').forEach(function (e) { e.classList.toggle('on', ph.indexOf(e.dataset.p) >= 0); });
    ui.status.querySelectorAll('.gates span').forEach(function (e) { e.classList.toggle('on', gt.indexOf(e.dataset.g) >= 0); });
    var mark = ui.status.querySelector('.ac');
    if (mark) mark.classList.toggle('on', p.dataset.ac !== undefined);
    quizShow(p);
    // 目次
    ui.toc.querySelectorAll('a[data-i]').forEach(function (a) {
      var i = +a.dataset.i;
      a.classList.toggle('cur', i === cur);
      a.classList.toggle('done', i < cur);
    });
    var ca = ui.toc.querySelector('a.cur'), cg = ca.closest('.grp');
    ui.toc.querySelectorAll('.grp.cur').forEach(function (g) { if (g !== cg) g.classList.remove('cur'); });
    if (!cg.classList.contains('cur')) cg.classList.add('cur', 'open');
    ca.scrollIntoView({ block: 'nearest' });
    sync();
  }

  /* ---- 7. 演習タイマー（クリック または T キーで開始/一時停止） ---- */
  var timers = new Map();
  function fmt(sec) { return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function toggleTimer(el) {
    var t = timers.get(el) || { left: Number(el.dataset.min || 0) * 60, id: null };
    if (t.id) { clearInterval(t.id); t.id = null; }
    else {
      t.id = setInterval(function () {
        t.left -= 1;
        el.textContent = t.left >= 0 ? fmt(t.left) : '超過 ' + fmt(-t.left);
        el.classList.toggle('over', t.left < 0);
      }, 1000);
    }
    timers.set(el, t);
  }
  function initTimers() {
    document.querySelectorAll('.timer').forEach(function (el) {
      el.textContent = fmt(Number(el.dataset.min || 0) * 60);
      el.title = 'クリック（または T キー）で開始／一時停止';
      el.addEventListener('click', function () { toggleTimer(el); });
    });
  }

  /* ---- 8. 講師ビュー（別ウィンドウ。受講者に共有するのはメイン画面だけ） ---- */
  function openPresenter() {
    if (presenterWin && !presenterWin.closed) { presenterWin.focus(); return; }
    presenterWin = window.open(location.pathname + '?presenter' + (HAS('handout') ? '&handout' : ''), 'presenter', 'width=1100,height=760');
  }
  function sync() {
    if (!presenterWin || presenterWin.closed) return;
    presenterWin.postMessage({ deck: 'state', cur: cur, step: stepAt, steps: steps.length }, '*');
  }
  function runPresenter() {
    document.body.className = 'presenter';
    var started = Date.now();
    document.body.innerHTML = '<div class="presenter-view"><div class="pv-head"><span class="pv-count"></span><span class="pv-now"></span><span class="clock">00:00</span></div>' +
      '<div class="pv-notes"></div><div class="pv-side"><div class="row"><button data-d="prev">← 戻る</button><button data-d="next">次へ →</button></div>' +
      '<div class="box"><b>段階表示</b><div class="pv-step"></div></div><div class="box"><b>次のページ</b><div class="pv-next"></div></div>' +
      '<div class="box"><b>現在時刻</b><div class="pv-time"></div></div><div class="small">このウィンドウは画面共有しない。経過時間は開いた時点から。</div></div></div>';
    var $ = function (s) { return document.querySelector(s); };
    setInterval(function () {
      $('.clock').textContent = fmt(Math.floor((Date.now() - started) / 1000));
      $('.pv-time').textContent = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    }, 1000);
    document.querySelectorAll('.pv-side button').forEach(function (b) {
      b.addEventListener('click', function () { if (window.opener) window.opener.postMessage({ deck: 'nav', d: b.dataset.d }, '*'); });
    });
    document.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 'next', PageDown: 'next', ' ': 'next', ArrowLeft: 'prev', PageUp: 'prev' }[e.key];
      if (d && window.opener) { e.preventDefault(); window.opener.postMessage({ deck: 'nav', d: d }, '*'); }
    });
    window.addEventListener('message', function (e) {
      if (!e.data || e.data.deck !== 'state') return;
      var p = pages[e.data.cur], n = pages[e.data.cur + 1], notes = p.querySelector('aside.notes');
      $('.pv-count').textContent = (e.data.cur + 1) + ' / ' + pages.length + '　' + (p.dataset.session ? p.dataset.session + ' ' + p.dataset.title : '');
      $('.pv-now').textContent = pageTitle(p);
      $('.pv-notes').textContent = notes ? notes.textContent.trim().replace(/\n\s+/g, '\n') : '（ノートなし）';
      $('.pv-step').textContent = e.data.steps ? e.data.step + ' / ' + e.data.steps : 'なし';
      $('.pv-next').textContent = n ? (n.dataset.kind === 'exercise' ? '【演習】' : '') + pageTitle(n) : '（最後のページ）';
    });
    if (window.opener) window.opener.postMessage({ deck: 'hello' }, '*');
  }


  /* ---- 9b. クイズ（回答はサーバーへ送り、正解・解説・分布はサーバーから受け取る） ----
     原稿：<section class="quiz" data-kind="quiz" data-quiz="q1-8-1"><h2>…</h2><p class="q">問題文</p>
           <ol class="choices"><li>選択肢</li>…</ol></section>
     設定：assets/js/quiz-config.js の window.QUIZ_CONFIG = { api: '/api', cohort: '…' }（URL の ?cohort= で上書き可）
     正解は HTML に書かない（サーバーの quiz/api/quizzes.json だけが持つ）。 */
  var QC = window.QUIZ_CONFIG || {};
  var quizApi = QC.api || '/api';
  var quizCohort = (location.search.match(/[?&]cohort=([A-Za-z0-9_-]+)/) || [])[1] || QC.cohort || 'default';
  var quizPoll = null;
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存できなくても動く */ } }
  function nickKey() { return 'quiz-nickname:' + quizCohort; }
  function quizFetch(path, opt) {
    return fetch(quizApi + path, opt).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; });
    });
  }
  function initQuizzes() {
    pages.forEach(function (p) {
      if (!p.classList.contains('quiz')) return;
      var ol = p.querySelector('ol.choices');
      if (!ol) return;
      ol.querySelectorAll('li').forEach(function (li, i) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'choice'; b.dataset.i = i;
        b.innerHTML = '<span class="no">' + 'ABCD'.charAt(i) + '</span><span class="txt">' + li.innerHTML + '</span><span class="bar"><i></i><em></em></span>';
        li.innerHTML = ''; li.appendChild(b);
        b.addEventListener('click', function () { quizAnswer(p, i); });
      });
      var who = document.createElement('div');
      who.className = 'quiz-who';
      ol.parentNode.insertBefore(who, ol);
      var res = document.createElement('div');
      res.className = 'quiz-result';
      ol.parentNode.insertBefore(res, ol.nextSibling);
      renderWho(p);
    });
  }
  function quizPages() { return pages.filter(function (q) { return q.classList.contains('quiz'); }); }
  function renderWho(p) {
    var who = p.querySelector('.quiz-who'), nick = lsGet(nickKey());
    if (nick) {
      who.innerHTML = '回答者：<b></b> <button type="button" class="link">変更</button>';
      who.querySelector('b').textContent = nick;
      who.querySelector('button').onclick = function () {
        lsSet(nickKey(), '');
        quizPages().forEach(function (q) { renderWho(q); resetQuiz(q); });
      };
    } else {
      who.innerHTML = 'ニックネーム（20文字まで）：<input type="text" maxlength="20" placeholder="例：佐藤 / 3番"> <button type="button">決定</button>';
      var inp = who.querySelector('input');
      var ok = function () {
        var v = inp.value.trim();
        if (!v) { inp.focus(); return; }
        lsSet(nickKey(), v);
        quizPages().forEach(function (q) { renderWho(q); });
        quizShow(p);
      };
      who.querySelector('button').onclick = ok;
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
    }
  }
  function resetQuiz(p) {
    p.classList.remove('answered');
    p.querySelectorAll('button.choice').forEach(function (b) {
      b.disabled = false; b.className = 'choice';
      b.querySelector('i').style.width = '0'; b.querySelector('em').textContent = '';
    });
    quizMsg(p, '', '');
  }
  function quizMsg(p, text, cls) {
    var r = p.querySelector('.quiz-result');
    r.className = 'quiz-result ' + (cls || '');
    r.textContent = text;
  }
  function renderResult(p, d) {
    p.classList.add('answered');
    p.querySelectorAll('button.choice').forEach(function (b, i) {
      b.disabled = true;
      b.classList.toggle('mine', i === d.yourChoice);
      b.classList.toggle('right', i === d.answer);
      var pct = d.total ? Math.round(d.counts[i] * 100 / d.total) : 0;
      b.querySelector('i').style.width = pct + '%';
      b.querySelector('em').textContent = pct + '%（' + d.counts[i] + '人）' + (i === d.yourChoice ? '・あなた' : '');
    });
    var r = p.querySelector('.quiz-result');
    r.className = 'quiz-result ' + (d.correct ? 'ok' : 'ng');
    r.innerHTML = '<b></b><span class="n"></span><p></p>';
    r.querySelector('b').textContent = d.correct ? '正解' : '不正解（正解は ' + 'ABCD'.charAt(d.answer) + '）';
    r.querySelector('.n').textContent = d.total + '人が回答';
    r.querySelector('p').textContent = d.explanation;
  }
  function quizAnswer(p, i) {
    var nick = lsGet(nickKey());
    if (!nick) {
      var inp = p.querySelector('.quiz-who input');
      if (inp) inp.focus();
      quizMsg(p, '先にニックネームを入力してください', 'ng');
      return;
    }
    if (p.classList.contains('answered')) return;
    p.querySelectorAll('button.choice').forEach(function (b) { b.disabled = true; });
    quizFetch('/answer', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cohort: quizCohort, quizId: p.dataset.quiz, nickname: nick, choice: i })
    }).then(function (d) { renderResult(p, d); })
      .catch(function (e) {
        p.querySelectorAll('button.choice').forEach(function (b) { b.disabled = false; });
        quizMsg(p, '回答を送れませんでした（' + e.message + '）。回答は研修中のみ受け付けます。', 'ng');
      });
  }
  function quizRefresh(p) {
    var nick = lsGet(nickKey());
    if (!nick) return;
    quizFetch('/stats?cohort=' + encodeURIComponent(quizCohort) + '&quizId=' + encodeURIComponent(p.dataset.quiz) +
      '&nickname=' + encodeURIComponent(nick))
      .then(function (d) {
        if (d.answered) renderResult(p, d);
        else if (!p.classList.contains('answered')) quizMsg(p, d.total ? d.total + '人が回答済み' : '', '');
      })
      .catch(function () {
        if (!p.classList.contains('answered')) quizMsg(p, '回答サーバーに接続できません（回答は研修中のみ受け付けます）', 'off');
      });
  }
  function quizShow(p) {
    clearInterval(quizPoll); quizPoll = null;
    if (!p || !p.classList.contains('quiz')) return;
    quizRefresh(p);
    quizPoll = setInterval(function () { quizRefresh(p); }, 5000); // 分布を5秒ごとに更新
  }

  /* ---- 9. キー操作 ---- */
  function onKey(e) {
    if ((e.target.closest && e.target.closest('input, textarea, select')) || e.ctrlKey || e.altKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowRight': case 'PageDown': case ' ': e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp': e.preventDefault(); prev(); break;
      case 'Home': e.preventDefault(); go(0); break;
      case 'End': e.preventDefault(); go(pages.length - 1); break;
      case 'b': case 'B': toggleToc(); break;
      case 'n': case 'N': if (!opts.student) document.body.classList.toggle('show-notes'); break;
      case 's': case 'S': if (!opts.student) openPresenter(); break;
      case 't': case 'T': var el = pages[cur].querySelector('.timer'); if (el) toggleTimer(el); break;
      case 'f': case 'F': document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); break;
    }
  }

  /* ---- 起動 ---- */
  window.startDeck = async function (o) {
    opts = o || {};
    var st = opts.status || {};
    PHASES = st.phases || []; GATES = st.gates || []; MARK = st.mark || '';
    if (HAS('handout')) document.querySelectorAll('#deck > section[data-handout="hide"]').forEach(function (s) { s.remove(); });
    pages = Array.prototype.slice.call(document.querySelectorAll('#deck > section'));
    propagate();
    if (HAS('presenter')) { runPresenter(); return; }
    if (HAS('notes')) document.body.classList.add('print-notes');
    await renderMermaid();
    prepareCode();
    decorate();
    buildShell();
    initTimers();
    initQuizzes();
    window.addEventListener('message', function (e) {
      if (!e.data) return;
      if (e.data.deck === 'nav') (e.data.d === 'next' ? next : prev)();
      if (e.data.deck === 'hello') sync();
    });
    document.addEventListener('keydown', onKey);
    // URL の # はページ id（例 #s1-8-06）または通し番号（例 #45）
    function fromHash() {
      var h = decodeURIComponent(location.hash.slice(1));
      if (!h) return -1;
      if (/^\d+$/.test(h)) { var n = +h - 1; return n >= 0 && n < pages.length ? n : -1; }
      for (var i = 0; i < pages.length; i++) if (pages[i].id === h) return i;
      return -1;
    }
    window.addEventListener('hashchange', function () { var i = fromHash(); if (i >= 0 && i !== cur) go(i); });
    var start = fromHash();
    go(start >= 0 ? start : 0);
  };
})();
