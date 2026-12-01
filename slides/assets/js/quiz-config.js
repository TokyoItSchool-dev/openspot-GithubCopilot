/* クイズの接続先。研修ごとに cohort を変える（同じ cohort の回答が集計される）。
   URL に ?cohort=xxx を付けると、ここより優先される。 */
window.QUIZ_CONFIG = {
  api: '/api',          // スライドと同じサイトの /api（ローカル試作でも AWS でも同じ）
  cohort: 'sample'      // 研修の識別（英数字・ハイフン・下線、40文字まで）
};
