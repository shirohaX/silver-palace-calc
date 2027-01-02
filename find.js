/* 「最適装備」のページ（#gear。最初に開くページ）。計算は best.js、設定の読み書きは app.js の SPA（setup・equip・take・combine・edit・openPick）。
   キャラを選ぶと、すぐに計算する。味方・コンボ・レベル・敵は計算機と共通で、コンボが空なら「ローテーション例」の1つ目を使う（計算機のコンボは、本人が触るまで書き換えない）。
   支援・回復役は、味方に攻撃役（火力・制圧）がいれば、その人たちのダメージの合計で選ぶ（now() の team。best.js の crew）。支援・回復役が2人以上なら、「まとめて選ぶ」で、ほかの人の装備も一緒に選ぶ（best.js の pair。結果は味方の枠に入れる）。
   「全員分を選ぶ」（o.who が all）なら、先に編成の全員の装備を best.js の pair で決め（plan）、味方の装備をその答えに置き換えて、選んだキャラの答えと候補を出す。基準は、「強くしたいキャラ」（o.hit。最初は火力役と制圧役）のダメージの合計。計算機と味方の枠の設定は、「計算機に入れる」を押すまで変えない。
   持っている物を選ぶと固定（pin）し、残りを選び直す。選択肢と固定は sp-gear-v1 に保存する（計算機の sp-calc-v1 とは別）。結果は保存しない */
(function () {
  'use strict';
  const E = SPE, A = SPA, B = SPBEST, $ = id => document.getElementById(id), KEY = 'sp-gear-v1', esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), { fmt, put, vText } = A;
  const OPT = {
    mot: ['モーティヴの共感', [['mix', '★5は1・他は5'], ['min', 'すべて1（無凸）'], ['max', 'すべて5（完凸）'], ['keep', '計算機の物を使う']]],
    cat: ['触媒', [['find', '触媒も探す'], ['keep', '計算機の物を使う']]],
    ult: ['必殺チャージ効率', [['0', '指定しない'], ...[1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2].map(v => [String(v), `${Math.round(v * 100)}%以上`])]],
    foe: ['パリィと回避', [['0', '入れた分だけ'], ['1', '必ず成功する']]],
  }, SLOT = { mot: 'モーティヴ', suit: '装備セット', rev: '啓示' }, ROM = ['なし', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];
  const VALID = { mot: (v, c) => E.MM.has(v) && E.MM.get(v).cl === c.cl, suit: v => v === '' || E.SM.has(v), rev: v => E.RM.has(String(v)) };
  const START = () => ({ who: 'one', aim: 'team', mot: 'mix', cat: 'find', ult: '0', foe: '0', fx: {}, pin: {}, hit: {}, seq: {}, line: '0', rank: { role: { 回復: 1, 制圧: 1, 支援: 1 }, con: 'mix', by: 'main', skip: [], met: {} } }); let o = START(); /* rank＝「ダメージが伸びる味方を探す」の条件（role 必ず入れる役割、con 候補の凸の数、by 目的（main 主力だけ、sum 主力と、入れる火力役・制圧役の合計）、skip 候補から外すキャラ、met 先に選んだキャラの深度をそろえた値 { キャラ: 深度 }。−1は、利用者が先に決めていたので触らない）、 line＝「ローテーション例」も、書いてある順番で計算するか（全キャラ共通）、seq＝キャラごとの技の順番 { on: 1 使う・2 例を見ている間は休み・0 使わない, l: [[技のID, 続けて出す回数], …] }、 hit＝全員分を選ぶとき、役割と違う扱いにしたキャラ { キャラ: 1 ダメージを出す、0 出さない }、 fx＝利用者が決めた、効果を数えるか（1 いつも、0 数えない）、pin＝キャラごとの固定 { mot suit rev }、aim＝支援・回復役の「装備の目的」（team 味方の攻撃役、self 本人）、who＝装備を選ぶ人（one 選んだキャラ、all 編成の全員） */
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {}; if (s.aim === 'self') o.aim = 'self'; if (s.who === 'all') o.who = 'all'; if (s.line === '1') o.line = '1'; for (const k in OPT) if (OPT[k][1].some(x => x[0] === String(s[k]))) o[k] = String(s[k]); for (const k in s.fx || {}) if (s.fx[k] === 0 || s.fx[k] === 1) o.fx[k] = s.fx[k];
    for (const id in s.pin || {}) if (E.CM.has(id) && s.pin[id]) o.pin[id] = { ...s.pin[id] };
    for (const id in s.hit || {}) if (E.CM.has(id) && (s.hit[id] === 0 || s.hit[id] === 1)) o.hit[id] = s.hit[id];
    for (const id in s.seq || {}) { const q = s.seq[id], has = i => E.CM.get(id).mv.some(m => m.id === i); if (E.CM.has(id) && q && Array.isArray(q.l)) o.seq[id] = { on: [1, 2].includes(q.on) ? q.on : 0, l: q.l.filter(x => Array.isArray(x) && has(x[0]) && x[1] > 0 && x[1] < 1000 && x[1] % 1 === 0).map(x => [x[0], x[1]]) }; }
    if (s.rank) { for (const k in o.rank.role) if (s.rank.role && s.rank.role[k] === 0) o.rank.role[k] = 0; if (['mix', '0', '6'].includes(s.rank.con)) o.rank.con = s.rank.con; if (s.rank.by === 'sum') o.rank.by = 'sum'; if (Array.isArray(s.rank.skip)) o.rank.skip = s.rank.skip.filter(i => E.CM.has(i)); for (const i in s.rank.met || {}) if (E.CM.has(i) && [-1, 0, 6].includes(s.rank.met[i])) o.rank.met[i] = s.rank.met[i]; }
  } catch (e) { /* 保存なし */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 保存不可 */ } A.settled(); };
  const args = s => ({ mot: o.mot, cat: o.cat, ult: s.plan && s.plan.none.includes(s.id) ? 0 : +o.ult, foe: o.foe === '1', fx: o.fx, ...s.seq && Object.keys(s.seq).length && { seq: s.seq }, ...s.team && { team: s.team }, ...s.full && { aim: s.dealer } }), on = () => $('gear').classList.contains('on'), key = x => JSON.stringify(x);

  /* ---- いまの条件 ---- */
  let own = '', mine = {}; const moves = {}; /* moves＝全員分を選ぶとき、味方に回したキャラの「自分で決めた回数」（例の1つ目のままなら持たない）、own＝「自分で決める」を開いているキャラ、mine＝例に替える前に入れていた回数（キャラごと） */
  const some = k => Object.entries(k).some(([i, n]) => i !== '@res' && n > 0), size = k => Object.entries(k).reduce((a, [i, n]) => a + (i === '@res' ? 0 : n || 0), 0), flat = k => key(Object.entries(k).filter(x => x[1] || x[0] === '@res').sort());
  const HELP = /支援|回復/, helper = id => HELP.test(E.CM.get(id).role), nm = id => esc(E.shortName(E.CM.get(id))), aims = s => s.b.allies.filter(a => a.char && B.isAtk(a.char)).map(a => nm(a.char)), pals = s => s.b.allies.filter(a => a.char && helper(a.char)).map(a => nm(a.char)); /* aims＝味方の攻撃役、pals＝ほかの支援・回復役 */
  /* 全員分を選ぶときの「強くしたいキャラ」。番号の順（だれを選んでいても同じ）。選んだ人が編成にいなければ、役割で決める。空なら、火力役も制圧役もいない */
  const crewOf = s => [s.id, ...s.b.allies.map(a => a.char).filter(Boolean)], byRole = l => l.filter(i => B.isAtk(i)).sort(), dealers = l => { const h = l.filter(i => i in o.hit ? o.hit[i] : B.isAtk(i)).sort(); return h.length ? h : byRole(l); }, custom = s => !!s.full && key(s.dealer) !== key(byRole(crewOf(s)));
  const deal = (l, h) => { l.forEach(i => { if (h.includes(i) === B.isAtk(i)) delete o.hit[i]; else o.hit[i] = +h.includes(i); }); save(); draw(); }, duty = id => /火力|制圧|支援|回復/.exec(E.CM.get(id).role)[0], both = l => `${l.map(nm).join('と')}のダメージ${l.length > 1 ? 'の合計' : ''}`; /* deal＝編成 l のうち h を強くしたいキャラにする */
  const bits = ({ gear, rev, mot, cats }) => ({ gear, rev, mot, cats }), worn = b => ({ suit: E.suitOf(b) || '', mot: b.mot.id, ref: b.mot.ref, rev: b.rev.id, cats: b.cats });
  const turn1 = id => ((SPX.rot[id] || { l: [] }).l[0] || { k: {} }).k;
  /* ---- 技の順番 ---- o.seq の並び。回数の元は計算機のコンボ（st.combo）なので、そちらが変わっていたら合わせる（余りは後ろから減らし、足りない分は後ろに足す） */
  const short = i => i.replace(/_(BasicAttack|ChargeAttack|SelfSkill|Ultimate|ChainSkill|Execution)$/, ''), count = l => l.reduce((a, [i, n]) => { a[i] = (a[i] || 0) + n; return a; }, {}), flow = l => l.flatMap(([i, n]) => Array(n).fill(i)), ordered = id => !!o.seq[id] && o.seq[id].on === 1 && o.seq[id].l.length > 0;
  const join = l => l.reduce((a, x) => { const p = a[a.length - 1]; if (!(x[1] > 0)) return a; if (p && p[0] === x[0]) { p[1] += x[1]; p[2] = p[2] || x[2]; } else a.push([...x]); return a; }, []); /* 隣り合う同じ技を1つにまとめる。3つ目は、選んでいる印 */
  function fit(id, l, k) {
    const left = { ...k }, a = l.map(([i, n]) => { const m = Math.min(n, left[i] || 0); left[i] = (left[i] || 0) - m; return [i, m]; });
    return join([...a, ...E.CM.get(id).mv.map(m => [m.id, left[m.id] || 0])]);
  }
  /* 初めの並び：回数が合う例（なければ例の1つ目）の順番に合わせる */
  const given = (id, x) => x.q.split(' ').map(t => { const [i, n] = t.split('*'); return [E.CM.get(id).mv.find(m => short(m.id) === i).id, +n || 1]; }); /* 例 x の並び */
  const first = (id, k) => { const l = (SPX.rot[id] || { l: [] }).l, x = l.find(y => flat(y.k) === flat(k)) || l[0]; return fit(id, x ? given(id, x) : [], k); };
  let mark = -1; /* 並びの中で、選んでいる技の番号 */
  /* 並びを入れ替える。l の3つ目に印がある技を、選んだままにする */
  function lay(s, l) { const a = join(l), c = count(a); mark = a.findIndex(x => x[2]); o.seq[s.id] = { on: 1, l: a.map(x => [x[0], x[1]]) }; own = s.id; save(); A.combine(a.length ? { ...c, ...'@res' in s.combo && { '@res': s.combo['@res'] } } : {}); }
  let grab = null; /* つまんでいる技（下の「技をつまんで動かす」） */
  const kept = id => ordered(id) ? count(o.seq[id].l) : moves[id]; /* 味方に回したキャラの、自分で決めた回数 */
  /* 全員分の答え（plan）。同じ編成なら、だれを選んでいても同じ鍵になるように、キャラの番号の順に並べる。{ gear: { キャラ: 設定 }, v, none } */
  const plans = new Map(), planKey = (s, free) => key([[{ b: s.b, k: s.combo }, ...s.team].filter(Boolean).map(({ b, k }) => [b.char, b.lv, b.con, b.nodes, b.passive, b.sk, b.man, b.mot.lv, b.gear.map(g => [g.lv, g.ra, g.ref]), b.rev.ra, b.rev.st, flat(k), Object.entries(b.fx).filter(x => /^self_/.test(x[0])).sort(), free ? {} : pins(b.char), o.mot === 'keep' && [b.mot.id, b.mot.ref], o.cat === 'keep' && b.cats.filter(Boolean)]).sort((p, q) => p[0] - q[0]), s.dealer, Object.entries(s.b.fx).map(([k, n]) => { const m = /^al(\d)_(.*)/.exec(k); return m && !B.WORN.test(m[2]) && [s.b.allies[m[1]].char, m[2], n]; }).filter(Boolean).sort(), s.b.enemy, s.seq, args({})]);
  function now(al, aim) { /* al＝味方の枠を替えてみるとき（「ダメージが伸びる味方を探す」）の3枠。そのときは必ず全員分、aim＝そのとき、ダメージを数えるキャラ（渡さないと役割で決まり、支援役と回復役だけの編成では全員分にならない）、team＝支援・回復役を、味方のダメージで選ぶときの、味方3人の設定と技（ローテーション例の1つ目）、combo＝計算に使うコンボ、ex＝使っている例の番号（−1は自分で決めた回数） */
    const s = A.setup(); if (al) { const was = s.b.allies; s.b = { ...s.b, allies: al, fx: Object.fromEntries(Object.entries(s.b.fx).filter(([k]) => { const m = /^al(\d)_/.exec(k); return !m || al[m[1]].char === was[m[1]].char; })) }; }
    const id = s.b.char, l = (SPX.rot[id] || { l: [] }).l, live = !!o.seq[id] && o.seq[id].on === 1 && (own === id || some(s.combo) || o.seq[id].l.length > 0), idle = !some(s.combo) && own !== id, bare = idle && !live && l.length > 0; /* live＝順番を決めている、idle＝計算機のコンボが空 */
    const ids = [id, ...s.b.allies.map(a => a.char).filter(Boolean)], dealer = aim || dealers(ids), full = (!!al || o.who === 'all') && ids.length > 1 && dealer.length > 0, team = (full || o.aim === 'team' && helper(id) && s.b.allies.some(a => a.char && B.isAtk(a.char))) && A.squad(al).map(b => b && { b, k: full && kept(b.char) || turn1(b.char) }), rows = live ? idle ? o.seq[id].l : fit(id, o.seq[id].l, s.combo) : null, combo = bare ? l[0].k : live && idle ? count(rows) : s.combo;
    const ex = own === id || live ? -1 : bare ? 0 : l.findIndex(x => flat(x.k) === flat(s.combo)), asEx = o.line === '1' ? i => i === id ? l[ex] : (SPX.rot[i] || { l: [] }).l.find(x => flat(x.k) === flat(full && kept(i) || turn1(i))) : () => null, line = live ? rows : asEx(id) ? given(id, l[ex]) : null;
    const plan = ids.map(i => [i, i === id ? line : !team ? null : full && ordered(i) ? o.seq[i].l : asEx(i) ? given(i, asEx(i)) : null]).filter(x => x[1] && x[1].length), seq = Object.fromEntries(plan.map(([i, x]) => [i, flow(x)])), told = plan.map(x => x[0]).filter(i => !(i === id ? live : full && ordered(i))); /* rows＝選んだキャラの、自分で決めた並び（書き換える物）、line＝選んだキャラの、計算に使う並び（例の順番も含む）、seq＝計算に使う全員の並び、told＝そのうち、例の順番で計算する人 */
    const r = { ...s, id, l, team, raw: s.combo, combo, rows, line, seq, told, full, dealer, real: { b: s.b, team } }; /* real＝計算機と味方の枠に入っている、そのままの設定 */
    if (full) { r.pk = planKey(r); r.plan = plans.get(r.pk); r.fk = planKey(r, 1); r.free = plans.get(r.fk); if (r.plan) { const g = r.plan.gear; r.b = { ...s.b, allies: s.b.allies.map(a => g[a.char] ? { ...a, ...worn(g[a.char]) } : a) }; r.team = team.map(p => p && g[p.b.char] ? { ...p, b: { ...p.b, ...bits(g[p.b.char]) } } : p); } }
    if (full) { r.held = crewOf(r).flatMap(i => Object.keys(pins(i)).map(k => [i, k])); r.odd = crewOf(r).filter(i => flat(i === id ? combo : kept(i) || turn1(i)) !== flat(turn1(i))); } /* held＝固定した物 [キャラ, 枠]、odd＝技の回数が例の1つ目と違うキャラ */
    return { ...r, ex };
  }
  const pins = id => { const p = o.pin[id] || {}, c = E.CM.get(id); return Object.fromEntries(Object.keys(SLOT).filter(k => k in p && VALID[k](p[k], c) && !(k === 'mot' && o.mot === 'keep')).map(k => [k, p[k]])); };
  const less = (p, k) => Object.fromEntries(Object.entries(p).filter(x => x[0] !== k));
  /* 結果に関わる条件。装備を替えただけでは変わらない */
  const cond = s => (({ b, combo }) => key([b.char, b.lv, b.con, b.nodes, b.passive, b.sk, b.man, b.mot.lv, b.gear.map(g => [g.lv, g.ra, g.ref]), b.rev.ra, b.rev.st, b.enemy, b.allies, Object.entries(b.fx).filter(([k]) => !B.isGear({ id: k }) && !(s.team && B.WORN.test(k.replace(/^al\d_/, '')))).sort(), flat(combo), args(s), o.mot === 'keep' && [b.mot.id, b.mot.ref], o.cat === 'keep' && b.cats]))(s);
  const pickOf = b => ({ gear: b.gear, rev: b.rev, mot: b.mot, cats: b.cats, fx: b.fx }), wearOf = b => key([b.gear, b.rev, b.mot, b.cats.filter(Boolean), Object.entries(b.fx).sort()]); /* 装備が同じかを比べる形 */

  /* ---- 計算 ---- 条件が変わったら、自動で計算し直す。画面を止めないように、短い時間ずつ進める。
     固定があるときは、固定した場合（答え）、固定なし（％の基準）、固定を1つずつ外した場合（その枠の候補）の順に計算する */
  let mem = { c: '', m: new Map() }, run = 0, timer = 0, job = '', at = 0, bad = '', shown = null, undo = null, hold = ''; /* job＝計算中の条件、shown＝表示中の結果、undo＝計算機に入れる前の装備、hold＝画面の同じ位置に保つ枠 */
  const limOf = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, [v]]));
  function stop() { clearTimeout(timer); run++; job = ''; at = 0; }
  /* 全員分を選ぶ。固定があるときは、固定なし（％の基準。free）も計算する。終わると plans に入れて描き直す（続けて、選んだキャラの候補を計算する） */
  function draft(s) {
    const free = !s.free && s.fk !== s.pk, k = free ? s.fk : s.pk, part = s.fk === s.pk ? [0, 1] : [free ? 0 : .5, .5], j = 'p' + k; if (job === j || bad === j) return; stop(); job = j; bad = ''; const id = run, g = B.pair(s.b, s.combo, { ...args(s), all: 1, lims: [s.id, ...s.b.allies.map(a => a.char)].map(i => i && !free ? limOf(pins(i)) : undefined) }), ids = [s.id, ...s.b.allies.map(a => a.char)];
    timer = setTimeout(function step() {
      if (run !== id) return; const t = performance.now(); let r; try { do r = g.next(); while (!r.done && performance.now() - t < 30); } catch (e) { stop(); bad = j; shown = null; draw(); throw e; }
      if (!r.done) { at = Math.max(at, part[0] + part[1] * r.value); out(s); timer = setTimeout(step, 0); return; }
      plans.set(k, { v: r.value.v, gear: Object.fromEntries(r.value.gear.map((b, i) => [ids[i], b]).filter(x => x[1])), none: r.value.none.map(i => ids[i]) }); if (plans.size > 12) plans.delete(plans.keys().next().value); stop(); draw();
    }, shown ? 350 : 30);
  }
  function tick(s) {
    if (shown && (shown.id !== s.id || shown.full !== s.full)) shown = null; /* 別のキャラや、別の選び方の答えは残さない */
    if (s.full && !(s.plan && s.free) && on() && some(s.combo)) return draft(s);
    const c = cond(s), p = pins(s.id), j = c + key(p), l = [...new Map([p, {}, ...Object.keys(p).map(k => less(p, k))].map(x => [key(x), x])).values()], want = l.filter(x => !(mem.c === c && mem.m.has(key(x)))), get = x => mem.m.get(key(x));
    if (!on() || !some(s.combo)) { stop(); if (!some(s.combo)) shown = null; return; }
    if (!want.length) { if (job) stop(); shown = { id: s.id, full: s.full, plan: s.plan, top: Math.max(s.full ? s.free.v : 0, ...l.map(x => (get(x).best || { v: 0 }).v)), j, p, all: get({}), cur: get(p), list: Object.fromEntries(Object.keys(SLOT).map(k => [k, get(less(p, k))[k]])) }; return; }
    if (job === j || bad === j) return;
    stop(); job = j; bad = ''; const id = run; let i = 0, g = null;
    timer = setTimeout(function step() {
      if (run !== id) return; const t = performance.now(); if (mem.c !== c) mem = { c, m: new Map() };
      try {
        do {
          g ||= B.go(s.b, s.combo, { ...args(s), lim: limOf(want[i]) });
          const r = g.next(); if (r.done) { mem.m.set(key(want[i]), r.value); g = null; i++; at = i / want.length; } else at = (i + r.value) / want.length;
        } while (i < want.length && performance.now() - t < 30);
      } catch (e) { stop(); bad = j; shown = null; draw(); throw e; }
      if (i < want.length) { out(s); timer = setTimeout(step, 0); } else draw();
    }, shown ? 350 : 30); /* ＋や−を続けて押す間は、待ってから始める */
  }

  /* 支援・回復役の装備を、まとめて選ぶ。答えのうち、ほかの人の分を味方の枠に入れる。本人の分は、そのあとの計算で出る */
  let duo = null, pass = 0; /* duo＝計算中は { c 条件, at 進み具合 }、終わったら { was 前の味方, to 入れた後の味方 }、pass＝計算の番号 */
  function together(s) {
    const id = ++pass, c = cond(s), g = B.pair(s.b, s.combo, { ...args(s), lim: limOf(pins(s.id)) }); duo = { c, at: 0 };
    setTimeout(function step() {
      if (pass !== id) return; if (!on() || now().full || cond(now()) !== c) { duo = null; return draw(); } const t = performance.now(); let r;
      try { do r = g.next(); while (!r.done && performance.now() - t < 30); } catch (e) { duo = null; draw(); throw e; }
      if (!r.done) { duo.at = Math.max(duo.at, r.value); out(now()); return void setTimeout(step, 0); }
      const was = s.b.allies, l = was.map((a, i) => r.value.slots[i] ? { ...a, ...r.value.slots[i], con: a.con } : a); duo = null; A.rearm(l); duo = { was, to: key(A.setup().b.allies) }; draw();
    }, 30);
  }

  /* ---- 選ぶ所 ---- */
  const open = new Set(), det = (k, t, body) => `<details data-gk="${k}"${open.has(k) ? ' open' : ''}><summary>${t}</summary>${open.has(k) ? `<div>${body()}</div>` : ''}</details>`;
  const drop = (l, v, attr) => `<select ${attr}>${l.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  function inputs(s) {
    const c = E.CM.get(s.id), name = esc(E.shortName(c)), n = size(s.combo), seg = s.l.map((x, i) => [i, s.l.length > 1 ? `例${i + 1}` : 'ローテーション例']);
    let ty = ''; const moves = () => `<div class="mvs">${c.mv.map(m => { const k = s.combo[m.id] || 0, h = m.t === ty ? '' : `<h4>${E.TG[ty = m.t]}</h4>`; const at = s.rows ? s.rows.map((x, i) => x[0] === m.id ? i + 1 : 0).filter(Boolean) : []; return `${h}<div class="${k ? '' : 'n0'}"><span>${esc(m.n)}${at.length ? `<small>${at.join('・')}番目</small>` : ''}</span><p><button data-gd="${m.id}" aria-label="${esc(m.n)}を1回減らす"${k ? '' : ' disabled'}>−</button><b>${k}</b><button data-ga="${m.id}" aria-label="${esc(m.n)}を1回増やす">＋</button></p></div>`; }).join('')}<button class="btn" data-gb="zero"${n ? '' : ' disabled'}>全部0にする</button></div>`;
    const more = Object.keys(OPT).filter(k => k !== 'mot'), foe = A.enemyText(), diff = [custom(s) && `強くしたいキャラ：${s.dealer.map(nm).join('と')}`, ...more.filter(k => o[k] !== OPT[k][1][0][0]).map(k => `${OPT[k][0]}：${OPT[k][1].find(x => x[0] === o[k])[1]}`), foe && `敵：${foe}`].filter(Boolean), nfx = Object.keys(o.fx).length;
    put($('g-in'), `<h2>最適装備を探す</h2><p class="ld">キャラを選ぶと、ダメージがいちばん大きくなる装備一式を計算します。</p>
      <div class="stp"><h3><i>1</i>キャラ<span><b>${name}</b><br>${E.EL[c.el]}・★${c.r}・${c.role}</span></h3><div class="fcs" role="group" aria-label="装備を探すキャラ">${SP.chars.map(x => `<button data-gc="${x.id}" aria-pressed="${x.id === s.id}" aria-label="${esc(x.n)}" title="${esc(x.n)}" style="--c:${A.COL[x.el]}"${A.locked(x.id) ? ' disabled' : ''}>${A.face(x.id)}</button>`).join('')}<button class="all" data-gp="main" aria-haspopup="dialog" aria-label="名前つきの一覧から選ぶ">一覧</button></div></div>
      <div class="stp"><h3><i>2</i>味方${A.mateAll() || '<span>味方を入れると、<wbr>全員の装備も調べられます</span>'}</h3><div class="mates">${s.b.allies.map((a, i) => { const x = a.char && E.CM.get(a.char); return `<button data-gp="${i}" aria-haspopup="dialog"${x ? ` style="--c:${A.COL[x.el]}"` : ' class="none"'}>${x ? A.face(x.id) : '<i>＋</i>'}<span><small>味方 ${i + 1}</small><b>${x ? esc(E.shortName(x)) : '選ぶ'}</b></span></button>`; }).join('')}</div>${whom(s)}${s.full ? '' : mates(s)}${teams(s)}</div>
      ${cons(s)}
      ${helper(s.id) && !s.full ? `<div class="stp"><h3><i>4</i>装備の目的</h3><div class="seg" role="group" aria-label="装備の目的"><button data-gt="team" aria-pressed="${!!s.team}"${aims(s).length ? '' : ' disabled'}>味方を強くする</button><button data-gt="self" aria-pressed="${!s.team}">本人を強くする</button></div><p class="ord">${s.team ? `<b>${aims(s).join('と')}のダメージ${aims(s).length > 1 ? 'の合計' : ''}が大きくなる装備を選びます。</b>味方の技は、それぞれの「ローテーション例」の1周分です。` : aims(s).length ? `<b>${name}本人のダメージが大きくなる装備を選びます。</b>味方を強くする効果は入りません。` : '味方に火力役か制圧役を入れると、「味方を強くする」を選べます。'}</p></div>` : ''}
      <div class="stp" id="g-use"><h3><i>${helper(s.id) && !s.full ? 5 : 4}</i>使う技<span>${n ? `${s.ex < 0 ? '' : '1周分・'}${n}回` : 'まだ入っていません'}</span></h3><p class="note">この技を出したときに、ダメージがいちばん大きくなる装備を選びます。</p>
        <div class="seg" role="group" aria-label="使う技の決め方">${seg.map(([i, t]) => `<button data-gr="${i}" aria-pressed="${s.ex === i}">${t}</button>`).join('')}<button data-gb="own" aria-pressed="${s.ex < 0}">自分で決める</button></div>${tie(s, 'use')}
        ${s.ex >= 0 ? `<p class="ord">${s.l[s.ex].t ? `<b>${s.l[s.ex].t}</b>` : ''}${s.l[s.ex].o}</p>${told(s)}` : `${order(s)}${moves()}${s.combo['@res'] !== undefined ? `<p class="note">共振は、計算機で決めた${s.combo['@res']}回で計算します。</p>` : ''}`}</div>
      <div class="dts" id="g-opt">${det('opt', `<span>くわしい条件</span><small>${diff.join('、') || '敵・ブレイク・触媒など'}</small>`, () => `${tie(s, 'opt')}${s.full ? whose(s) : ''}<div class="g">${more.map(k => `<label class="f">${OPT[k][0]}${s.full && k === 'ult' ? '（全員）' : ''}${drop(OPT[k][1], o[k], `data-go="${k}"`)}</label>`).join('')}</div>${foes(s)}<p class="note">レベルとスキルレベルは、<a href="#calc">計算機</a>に入っている設定を使います。</p>`)}
      ${n ? det('rule', `<span>効果の数え方を直す</span><small>${nfx ? `${nfx}件変更中` : 'ふだんは不要'}</small>`, () => rules(s)) : ''}</div>
      <div class="rst"><button class="btn" data-tool="all">すべての設定をリセット</button></div>${A.undone()}`);
  }
  /* 例を、書いてある順番で計算するか（2027-01-01の利用者の確認済み）。並びは見るだけで、動かすのは「自分で決める」 */
  const WHOM = '<small>ローテーションを厳密に比べたい人向け</small></span></label><p class="note"><b>大まかに装備を知りたいときは、オフのままにしてください。</b>オンにすると、装備の効果を発動後の技だけに掛け、この順に1回だけ出すときの装備を選びます。</p>'; /* 順番を見る2つのスイッチに共通の、だれ向けか（2027-01-01の利用者の指定） */
  const ONCE = '戦闘開始から、この順に1回だけ出した合計です。この順番で技を出せるかと、効果が切れる時間は見ません。', aid = s => s.team && !s.full ? `<b>${nm(s.id)}の装備が味方に付ける効果には、順番は関係しません。</b>` : '';
  function told(s) {
    const l = s.line, c = E.CM.get(s.id);
    return `<div class="ods ex"><label class="chk"><input class="sw" type="checkbox" data-gz="1"${l ? ' checked' : ''}><span>この順番で計算する${WHOM}${l ? `<ol>${l.map(([i, n], j) => `<li><span class="ck"><i>${j + 1}</i><span>${esc(c.mv.find(m => m.id === i).n)}</span>${n > 1 ? `<b>×${n}</b>` : ''}</span></li>`).join('')}</ol><p class="note">${ONCE}${aid(s)}順番を変えるときは、「自分で決める」を押します。</p>` : ''}</div>`;
  }
  /* 技の順番を決める欄。技をつまんで動かすか、押して選んでボタンで前後に動かす。＋は、選んだ技のすぐ後（選んでいなければ最後）に足す */
  function order(s) {
    const l = s.rows, c = E.CM.get(s.id), x = l && l[mark], b = (k, t, ok) => `<button class="btn" data-gl="${k}"${ok ? '' : ' disabled'}>${t}</button>`;
    return `<div class="ods"><label class="chk"><input class="sw" type="checkbox" data-gq="1"${l ? ' checked' : ''}><span>技の順番も決める${WHOM}${!l ? '' : l.length ? `${l.length > 1 ? '<p class="note">ドラッグで入れ替え（スマホは長押しから）</p>' : ''}<ol>${l.map(([i, n], j) => { const t = esc(c.mv.find(m => m.id === i).n); return `<li${grab && grab.on && grab.i === j ? ' class="up"' : ''}><button data-gn="${j}" aria-pressed="${j === mark}" aria-label="${j + 1}番目 ${t}${n > 1 ? ` ${n}回` : ''}"><i>${j + 1}</i><span>${t}</span>${n > 1 ? `<b>×${n}</b>` : ''}</button></li>`; }).join('')}</ol><div class="mv">${b('-1', '← 前へ', x && mark > 0)}${b('1', '後ろへ →', x && mark < l.length - 1)}${b('0', '1回減らす', x)}</div><p class="note">${x ? '下の＋で足す技は、選んだ技のすぐ後に入ります。もう一度押すと、選ぶのをやめます。' : '技を押して選ぶと、上のボタンでも動かせます。下の＋で足す技は、最後に入ります。'}</p><p class="note">${ONCE}${aid(s)}</p>` : '<p class="note">下の＋を押した順に、技が並びます。</p>'}</div>`;
  }
  /* 全員分を選ぶときに、だれのダメージを大きくするか。支援役と回復役も選べる（2026-12-31の利用者の要望） */
  function whose(s) {
    const l = crewOf(s), h = s.dealer, slow = h.filter(i => helper(i) && !s.odd.includes(i)), role = byRole(l);
    return `<div class="set"><h3>強くしたいキャラ</h3><div class="cons">${l.map(i => `<label style="--c:${A.COL[E.CM.get(i).el]}"><span>${nm(i)}<small>${duty(i)}</small></span><input class="sw" type="checkbox" data-gh="${i}"${h.includes(i) ? ` checked${h.length < 2 ? ' disabled' : ''}` : ''}></label>`).join('')}</div><p class="note">オンにしたキャラのダメージの合計が、いちばん大きくなる装備を、全員に選びます（1人以上）。この選び方は、編成を替えても残ります。</p>${slow.length ? `<p class="note"><b>${slow.map(nm).join('と')}の技は、「ローテーション例」の1周分だけです。</b>主力として長く戦わせるなら、上でそのキャラを押して、「使う技」の「自分で決める」で回数を増やしてください。</p>` : ''}${custom(s) && role.length ? '<div><button class="btn" data-gb="role">火力役と制圧役に戻す</button></div>' : ''}</div>`;
  }
  /* 敵の設定。計算機と同じ物（st.enemy）を書き換える。耐性は、ダメージを数えるキャラの属性の分だけ出す */
  function foes(s) {
    const at = `data-ge`, mk = { sel: (t, p, l, v) => `<label class="f">${t}${drop(l.map(([k, n]) => [esc(k), esc(n)]), v ?? '', `${at}="${p}"`)}</label>`, inp: (t, p, v, step = 'any') => `<label class="f">${t}<input type="number" inputmode="decimal" step="${step}" ${at}="${p}" data-n="1" value="${esc(v ?? '')}"></label>`, chk: (t, p, v) => `<label class="chk"><input class="sw" type="checkbox" ${at}="${p}"${v ? ' checked' : ''}><span>${t}</span></label>` };
    const who = s.full ? s.dealer : s.team ? s.b.allies.map(a => a.char).filter(i => i && B.isAtk(i)) : [s.id];
    return `<div class="set"><h3>敵</h3>${A.enemyForm(mk, [...new Set(who.map(i => E.CM.get(i).el))])}<p class="note"><b>計算機の「敵」と同じ設定です。</b>ここで変えると、計算機の値も変わります。</p><p class="note">「ブレイク中」をオンにすると、使う技を全部、ブレイク中の敵に当てたとみなします。<b>合計が下がることがあります。</b>制圧ダメージの上乗せがなくなるためです。防御損耗で伸びるのは致命攻撃だけで、致命攻撃はオフのときもブレイク中の値です。</p><p class="note">「ブレイク中の被ダメージ増」は、0%が動画の実測と合います。20%とする資料もありますが、実測は見つかっていません。</p><p class="note">攻撃力+30%は、仮想実験の長期課題で、最初の60秒だけ効きます。60秒を過ぎたあとの装備を見るときは、オフにしてください。</p></div>`;
  }
  /* 装備を選ぶ人：選んだキャラだけか、編成の全員か */
  function whom(s) {
    const l = s.b.allies.map((a, i) => ({ a, i })).filter(x => x.a.char), n = l.length + 1; if (n < 2) return '';
    return `<div class="seg all4" role="group" aria-label="だれの装備を調べるか"><button data-gw="one" aria-pressed="${!s.full}">1人の装備を調べる<small>${nm(s.id)}だけ</small></button><button data-gw="all" aria-pressed="${s.full}">全員の装備を調べる<small>味方も入れて${n}人</small></button></div>${s.dealer.length ? '' : `<p class="ord">火力役と制圧役がいないので、「全員の装備を調べる」を押すと、${nm(s.id)}のダメージが大きくなるように選びます。</p>`}${s.full ? `<p class="ord"><b>味方も入れて、${n}人の装備をまとめて調べます。</b>${both(s.dealer)}が、いちばん大きくなる組み合わせです。だれのダメージにするかは、「くわしい条件」で変えられます。味方の技は、それぞれの「ローテーション例」の1周分です。${s.odd.some(i => i !== s.id) ? `${s.odd.filter(i => i !== s.id).map(nm).join('と')}は、自分で選んだ回数のままです。` : ''}${s.told.length ? `${s.told.length === n ? '技は、例の順番で計算します。' : `${s.told.map(nm).join('と')}は、例の順番で計算します。`}` : ''}${Object.keys(s.seq).length > s.told.length ? `${Object.keys(s.seq).filter(i => !s.told.includes(i)).map(nm).join('と')}は、自分で決めた技の順番で計算します。` : ''}</p>` : ''}`;
  }
  /* ---- ダメージが伸びる味方を探す（2027-01-01まで「相性のいい味方」） ---- 空いている味方の枠に入る人の組み合わせを、主力のダメージの大きい順に出す（2027-01-01の利用者の要望の試作。決めたことは docs/SPEC.md）。順番の付け方は best.js の board。
     目的は2つ（o.rank.by）。main は、選んだキャラのうち主力（画面では「強くしたいキャラ」）のダメージだけ。sum は、入れた火力役と制圧役のダメージも足す（2027-01-01の利用者の要望）。主力は役割に関係なく選べ、火力役も制圧役もいなければ、計算するキャラが主力になる
     rk＝{ key 条件, picks 選んだキャラ, aim 主力, sum 入れた人のダメージも足すか, free 空きの数, g 計算, st board の途中の状態, goal 調べる編成の数, desk 計算を分ける係, own 技の回数を自分で決めた人（「ローテーション例」と違う人）, calm だれを入れてもほぼ同じ人 { 役割: [キャラ] }, timer, set この欄の中の条件, pt この欄の外で変える設定（facets）, why 変えた設定の名前, old 変える前の順位 { rows, calm }, on 味方に入れた組み合わせ, hit そのときに変えた o.hit の、変える前 } */
  const STEP = 12, NEED = ['制圧', '支援', '回復'], DET = ['1001', '1002'], HEADS = [[.97, '1位とほぼ同じ', '差は3%まで'], [.93, '少し低い', '差は7%まで'], [0, 'それより低い', '差は7%より大きい']]; let rk = null; /* DET＝探偵の2人。編成に入れられるのは片方だけ */
  const conOf = id => o.rank.con === 'mix' ? E.CM.get(id).r === 5 ? 0 : 6 : +o.rank.con, sorted = l => [...l].sort(), lacks = t => NEED.filter(r => o.rank.role[r] && !t.picks.some(i => duty(i) === r));
  const around = (picks, add) => { const l = add.slice(); return A.setup().b.allies.map(a => { if (picks.includes(a.char)) return a; const id = l.shift(); return id ? { ...A.ally(id), con: conOf(id) } : {}; }); }; /* 選んだキャラを残し、空いた枠に add を入れた味方の3枠 */
  /* いま選んでいるキャラ。順位から味方を入れた後は、入れる前に選んでいたキャラ */
  function asked(s) { const l = crewOf(s), on = !!rk && !!rk.on && key(sorted([...rk.picks, ...rk.on])) === key(sorted(l)), picks = on ? rk.picks : l, h = dealers(picks); return { picks, on, free: 4 - picks.length, aim: h.length ? h : on ? rk.aim : [s.id], sum: o.rank.by === 'sum' }; }
  const scorers = (t, ids) => t.sum ? [...t.aim, ...ids.filter(B.isAtk)].sort() : t.aim; /* 組み合わせ ids を入れたときに、ダメージを数える人 */
  /* 先に選んだキャラの心象深度（「凸の数」）を、候補と同じ決め方にそろえる（2027-01-01に利用者が決めた）。利用者が決めた深度は変えない：開いたときに0以外だった物（met が −1）と、そろえた後に変えた物（met と違う）。変えたら true */
  const depth = (s, i) => +(i === s.id ? s.b.con : s.b.allies.find(a => a.char === i).con) || 0;
  function level(s) {
    const t = asked(s), m = o.rank.met, l = {}; let any = false; if (!open.has('team') || !t.free) return false;
    for (const i of t.picks) { const v = depth(s, i), to = conOf(i); if (m[i] === undefined && v) { m[i] = -1; any = true; } else if (v === (m[i] ?? 0) && m[i] !== to) { m[i] = to; any = true; if (v !== to) l[i] = to; } }
    if (any) save(); if (!Object.keys(l).length) return false; A.deepen(l); return true;
  }
  /* 編成の装備探しを、別のスレッド（Web Worker）に分ける係。best.js の solo と同じ形。スレッドは最大4本で、計算用のファイルの中身をそのまま渡して作る（外から読み込まない）。
     使えないとき（ファイルを直接開いた、途中で止まった、10秒返事がない）は、頼まれた分も含めて、このスレッドで計算する。答えは同じで、遅くなるだけ */
  const CODE = ['data', 'update', 'engine', 'best']; let code = null;
  function desk() {
    const alone = B.solo(), wait = []; let men = [], state = 0, quiet = 0, url = ''; /* state 0 まだ、1 使っている、2 使えない */
    const leave = () => { men.forEach(m => m.w.terminate()); if (url) URL.revokeObjectURL(url); men = []; url = ''; }, fail = () => { if (state === 2) return; state = 2; const l = men.map(m => m.job).filter(Boolean).concat(wait.splice(0)); leave(); l.forEach(alone.add); };
    const deal = () => { for (const m of men) if (m.up && !m.job && wait.length) { const { b, k, opt, how, from } = m.job = wait.sort((p, q) => p.rank - q.rank).shift(); m.w.postMessage({ b, k, opt, how, from }); } };
    const hear = (m, d) => { quiet = 0; if (d.up) m.up = true; else if (!m.job) return; else if (d.y) { m.job.y = d.y; m.job.done = true; m.job = null; } else m.job.part = d.part; try { deal(); } catch (e) { fail(); } };
    async function open() {
      state = 1; quiet = 0;
      try {
        code ||= await Promise.all(CODE.map(async n => { const r = await fetch(document.querySelector(`script[src*="${n}.js"]`).src); if (!r.ok) throw Error(n); return await r.text(); })); if (state !== 1) return;
        url = URL.createObjectURL(new Blob(['self.window = self;\n', ...code.map(x => x + '\n;'), 'const f = SPBEST.serve(x => postMessage(x)); onmessage = e => f(e.data);'], { type: 'text/javascript' }));
        for (let n = Math.min(4, Math.max(2, navigator.hardwareConcurrency || 4)); n; n--) { const m = { w: new Worker(url), job: null, up: false }; m.w.onmessage = e => hear(m, e.data); m.w.onerror = m.w.onmessageerror = fail; men.push(m); }
      } catch (e) { fail(); }
    }
    return {
      warm() { if (!state) open(); }, add(j) { if (state === 2) return alone.add(j); wait.push(j); if (!state) open(); else try { deal(); } catch (e) { fail(); } return j; },
      step() { if (state !== 2 && ++quiet > 250) fail(); return state === 2 && alone.step(); }, /* 待つ間は、march が0.04秒ごとに呼ぶ */
      close() { leave(); wait.length = 0; if (state !== 2) state = 0; }, get men() { return men.length; },
    };
  }
  function* hunt(t) {
    t.desk.warm(); /* 編成を並べている間に、スレッドを用意する */
    const make = ids => { const r = now(around(t.picks, ids), scorers(t, ids)); return { b: r.real.b, k: r.combo, opt: { ...args({ ...r, plan: null, team: r.real.team, dealer: scorers(t, ids) }), lims: [r.id, ...r.b.allies.map(a => a.char)].map(i => i ? limOf(pins(i)) : undefined) } }; }, det = t.picks.some(i => DET.includes(i));
    const pool = SP.chars.map(c => c.id).filter(i => !t.picks.includes(i) && !A.locked(i) && !o.rank.skip.includes(i) && !(DET.includes(i) && det)).filter((i, n, l) => i !== DET[1] || !l.includes(DET[0])), calm = t.calm = {};
    for (const c of t.sum ? [] : pool.filter(B.isAtk)) { const x = make([c]); if (B.still(x, x.b.allies.findIndex(a => a.char === c))) (calm[duty(c)] ||= []).push(c); yield { rows: [], all: 0, todo: 0, part: 0 }; }
    /* だれを入れてもほぼ同じ人どうしは、先頭から順に使う組み合わせだけを残す（役割ごと） */
    const need = lacks(t), least = Math.min(t.free, need.length), l = [], tidy = add => Object.values(calm).every(m => m.every((c, j) => !j || !add.includes(c) || add.includes(m[j - 1])));
    (function go(i, add) { if (add.length === t.free) { if (need.filter(r => add.some(c => duty(c) === r)).length >= least && tidy(add)) l.push({ ids: add }); return; } for (let j = i; j < pool.length; j++) go(j + 1, [...add, pool[j]]); })(0, []);
    /* kin＝ほぼ同じ人どうしを替えた、ほかの組み合わせ */
    const some = (m, n) => n ? m.flatMap((c, j) => some(m.slice(j + 1), n - 1).map(x => [c, ...x])) : [[]], kin = add => Object.values(calm).reduce((a, m) => a.flatMap(ids => { const at = ids.map((c, j) => m.includes(c) ? j : -1).filter(j => j >= 0); return some(m, at.length).map(x => ids.map((c, j) => at.includes(j) ? x[at.indexOf(j)] : c)); }), [add]).filter(x => key(x) !== key(add)).map(ids => ({ ids }));
    l.forEach(x => { x.kin = kin(x.ids); });
    if (l.length) yield* B.board(l, x => make(x.ids), () => t.goal, t.desk); else yield { rows: [], all: 0, todo: 0, part: 0, rest: true };
  }
  /* 条件を見て、調べ始めるか、続きを調べる。欄を閉じている間と、ほかのページを見ている間は止める */
  function scout(s) {
    const t = asked(s); if (!open.has('team') || !t.free) return; if (!t.picks.includes(s.id)) return rk && march(); /* 入れた人を見ている間は、条件を比べない */
    const r = now(around(t.picks, []), t.aim), pt = facets(r), k = key([sorted(t.picks), t.aim, planKey({ ...r, b: r.real.b, team: r.real.team || [], dealer: t.aim }), t.sum, o.rank.role, o.rank.con, o.rank.skip]); if (rk && rk.key === k) return march();
    const p = rk, set = key([sorted(t.picks), t.aim, t.sum, o.rank.role, o.rank.con, o.rank.skip]), past = p && p.set === set && p.st && p.st.rest && p.st.rows.length, old = past ? { rows: p.st.rows, calm: p.calm } : p && p.set === set ? p.old : null, l = old ? Object.keys(pt).filter(n => pt[n] !== p.pt[n]) : [], why = old ? [...new Set([...past ? [] : p.why, ...l.length ? l : ['計算機の設定']])] : []; /* old＝変える前の順位（調べ直す間は、薄くして残す）。この欄の中の条件を変えたときは残さない */
    quit(); rk = { ...t, key: k, set, pt, old, why, desk: desk(), goal: STEP, st: null, timer: 0, on: t.on ? rk.on : null, hit: t.on ? rk.hit : [], wait: !!rk, own: t.picks.filter(i => { const k = flat(i === s.id ? r.combo : kept(i) || turn1(i)); return !(SPX.rot[i] || { l: [] }).l.some(x => flat(x.k) === k); }) }; rk.g = hunt(rk); march();
  }
  const comboOf = (s, i) => i === s.id ? s.combo : kept(i) || turn1(i); /* 順位の計算に使う、先に選んだキャラの技の回数 */
  /* ランキングに使う設定のうち、この欄の外で変える物。どれを変えて更新したかを画面に書くのに使う */
  const facets = r => { const l = [{ b: r.real.b, k: r.combo }, ...r.real.team || []].filter(Boolean).sort((p, q) => p.b.char - q.b.char), { mot, fx, ...x } = args({}); return { 凸の数: key(l.map(p => p.b.con)), モーティヴの共感: mot, 使う技: key([l.map(p => flat(p.k)), r.seq]), 敵: key(r.b.enemy), くわしい条件: key(x), 効果の数え方: key(fx) }; };
  const quit = () => { if (rk) { clearTimeout(rk.timer); rk.desk.close(); } };
  function march() {
    const t = rk; if (t.timer || t.bad || t.st && t.st.rest && !(t.goal > t.st.rows.length && t.st.all > t.st.rows.length)) return; let n = -1, at = 0;
    t.timer = setTimeout(function step() {
      if (rk !== t || !on() || !open.has('team')) { t.timer = 0; return; } if (job || duo && duo.c) { t.timer = setTimeout(step, 120); return; } /* 下の答えの計算を先にする */
      const z = performance.now(); try { do t.st = t.g.next().value; while (!t.st.rest && !t.st.hold && performance.now() - z < 30); } catch (e) { t.timer = 0; t.bad = true; t.desk.close(); paint(); throw e; }
      if (t.st.rest) t.desk.close(); t.timer = t.st.rest ? 0 : setTimeout(step, t.st.hold ? 40 : 0); if (t.st.rest || n !== t.st.rows.length + t.st.todo || z - at > 250) { n = t.st.rows.length + t.st.todo; at = z; paint(); }
    }, t.wait ? 350 : 30);
  }
  const paint = () => steady(() => { const e = $('g-team'); if (e) put(e, ranks()); const s = now(); document.querySelectorAll('.tie').forEach(e => put(e, tied(s, e.dataset.tk))); });
  /* ランキングは「凸の数」や「使う技」より上にあるので、行が増えたり減ったりすると、下で操作している欄が動く。最後に触った物（hand）が画面にあればそれを、なければ「凸の数」から下を、同じ位置に保つ。ブラウザの自動調整は、#g-in では切ってある（index.html の overflow-anchor） */
  let hand = null; const mid = e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }; for (const k of ['pointerdown', 'focusin']) addEventListener(k, e => { const t = e.target.closest && e.target.closest('#g-in button,#g-in select,#g-in input,#g-in summary'); hand = t && !t.closest('.tmg') ? t : null; }, true);
  function steady(f) {
    const a = $('g-team'), c = $('g-con'), e = grab && grab.on ? null : hand && hand.isConnected && mid(hand) ? hand : a && a.getBoundingClientRect().top < 0 && c.getBoundingClientRect().top < innerHeight ? c : null, y = e && e.getBoundingClientRect().top; f();
    const d = e && e.isConnected ? e.getBoundingClientRect().top - y : 0; if (d) scrollBy({ top: d, behavior: 'instant' });
  }
  const share = t => { const z = t.st, n = z ? z.rows.length : 0, goal = z && z.all ? Math.min(t.goal, z.all) : t.goal; return !z || !n ? 0 : n < goal ? (n + z.part) / goal * .6 : .6 + .4 * (1 - z.todo / (z.todo + z.rows.filter(r => r.fine).length + z.rows.filter(r => r.kin).length)); }; /* 順位の計算の進み（0〜1） */
  const held = t => t.old && t.old.rows.length && key(t.old.rows[0].x.ids) === key(t.st.rows[0].x.ids) ? '1位の編成は、変える前と同じです。' : '1位の編成が替わりました。';
  /* 「凸の数」「使う技」「くわしい条件」に出す案内：ここを変えると、上のランキングも変わる。k は con・use・opt。順位から入れた味方を見ている間は、その人の技は順位に関係しないので出さない */
  const tie = (s, k) => { const h = tied(s, k); return h ? `<div class="tie" data-tk="${k}">${h}</div>` : ''; };
  const PART = { con: ['凸の数', 'モーティヴの共感'], use: ['使う技'], opt: ['敵', 'くわしい条件', '効果の数え方'] }; /* 進み具合と結果は、変えた欄にだけ出す */
  function tied(s, k) {
    const t = rk; if (!t || t.bad || !open.has('team') || !asked(s).free || k === 'use' && !t.picks.includes(s.id)) return ''; const busy = !t.st || !t.st.rest, n = !busy && t.st.rows.length, mine = t.why.some(x => PART[k].includes(x)), who = k === 'use' && t.picks.length > 1 ? `${nm(s.id)}の技を` : k === 'con' && t.on ? `${t.picks.map(nm).join('と')}の凸の数を` : '';
    return `<span>${mine && busy ? `<b>上のランキングを更新しています…</b>${share(t) ? ` ${Math.round(share(t) * 100)}%` : ''}` : mine && n ? `<b>上のランキングに反映しました。</b>${held(t)}` : `${who}変えると、上のランキングも自動で更新されます。`}</span><button class="btn" data-gj="g-rank">ランキングを見る</button>`;
  }
  /* 組み合わせ ids を味方に入れる（null なら、入れる前に戻す）。だれのダメージを大きくするかも、比べたときと同じにそろえる（o.hit） */
  function seat(ids) {
    const t = rk, r = ids && t.st.rows.find(x => key(x.x.ids) === key(ids)); if (!t.picks.includes(now().id)) swap(now(), t.picks[0]);
    t.hit.forEach(([i, v]) => { if (v === undefined) delete o.hit[i]; else o.hit[i] = v; }); t.hit = []; t.on = ids; const al = around(t.picks, ids || []);
    if (ids) { const h = scorers(t, ids); [...t.picks, ...ids].forEach(i => { const on = h.includes(i); if (on === !!(i in o.hit ? o.hit[i] : B.isAtk(i))) return; t.hit.push([i, o.hit[i]]); if (on === B.isAtk(i)) delete o.hit[i]; else o.hit[i] = +on; }); o.who = 'all'; if (r.fine) { const l = [r.set.b.char, ...r.set.b.allies.map(a => a.char)]; plans.set(now(al).pk, { v: r.y.v, gear: Object.fromEntries(r.y.gear.filter(Boolean).map(g => [g.char, g])), none: r.y.none.map(i => l[i]) }); } } /* 調べ終えた答えは、そのまま使う */
    duo = null; save(); A.crew(al);
  }
  /* 「合計」に何を足すか。先に選んだ火力役と制圧役が全員「強くしたいキャラ」なら、短い名前で書く */
  const sumOf = (l, h) => l.filter(B.isAtk).length === h.length && h.every(B.isAtk) ? '火力役と制圧役の合計' : `${h.map(nm).join('と')}と、入れる火力役・制圧役の合計`;
  function teams(s) {
    const t = asked(s), l = t.picks, h = t.aim, need = lacks(t); if (!t.free) return ''; const even = l.filter(i => depth(s, i) && depth(s, i) === o.rank.met[i]), kept = l.filter(i => depth(s, i) !== conOf(i)), sole = h.length < 2;
    const aimed = (k, name, text) => `<button data-hs="${k}" aria-pressed="${(k === 'sum') === t.sum}"><b>${name}</b><small>${text}</small></button>`, roles = NEED.filter(r => o.rank.role[r]), CON = [['mix', '★5は無凸・★4は完凸'], ['0', 'すべて無凸'], ['6', 'すべて完凸']], out = o.rank.skip.filter(i => !l.includes(i)).length; /* out＝持っていないとして外した人数（先に選んだ人は数えない） */
    return `<div class="tmg">${det('team', `<span>ダメージが伸びる味方を探す</span><small>${t.on ? `${t.free}人を味方に入れました` : `空いた${t.free}枠に入れる候補を、ランキングで表示`}</small>`, () => `<div class="set"><h3>目的</h3><div class="aim" role="group" aria-label="味方を探す目的">${aimed('main', `${h.map(nm).join('と')}を強くする`, '主力や推しが決まっているとき。入れる味方のダメージは数えません。')}${aimed('sum', `${sumOf(l, h)}を伸ばす`, '2人以上で攻めるとき。入れる味方のダメージも足して比べます。')}</div></div>
      ${l.length > 1 ? `<div class="set"><h3>強くしたいキャラ</h3><div class="cons">${l.map(i => `<label style="--c:${A.COL[E.CM.get(i).el]}"><span>${nm(i)}<small>${duty(i)}</small></span><input class="sw" type="checkbox" data-hm="${i}"${h.includes(i) ? ` checked${sole ? ' disabled' : ''}` : ''}></label>`).join('')}</div><p class="note">オンにしたキャラのダメージ${t.sum ? 'に、これから入れる火力役・制圧役の分を足して' : 'で'}比べます（1人以上）。支援役や回復役も選べます。</p></div>` : ''}
      <div class="tmo">${det('skip', `<span>持っていないキャラを外す</span><small>${out ? `${out}人を外しています` : '全員が候補に入っています'}</small>`, () => `<p class="note">押したキャラは、候補に出なくなります。もう一度押すと戻ります。</p><div class="fcs skp" role="group" aria-label="候補から外すキャラ">${SP.chars.filter(x => !l.includes(x.id) && !A.locked(x.id)).map(x => `<button data-hx="${x.id}" aria-pressed="${o.rank.skip.includes(x.id)}" aria-label="${esc(x.n)}を外す" title="${esc(x.n)}" style="--c:${A.COL[x.el]}">${A.face(x.id)}</button>`).join('')}</div>`)}${det('teamopt', `<span>候補の条件を変える</span><small>${roles.length ? `${roles.map(r => `${r}役`).join('・')}を入れる` : '役割の指定なし'}、${CON.find(x => x[0] === o.rank.con)[1]}</small>`, () => `<div class="set"><h3>必ず入れる役割</h3><p class="note">オンにした役割が、1人以上いる編成だけを比べます。</p><div class="rls" role="group" aria-label="必ず入れる役割">${NEED.map(r => `<button data-hr="${r}" aria-pressed="${!!o.rank.role[r]}">${r}役</button>`).join('')}</div></div>
        <div class="set"><h3>候補の凸の数</h3><label class="f">持っている凸の数に近いもの${drop(CON, o.rank.con, 'data-hc="1"')}</label></div>`)}</div>
      ${need.length > t.free ? `<p class="note">空きは${t.free}人なので、${need.map(r => `${r}役`).join('、')}のうち${t.free}つがそろう組み合わせだけを比べます。</p>` : ''}${even.length || kept.length ? `<p class="note" data-hn>${even.length ? `候補と条件をそろえるため、先に選んだ${even.map(nm).join('と')}も完凸で計算しています。違うときは、下の「凸の数」で直せます。` : ''}${kept.length ? `${kept.map(nm).join('と')}は、「凸の数」で決めた深度のままです。` : ''}</p>` : ''}
      <div class="set"><h3>ランキングに使う設定</h3><p class="note">変えると、ランキングも自動で更新されます。</p><div class="uses">${[['con', '凸の数', l.map(i => [nm(i), (v => v === 6 ? '完凸' : v ? `${v}凸` : '無凸')(depth(s, i))])], ['use', '使う技', l.map(i => [nm(i), `${size(comboOf(s, i))}回`])], ['opt', 'くわしい条件', [['', A.enemyText() || Object.keys(o.fx).length || Object.keys(OPT).some(k => k !== 'mot' && o[k] !== OPT[k][1][0][0]) ? '変更あり' : '最初の設定']]]].map(([k, n, v]) => `<button data-hj="${k}" aria-label="${n}を変える（いまは${v.map(x => x.join('')).join('、')}）"><b>${n.replace('い条', 'い<wbr>条')}</b><small>${v.map(x => x[1]).join('・')}</small><u>変える</u></button>`).join('')}</div></div>
      <div id="g-team">${ranks()}</div>
      <button class="btn end" data-hb="shut">この項目を閉じる</button>`)}</div>`;
  }
  /* 順位の一覧。調べている間も、終わった分から出す */
  function ranks() {
    const t = rk, z = t && t.st; if (!t) return ''; if (t.bad) return '<p class="msg">計算の途中で止まりました。条件を変えると、調べ直します。</p>'; const rows = z ? z.rows : [], n = rows.length, all = open.has('all-team'), goal = z && z.all ? Math.min(t.goal, z.all) : t.goal, hold = t.timer && job, late = !!t.old && !(z && z.rest) && n < Math.min(5, t.old.rows.length), view = late ? t.old : { rows, calm: t.calm }, top = view.rows.length && view.rows[0].v; let head = -1; /* late＝新しい順位が5つそろうまで、前の順位を薄くして出す */
    const part = i => NEED.indexOf(duty(i)), row = (r, i) => {
      const k = HEADS.findIndex(h => r.v >= top * h[0]), h = k === head ? '' : `<li class="hd">${HEADS[head = k][1]}<small>${HEADS[k][2]}</small></li>`, ids = [...r.x.ids].sort((a, b) => part(a) - part(b) || a - b), alt = r.kin ? [] : Object.values(view.calm).map(m => [m.filter(c => ids.includes(c)), m.filter(c => !ids.includes(c))]).filter(x => x[0].length && x[1].length), kin = (r.kin || []).map(q => `${q.x.ids.filter(c => !ids.includes(c)).map(nm).join('と')} ${pct(q.v / top)}`);
      const sat = !!t.on && key(t.on) === key(r.x.ids); return `${h}<li><button data-ht="${r.x.ids.join()}" aria-pressed="${sat}"><span class="no"><b>${i + 1}<small>位</small></b><i>${i ? pct(r.v / top) : '100%'}</i></span><span class="tc n${t.free}">${ids.map(c => `<span style="--c:${A.COL[E.CM.get(c).el]}">${A.face(c)}<b>${nm(c)}</b></span>`).join('')}</span><span class="put">${sat ? '入れた' : '入れる'}</span>${alt.map(([a, b]) => `<small class="alt1">${a.map(nm).join('と')}の代わりに、${b.map(nm).join('・')}を入れても、ほぼ同じです</small>`).join('')}${kin.length ? `<small class="alt1">${ids.filter(c => r.kin.some(q => !q.x.ids.includes(c))).map(nm).join('と')}の代わり：${kin.join('、')}</small>` : ''}</button></li>`;
    };
    const busy = !z || !z.rest, text = !z || !n ? '組み合わせを比べています…' : n < goal ? `候補の${goal}編成のうち、${n}編成を調べました` : z.todo ? `順位を確かめています（あと${z.todo}編成）。順位が入れ替わることがあります` : '', why = t.why.map(x => `「${x}」`).join('と'), slow = t.aim.filter(i => helper(i) && !t.own.includes(i)); /* slow＝例の短い1周のまま主力にしている、支援役と回復役 */
    if (!busy && !n) return '<p class="msg">条件に合う組み合わせがありません。「候補の条件を変える」で役割を減らすか、「持っていないキャラを外す」で外したキャラを戻してください。</p>';
    const who = t.aim.map(nm).join('と');
    return `<div class="tmh" id="g-rank"><h3>${t.sum ? `${sumOf(t.picks, t.aim)}が大きい順` : `${both(t.aim)}が大きい順`}</h3><p class="msg" data-hd>${t.own.length ? `${t.own.map(nm).join('と')}は「使う技」で決めた回数、ほかの人は「ローテーション例」1周分` : '「ローテーション例」1周分'}の合計ダメージで比べています。${t.sum ? `足すのは、${who}と、入れる火力役・制圧役の分です。` : ''}<b>かかる時間は計算に入らないので、DPS（1秒あたりのダメージ）で見た最適編成とは限りません。</b>${t.sum ? '手順の長いキャラほど高く出ます。' : ''}</p>${slow.length ? `<div class="msg got" data-hu><b>${slow.map(nm).join('と')}の技は、サポート用の短い1周です。</b>アタッカーとして使うなら、「使う技」の「自分で決める」で回数を増やしてください。<div>${slow.map(i => `<button class="btn" data-hj="use" data-hi="${i}">${nm(i)}の使う技を変える</button>`).join('')}</div></div>` : ''}<p class="note">${t.on ? '' : '編成を選択することで、全員分の装備を確認できます。'}％は、1位と比べたダメージです。</p></div>
      ${t.on ? `<div class="msg got" role="status"><b>${t.on.map(nm).join('・')}を、味方に入れました。</b>ほかの編成を選択すると、入れ替わります。<div><button class="btn on" data-gj="g-out">全員の装備を見る</button><button class="btn" data-hb="back">入れる前に戻す</button></div></div>` : ''}${busy ? `<div class="go1" role="status">${why ? `<b>${why}の変更を反映しています</b>` : ''}<span>${hold ? '下の装備の計算を、先に進めています…' : text}</span><span class="pg"><i style="width:${Math.round(share(t) * 100)}%"></i></span></div>` : why ? `<p class="upd" role="status"><b>${why}の変更を反映しました。</b>${held(t)}</p>` : ''}
      ${late ? `<ol class="tms old" inert>${t.old.rows.slice(0, all ? 999 : 5).map(row).join('')}</ol>` : ''}${n && !late ? `<ol class="tms">${rows.slice(0, all ? 999 : 5).map(row).join('')}</ol>${n > 5 ? `<button class="btn" data-gm="team">${all ? '上位5編成だけにする' : `残り${n - 5}編成も見る`}</button>` : ''}${!busy && all && z.all > n ? `<button class="btn" data-hb="more">もう${Math.min(STEP, z.all - n)}編成調べる</button>` : ''}` : ''}
      ${!busy ? `<p class="note">${z.all > n ? `${z.all}通りのうち、上位に来そうな${n}編成` : `条件に合う${n}編成すべて`}の装備を調べました。</p>${det('teamhow', '<span>ランキングの見方</span>', () => `<ul class="how2"><li><b>DPSの順ではありません。</b>技の動作や交代にかかる時間を見ないので、同じダメージを短い時間で出せる編成でも、順位は上がりません。</li><li><b>3%以内の差は、気にしなくて大丈夫です。</b>計算の誤差や、実際の戦い方の違いで入れ替わります。</li><li><b>回復量、シールド量、ブレイクの早さは入りません。</b>${t.sum ? '回復役どうし、支援役どうしの順位は、合計への効果だけで決まります。' : `回復役どうし、制圧役どうしの順位は、${t.aim.map(nm).join('と')}の火力への効果だけで決まります。`}</li><li><b>味方の強化は、ずっと続く前提です。</b>「ローテーション例」にない技の強化も数えます。効果の短い支援役は、実際より上に出ることがあります。</li><li>装備は、編成ごとに全員分を探し直しています。持っていない装備も使います。</li><li>味方の技は、それぞれの「ローテーション例」の1周分です。</li>${t.sum ? '' : '<li>だれを入れてもほぼ同じ役は、1行にまとめています。1位に届きそうな行だけは1人ずつ調べ、いちばん高い人を出しています。</li>'}<li>全部の組み合わせを大まかに比べてから、上位に来そうな編成だけ、装備を最後まで調べています。</li></ul>`)}` : ''}`;
  }
  /* 凸の数：編成の全員の心象深度と、モーティヴの共感。どちらの選び方でも同じ場所に出す */
  function cons(s) {
    const l = [[s.id, s.b.con, 'con'], ...s.b.allies.map((a, i) => [a.char, a.con, `al.${i}.con`])].filter(x => x[0]);
    return `<div class="stp" id="g-con"><h3><i>3</i>凸の数<span>心象深度と、モーティヴの共感</span></h3><div class="cons">${l.map(([id, v, p]) => `<label style="--c:${A.COL[E.CM.get(id).el]}"><span>${nm(id)}</span>${drop(ROM.map((t, j) => [j, t]), v, `data-ge="${p}" aria-label="${nm(id)}の心象深度"`)}</label>`).join('')}</div><label class="f">${OPT.mot[0]}${s.full ? '（全員）' : `（${nm(s.id)}）`}${drop(OPT.mot[1], o.mot, 'data-go="mot"')}</label>${!s.full && l.length > 1 ? '<p class="note">味方のモーティヴの共感は、上の「変更」で決めます。</p>' : ''}${tie(s, 'con')}</div>`;
  }
  /* 味方の装備。探さずに固定するので、何を付けて計算しているかを見せ、ここで替えられるようにする */
  const armed = a => key([a.suit, a.rev, a.mot, a.ref, a.cats.filter(Boolean)].map(String)), std = a => armed(a) === armed(A.ally(a.char)); /* std＝装備が、選んだときのまま（おすすめ） */
  let past = null; /* 味方の装備を戻す前の状態 { was 戻す前, to 戻した後 } */
  function reset(s, i) { const l = s.b.allies.map((a, j) => a.char && (i === undefined || i === j) ? { ...A.ally(a.char), con: a.con } : a); past = { was: s.b.allies, to: key(l) }; A.rearm(l); }
  function mates(s) {
    const l = s.b.allies.map((a, i) => ({ a, i, c: E.CM.get(a.char) })).filter(x => x.a.char), off = l.filter(x => !std(x.a)), who = l => l.map(x => esc(E.shortName(x.c))).join('・'), me = E.CM.get(s.id), same = l.filter(x => x.c.el === me.el); if (!l.length) return '';
    const wear = a => [a.suit ? E.SM.get(a.suit).n : 'セットなし', a.mot ? `★${E.MM.get(a.mot).r} ${E.MM.get(a.mot).n}${a.ref > 1 ? `（共感${a.ref}）` : ''}` : 'モーティヴなし', a.rev ? E.RM.get(String(a.rev)).n : '啓示なし', ...a.cats.filter(Boolean).map(k => E.KM.get(k)[1])].filter(Boolean);
    return `<p class="ord"><b>${nm(s.id)}の装備だけを調べます。</b>味方の装備は変えずに、${!off.length && l.every(x => A.rec(x.a.char)[0]) ? '次のおすすめ装備（触媒はなし）' : '次の装備'}で計算します。</p>
      <div class="dts mgs">${l.map(({ a, i, c }) => det(`al${i}`, `<span>${esc(E.shortName(c))}<small>${wear(a).map(t => `<i>${esc(t)}</i>`).join('')}</small></span>`, () => A.mateForm(a, i, (t, p, list, v) => /\.con$/.test(p) ? '' : `<label class="f">${t}${drop(list.map(([k, n]) => [esc(k), esc(n)]), v ?? '', `data-ge="${p}"`)}</label>`) + (off.length > 1 && !std(a) ? `<div><button class="btn" data-gs="${i}">${esc(E.shortName(c))}だけおすすめに戻す</button></div>` : ''))).join('')}</div>${off.length ? '<div><button class="btn" data-gs="all">味方の装備をおすすめに戻す</button></div>' : past && past.to === key(s.b.allies) ? '<div><button class="btn" data-gs="undo">戻す前の味方の装備にする</button></div>' : ''}${A.catWarn([])}${same.length ? `<p class="note">${who(same)}は、${esc(E.shortName(me))}と同じ${E.EL[me.el]}属性です。味方が溜める共振は入らないので、共振の回数と1回の威力が実戦と違います。</p>` : ''}`;
  }
  /* 発動条件の判定を、効果ごとに直す欄 */
  function rules(s) {
    const N = { ...SLOT, cat: '触媒' };
    return `<p class="note">装備の効果は、使う技で発動できるものだけを数えます（○は数える、×は数えない）。ゲームと違うときや、敵の状態で決まる効果を数えたいときに直してください。直した内容は、ほかのキャラにも使います。</p><div><button class="btn" data-gb="auto"${Object.keys(o.fx).length ? '' : ' disabled'}>すべて自動に戻す</button></div>${B.list(s.b, s.combo, { ...args(s), fx: {} }).map(([k, l]) => `<div><h3>${N[k]}</h3>${l.map(([n, fx]) => fx.map(x => `<label class="rul"><span><b>${esc(n)}</b><small>${esc(x.f.c)}｜${esc(vText(x.f))}</small></span>${drop([['', `自動（${x.n > 0 ? x.f.m > 1 ? `${x.n}/${x.f.m}` : '○' : '×'}）`], ['1', 'いつも数える'], ['0', '数えない']], o.fx[x.key] ?? '', `data-gf="${x.key}" aria-label="${esc(`${n}：${x.f.c}`)}"`)}</label>`).join('')).join('')}</div>`).join('')}`;
  }

  /* ---- 答え ---- */
  const pct = v => `${(v * 100).toFixed(1)}%`, plus = v => (v < 0 ? '−' : '+') + pct(Math.abs(v)), nameOf = { suit: y => y.suit ? E.SM.get(y.suit).n : '部位ごとに別のセット', rev: y => E.RM.get(String(y.rev)).n, mot: y => y.mot ? `★${E.MM.get(y.mot).r} ${E.MM.get(y.mot).n}` : 'なし' };
  const miss = (y, x) => x.f.mis ? '属性が違う' : x.short || y.R.met[x.f.id] === false ? 'ステータスの条件に届いていない' : '', noted = (y, x) => x.n > 0 && !miss(y, x), notes = y => y.hits ? [...y.notes].sort((a, b) => (a.f.s === 'self') - (b.f.s === 'self')) : y.notes.filter(x => x.f.s !== 'allies'); /* hits＝味方のダメージで選んだとき。味方に掛かる効果を先に出す */
  const nth = i => { let n = 0; const l = now().line || []; return l.findIndex(x => (n += x[1]) > i) + 1; }; /* 出す順の i 回目（0から）が、並びの何番目の技か */
  /* 効果がどこに掛かったか。n が1未満は、順番がないので、掛かる割合で平均した物（夜明方と石灰岩） */
  const span = x => x.f.fixed ? '' : x.n > 0 && x.n < 1 ? `（一部の${x.each ? 'ヒット' : '技'}だけに掛かるので、平均${Math.max(1, Math.round(x.n * 100))}%で計算）` : x.each && x.hits ? `（${x.hits}ヒットだけ）` : x.stop ? `（${x.uses}回の技だけ）` : x.from > 0 || x.half ? `（${nth(x.from)}番目の技${x.half ? 'の途中' : ''}から）` : '';
  const why = (y, pre) => { const l = notes(y).filter(x => x.f.id.startsWith(pre) && noted(y, x)); return `<ul class="why">${l.map(x => `<li>${esc(x.f.c)}　<b>${esc(vText(x.f))}${x.f.m > 1 ? ` ×${x.n}` : ''}</b>${y.hits && x.f.s === 'self' ? '（本人だけ）' : ''}${span(x)}</li>`).join('') || '<li>この技では発動する効果がなく、ステータスだけで選ばれています</li>'}</ul>`; };
  /* 押すと性能の小窓（item.js）が開く名前 */
  const itOf = (k, y, n) => { const id = y[k], t = n || nameOf[k](y); return id ? A.it(`${k}:${id}${k === 'mot' ? `:${y.b.mot.ref}` : ''}`, t) : esc(t); };
  /* 候補の「部位ごとに別のセット」の中身。頭のサブはどのセットも同じなので、残り3部位だけ。同じ種類が重なれば ×2 と書く */
  const mix = b => { const n = new Map(); b.gear.forEach((g, i) => { const k = i && g.suit && E.SM.get(g.suit).sub[i]; if (k) n.set(k, (n.get(k) || 0) + 1); }); return `セット効果なし｜${[...n].map(([k, c]) => E.statName(k) + (/Pct$/.test(k) ? '%' : '') + (c > 1 ? `×${c}` : '')).join('・')}`; };
  function card(k, y) {
    const l = shown.list[k], top = shown.top, pin = k in shown.p, next = l.find(x => x[k] !== y[k]), more = open.has('all-' + k), b = y.b, sub = (g, i) => { const z = E.gearStat(g, i); return z.length ? E.statText(...z[z.length - 1]) : ''; };
    const small = k === 'mot' ? y.mot ? `共感${b.mot.ref}` : '' : k === 'suit' ? [y.suit && '4部位', A.study(b)].filter(Boolean).join('・') : k === 'rev' && y.rev ? `研究${+b.rev.st || 0}` : '';
    const body = k === 'suit' && !y.suit ? `<ul class="why">${b.gear.map((g, i) => `<li>${A.slots[i]}　<b>${g.suit ? A.it(`suit:${g.suit}`, E.SM.get(g.suit).n) : 'なし'}（${sub(g, i)}）</b></li>`).join('')}<li>セット効果はありません。かっこ内が同じなら、別のセットでも同じ値です</li></ul>` : why(y, { mot: 'my_m', suit: 'my_s', rev: 'my_r' }[k]);
    return `<div class="sl" id="g-${k}"><h3>${SLOT[k]}${pin ? `<em>固定中</em><button data-gx="${k}">固定を外す</button>` : ''}</h3><p class="nm">${itOf(k, y)}${small ? `<small>${small}</small>` : ''}</p>${body}${next ? det(`alt-${k}`, `<span>${pin ? 'ほかの候補' : '持っていないとき'}</span><small>${esc(nameOf[k](next))} <b>${pct(next.v / top)}</b></small>`, () => `<p class="note">持っている物を押すと固定し、残り${shown.full ? '（ほかの人の装備も）' : ''}を選び直します。％は、全部の中の1位と比べたダメージです。${shown.full ? 'ほかの人の装備は、上の答えのままで比べています。' : ''}「性能」を押すと、効果の説明が出ます。</p><div class="alt">${l.slice(0, more ? 99 : 6).map(x => `<div class="ln"><button class="bar${x[k] === y[k] ? ' cur' : ''}" data-gv="${k}" data-id="${esc(x[k])}"><span>${esc(nameOf[k](x))}</span><span class="num">${pct(x.v / top)}</span>${k === 'suit' && !x.suit ? `<small>${esc(mix(x.b))}</small>` : ''}<i style="--w:${x.v / top * 100}%"></i></button>${x[k] ? itOf(k, x, '性能').replace('<button', `<button aria-label="${esc(nameOf[k](x))}の性能"`) : ''}</div>`).join('')}${l.length > 6 ? `<button class="bar more" data-gm="${k}">${more ? '上位だけにする' : `残り${l.length - 6}件も見る`}</button>` : ''}</div>`) : ''}</div>`;
  }
  let was = ['', 0]; const peak = b => ({ ...b, rev: { ...b.rev, add: b.rev.add.map(([k, n]) => [k, k ? SP.ench[k].length - 1 : n]) } }), rated = (s, f) => B.rate(f(s.real.b), s.combo, { ...args(s), team: s.real.team && s.real.team.map(p => p && { ...p, b: s.full ? f(p.b) : p.b }) }).v;
  const base = s => { const k = shown.j + key([wearOf(s.real.b), s.real.team && s.real.team.map(p => p && wearOf(p.b))]); if (was[0] !== k) was = [k, rated(s, s.full ? peak : b => b)]; return was[1]; }; /* 計算機に入っている装備のときの、攻撃役のダメージの合計。全員分を選ぶときは、追記を最大にそろえた値 */
  const line = (f, n, w) => `<li><b>${esc(vText(f))}</b><small>${esc(f.from)}｜${esc(f.c)}${f.m > 1 ? `（最大${f.m}）` : ''}${f.d ? `｜${f.d}秒` : ''}${w ? `｜${w}` : ''}</small></li>`;
  const ranked = (s, y) => s.full ? [...y.hits].sort((a, b) => b.v - a.v) : y.hits, aim = (s, y) => ranked(s, y).map(h => nm(h.id)).join('と');
  /* 合計の下の、攻撃役が2人以上のときの1人ずつのダメージ。計算が終わるまでは名前だけを出して、高さをそろえる */
  function each(s, y) {
    const l = y ? y.hits ? ranked(s, y) : [] : s.team ? (s.full ? s.dealer : crewOf(s).filter(i => i !== s.id && B.isAtk(i))).map(id => ({ id })) : [];
    return l.length > 1 ? `<ul class="prt">${l.map(h => `<li><small>${duty(h.id)}</small><span>${nm(h.id)}</span><b>${h.v === undefined ? '―' : fmt(h.v)}</b></li>`).join('')}</ul>` : '';
  }
  /* 答えが、計算機に入っている装備より低くなる理由。計算機の共感が、探すときの共感（best.js の mots と同じ決め方）より高いか、答えの方だけに条件が付いているとき */
  function low(s) {
    const most = id => { const m = E.MM.get(id); return o.mot === 'max' || o.mot === 'mix' && m.r < 5 ? m.p.length : 1; }, l = [s.real.b, ...s.full ? s.real.team.filter(Boolean).map(p => p.b) : []];
    return [o.mot !== 'keep' && l.some(b => b.mot.id && b.mot.ref > most(b.mot.id)) && 'モーティヴの共感が計算機より低い', +o.ult && '必殺チャージ効率の下限', (s.full ? s.held : Object.keys(shown.p)).length && '装備の固定'].filter(Boolean);
  }
  /* 合計の下の説明 [何の合計か, 補足]。共振は、選ぶときの合計に入っている。計算し直す間も割合が100%を超えないように、合計は同じ結果から出す */
  function sum(s, y) {
    if (y.hits) {
      const d = y.v / (base(s) || y.v) - 1, l = d < 0 ? low(s) : [];
      return [`${aim(s, y)}の${y.hits.length > 1 ? '合計' : ''}ダメージ`, Math.abs(d) > 5e-4 ? `計算機に入っている装備より ${plus(d)}${l.length ? `<small>低い理由：${l.join('、')}</small>` : ''}` : '&nbsp;'];
    }
    const n = y.steps ? y.rn : B.reso(y.R, s.combo), t = y.v, r = y.steps ? y.rs : y.R.res.exp * n; return r > 0 && t > 0 ? [`技${size(s.combo)}回と共振${A.tm(n)}回の合計ダメージ`, `（共振の割合 ${Math.round(r / t * 100)}%）`] : [`使う技${size(s.combo)}回の合計ダメージ`, ''];
  }
  function out(s) {
    const c = E.CM.get(s.id), name = esc(E.shortName(c)), y = shown && shown.cur.best, free = shown && !(s.full ? s.held : Object.keys(shown.p)).length, wait = !!job, ok = y && !wait, no = !some(s.combo), [what, more] = y ? sum(s, y) : ['&nbsp;', '&nbsp;'];
    $('g-top').style.setProperty('--pt', A.art(s.id)); $('g-top').setAttribute('aria-busy', wait); $('g-ans').classList.toggle('wt', wait);
    put($('g-top'), `<h2>${s.full ? `${crewOf(s).length}人の最適装備` : `${name}の最適装備`}</h2><p class="big">${y ? fmt(y.v) : '―'}</p><p>${what}</p>${each(s, y)}${more ? `<p>${more}</p>` : ''}<div class="st">${wait ? `<span>${job[0] === 'p' ? `${crewOf(s).length}人の装備を調べています` : shown ? '計算し直しています' : '計算しています'}… ${Math.round(at * 100)}%</span><span class="pg"><i style="width:${at * 100}%"></i></span>` : no ? '<span>「使う技」の＋を押すと、計算を始めます</span>' : ok ? free ? '<b>調べた組み合わせの中で1位</b>' : `<b>1位の${pct(y.v / shown.top)}</b><button data-gb="free">1位の装備に戻す</button>` : ''}</div>`);
    bar(s, y, wait);
    if (!shown) return put($('g-ans'), no || wait ? '' : bad ? '<p class="msg">計算の途中で止まりました。キャラを選び直しても止まるときは、「出典と注意」のお問い合わせから知らせてください。</p>' : '');
    if (!y) return put($('g-ans'), `<p class="msg">${+o.ult ? `必殺チャージ効率${Math.round(o.ult * 100)}%以上になる組み合わせがありません。「くわしい条件」で下限を下げてください。` : 'この技の組み合わせには、ダメージの出る技がありません。'}${free ? '' : '固定を外すと見つかることがあります。'}</p>${free ? '' : '<div class="row"><button class="btn" data-gb="free">固定を全部外す</button></div>'}`);
    const same = s.full ? fits(s, y) : wearOf(s.b) === wearOf(y.b), back = undo && undo.id === s.id && (undo.all ? s.full && undo.to === key(crewOf(s).sort()) && same : !s.full && wearOf(s.b) === undo.to), cats = y.b.cats, aided = y.hits && !y.hits.some(h => h.id === s.id), /* aided＝本人のダメージを数えていない */ off = notes(y).filter(x => !noted(y, x));
    put($('g-ans'), `${s.full ? four(s, y) : helper(s.id) ? lead(s) : ''}<div>${card('mot', y)}${card('suit', y)}${card('rev', y)}
      <div class="sl" id="g-ench"><h3>啓示の追記</h3><ul class="add">${y.b.rev.add.filter(a => a[0]).map(([k, n]) => `<li>${A.it(`ench:${k}`, A.enchLabel(k, n))}</li>`).join('')}</ul><p class="why">どれも最大の段階の値です${aided ? `。味方のダメージが同じになる物の中から、${name}の必殺チャージ効率とダメージで選んでいます` : ''}</p></div>
      <div class="sl" id="g-cat"><h3>触媒</h3>${cats.map(k => `<p class="nm">${A.it(`cat:${k}`, E.KM.get(k)[1])}</p>${why(y, `cat_${k}_`)}`).join('') || `<p class="nm">なし</p><p class="why">${o.cat === 'find' ? `${aided ? '味方の' : ''}ダメージが伸びる物がないか、味方の触媒でパワーを使い切っています` : '計算機で、触媒を選んでいません'}</p>`}</div></div>
      <div class="row">${same ? '<a class="btn on" href="#calc">計算機で見る</a>' : '<button class="btn on" data-gb="wear">' + (s.full ? `${crewOf(s).length}人の装備を計算機に入れる` : 'この装備を計算機に入れる') + '</button>'}${back ? '<button class="btn" data-gb="undo">入れる前の装備に戻す</button>' : ''}<button class="btn" data-gb="card">画像で保存・共有</button></div>${same ? `<p class="note">計算機に、${s.full ? `${crewOf(s).length}人の` : 'この'}装備と使う技が入っています。下の「数えなかった効果」は、計算機でもオフにしています。${s.full ? '味方の装備の効果も、発動できる分だけにしています。' : ''}${Object.keys(s.seq).length ? '<b>計算機は技の順番を見ないので、合計はここより大きくなることがあります。</b>' : ''}</p>` : ''}
      <div class="dts">${y.hits ? det('ult', `<span>必殺チャージ効率の目安</span><small>${name} ${rate0(y.eff)}</small>`, () => ults(s, y)) : ''}${det('cmp', '<span>計算機に入っている装備と比べる</span>', () => { const a = rated(s, b => b), t = rated(s, b => b.rev.id ? peak(b) : b); return `<ul class="cl2"><li><span>計算機に入っている${s.full ? `${crewOf(s).length}人の` : ''}装備</span><b>${fmt(a)}</b></li>${t > a * 1.0005 ? `<li><span>その追記だけを最大にした場合</span><b>${fmt(t)}</b></li>` : ''}<li><span>上の装備</span><b>${fmt(y.v)}（${a ? plus(y.v / Math.max(a, t) - 1) : '―'}）</b></li></ul><p class="note">何も変えていなければ、計算機にはおすすめ装備が入っています。発動できない効果を外して比べるので、計算機の表示とは値が違うことがあります。％は、${t > a * 1.0005 ? '追記を最大にそろえた場合との差' : '計算機の装備との差'}です。モーティヴの共感が、計算機と「凸の数」で違うときは、その分の差も入ります。</p>`; })}
      ${det('off', `<span>数えなかった効果</span><small>${off.length}件</small>`, () => `<ul class="fxs off">${off.map(x => line(x.f, 0, miss(y, x) || (x.by === 0 ? '数えない設定' : x.never ? x.wait || 'この順番では、どの技にも掛からない' : x.w ? `足りない物：${esc(x.w)}` : ''))).join('') || '<li>なし</li>'}</ul>`)}
      ${det('how', '<span>この計算の前提</span>', () => y.hits ? how(s, c) : `<ul class="how2"><li>このサイトの計算結果です。計算機に最初から入っているおすすめ装備とは別のものです。</li><li>装備セット16種（部位ごとに別のセットも含む）、啓示29種、追記、${esc(c.cl)}のモーティヴ、触媒の組み合わせを調べます。装備と啓示のレベル、レア度、研究段階は、計算機の設定のままです（最初の研究段階は、装備も啓示も最大の5です）。</li>${Object.keys(s.seq).length ? seqd(s) : '<li><b>見るのは技の回数だけで、順番と時間は見ません。</b>数えた効果は、使う技の全部に掛かるとみなします（触媒の「夜明方」と、スキルを8回以上使うときの「石灰岩」だけは、掛かる割合の平均で計算します）。発動する前や、効果が切れてから出す技があるときは、実際より大きくなります。「使う技」の「自分で決める」で順番を決めると、発動する前の技には掛けずに計算します。</li>'}<li><b>共振ダメージも入れて選びます。</b>回数は、使う技で溜まる量を、敵のゲージの大きさで割って出します。${name}が1人で溜めた場合の値です。同じ属性の味方が溜める分は入りません。パリィで溜まる分は、使う技に「パリィ」を入れたときだけ入ります（<a href="#rules-res">共振のしくみ</a>）。</li><li><b>味方の装備は探しません。</b>「味方」に出ている装備のまま計算します。最大にするのは${name}のダメージだけなので、味方の装備まで探すと、火力役の味方にも支援用の装備を付ける答えになるためです。</li><li>キャラ自身と味方の効果は、計算機の「発動中の効果」の設定を使います。</li><li>凸は、ダメージやステータスを上げる効果だけを計算に入れます。必殺技などのヒットが増える分と、ゲージが早く溜まる分は入りません。ローテーション例の回数は、凸を変えても同じです。</li><li>ローテーション例は、攻略サイトや動画をもとにした1周分です。根拠は、<a href="#calc-moves">計算機の「回数の根拠と注意」</a>にあります。</li><li>計算機の「何を変えると伸びるか」は、替える装備の効果がすべて発動した場合の比較です。ここの順位とは違うことがあります。</li></ul>`)}</div>`);
  }
  /* 支援・回復役の、答えの上の説明。まとめて選ぶボタンもここに出す */
  function lead(s) {
    const n = nm(s.id), role = /回復/.test(E.CM.get(s.id).role) ? '回復' : '支援', p = pals(s).join('と'), done = duo && duo.to === key(s.b.allies), btn = `<button class="btn" data-gb="duo"${job || duo && duo.c ? ' disabled' : ''}>${duo && duo.c ? `選んでいます… ${Math.round(duo.at * 100)}%` : `${p}の装備もまとめて選ぶ`}</button>`;
    if (!s.team) return `<p class="msg"><b>${n}は${role}役です。</b>いまは${n}本人のダメージだけで選んでいて、味方を強くする効果や回復量は入りません。${aims(s).length ? '「装備の目的」で「味方を強くする」を押すと、その人たちのダメージが大きくなる装備を選びます。' : '味方に火力役か制圧役を入れると、その人のダメージが大きくなる装備を選びます。'}</p>${aims(s).length ? '' : '<div class="row"><button class="btn on" data-gp="0">味方を選ぶ</button></div>'}`;
    return `<p class="msg"><b>${aims(s).join('と')}のダメージで選んだ、${n}の装備です。</b>${!p ? '回復量とシールド量は入りません。' : done ? `${p}の装備も一緒に選び、「味方」に入れました。` : `${p}は、「味方」に出ている装備のままです。同じ効果は重ならないので、まとめて選ぶ方が大きくなることがあります。`}</p>${p && (!done || duo.was) ? `<div class="row">${done ? '<button class="btn" data-gb="unduo">まとめて選ぶ前の味方の装備に戻す</button>' : btn}</div>` : ''}`;
  }
  const rate0 = v => `${Math.round(v * 100)}%`;
  function ults(s, y) {
    const l = [{ id: s.id, eff: y.eff, need: shown.cur.need }, ...y.hits.filter(h => h.id !== s.id)], w = n => n > 5 ? '500%超' : n > 0 ? `${Math.ceil(n * 100 - 1e-9)}%` : '不要';
    return `<ul class="cl2">${l.map(h => `<li><span>${nm(h.id)}</span><b>${rate0(h.eff)}</b></li><li class="sub"><span>必殺技を1周に1回出すには</span><b>${w(h.need[1])}</b></li><li class="sub"><span>2周に1回なら</span><b>${w(h.need[0])}</b></li>`).join('')}</ul><p class="note">使う技で溜まる必殺技ゲージから出した目安です。攻撃した本人には「回復量×必殺チャージ効率」、ほかの3人には回復量の50%が入るとして計算しています。技の回復量は解析データの値で、実機では確かめていません。必殺技の回数は「使う技」の回数のままなので、溜まるのが早くなる分は、上のダメージに入っていません。</p>`;
  }
  /* 編成の全員の答え。押すと、その人の追記と候補を下に出す。並びは、だれを選んでいても同じ（攻撃役のダメージの大きい順、支援・回復役の番号順） */
  function four(s, y) {
    const { gear, none } = shown.plan, hit = Object.fromEntries(y.hits.map(h => [h.id, h.v])), l = Object.keys(gear).sort((a, b) => (hit[b] || 0) - (hit[a] || 0) || a - b), g = { ...gear, [s.id]: y.b }, row = (t, v) => `<small><u>${t}</u>${v}</small>`, mots = l.map(i => g[i].mot.id).filter(Boolean), twin = [...new Set(mots.filter((m, i) => mots.indexOf(m) !== i))];
    return `<p class="msg"><b>${aim(s, y)}のダメージで選んだ、${l.length}人の装備です。</b>押すと、その人の追記と「持っていないとき」の候補が下に出ます。</p><div class="four">${l.map(i => { const b = g[i], n = E.suitOf(b), p = Object.keys(pins(i)).length; return `<button data-gc="${i}" aria-pressed="${i === s.id}" style="--c:${A.COL[E.CM.get(i).el]}">${A.face(i)}<span><b>${nm(i)}${p ? '<em>固定中</em>' : ''}${hit[i] ? `<i>${fmt(hit[i])}</i>` : ''}</b>${none.includes(i) ? `<small class="bad">必殺チャージ効率${Math.round(o.ult * 100)}%以上にはできないので、下限なしで選んでいます</small>` : ''}${row('モーティヴ', b.mot.id ? `★${E.MM.get(b.mot.id).r} ${esc(E.MM.get(b.mot.id).n)}` : 'なし')}${row('装備セット', esc(n ? E.SM.get(n).n : '部位ごとに別のセット'))}${row('啓示', esc(b.rev.id ? E.RM.get(String(b.rev.id)).n : 'なし'))}${b.cats.length ? row('触媒', b.cats.map(k => esc(E.KM.get(k)[1])).join('・')) : ''}</span></button>`; }).join('')}</div>${twin.length ? `<p class="note">${twin.map(m => `「${esc(E.MM.get(m).n)}」`).join('と')}を、2人以上が付けています。足りないときは、片方のキャラを押して「持っていないとき」から別の物を選んでください。</p>` : ''}<h3 class="one">${nm(s.id)}の装備</h3>`;
  }
  /* 味方の効果の数（best.js の al）を、計算機の名前（al0_…。数字は味方の枠の番号）にする。id を計算するとき、id がいた枠には、いま計算しているキャラが入る */
  const seated = (s, id, al) => Object.fromEntries(s.b.allies.flatMap((a, i) => Object.entries(al[a.char === id ? s.id : a.char] || {}).map(([k, n]) => [`al${i}_${k}`, n])));
  /* 計算機と味方の枠に、全員の答えが入っているか */
  const fits = (s, y) => [s.real.b, ...s.real.team.filter(Boolean).map(p => p.b)].every(b => { const g = b.char === s.id ? y.b : shown.plan.gear[b.char], f = x => key([x.gear, x.rev, x.mot, x.cats.filter(Boolean)]); return g && f(b) === f(g); });
  /* 順番を決めたときの前提 */
  const seqd = s => `<li><b>${s.team ? `${Object.keys(s.seq).map(nm).join('と')}の` : ''}技は、${s.told.length ? s.told.length < Object.keys(s.seq).length ? '決めた順番か、例の' : '例の' : '決めた'}順番で計算します。</b>戦闘開始から1回だけその順に出すとみなし、本人の装備の効果を、発動した後の技だけに掛けます。「発動すると」はその技から、「命中すると」は次のヒットから数えます（同じ技の残りのヒットにも掛かります）。共振は、ゲージを溜めた技の時点のステータスで計算します。</li><li>効果が切れる時間は見ません。切れた後に出す技があるときは、実際より大きくなります。くり返して戦うときは、前の周の効果が残っている分、実際より小さくなることがあります。</li><li>キャラ自身の効果と、味方から受ける効果は、順番に関係なく、技の全部に掛かるとみなします。</li>`;
  const how = (s, c) => `<ul class="how2"><li>このサイトの計算結果です。計算機に最初から入っているおすすめ装備とは別のものです。</li>${s.full ? `<li><b>${crewOf(s).length}人の装備を、1人ずつ順番に選び直し、だれも替わらなくなるまで続けます。</b>人の間で触媒、セット、啓示を入れ替えることも試します。全部の組み合わせは多すぎて調べきれないので、1〜2%高い組み合わせが残っていることがあります。</li><li><b>${custom(s) ? '「強くしたいキャラ」が' : '火力役も制圧役も'}、1周ずつ技を出したときの合計です。</b>時間の長さの違いは入りません。共振の回数は、それぞれが1人で溜めた場合の値です。</li>` : ''}<li>${custom(s) ? `<b>大きくするのは、「強くしたいキャラ」に選んだ${both(s.dealer)}です。</b>ほかの人のダメージは入れません。人数を増やすほど、味方を強くする装備は選ばれにくくなります。` : `<b>大きくするのは、${s.full ? '編成' : '味方'}の火力役と制圧役のダメージの合計です。</b>4人の合計にすると、支援役にも自分のダメージを上げる装備が付き、火力役のダメージが下がるためです。`}合計が同じになる物は、必殺チャージ効率、${s.full ? custom(s) ? '選んでいない人の本人' : '支援・回復役の本人' : nm(s.id)}のダメージの順で選びます。</li><li>装備の効果は、付けた人の技で発動でき、付けた人のステータスが条件に届くものだけを数えます。同じ効果は、2人が付けても1つ分です。2人分が重なるかは、実機で確かめていません。</li><li><b>回復量、シールド量、被ダメージは見ません。</b>生き残るための装備は、別に考えてください。</li><li><b>必殺チャージ効率を上げる効果は、低く出ます。</b>必殺技を早く撃てる分が入らないためです。「必殺チャージ効率の目安」と見比べてください。</li>${Object.keys(s.seq).length ? seqd(s) : ''}<li><b>${Object.keys(s.seq).length ? 'ほかの人の技と、味方に付く効果は、回数だけを見ます。</b>' : '見るのは技の回数だけで、順番と時間は見ません。</b>'}数えた効果は、${s.full ? '編成' : '味方'}の技の全部に掛かるとみなします。発動する前や、効果が切れてから出す技があるときは、実際より大きくなります。触媒には、20秒で切れるものがあります。</li><li>${s.full ? '選んでいないキャラ' : '味方'}の技は、それぞれの「ローテーション例」の1周分です。味方のレベル、スキルレベル、追記は、そのキャラを計算機で開いたときの設定を使います。</li><li>凸は、ダメージやステータスを上げる効果だけを計算に入れます。必殺技などのヒットが増える分と、ゲージが早く溜まる分は入りません。ローテーション例の回数は、凸を変えても同じです。</li><li>装備セット16種（部位ごとに別のセットも含む）、啓示29種、追記、${s.full ? 'そのキャラが使える' : `${esc(c.cl)}の`}モーティヴ、触媒の組み合わせを調べます。</li></ul>`;
  /* 画面下の帯（スマホ）。答えが見えていれば、上へ戻るボタンにする */
  let seen = false;
  const bar = (s, y, wait) => put($('g-bar'), `<div><span>${wait ? `計算しています… ${Math.round(at * 100)}%` : s.full ? `${crewOf(s).length}人の最適装備` : `${esc(E.shortName(E.CM.get(s.id)))}の最適装備`}</span><b>${y ? s.full ? fmt(y.v) : esc(nameOf.suit(y)) : '―'}</b></div><button data-gj="${seen ? 'g-in' : 'g-out'}"${seen || wait ? '' : ' class="on"'}>${seen ? '条件を変える' : '結果を見る'}</button>`);
  if (window.IntersectionObserver) new IntersectionObserver(l => { const v = l[l.length - 1].isIntersecting; if (v !== seen) { seen = v; if (on()) draw(); } }, { rootMargin: '0px 0px -45% 0px' }).observe($('g-out'));
  function draw() {
    if (!on()) return stop(); const s = now(); if (level(s)) return; /* 深度をそろえると、そこで描き直しが済む */ tick(s); scout(s);
    const e = hold && $('g-' + hold), y = e && e.getBoundingClientRect().top; steady(() => inputs(s)); out(s);
    if (e && e.isConnected) { scrollBy({ top: e.getBoundingClientRect().top - y, behavior: 'instant' }); if (!job) hold = ''; }
  }

  /* ---- 操作 ---- */
  const root = $('gear'), to = e => e && e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  function pin(id, k, v) { const p = { ...o.pin[id] }; if (v === undefined) delete p[k]; else p[k] = v; if (Object.keys(p).length) o.pin[id] = p; else delete o.pin[id]; open.delete(`alt-${k}`); hold = k; save(); draw(); to($(`g-${k}`)); }
  /* キャラを替える。まとめて選んだ後なら、いままでのキャラの答えも味方の枠に入れて、同じ編成の答えを続けて見られるようにする */
  function swap(s, id) {
    mark = -1; if (s.rows) { o.seq[s.id].l = s.rows; save(); }
    if (s.full) { if (some(s.raw) && flat(s.raw) !== flat(turn1(s.id))) moves[s.id] = s.raw; else delete moves[s.id]; A.take(id); if (moves[id] && !ordered(id)) A.combine(moves[id]); return; } /* 自分で決めた回数を引き継ぐ */
    const y = s.team && !job && duo && duo.to === key(s.b.allies) && s.b.allies.some(a => a.char === id) && helper(id) && shown && shown.cur.best; duo = null; A.take(id); if (!y) return;
    const n = now(), b = y.b; A.rearm(n.b.allies.map(a => a.char === s.id ? { ...a, suit: y.suit, rev: b.rev.id, mot: b.mot.id, ref: b.mot.ref, cats: b.cats } : a)); duo = { was: null, to: key(A.setup().b.allies) }; draw();
  }
  root.addEventListener('change', e => {
    const t = e.target, d = t.dataset; if (d.gz) { o.line = t.checked ? '1' : '0'; save(); return draw(); } if (d.gq) { const s = now(), q = o.seq[s.id]; mark = -1; if (t.checked) return lay(s, q && q.l.length ? fit(s.id, q.l, s.combo) : first(s.id, s.combo)); own = s.id; q.on = 0; q.l = s.rows; save(); return A.combine(s.combo); } if (d.ge) return A.edit(d.ge, t.value, t); if (d.gh) { const s = now(); return deal(crewOf(s), t.checked ? [...s.dealer, d.gh] : s.dealer.filter(i => i !== d.gh)); }
    if (d.hm) { const s = now(), { picks, aim } = asked(s); return deal(picks, t.checked ? [...aim, d.hm] : aim.filter(i => i !== d.hm)); }
    if (d.hc) { o.rank.con = t.value; save(); return draw(); }
    if (d.go) o[d.go] = t.value; else if (d.gf) { if (t.value === '') delete o.fx[d.gf]; else o.fx[d.gf] = +t.value; } else return; save(); draw();
  });
  root.addEventListener('toggle', e => { const d = e.target.dataset; if (!d || !d.gk || open.has(d.gk) === e.target.open) return; open[e.target.open ? 'add' : 'delete'](d.gk); draw(); }, true);
  root.addEventListener('click', e => {
    /* 折りたたみは自分で開閉する。ブラウザに任せると、開いた合図（toggle）が届く前に描き直しが入ったとき、閉じてしまう */
    const h = e.target.closest('summary'); if (h) { const k = h.parentNode.dataset.gk; e.preventDefault(); open[open.has(k) ? 'delete' : 'add'](k); return draw(); }
    const t = e.target.closest('button'); if (!t || t.disabled) return; const d = t.dataset, s = now();
    if (d.gc) { if (d.gc !== s.id) { own = ''; swap(s, d.gc); } }
    else if (d.gp) A.openPick(d.gp === 'main' ? 'main' : +d.gp);
    else if (d.hs) { o.rank.by = d.hs; save(); draw(); }
    else if (d.hr) { o.rank.role[d.hr] = o.rank.role[d.hr] ? 0 : 1; save(); draw(); }
    else if (d.hx) { const l = o.rank.skip, i = l.indexOf(d.hx); if (i < 0) l.push(d.hx); else l.splice(i, 1); save(); draw(); }
    else if (d.ht) { const l = d.ht.split(','); if (!(rk.on && key(rk.on) === key(l))) seat(l); }
    else if (d.hb === 'back') seat(null);
    else if (d.hb === 'shut') { open.delete('team'); draw(); const e = document.querySelector('.tmg'); e.scrollIntoView(); e.querySelector('summary').focus({ preventScroll: true }); }
    else if (d.hj) { const l = asked(s).picks, i = d.hi || (l.includes(s.id) ? s.id : l[0]); if (d.hj === 'opt') open.add('opt'); if (d.hj === 'use' && i !== s.id) { own = ''; swap(s, i); } draw(); $('g-' + d.hj).scrollIntoView(); } /* 「ランキングに使う設定」から、その欄へ */
    else if (d.hb === 'more') { rk.goal = rk.st.rows.length + STEP; march(); paint(); }
    else if (d.mall) A.mall(d.mall);
    else if (d.tool) A.tool(d.tool);
    else if (d.gr) { if (+d.gr === s.ex) return; if (s.ex < 0 && some(s.combo)) mine[s.id] = s.combo; if (s.rows) { o.seq[s.id] = { on: 2, l: s.rows }; save(); } mark = -1; own = ''; A.combine(s.l[d.gr].k); }
    else if (d.gn) { mark = +d.gn === mark ? -1 : +d.gn; draw(); }
    else if (d.gl && s.rows[mark]) { const l = s.rows.map((x, i) => [x[0], x[1], i === mark]), n = +d.gl, x = l[mark]; if (!n) x[1]--; else { l[mark] = l[mark + n]; l[mark + n] = x; } lay(s, l); const e = root.querySelector('.ods [aria-pressed=true]'); if (e) to(e); }
    else if (s.rows && (d.ga || d.gd)) {
      const l = s.rows.map((x, i) => [x[0], x[1], i === mark]), i = d.ga || d.gd, x = l[mark]; if (d.ga) { if (x) { x[2] = false; l.splice(mark + 1, 0, [i, 1, true]); } else l.push([i, 1]); } else { const j = x && x[0] === i ? mark : l.findLastIndex(y => y[0] === i); if (j < 0) return; l[j][1]--; } lay(s, l);
    }
    else if (d.ga || d.gd) { const i = d.ga || d.gd, k = { ...s.combo }, n = (k[i] || 0) + (d.ga ? 1 : -1); if (n > 0) k[i] = n; else delete k[i]; own = s.id; A.combine(some(k) ? k : {}); }
    else if (d.gs === 'undo') { const l = past.was; past = null; A.rearm(l); }
    else if (d.gs) reset(s, d.gs === 'all' ? undefined : +d.gs);
    else if (d.gj) $(d.gj).scrollIntoView();
    else if (d.gv) { const v = d.id, best = shown.list[d.gv][0]; pin(s.id, d.gv, String(best[d.gv]) === v && !(d.gv in shown.p) ? undefined : v); }
    else if (d.gx) pin(s.id, d.gx);
    else if (d.gm) { open[open.has('all-' + d.gm) ? 'delete' : 'add']('all-' + d.gm); draw(); }
    else if (d.gb === 'own') { if (s.ex < 0) return; if (s.line && !o.seq[s.id]) { const k = mine[s.id] || s.combo; return lay({ ...s, combo: k }, fit(s.id, s.line, k)); } /* 例の順番で見ていたときは、その並びから始める */ own = s.id; if (o.seq[s.id] && o.seq[s.id].on === 2) { o.seq[s.id].on = 1; save(); } A.combine(mine[s.id] || (ordered(s.id) ? count(o.seq[s.id].l) : s.combo)); }
    else if (d.gw) { if ((d.gw === 'all') !== !!s.full) { o.who = d.gw; duo = null; if (d.gw === 'all' && !s.dealer.length) deal(crewOf(s), [s.id]); else { save(); draw(); } } }
    else if (d.gt) { if ((d.gt === 'team') !== !!s.team) { o.aim = d.gt; save(); draw(); } }
    else if (d.gb === 'duo') { together(s); draw(); }
    else if (d.gb === 'unduo') { const l = duo.was; duo = null; A.rearm(l); }
    else if (d.gb === 'zero') { if (s.rows) return lay(s, []); own = s.id; A.combine({}); }
    else if (d.gb === 'card') window.SPCARD.open('gear'); /* card.js */
    else if (d.gb === 'role') deal(crewOf(s), byRole(crewOf(s)));
    else if (d.gb === 'auto') { o.fx = {}; save(); draw(); }
    else if (d.gb === 'free') { (s.full ? crewOf(s) : [s.id]).forEach(i => delete o.pin[i]); save(); draw(); }
    else if (d.gb === 'wear' && s.full) { const y = shown.cur.best, l = {}; [s.real.b, ...s.real.team.filter(Boolean).map(p => p.b)].forEach(b => { const me = b.char === s.id, g = me ? y.b : shown.plan.gear[b.char]; l[b.char] = { ...bits(g), fx: { ...Object.fromEntries(Object.entries(b.fx || {}).filter(([k]) => /^self_/.test(k))), ...Object.fromEntries(Object.entries(g.fx).filter(([k]) => B.isGear({ id: k }))), ...seated(s, b.char, me ? y.al : g.al) } }; }); if (flat(s.raw) !== flat(s.combo)) A.combine(s.combo); undo = { id: s.id, combo: s.raw, to: key(crewOf(s).sort()), all: A.outfit(l) }; draw(); }
    else if (d.gb === 'undo' && undo.all) { const u = undo; undo = null; A.outfit(u.all.l, u.all.allies); if (flat(u.combo) !== flat(s.raw)) A.combine(u.combo); }
    else if (d.gb === 'wear') { const y = shown.cur.best; undo = { id: s.id, was: pickOf(s.b), combo: s.raw, to: wearOf(y.b) }; if (flat(s.raw) !== flat(s.combo)) A.combine(s.combo); A.equip(pickOf(y.b)); }
    else if (d.gb === 'undo') { const u = undo; undo = null; A.equip(u.was); if (flat(u.combo) !== flat(s.raw)) A.combine(u.combo); }
  });
  /* ---- 技をつまんで動かす ---- マウスはそのまま、指は長押し（0.3秒）してから。長押しの前に動いた指は、画面を送る操作とみなして手を出さない。
     つまんだ技の写し（up）と、入る所の線（bar）は body に置く。計算の途中の描き直し（put）で消えないようにするため。並びを書き換えるのは、離したときだけ。
     grab＝{ b 押した技のボタン, i その番号, x・y いまの位置, x0・y0 押した位置, touch 指か, on つまんでいるか, k 入る所（k 番目の技の前。0から）, key つまんだときの並び, was つまむ前に選んでいた技 } */
  let skip = false; /* マウスのドラッグのすぐ後（途中でやめたときも）に届く click を捨てる */
  function grip(t, x, y, touch) { letgo(); const b = t.closest('.ods [data-gn]'); if (b) grab = { b, i: +b.dataset.gn, x, y, x0: x, y0: y, touch, timer: touch ? setTimeout(lift, 300) : 0 }; }
  function lift() {
    const g = grab, s = now(), r = g.b.getBoundingClientRect(); if (!s.rows || !s.rows[g.i] || s.rows.length < 2) return letgo();
    Object.assign(g, { on: true, k: g.i, key: key(s.rows), was: mark, dx: g.x0 - r.left, dy: g.touch ? r.height + 16 : -14 }); mark = g.i; draw(); /* 入る所の線が隠れないように、写しは、指なら上、マウスなら下へずらす */
    g.up = document.createElement('div'); g.up.className = 'ods odg'; g.up.innerHTML = '<ol><li></li></ol>'; const c = g.b.cloneNode(true); c.removeAttribute('data-gn'); g.up.querySelector('li').append(c);
    g.bar = document.createElement('div'); g.bar.className = 'odb'; for (const e of [g.up, g.bar]) { e.setAttribute('aria-hidden', 'true'); document.body.append(e); } carry();
  }
  /* 入る所 [番号, 線の左, 上, 幅, 高さ]。r＝技の枠。いちばん近い段を選び、段に1つだけなら上半分・下半分で、2つ以上なら左右で決める */
  function spot(r, x, y) {
    const far = a => Math.max(a.top - y, y - a.bottom, 0), j = r.reduce((m, a, i) => far(a) < far(r[m]) ? i : m, 0), a = r[j], row = r.map((_, i) => i).filter(i => Math.abs(r[i].top - a.top) < 3), z = row[row.length - 1];
    if (row.length < 2) return y < (a.top + a.bottom) / 2 ? [j, a.left, a.top - 5, a.width, 4] : [j + 1, a.left, a.bottom + 1, a.width, 4];
    const n = row.find(i => x < (r[i].left + r[i].right) / 2); return n === undefined ? [z + 1, r[z].right + 1, a.top, 4, a.height] : [n, r[n].left - 5, a.top, 4, a.height];
  }
  /* つまんでいる間、1コマごと：端に近ければ画面を送り、写しと線を置く */
  function carry(t) {
    const g = grab, box = root.querySelector('.ods ol'); if (!g || !g.on) return; if (!box) return letgo();
    const b = box.getBoundingClientRect(), top = Math.max(0, document.querySelector('nav.top').getBoundingClientRect().bottom), low = Math.min(innerHeight, root.querySelector('.ods .mv').getBoundingClientRect().top), near = 56, u = top + near - g.y, d = g.y - low + near, dt = t && g.t ? Math.min(t - g.t, 50) : 0; g.t = t;
    const v = u > 0 && b.top < top + 8 ? -Math.min(u, near) : d > 0 && b.bottom > low - 8 ? Math.min(d, near) : 0; g.rest = (g.rest || 0) + v * dt / 80; const px = Math.trunc(g.rest); if (!v) g.rest = 0; else if (px) { g.rest -= px; scrollBy({ top: px, behavior: 'instant' }); }
    const [k, x, y, w, h] = spot([...box.querySelectorAll('[data-gn]')].map(e => e.getBoundingClientRect()), g.x, g.y), same = k === g.i || k === g.i + 1; g.k = same ? g.i : k;
    g.up.style.transform = `translate(${Math.max(4, Math.min(innerWidth - g.up.offsetWidth - 4, g.x - g.dx))}px,${g.y - g.dy}px)`; g.up.querySelector('i').textContent = same ? g.i + 1 : k > g.i ? k : k + 1;
    g.bar.hidden = same || y < top || y + h > low; Object.assign(g.bar.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }); requestAnimationFrame(carry);
  }
  /* 離す。ok でなければ、並びも選んでいた技も元のまま */
  function letgo(ok) {
    const g = grab; grab = null; if (!g) return; clearTimeout(g.timer); if (!g.on) return; skip = !g.touch; g.up.remove(); g.bar.remove(); const s = now();
    if (!ok || !s.rows || key(s.rows) !== g.key) { mark = ok ? -1 : g.was; return draw(); } if (g.k === g.i) return draw();
    const l = s.rows.map((x, i) => [x[0], x[1], i === g.i]), [x] = l.splice(g.i, 1); l.splice(g.k > g.i ? g.k - 1 : g.k, 0, x); lay(s, l);
  }
  const moved = (x, y) => Object.assign(grab, { x, y }) && Math.hypot(x - grab.x0, y - grab.y0), pad = $('g-in');
  pad.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) grip(e.target, e.clientX, e.clientY, false); });
  addEventListener('pointermove', e => { const g = grab; if (!g || g.touch || e.pointerType !== 'mouse') return; if (!(e.buttons & 1)) return letgo(); if (moved(e.clientX, e.clientY) > 5 && !g.on) { lift(); try { g.b.setPointerCapture(e.pointerId); } catch (x) { /* 枠の外へ出ると追えないだけ */ } } });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (grab && !grab.touch) letgo(true); if (skip) setTimeout(() => { skip = false; }); });
  addEventListener('pointerdown', () => { skip = false; }, true); addEventListener('click', e => { if (skip) { skip = false; e.stopPropagation(); e.preventDefault(); } }, true);
  pad.addEventListener('touchstart', e => { if (e.touches.length > 1) return letgo(); const t = e.touches[0]; grip(e.target, t.clientX, t.clientY, true); }, { passive: true });
  pad.addEventListener('touchmove', e => { const g = grab, t = e.touches[0]; if (!g || !g.touch) return; const n = moved(t.clientX, t.clientY); if (g.on) { if (e.cancelable) e.preventDefault(); } else if (n > 10) letgo(); }, { passive: false }); /* つまんでいる間だけ、画面の送りを止める */
  pad.addEventListener('touchend', e => { const g = grab; if (!g || !g.touch) return; if (g.on) e.preventDefault(); letgo(true); });
  pad.addEventListener('touchcancel', () => letgo()); pad.addEventListener('contextmenu', e => { if (grab) e.preventDefault(); });
  addEventListener('pointercancel', e => { if (grab && !grab.touch) letgo(); }); addEventListener('keydown', e => { if (e.key === 'Escape') letgo(); }); for (const k of ['blur', 'hashchange']) addEventListener(k, () => letgo());
  /* リセット（app.js の tool）用。memo＝このページの条件と、技の回数・装備の控え、renew＝それを入れ替える（なければ最初の状態にする）。描き直しは app.js の render から来る */
  const memo = () => ({ o, own, mine, moves, past, undo });
  function renew(m = { o: START(), own: '', mine: {}, moves: {}, past: null, undo: null }) { ({ o, own, mine, past, undo } = m); mark = -1; for (const k in moves) delete moves[k]; Object.assign(moves, m.moves); quit(); rk = null; open.delete('team'); /* 開いたままだと、深度がすぐにそろい直し、「元に戻す」が消える */ duo = null; pass++; hold = ''; save(); }
  window.SPFIND = { get busy() { return !!job; }, get shown() { return shown; }, get opt() { return o; }, get duo() { return duo; }, get team() { return rk; }, now, memo, renew,
    /* 「ダメージが伸びる味方を探す」を開いて見せる（chat.js の go）。味方の枠が空いていなければ、味方の段を見せる */
    peek() { open.add('team'); draw(); (document.querySelector('.tmg') || $('g-in')).scrollIntoView(); } }; /* memo・renew・peek のほかは、card.js とテスト用 */
  addEventListener('sp-draw', draw); addEventListener('hashchange', draw); draw();
})();
