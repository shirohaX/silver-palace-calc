/* 「最適装備」のページ（#gear。最初に開くページ）。計算は best.js、設定の読み書きは app.js の SPA（setup・equip・take・combine・edit・openPick）。
   キャラを選ぶと、すぐに計算する。味方・コンボ・レベル・敵は計算機と共通で、コンボが空なら「ローテーション例」の1つ目を使う（計算機のコンボは、本人が触るまで書き換えない）。
   持っている物を選ぶと固定（pin）し、残りを選び直す。選択肢と固定は sp-gear-v1 に保存する（計算機の sp-calc-v1 とは別）。結果は保存しない */
(function () {
  'use strict';
  const E = SPE, A = SPA, B = SPBEST, $ = id => document.getElementById(id), KEY = 'sp-gear-v1', esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), { fmt, put, vText } = A;
  const OPT = {
    mot: ['モーティヴの共感', [['mix', '★5は1・他は5'], ['max', 'すべて5'], ['keep', '計算機の物を使う']]],
    cat: ['触媒', [['find', '触媒も探す'], ['keep', '計算機の物を使う']]],
    ult: ['必殺チャージ効率', [['0', '指定しない'], ...[1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2].map(v => [String(v), `${Math.round(v * 100)}%以上`])]],
    foe: ['パリィと回避', [['0', '入れた分だけ'], ['1', '必ず成功する']]],
  }, SLOT = { mot: 'モーティヴ', suit: '装備セット', rev: '啓示' }, ROM = ['なし', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];
  const VALID = { mot: (v, c) => E.MM.has(v) && E.MM.get(v).cl === c.cl, suit: v => v === '' || E.SM.has(v), rev: v => E.RM.has(String(v)) };
  let o = { mot: 'mix', cat: 'find', ult: '0', foe: '0', fx: {}, pin: {} }; /* fx＝利用者が決めた、効果を数えるか（1 いつも、0 数えない）、pin＝キャラごとの固定 { mot suit rev } */
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k in OPT) if (OPT[k][1].some(x => x[0] === String(s[k]))) o[k] = String(s[k]); for (const k in s.fx || {}) if (s.fx[k] === 0 || s.fx[k] === 1) o.fx[k] = s.fx[k];
    for (const id in s.pin || {}) if (E.CM.has(id) && s.pin[id]) o.pin[id] = { ...s.pin[id] };
  } catch (e) { /* 保存なし */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 保存不可 */ } };
  const args = () => ({ mot: o.mot, cat: o.cat, ult: +o.ult, foe: o.foe === '1', fx: o.fx }), on = () => $('gear').classList.contains('on'), key = x => JSON.stringify(x);

  /* ---- いまの条件 ---- */
  let own = '', mine = {}; /* own＝「自分で決める」を開いているキャラ、mine＝例に替える前に入れていた回数（キャラごと） */
  const some = k => Object.entries(k).some(([i, n]) => i !== '@res' && n > 0), size = k => Object.entries(k).reduce((a, [i, n]) => a + (i === '@res' ? 0 : n || 0), 0), flat = k => key(Object.entries(k).filter(x => x[1] || x[0] === '@res').sort());
  function now() { /* combo＝計算に使うコンボ、ex＝使っている例の番号（−1は自分で決めた回数） */
    const s = A.setup(), id = s.b.char, l = (SPX.rot[id] || { l: [] }).l, bare = !some(s.combo) && own !== id && l.length > 0;
    return { ...s, id, l, raw: s.combo, combo: bare ? l[0].k : s.combo, ex: own === id ? -1 : bare ? 0 : l.findIndex(x => flat(x.k) === flat(s.combo)) };
  }
  const pins = id => { const p = o.pin[id] || {}, c = E.CM.get(id); return Object.fromEntries(Object.keys(SLOT).filter(k => k in p && VALID[k](p[k], c) && !(k === 'mot' && o.mot === 'keep')).map(k => [k, p[k]])); };
  const less = (p, k) => Object.fromEntries(Object.entries(p).filter(x => x[0] !== k));
  /* 結果に関わる条件。装備を替えただけでは変わらない */
  const cond = ({ b, combo }) => key([b.char, b.lv, b.con, b.nodes, b.passive, b.sk, b.man, b.mot.lv, b.gear.map(g => [g.lv, g.ra, g.ref]), b.rev.ra, b.rev.st, b.enemy, b.allies, Object.entries(b.fx).filter(([k]) => !B.isGear({ id: k })).sort(), flat(combo), args(), o.mot === 'keep' && [b.mot.id, b.mot.ref], o.cat === 'keep' && b.cats]);
  const pickOf = b => ({ gear: b.gear, rev: b.rev, mot: b.mot, cats: b.cats, fx: b.fx }), wearOf = b => key([b.gear, b.rev, b.mot, b.cats.filter(Boolean), Object.entries(b.fx).sort()]); /* 装備が同じかを比べる形 */

  /* ---- 計算 ---- 条件が変わったら、自動で計算し直す。画面を止めないように、短い時間ずつ進める。
     固定があるときは、固定した場合（答え）、固定なし（％の基準）、固定を1つずつ外した場合（その枠の候補）の順に計算する */
  let mem = { c: '', m: new Map() }, run = 0, timer = 0, job = '', at = 0, bad = '', shown = null, undo = null, hold = ''; /* job＝計算中の条件、shown＝表示中の結果、undo＝計算機に入れる前の装備、hold＝画面の同じ位置に保つ枠 */
  function stop() { clearTimeout(timer); run++; job = ''; at = 0; }
  function tick(s) {
    const c = cond(s), p = pins(s.id), j = c + key(p), l = [...new Map([p, {}, ...Object.keys(p).map(k => less(p, k))].map(x => [key(x), x])).values()], want = l.filter(x => !(mem.c === c && mem.m.has(key(x)))), get = x => mem.m.get(key(x));
    if (!on() || !some(s.combo)) { stop(); if (!some(s.combo)) shown = null; return; }
    if (!want.length) { if (job) stop(); shown = { id: s.id, j, p, all: get({}), cur: get(p), list: Object.fromEntries(Object.keys(SLOT).map(k => [k, get(less(p, k))[k]])) }; return; }
    if (shown && shown.id !== s.id) shown = null;
    if (job === j || bad === j) return;
    stop(); job = j; bad = ''; const id = run; let i = 0, g = null;
    timer = setTimeout(function step() {
      if (run !== id) return; const t = performance.now(); if (mem.c !== c) mem = { c, m: new Map() };
      try {
        do {
          g ||= B.go(s.b, s.combo, { ...args(), lim: Object.fromEntries(Object.entries(want[i]).map(([k, v]) => [k, [v]])) });
          const r = g.next(); if (r.done) { mem.m.set(key(want[i]), r.value); g = null; i++; at = i / want.length; } else at = (i + r.value) / want.length;
        } while (i < want.length && performance.now() - t < 30);
      } catch (e) { stop(); bad = j; shown = null; draw(); throw e; }
      if (i < want.length) { out(s); timer = setTimeout(step, 0); } else draw();
    }, shown ? 350 : 30); /* ＋や−を続けて押す間は、待ってから始める */
  }

  /* ---- 選ぶ所 ---- */
  const open = new Set(), det = (k, t, body) => `<details data-gk="${k}"${open.has(k) ? ' open' : ''}><summary>${t}</summary>${open.has(k) ? `<div>${body()}</div>` : ''}</details>`;
  const drop = (l, v, attr) => `<select ${attr}>${l.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  function inputs(s) {
    const c = E.CM.get(s.id), name = esc(E.shortName(c)), n = size(s.combo), seg = s.l.map((x, i) => [i, s.l.length > 1 ? `例${i + 1}` : 'ローテーション例']);
    let ty = ''; const moves = () => `<div class="mvs">${c.mv.map(m => { const k = s.combo[m.id] || 0, h = m.t === ty ? '' : `<h4>${E.TY[ty = m.t]}</h4>`; return `${h}<div class="${k ? '' : 'n0'}"><span>${esc(m.n)}</span><p><button data-gd="${m.id}" aria-label="${esc(m.n)}を1回減らす"${k ? '' : ' disabled'}>−</button><b>${k}</b><button data-ga="${m.id}" aria-label="${esc(m.n)}を1回増やす">＋</button></p></div>`; }).join('')}<button class="btn" data-gb="zero"${n ? '' : ' disabled'}>全部0にする</button></div>`;
    const diff = Object.keys(OPT).filter(k => o[k] !== OPT[k][1][0][0]).map(k => `${OPT[k][0]}：${OPT[k][1].find(x => x[0] === o[k])[1]}`), nfx = Object.keys(o.fx).length;
    put($('g-in'), `<h2>最適装備を探す</h2><p class="ld">キャラを選ぶと、ダメージがいちばん大きくなる装備一式を計算します。</p>
      <div class="stp"><h3><i>1</i>キャラ<span><b>${name}</b><br>${E.EL[c.el]}・★${c.r}・${c.role}</span></h3><div class="fcs" role="group" aria-label="装備を探すキャラ">${SP.chars.map(x => `<button data-gc="${x.id}" aria-pressed="${x.id === s.id}" aria-label="${esc(x.n)}" title="${esc(x.n)}" style="--c:${A.COL[x.el]}"${A.locked(x.id) ? ' disabled' : ''}>${A.face(x.id)}</button>`).join('')}<button class="all" data-gp="main" aria-haspopup="dialog" aria-label="名前つきの一覧から選ぶ">一覧</button></div></div>
      <div class="stp"><h3><i>2</i>味方${A.mateAll() || '<span>空でも計算できます</span>'}</h3><div class="mates">${s.b.allies.map((a, i) => { const x = a.char && E.CM.get(a.char); return `<button data-gp="${i}" aria-haspopup="dialog"${x ? ` style="--c:${A.COL[x.el]}"` : ' class="none"'}>${x ? A.face(x.id) : '<i>＋</i>'}<span><small>味方 ${i + 1}</small><b>${x ? esc(E.shortName(x)) : '選ぶ'}</b></span></button>`; }).join('')}</div>${mates(s)}</div>
      <div class="stp"><h3><i>3</i>使う技<span>${n ? `${s.ex < 0 ? '' : '1周分・'}${n}回` : 'まだ入っていません'}</span></h3>
        <div class="seg" role="group" aria-label="使う技の決め方">${seg.map(([i, t]) => `<button data-gr="${i}" aria-pressed="${s.ex === i}">${t}</button>`).join('')}<button data-gb="own" aria-pressed="${s.ex < 0}">自分で決める</button></div>
        ${s.ex >= 0 ? `<p class="ord">${s.l[s.ex].t ? `<b>${s.l[s.ex].t}</b>` : ''}${s.l[s.ex].o}</p>` : `${moves()}${s.combo['@res'] !== undefined ? `<p class="note">共振は、計算機で決めた${s.combo['@res']}回で計算します。</p>` : ''}`}</div>
      <div class="dts">${det('opt', `<span>くわしい条件</span><small>${[`心象深度${ROM[s.b.con] || 'なし'}`, ...diff].join('・')}</small>`, () => `<div class="g"><label class="f">${name}の心象深度${drop(ROM.map((t, i) => [i, t]), s.b.con, 'data-ge="con"')}</label>${Object.keys(OPT).map(k => `<label class="f">${OPT[k][0]}${drop(OPT[k][1], o[k], `data-go="${k}"`)}</label>`).join('')}</div><p class="note">レベル、スキルレベル、敵は、<a href="#calc">計算機</a>に入っている設定を使います。</p>`)}
      ${n ? det('rule', `<span>効果の数え方を直す</span>${nfx ? `<small>${nfx}件変更中</small>` : ''}`, () => rules(s)) : ''}</div>`);
  }
  /* 味方の装備。探さずに固定するので、何を付けて計算しているかを見せ、ここで替えられるようにする */
  const armed = a => key([a.suit, a.rev, a.mot, a.ref, a.cats.filter(Boolean)].map(String)), std = a => armed(a) === armed(A.ally(a.char)); /* std＝装備が、選んだときのまま（おすすめ） */
  let past = null; /* 味方の装備を戻す前の状態 { was 戻す前, to 戻した後 } */
  function reset(s, i) { const l = s.b.allies.map((a, j) => a.char && (i === undefined || i === j) ? { ...A.ally(a.char), con: a.con } : a); past = { was: s.b.allies, to: key(l) }; A.rearm(l); }
  function mates(s) {
    const l = s.b.allies.map((a, i) => ({ a, i, c: E.CM.get(a.char) })).filter(x => x.a.char), off = l.filter(x => !std(x.a)), who = l => l.map(x => esc(E.shortName(x.c))).join('・'), me = E.CM.get(s.id), same = l.filter(x => x.c.el === me.el); if (!l.length) return '';
    const wear = a => [a.suit ? E.SM.get(a.suit).n : 'セットなし', a.mot ? `★${E.MM.get(a.mot).r} ${E.MM.get(a.mot).n}${a.ref > 1 ? `（共感${a.ref}）` : ''}` : 'モーティヴなし', a.rev ? E.RM.get(String(a.rev)).n : '啓示なし', a.con && `心象深度${ROM[a.con]}`, ...a.cats.filter(Boolean).map(k => E.KM.get(k)[1])].filter(Boolean);
    return `<p class="ord"><b>味方の装備は固定です。</b>${!off.length && l.every(x => A.rec(x.a.char)[0]) ? `次のおすすめ装備（${l.some(x => x.a.con) ? '' : '心象深度と'}触媒はなし）で計算します。` : '次の装備で計算します。'}</p>
      <div class="dts mgs">${l.map(({ a, i, c }) => det(`al${i}`, `<span>${esc(E.shortName(c))}<small>${wear(a).map(t => `<i>${esc(t)}</i>`).join('')}</small></span>`, () => A.mateForm(a, i, (t, p, list, v) => `<label class="f">${t}${drop(list.map(([k, n]) => [esc(k), esc(n)]), v ?? '', `data-ge="${p}"`)}</label>`) + (off.length > 1 && !std(a) ? `<div><button class="btn" data-gs="${i}">${esc(E.shortName(c))}だけおすすめに戻す</button></div>` : ''))).join('')}</div>${off.length ? '<div><button class="btn" data-gs="all">味方の装備をおすすめに戻す</button></div>' : past && past.to === key(s.b.allies) ? '<div><button class="btn" data-gs="undo">戻す前の味方の装備にする</button></div>' : ''}${A.catWarn([])}${same.length ? `<p class="note">${who(same)}は、${esc(E.shortName(me))}と同じ${E.EL[me.el]}属性です。味方が溜める共振は入らないので、共振の回数と1回の威力が実戦と違います。</p>` : ''}`;
  }
  /* 発動条件の判定を、効果ごとに直す欄 */
  function rules(s) {
    const N = { ...SLOT, cat: '触媒' };
    return `<p class="note">装備の効果は、使う技で発動できるものだけを数えます（○は数える、×は数えない）。ゲームと違うときや、敵の状態で決まる効果を数えたいときに直してください。直した内容は、ほかのキャラにも使います。</p><div><button class="btn" data-gb="auto"${Object.keys(o.fx).length ? '' : ' disabled'}>すべて自動に戻す</button></div>${B.list(s.b, s.combo, { ...args(), fx: {} }).map(([k, l]) => `<div><h3>${N[k]}</h3>${l.map(([n, fx]) => fx.map(x => `<label class="rul"><span><b>${esc(n)}</b><small>${esc(x.f.c)}｜${esc(vText(x.f))}</small></span>${drop([['', `自動（${x.n > 0 ? x.f.m > 1 ? `${x.n}/${x.f.m}` : '○' : '×'}）`], ['1', 'いつも数える'], ['0', '数えない']], o.fx[x.key] ?? '', `data-gf="${x.key}" aria-label="${esc(`${n}：${x.f.c}`)}"`)}</label>`).join('')).join('')}</div>`).join('')}`;
  }

  /* ---- 答え ---- */
  const pct = v => `${(v * 100).toFixed(1)}%`, plus = v => (v < 0 ? '−' : '+') + pct(Math.abs(v)), nameOf = { suit: y => y.suit ? E.SM.get(y.suit).n : '部位ごとに別のセット', rev: y => E.RM.get(String(y.rev)).n, mot: y => y.mot ? `★${E.MM.get(y.mot).r} ${E.MM.get(y.mot).n}` : 'なし' };
  const miss = (y, x) => x.f.mis ? '属性が違う' : y.R.met[x.f.id] === false ? 'ステータスの条件に届いていない' : '', noted = (y, x) => x.n > 0 && !miss(y, x), notes = y => y.notes.filter(x => x.f.s !== 'allies');
  const why = (y, pre) => { const l = notes(y).filter(x => x.f.id.startsWith(pre) && noted(y, x)); return `<ul class="why">${l.map(x => `<li>${esc(x.f.c)}　<b>${esc(vText(x.f))}${x.f.m > 1 ? ` ×${x.n}` : ''}</b></li>`).join('') || '<li>この技では発動する効果がなく、ステータスだけで選ばれています</li>'}</ul>`; };
  /* 押すと性能の小窓（item.js）が開く名前 */
  const itOf = (k, y, n) => { const id = y[k], t = n || nameOf[k](y); return id ? A.it(`${k}:${id}${k === 'mot' ? `:${y.b.mot.ref}` : ''}`, t) : esc(t); };
  function card(k, y) {
    const l = shown.list[k], top = shown.all.best.v, pin = k in shown.p, next = l.find(x => x[k] !== y[k]), more = open.has('all-' + k), b = y.b, sub = (g, i) => { const z = E.gearStat(g, i); return z.length ? E.statText(...z[z.length - 1]) : ''; };
    const small = k === 'mot' ? y.mot ? `共感${b.mot.ref}` : '' : k === 'suit' ? y.suit ? '4部位' : '' : '';
    const body = k === 'suit' && !y.suit ? `<ul class="why">${b.gear.map((g, i) => `<li>${A.slots[i]}　<b>${g.suit ? A.it(`suit:${g.suit}`, E.SM.get(g.suit).n) : 'なし'}（${sub(g, i)}）</b></li>`).join('')}<li>セット効果はありません。かっこ内が同じなら、別のセットでも同じ値です</li></ul>` : why(y, { mot: 'my_m', suit: 'my_s', rev: 'my_r' }[k]);
    return `<div class="sl" id="g-${k}"><h3>${SLOT[k]}${pin ? `<em>固定中</em><button data-gx="${k}">固定を外す</button>` : ''}</h3><p class="nm">${itOf(k, y)}${small ? `<small>${small}</small>` : ''}</p>${body}${next ? det(`alt-${k}`, `<span>${pin ? 'ほかの候補' : '持っていないとき'}</span><small>${esc(nameOf[k](next))} <b>${pct(next.v / top)}</b></small>`, () => `<p class="note">持っている物を押すと固定し、残りを選び直します。％は、全部の中の1位と比べたダメージです。「性能」を押すと、効果の説明が出ます。</p><div class="alt">${l.slice(0, more ? 99 : 6).map(x => `<div class="ln"><button class="bar${x[k] === y[k] ? ' cur' : ''}" data-gv="${k}" data-id="${esc(x[k])}"><span>${esc(nameOf[k](x))}</span><span class="num">${pct(x.v / top)}</span><i style="--w:${x.v / top * 100}%"></i></button>${x[k] ? itOf(k, x, '性能').replace('<button', `<button aria-label="${esc(nameOf[k](x))}の性能"`) : ''}</div>`).join('')}${l.length > 6 ? `<button class="bar more" data-gm="${k}">${more ? '上位だけにする' : `残り${l.length - 6}件も見る`}</button>` : ''}</div>`) : ''}</div>`;
  }
  const line = (f, n, w) => `<li><b>${esc(vText(f))}</b><small>${esc(f.from)}｜${esc(f.c)}${f.m > 1 ? `（最大${f.m}）` : ''}${f.d ? `｜${f.d}秒` : ''}${w ? `｜${w}` : ''}</small></li>`;
  /* 合計の下の説明。共振は、選ぶときの合計に入っている。計算し直す間も割合が100%を超えないように、合計は同じ結果から出す */
  function sum(s, y) { const n = B.reso(y.R, s.combo), t = B.total(y.R, s.combo), r = y.R.res.exp * n; return r > 0 && t > 0 ? `技${size(s.combo)}回と共振${A.tm(n)}回の合計ダメージ<br>（共振の割合 ${Math.round(r / t * 100)}%）` : `使う技${size(s.combo)}回の合計ダメージ`; }
  function out(s) {
    const c = E.CM.get(s.id), name = esc(E.shortName(c)), y = shown && shown.cur.best, free = shown && !Object.keys(shown.p).length, wait = !!job, ok = y && !wait, no = !some(s.combo), top = shown && shown.all.best;
    $('g-top').style.setProperty('--pt', A.art(s.id)); $('g-top').setAttribute('aria-busy', wait); $('g-ans').classList.toggle('wt', wait);
    put($('g-top'), `<h2>${name}の最適装備</h2><p class="big">${y ? fmt(y.v) : '―'}</p><p>${y ? sum(s, y) : '&nbsp;<br>&nbsp;'}</p><div class="st">${wait ? `<span>${shown ? '計算し直しています' : '計算しています'}… ${Math.round(at * 100)}%</span><span class="pg"><i style="width:${at * 100}%"></i></span>` : no ? '<span>「使う技」の＋を押すと、計算を始めます</span>' : ok ? free ? '<b>調べた組み合わせの中で1位</b>' : `<b>1位の${pct(y.v / top.v)}</b><button data-gb="free">1位の装備に戻す</button>` : ''}</div>`);
    bar(s, y, wait);
    if (!shown) return put($('g-ans'), no || wait ? '' : bad ? '<p class="msg">計算の途中で止まりました。キャラを選び直しても止まるときは、「出典と注意」のお問い合わせから知らせてください。</p>' : '');
    if (!y) return put($('g-ans'), `<p class="msg">${+o.ult ? `必殺チャージ効率${Math.round(o.ult * 100)}%以上になる組み合わせがありません。「くわしい条件」で下限を下げてください。` : 'この技の組み合わせには、ダメージの出る技がありません。'}${free ? '' : '固定を外すと見つかることがあります。'}</p>${free ? '' : '<div class="row"><button class="btn" data-gb="free">固定を全部外す</button></div>'}`);
    const same = wearOf(s.b) === wearOf(y.b), back = undo && undo.id === s.id && wearOf(s.b) === undo.to, cats = y.b.cats, off = notes(y).filter(x => !noted(y, x));
    put($('g-ans'), `${/支援|回復/.test(c.role) ? `<p class="msg"><b>${name}は${/回復/.test(c.role) ? '回復' : '支援'}役です。</b>ここで最大にするのは本人のダメージだけで、味方を強くする効果や回復量は入りません。</p>` : ''}<div>${card('mot', y)}${card('suit', y)}${card('rev', y)}
      <div class="sl" id="g-ench"><h3>啓示の追記</h3><ul class="add">${y.b.rev.add.filter(a => a[0]).map(([k, n]) => `<li>${A.it(`ench:${k}`, A.enchLabel(k, n))}</li>`).join('')}</ul><p class="why">どれも最大の段階の値です</p></div>
      <div class="sl" id="g-cat"><h3>触媒</h3>${cats.map(k => `<p class="nm">${A.it(`cat:${k}`, E.KM.get(k)[1])}</p>${why(y, `cat_${k}_`)}`).join('') || `<p class="nm">なし</p><p class="why">${o.cat === 'find' ? 'ダメージが伸びる物がないか、味方の触媒でパワーを使い切っています' : '計算機で、触媒を選んでいません'}</p>`}</div></div>
      <div class="row">${same ? '<a class="btn on" href="#calc">計算機で見る</a>' : '<button class="btn on" data-gb="wear">この装備を計算機に入れる</button>'}${back ? '<button class="btn" data-gb="undo">入れる前の装備に戻す</button>' : ''}<button class="btn" data-gb="card">画像で保存・共有</button></div>${same ? '<p class="note">計算機に、この装備と使う技が入っています。下の「数えなかった効果」は、計算機でもオフにしています。</p>' : ''}
      <div class="dts">${det('cmp', '<span>計算機に入っている装備と比べる</span>', () => { const a = B.score(s.b, s.combo, args()).v, r = s.b.rev, t = r.id ? B.score({ ...s.b, rev: { ...r, add: r.add.map(([k, n]) => [k, k ? SP.ench[k].length - 1 : n]) } }, s.combo, args()).v : a; return `<ul class="cl2"><li><span>計算機に入っている装備</span><b>${fmt(a)}</b></li>${t > a * 1.0005 ? `<li><span>その追記だけを最大にした場合</span><b>${fmt(t)}</b></li>` : ''}<li><span>上の装備</span><b>${fmt(y.v)}（${a ? plus(y.v / Math.max(a, t) - 1) : '―'}）</b></li></ul><p class="note">何も変えていなければ、計算機にはおすすめ装備が入っています。発動できない効果を外して比べるので、計算機の表示とは値が違うことがあります。％は、${t > a * 1.0005 ? '追記を最大にそろえた場合との差' : '計算機の装備との差'}です。</p>`; })}
      ${det('off', `<span>数えなかった効果</span><small>${off.length}件</small>`, () => `<ul class="fxs off">${off.map(x => line(x.f, 0, miss(y, x) || (x.by === 0 ? '数えない設定' : x.w ? `足りない物：${esc(x.w)}` : ''))).join('') || '<li>なし</li>'}</ul>`)}
      ${det('how', '<span>この計算の前提</span>', () => `<ul class="how2"><li>このサイトの計算結果です。計算機に最初から入っているおすすめ装備とは別のものです。</li><li>装備セット16種（部位ごとに別のセットも含む）、啓示29種、追記、${esc(c.cl)}のモーティヴ、触媒の組み合わせを調べます。装備と啓示のレベル、レア度、研究段階は、計算機の設定のままです。</li><li><b>見るのは技の回数だけで、順番と時間は見ません。</b>数えた効果は、使う技の全部に掛かるとみなします。効果が切れてから出す技があるときは、実際より大きくなります。</li><li><b>共振ダメージも入れて選びます。</b>回数は、使う技で溜まる量を、敵のゲージの大きさで割って出します。${name}が1人で溜めた場合の値です。同じ属性の味方が溜める分と、パリィで溜まる分は入りません（<a href="#rules-res">共振のしくみ</a>）。</li><li><b>味方の装備は探しません。</b>「味方」に出ている装備のまま計算します。最大にするのは${name}のダメージだけなので、味方の装備まで探すと、火力役の味方にも支援用の装備を付ける答えになるためです。</li><li>キャラ自身と味方の効果は、計算機の「発動中の効果」の設定を使います。</li><li>ローテーション例は、攻略サイトや動画をもとにした1周分です。根拠は、<a href="#calc-moves">計算機の「回数の根拠と注意」</a>にあります。</li><li>計算機の「何を変えると伸びるか」は、替える装備の効果がすべて発動した場合の比較です。ここの順位とは違うことがあります。</li></ul>`)}</div>`);
  }
  /* 画面下の帯（スマホ）。答えが見えていれば、上へ戻るボタンにする */
  let seen = false;
  const bar = (s, y, wait) => put($('g-bar'), `<div><span>${wait ? `計算しています… ${Math.round(at * 100)}%` : `${esc(E.shortName(E.CM.get(s.id)))}の最適装備`}</span><b>${y ? esc(nameOf.suit(y)) : '―'}</b></div><button data-gj="${seen ? 'g-in' : 'g-out'}"${seen || wait ? '' : ' class="on"'}>${seen ? '条件を変える' : '結果を見る'}</button>`);
  if (window.IntersectionObserver) new IntersectionObserver(l => { const v = l[l.length - 1].isIntersecting; if (v !== seen) { seen = v; if (on()) draw(); } }, { rootMargin: '0px 0px -45% 0px' }).observe($('g-out'));
  function draw() {
    if (!on()) return stop(); const s = now(); tick(s);
    const e = hold && $('g-' + hold), y = e && e.getBoundingClientRect().top; inputs(s); out(s);
    if (e && e.isConnected) { scrollBy({ top: e.getBoundingClientRect().top - y, behavior: 'instant' }); if (!job) hold = ''; }
  }

  /* ---- 操作 ---- */
  const root = $('gear'), to = e => e && e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  function pin(id, k, v) { const p = { ...o.pin[id] }; if (v === undefined) delete p[k]; else p[k] = v; if (Object.keys(p).length) o.pin[id] = p; else delete o.pin[id]; open.delete(`alt-${k}`); hold = k; save(); draw(); to($(`g-${k}`)); }
  root.addEventListener('change', e => {
    const t = e.target, d = t.dataset; if (d.ge) return A.edit(d.ge, t.value);
    if (d.go) o[d.go] = t.value; else if (d.gf) { if (t.value === '') delete o.fx[d.gf]; else o.fx[d.gf] = +t.value; } else return; save(); draw();
  });
  root.addEventListener('toggle', e => { const d = e.target.dataset; if (!d || !d.gk || open.has(d.gk) === e.target.open) return; open[e.target.open ? 'add' : 'delete'](d.gk); draw(); }, true);
  root.addEventListener('click', e => {
    /* 折りたたみは自分で開閉する。ブラウザに任せると、開いた合図（toggle）が届く前に描き直しが入ったとき、閉じてしまう */
    const h = e.target.closest('summary'); if (h) { const k = h.parentNode.dataset.gk; e.preventDefault(); open[open.has(k) ? 'delete' : 'add'](k); return draw(); }
    const t = e.target.closest('button'); if (!t || t.disabled) return; const d = t.dataset, s = now();
    if (d.gc) { if (d.gc !== s.id) { own = ''; A.take(d.gc); } }
    else if (d.gp) A.openPick(d.gp === 'main' ? 'main' : +d.gp);
    else if (d.mall) A.mall(d.mall);
    else if (d.gr) { if (+d.gr === s.ex) return; if (s.ex < 0 && some(s.combo)) mine[s.id] = s.combo; own = ''; A.combine(s.l[d.gr].k); }
    else if (d.ga || d.gd) { const i = d.ga || d.gd, k = { ...s.combo }, n = (k[i] || 0) + (d.ga ? 1 : -1); if (n > 0) k[i] = n; else delete k[i]; own = s.id; A.combine(some(k) ? k : {}); }
    else if (d.gs === 'undo') { const l = past.was; past = null; A.rearm(l); }
    else if (d.gs) reset(s, d.gs === 'all' ? undefined : +d.gs);
    else if (d.gj) $(d.gj).scrollIntoView();
    else if (d.gv) { const v = d.id, best = shown.list[d.gv][0]; pin(s.id, d.gv, String(best[d.gv]) === v && !(d.gv in shown.p) ? undefined : v); }
    else if (d.gx) pin(s.id, d.gx);
    else if (d.gm) { open[open.has('all-' + d.gm) ? 'delete' : 'add']('all-' + d.gm); draw(); }
    else if (d.gb === 'own') { if (s.ex < 0) return; own = s.id; A.combine(mine[s.id] || s.combo); }
    else if (d.gb === 'zero') { own = s.id; A.combine({}); }
    else if (d.gb === 'card') window.SPCARD.open('gear'); /* card.js */
    else if (d.gb === 'auto') { o.fx = {}; save(); draw(); }
    else if (d.gb === 'free') { delete o.pin[s.id]; save(); draw(); }
    else if (d.gb === 'wear') { const y = shown.cur.best; undo = { id: s.id, was: pickOf(s.b), combo: s.raw, to: wearOf(y.b) }; if (flat(s.raw) !== flat(s.combo)) A.combine(s.combo); A.equip(pickOf(y.b)); }
    else if (d.gb === 'undo') { const u = undo; undo = null; A.equip(u.was); if (flat(u.combo) !== flat(s.raw)) A.combine(u.combo); }
  });
  addEventListener('sp-draw', draw); addEventListener('hashchange', draw); draw();
  window.SPFIND = { get busy() { return !!job; }, get shown() { return shown; }, get opt() { return o; }, now }; /* card.js とテスト用 */
})();
