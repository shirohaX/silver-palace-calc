/* 装備の性能を出す小窓（#item）と、「検索」のページ（#data。言葉を入れる前は、全部を種類ごとに並べる）。
   小窓は、画面のどこでも data-it="種類:ID:共感" の付いた所を押すと開く（最適装備・計算機・検索で共通。ボタンは app.js の SPA.it が作る）。
   説明文は desc.js（ゲーム内の文。計算には使わない）。「計算機での扱い」は、engine.js が実際に計算に入れる効果から出す */
(function () {
  'use strict';
  const E = SPE, A = SPA, D = SPD, $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const KIND = { mot: 'モーティヴ', suit: '装備セット', rev: '啓示', cat: '触媒', ench: '追記' }, CLS = ['英雄', '無法者', '救世者', '守護者', '証人', '亡者'];
  const CATS = new Map([...E.CAT.map(c => [c[0], [c[0], c[1], null, '']]), ...D.cat.map(c => [c[0], c])]); /* 計算機にない触媒（ほかの触媒の効き方を変える物）も含む */
  const unit = (k, v) => E.statText(k, v).replace(/^.* /, ''), span = (k, a, b) => E.statText(k, a) + (a === b ? '' : `→${unit(k, b).slice(1)}`); /* 攻撃力 +12%→24% */

  /* ---- 1つの物の中身 ---- */
  const nameOf = (k, id) => k === 'mot' ? `★${E.MM.get(id).r} ${E.MM.get(id).n}` : k === 'suit' ? E.SM.get(id).n : k === 'rev' ? E.RM.get(id).n : k === 'cat' ? CATS.get(id)[1] : E.statName(id) + (/Pct$/.test(id) ? '（%）' : /^flat/.test(id) ? '（実数）' : '');
  const has = (k, id) => k === 'ench' ? !!SP.ench[id] : !!({ mot: E.MM, suit: E.SM, rev: E.RM, cat: CATS }[k] || new Map()).get(id);
  const tag = (k, id) => [KIND[k], k === 'mot' ? E.MM.get(id).cl : k === 'cat' && CATS.get(id)[2] !== null ? `種別：${E.EL[CATS.get(id)[2]] || '汎用'}` : ''].filter(Boolean).join('・');
  /* 説明文の元の形 [文, {0}に入る値, …]。文がなければ空 */
  const raw = (k, id) => (k === 'mot' ? D.mot[id] : k === 'cat' ? [CATS.get(id)[3]] : k === 'ench' ? [''] : [(D[k] || {})[id]]) || [''];
  /* 説明文のHTML。共感で変わる数字は、ref があればその段階の値、なければ「共感1→5」の形にする。f＝文字の飾り方（検索語の強調） */
  function text(k, id, ref, f = esc) {
    const [t, ...v] = raw(k, id); return (t || '').split(/(\{\d\}|\n)/).map(x => x === '\n' ? '<br>' : /^\{\d\}$/.test(x) ? (l => `<em>${ref ? l[Math.min(ref, l.length) - 1] : `${l[0]}→${l[l.length - 1]}`}</em>`)(v[x[1]]) : f(x)).join('');
  }
  /* ステータス [見出し, 値]。モーティヴはLv.80（最大突破）、装備はLv.70・★5、啓示は★5。→の左右は研究段階0と5 */
  function stats(k, id) {
    if (k === 'mot') { const m = E.MM.get(id), g = Object.values(SP.mg[80]).pop(); return [['攻撃力', A.fmt(Math.floor(m.b[1] * g[1]))], ['HP', A.fmt(Math.floor(m.b[0] * g[0]))]]; }
    if (k === 'suit') return A.slots.map((n, i) => { const [a, b] = [0, 5].map(ref => E.gearStat({ suit: id, lv: 70, ra: 5, ref }, i)); return [n, a.map(([s, v], j) => span(s, v, b[j][1])).join('・')]; });
    if (k === 'rev') { const r = E.RM.get(id); return [['メイン', E.statText(r.mk, r.mv[5])], ['サブ', span(r.sk, r.sv[5][0], r.sv[5][5])]]; }
    return k === 'ench' ? SP.ench[id].map((v, i) => [`${i + 1}段階`, unit(id, v)]) : [];
  }
  /* 一覧と「質問」の答えに出す、短いステータスと注 */
  const brief = (k, id) => { const s = stats(k, id); return k === 'ench' ? [['1段階', s[0][1]], [`${s.length}段階`, s[s.length - 1][1]]] : k === 'suit' ? s.map(([a, b]) => [a, b.split('・').pop()]).slice(1) : s; };
  const caveat = (k, id) => k === 'cat' && !E.KM.has(id) ? '計算機には入っていません' : k !== 'ench' && !effects(k, id) ? '効果は未登録のため、計算には入りません' : '';
  const strip = h => h.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '');
  const told = (k, id) => [brief(k, id).map(x => x.join(' ')).join(' / ') || tag(k, id), strip(text(k, id, 0, x => x)).replace(/\n/g, ' '), caveat(k, id)].filter(Boolean);
  const NOTE = { mot: 'Lv.80（最大突破）の値', suit: '★5・Lv.70の値。→は研究段階0から5', rev: '★5の値。→は研究段階0から5', ench: '啓示1つに最大4つ。同じ追記は1つまで' }, FREE = '種別の属性と違うキャラにも付けられます。';
  const none = { char: '1001', con: 0, passive: 0, gear: [{}, {}, {}, {}], rev: { add: [] }, cats: [], allies: [], fx: {}, mot: {} };
  /* 計算機が計算に入れる効果。登録がなければ null */
  function effects(k, id, ref = 1) {
    if (k === 'mot') { const m = E.MM.get(id), i = Math.min(ref, m.sub[1].length) - 1; return [{ v: { [m.sub[0]]: m.sub[1][i] }, c: '常時', m: 1, s: 'self' }, ...E.ownFx({ ...none, mot: { id, ref } }).filter(f => f.id.startsWith('my_m'))]; }
    if (k === 'cat') return E.KM.has(id) ? E.KM.get(id)[2] : null;
    const t = k === 'suit' ? E.SUIT : k === 'rev' ? E.REV : {}; return t[id] ? t[id]() : null;
  }
  const uses = l => l.map(f => `<li><b>${esc(A.vText(f))}</b><small>${esc([f.c, f.m > 1 && !f.count && `最大${f.m}`, f.d && `${f.d}秒`, A.target[f.s], f.el && `${E.EL[f.el]}属性の装着者だけ`].filter(Boolean).join('｜'))}</small></li>`).join('');

  /* ---- 小窓 ---- */
  const box = document.createElement('dialog'); box.id = 'item'; box.setAttribute('aria-labelledby', 'itt');
  box.innerHTML = '<div id="ith"><h2 id="itt"></h2><button class="btn" type="button" data-ix="1">閉じる</button></div><div id="itb"></div>'; document.body.append(box);
  let cur = null; /* 開いている物 [種類, ID, 共感] */
  function draw() {
    const [k, id, ref] = cur, m = k === 'mot' && E.MM.get(id), t = text(k, id, ref || 1), l = effects(k, id, ref || 1), s = stats(k, id);
    $('itt').textContent = nameOf(k, id);
    A.put($('itb'), `<p class="kd">${esc(tag(k, id))}${m ? '専用' : ''}${k === 'cat' && E.EL[CATS.get(id)[2]] ? `<br>${FREE}` : ''}</p>
      ${m && m.p.length > 1 ? `<div class="seg" role="group" aria-label="共感の段階">${m.p.map((_, i) => `<button type="button" data-ir="${i + 1}" aria-pressed="${i + 1 === ref}">共感${i + 1}</button>`).join('')}</div>` : ''}
      ${k === 'ench' ? '' : `<div><h3>${k === 'suit' ? '4部位の効果' : '効果'}</h3><p class="tx">${t || '説明文は未登録です。'}</p></div>`}
      ${s.length ? `<div><h3>${k === 'ench' ? '段階ごとの値' : 'ステータス'}</h3><dl>${s.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b.split('・').map(x => `<span>${esc(x)}</span>`).join('')}</dd></div>`).join('')}</dl><p class="note">${NOTE[k]}</p></div>` : ''}
      ${k === 'ench' ? '' : `<div><h3>計算機での扱い</h3>${l ? `<ul class="fxs">${uses(l)}</ul><p class="note">計算機が計算に入れる効果です。名前は、計算機の表示に合わせています。</p>` : `<p class="note">${k === 'cat' ? 'ほかの触媒の効き方を変える物なので、計算機には入れていません。' : '効果は未登録です。計算機では、ステータスだけを計算に入れます。'}</p>`}</div>`}`);
  }
  function open(s) {
    const [k, id, ref] = String(s).split(':'); if (!has(k, id)) return;
    cur = [k, id, k === 'mot' ? Math.min(+ref || 1, E.MM.get(id).p.length) : 0]; draw(); if (!box.open) box.showModal(); $('itb').scrollTop = 0;
  }
  box.addEventListener('click', e => {
    if (e.target === box || e.target.closest('[data-ix]')) return box.close(); /* 枠の外を押したときも閉じる */
    const b = e.target.closest('[data-ir]'); if (b) { cur[2] = +b.dataset.ir; draw(); }
  });
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-it]'); if (!t || !e.target.closest('button') && String(getSelection())) return; /* 説明文を選んでコピーするときは開かない */
    open(t.dataset.it);
  });

  /* ---- 検索 ---- 言葉は空白で区切り、全部を含む物だけを出す。カタカナとひらがな、全角と半角は区別しない */
  const fold = s => s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const ALL = [...SP.mot.slice().sort((a, b) => b.r - a.r).map(m => ['mot', m.id]), ...SP.suits.map(s => ['suit', s.id]), ...SP.rev.map(r => ['rev', String(r.a)]), ...D.cat.map(c => ['cat', c[0]]), ...Object.keys(SP.ench).map(k => ['ench', k])];
  const WORDS = ['会心', '共振会心', 'チーム全員', '必殺技エネルギー', 'シールド', '回復', '制圧ダメージ', ...Object.values(E.EL)];
  /* 探す文。seen＝画面に出る文（モーティヴは共感1〜5の全部）、also＝計算機での呼び名（画面の文にない物だけ） */
  let index = null;
  const build = () => ALL.map(([k, id]) => {
    const id0 = x => x, n = k === 'mot' ? E.MM.get(id).p.length : 1;
    const seen = [nameOf(k, id), tag(k, id), ...stats(k, id).flat(), ...Array.from({ length: n }, (_, i) => strip(text(k, id, i + 1, id0)))].join('\n');
    const also = [...new Set((effects(k, id) || []).flatMap(f => Object.keys(f.v)).map(E.statName))].filter(x => !seen.includes(x));
    return { k, id, name: fold(nameOf(k, id)), seen: fold(seen), also, more: fold(also.join('\n')) };
  });
  /* 1語の言い換え。「クリ率」「モチーフ」などは、「質問」（chat.js）と同じ表でサイトの用語にそろえる */
  const ways = w => [...new Set([w, window.SPQ ? window.SPQ.plain(w) : w].map(fold))].filter(Boolean);
  let q = '', kind = '';
  const words = () => q.split(/[\s、,]+/).filter(Boolean);
  function find(kd = kind) {
    index ||= build(); const W = words().map(ways), hit = (s, w) => w.some(x => s.includes(x));
    return index.filter(x => (!kd || x.k === kd) && W.every(w => hit(x.seen, w) || hit(x.more, w))).map((x, i) => [x, W.length && W.every(w => hit(x.name, w)) ? 0 : W.every(w => hit(x.seen, w)) ? 1 : 2, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]); /* 名前に含む物を先に、呼び名だけで当たった物を後に */
  }
  function mark(W) { /* 当たった言葉に印を付ける */
    const l = W.flat(); return s => {
      const t = fold(s); if (!l.length || t.length !== s.length) return esc(s);
      const on = new Array(s.length).fill(false); for (const w of l) for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) on.fill(true, i, i + w.length);
      let o = ''; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && on[j] === on[i]) j++; o += on[i] ? `<mark>${esc(s.slice(i, j))}</mark>` : esc(s.slice(i, j)); i = j; } return o;
    };
  }
  function card(x, f, W, h) { /* h＝種類ごとの一覧での見出しの段。見出しに書いてある種類と職業は、くり返さない */
    const { k, id } = x, at = `${k}:${id}${k === 'mot' ? ':1' : ''}`, no = caveat(k, id), also = x.also.filter(n => W.some(w => !w.some(y => x.seen.includes(y)) && w.some(y => fold(n).includes(y)))), g = h ? k === 'cat' ? tag(k, id).replace(/^触媒・?/, '') : '' : tag(k, id); h ||= 'h3';
    return `<div class="rs" data-it="${at}"><${h}><button type="button" class="it" data-it="${at}" aria-haspopup="dialog">${f(nameOf(k, id))}</button></${h}>${g ? `<p class="kd">${f(g)}</p>` : ''}${k === 'ench' ? '' : `<p class="tx">${text(k, id, 0, f) || '説明文は未登録です'}</p>`}<p class="st">${brief(k, id).map(([a, b]) => `<span>${f(`${a} ${b}`)}</span>`).join('')}</p>${also.length ? `<p class="st">計算機での呼び名：${also.map(f).join('、')}</p>` : ''}${no ? `<p class="st">${no}</p>` : ''}</div>`;
  }
  /* 言葉を入れる前の一覧。種類ごとに、見出し（id は data-種類。「質問」の答えなどから開く）・説明・中身を並べる */
  const ABOUT = {
    mot: '攻撃力とHPはLv.80（最大突破）の値。「14→28」のような数字は、左が共感1、右が共感5の値です。',
    suit: 'メインとサブは部位ごとに固定です。頭のサブは攻撃力の実数、残り3部位のサブはセットで決まります。ここに出すのは、その3部位のサブの値（★5・Lv.70、研究段階0→5）です。',
    rev: '★5の値。サブは、研究段階0→5で4倍に伸びます。',
    cat: `計算機で選べるのは${E.CAT.length}種です。残りは、ほかの触媒の効き方を変える物なので、計算には入れていません。${FREE}`,
    ench: '啓示1つにつき最大4つ、同じ種類は1つまで。会心率は1枠で最大+40.8%と、装備のアクセサリー（+12〜24%）より大きい値です。'
  };
  const cards = (l, f, W, h) => `<div class="rsl">${l.map(x => card(x, f, W, h)).join('')}</div>`;
  const table = l => `<table><thead><tr><th>追記</th><th class="num">最低</th><th class="num">最高</th></tr></thead><tbody>${l.map(({ k, id }) => `<tr><td>${A.it(`${k}:${id}`, nameOf(k, id))}</td>${brief(k, id).map(x => `<td class="num">${x[1]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const group = (k, l) => `<section id="data-${k}"><h2>${KIND[k]}<small>${l.length}件</small></h2><p class="note">${ABOUT[k]}</p>${k === 'ench' ? table(l) : k === 'mot' ? CLS.map(c => `<h3>${c}</h3>${cards(l.filter(x => E.MM.get(x.id).cl === c), esc, [], 'h4')}`).join('') : cards(l, esc, [], 'h3')}</section>`;
  function show() {
    const W = words().map(ways), l = find(), n = Object.fromEntries(Object.keys(KIND).map(k => [k, find(k).length])), sum = Object.values(n).reduce((a, b) => a + b, 0), has1 = w => words().some(x => fold(x) === fold(w));
    A.put($('s-k'), [['', 'すべて', sum], ...Object.entries(KIND).map(([k, t]) => [k, t, n[k]])].map(([k, t, c]) => `<button type="button" data-sk="${k}" aria-pressed="${k === kind}">${t}<small>${c}</small></button>`).join(''));
    A.put($('s-w'), [...(kind === 'mot' ? CLS : []), ...WORDS].map(w => `<button type="button" data-sw="${w}" aria-pressed="${has1(w)}">${w}</button>`).join(''));
    $('s-x').hidden = !q;
    A.put($('s-out'), !W.length ? Object.keys(KIND).filter(k => !kind || k === kind).map(k => group(k, l.filter(x => x.k === k))).join('') : `<h2 role="status">「${esc(q.trim())}」の検索結果<small>${l.length}件</small></h2>
      ${l.length ? `<p class="note">押すと、性能と計算機での扱いが出ます。${l.some(x => x.k === 'mot') ? '「14→28」のような数字は、共感1と共感5の値です。' : ''}</p>${cards(l, mark(W), W)}`
        : `<p class="msg">合う物がありません。${kind && sum ? `ほかの種類には${sum}件あります。` : W.length > 1 ? '空白で区切った言葉を、全部含む物だけを探します。言葉を減らすと見つかることがあります。' : '短い言葉（「会心」「シールド」など）で試してください。'}</p>${kind && sum ? '<div><button type="button" class="btn" data-sk="">すべての種類から探す</button></div>' : ''}`}`);
  }
  /* 種類の見出し（#data-suit など）を開く。絞り込みで隠れていたら、全部の一覧に戻す */
  function seek(id) { if ($('s-f') && /^data-/.test(id) && !$(id)) { $('s-q').value = q = kind = ''; show(); } }
  window.SPITEM = { open, text, stats, effects, nameOf, tag, told, seek, find: (s, k = '') => { const was = q; q = s; const l = find(k); q = was; return l.map(x => [x.k, x.id]); }, ALL, CATS, KIND, get cur() { return cur; } }; /* chat.js とテスト用 */
  if (!$('s-f')) return; /* 公開版で、検索のページ以外から小窓だけを使うとき（tools/publish.py） */
  const inp = $('s-q'), again = () => { q = inp.value; show(); };
  /* かな漢字の変換中は、合う物があるときだけ描き直す（変換の途中で「合う物がありません」と出さない） */
  inp.addEventListener('input', e => { if (e.isComposing) { const was = q; q = inp.value; if (!find().length) { q = was; return; } } again(); });
  inp.addEventListener('compositionend', again);
  $('s-f').addEventListener('submit', e => { e.preventDefault(); inp.blur(); again(); }); /* キーボードの「検索」で、キーボードを閉じる */
  $('data').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.sk !== undefined) { kind = d.sk; show(); }
    else if (d.sw) { const w = inp.value.split(/[\s、,]+/).filter(Boolean), i = w.findIndex(x => fold(x) === fold(d.sw)); if (i >= 0) w.splice(i, 1); else w.push(d.sw); inp.value = w.join(' '); again(); }
    else if (b.id === 's-x') { inp.value = ''; again(); inp.focus(); }
  });
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (/^data-/.test(id) && !$(id)) { seek(id); $(id) && $(id).scrollIntoView(); } });
  again(); /* 読み込みの前に入れた言葉があれば、それで探す */
})();
