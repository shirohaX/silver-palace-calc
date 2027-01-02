/* 一般公開版だけで使う（tools/publish.py が書き出す）。ページごとにURLを分けるため、表示中のページにない部分を必要になってから用意する。
   SPP.page＝表示中のページ、SPP.base＝サイトの先頭までの相対パス、SPP.lib＝あとから読むスクリプト */
(function () {
  'use strict';
  const P = window.SPP, KEY = 'sp-go', $ = id => document.getElementById(id);
  let state = 0, queue = []; /* 0＝まだ、1＝読み込み中、2＝使える */
  function boot(f) {
    if (f) queue.push(f);
    if (state === 2) { queue.splice(0).forEach(x => x()); return; }
    if (state) return; state = 1;
    const t = $('rest'); t.replaceWith(t.content);
    P.lib.forEach((src, i) => {
      const s = document.createElement('script'); s.src = src; s.async = false; /* 書いた順に動かす */
      if (i === P.lib.length - 1) s.onload = () => { state = 2; boot(); };
      document.body.append(s);
    });
  }
  /* chat.js の go() から：別のページにある場所なら移動して true を返す。移った先で場所を開き、質問の小窓も開き直す */
  P.go = (k, page, chat) => {
    if (page === P.page) return false;
    const top = page === 'gear'; /* 先頭のページには、最適装備（#gear）と計算機（#calc）が入っている */
    if (top || chat) try { sessionStorage.setItem(KEY, JSON.stringify({ k, chat })); } catch (e) { /* 保存不可なら、ページだけ開く */ }
    location.href = (P.base || './') + (top ? /^(gear|mates)$/.test(k) ? '' : '#calc' : page + '/' + (k === page ? '' : '#' + k)); return true;
  };
  function resume() {
    let g; try { g = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch (e) { /* なし */ }
    if (g && g.k) boot(() => { if (g.chat) window.SPQ.open(); window.SPQ.go(g.k); });
  }
  /* 「質問」と、「使い方」と「検索」のボタンと、装備の性能を出すボタン。読み終わる前に押されたら、読み終えてから押し直す */
  document.addEventListener('click', e => {
    const b = state < 2 && e.target.closest && e.target.closest(window.SPITEM ? '#ask,#help button' : '#ask,#help button,#data button,[data-it]'); if (!b) return; /* 小窓と検索（item.js）は、読めていれば、そのまま動く */
    e.preventDefault(); e.stopPropagation(); boot(() => b.click());
  }, true);
  ['pointerdown', 'keydown'].forEach(t => addEventListener(t, () => boot(), { once: true, passive: true }));
  addEventListener('pageshow', e => { if (e.persisted) { if (P.page === 'rules') location.reload(); else resume(); } }); /* 「戻る」で古い計算例を見せない */
  resume();
  /* キャラ別ページの「○○で計算する」から（#c1001）。一覧で選んだときと同じ動きにする。再読み込みで選び直さないよう、URLの印は消す */
  const c = P.page === 'gear' && /^#c(\d+)$/.exec(location.hash);
  if (c) { const n = document.querySelector(`#chars [data-char="${c[1]}"]`); if (n) n.click(); history.replaceState(null, '', location.pathname + '#calc'); window.SPA.route(); }
  if (P.page === 'data') boot(); /* 検索は、開いたらすぐ使えるようにする */
  if (P.page === 'rules') { let s; try { s = localStorage.getItem('sp-calc-v1'); } catch (e) { /* なし */ } if (s) boot(); } /* 計算例を、保存した設定の値にする */
})();
