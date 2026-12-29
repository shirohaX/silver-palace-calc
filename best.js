/* 最適装備の探索 window.SPBEST。1人分の装備（セット・啓示・追記・モーティヴ・触媒）を、計算機の味方・敵・レベルと、コンボの回数に合わせて探す（2026-12-29の利用者の指示）。DOMに触れない。画面は find.js。
   go(b, combo, opt) を少しずつ進める（1回の next() で進み具合 0〜1 を返す。終わると結果を返す）。
     b      計算機の設定（app.js の full()。味方と敵を含む）
     combo  { 技のID: 回数 }。'@res' があれば共振の回数（手入力）、なければ溜まる量から自動
     opt    mot 'mix'（★5は共感1、★4以下は共感5。初期値）か 'max'（全部共感5）か 'keep'（いまのモーティヴのまま）
            cat 'find'（初期値）か 'keep'　ult 必殺チャージ効率の下限（1.4 なら140%。0は指定なし）　foe パリィと回避を、条件の回数だけ成功させるか
            fx { 効果の名前（keyOf）: 1（いつも最大まで数える）か 0（数えない）}　lim 候補を { suit rev mot ench cat: 番号の配列 } に絞る（画面で選んだ物の固定と、テストに使う。suit の '' は、部位ごとに別のセット）
   結果 { best 1位, suit rev mot 項目ごとの順位（それを使うときの最良の組み合わせ）, now いまの設定, top いまの設定で追記だけを最大にした物, calls 計算した回数 }。1件は { v 合計, b 計算機の設定, R 計算の結果, suit rev mot, fx }

   効果の数え方：装備の効果は、コンボの技で発動できるものだけを数える（update.js の WHEN）。溜まる数は、コンボの中で溜まる数まで。順番と続く時間は見ない。
   キャラ自身と味方の効果は、計算機の「発動中の効果」の設定のまま（どの装備でも同じなので、順位にはほとんど影響しない）。
   探し方：engine.js と同じ式を、同じ形のヒットごとにまとめた速い計算 value() で、セット×啓示×モーティヴの全部について、追記4枠と触媒の組み合わせを交互に選び直す。上位は、追記×触媒の全部の組み合わせを調べ、最後に engine.js で計算し直して順位を決める。
   部位ごとに別のセットを付ける場合（セット効果なし）も調べる。確かめ方は tests/best.js（小さな範囲での総当たりとの一致）。 */
(function (root) {
  'use strict';
  const E = root.SPE, SP = root.SP, X = root.SPX, COST = [0, 1, 3, 7], POWER = 14;
  const TAG = Object.fromEntries(Object.entries(X.tag).filter(([k]) => k !== 'stam').map(([k, l]) => [k, new Set(l)])), STAM = X.tag.stam;
  const MATE = { heal: ['1003', '1014'], shield: ['1502', '1014'] }; /* 回復・シールドができるキャラ。TAG の heal・shield の持ち主 */

  /* ---- コンボの合計 ---- 計算機の結果欄（app.js の inCombo・comboSum）と同じ */
  const charge = (R, combo) => R.moves.reduce((a, y) => a + y.gain * (combo[y.m.id] || 0), 0);
  const reso = (R, combo) => combo['@res'] !== undefined ? combo['@res'] : charge(R, combo) / R.e.gauge;
  const total = (R, combo) => R.moves.reduce((a, y) => a + y.exp * (combo[y.m.id] || 0), 0) + R.res.exp * reso(R, combo);

  /* ---- コンボの中身を、発動条件の判定（WHEN）が見る形にする ---- */
  function facts(b, combo, opt = {}) {
    const mv = E.CM.get(b.char).mv.filter(m => combo[m.id] > 0).map(m => ({ m, k: combo[m.id], n: m.h.reduce((a, h) => a + h[2], 0) })), sum = (f, g) => mv.reduce((a, x) => a + (f(x.m) ? g(x) : 0), 0);
    const tag = k => sum(m => TAG[k].has(m.id), x => x.k), mates = b.allies.map(a => a.char).filter(Boolean), kit = new Set([...b.cats, ...b.allies.flatMap(a => a.cats || [])]), dash = tag('dash') + tag('dodge');
    const base = E.calc(b);
    return {
      cast: ty => sum(m => m.t === ty && !TAG.add.has(m.id) && !TAG.sub.has(m.id), x => x.k), castIf: f => sum(m => !TAG.add.has(m.id) && f(m), x => x.k), hitIf: f => mv.reduce((a, x) => a + x.m.h.reduce((s, h) => s + (f(x.m, h[0]) ? h[2] : 0), 0) * x.k, 0),
      hit: ty => sum(m => !ty || m.t === ty, x => x.n * x.k), foe: k => opt.foe ? Infinity : tag(k), taken: tag('taken'), dash: opt.foe ? Infinity : Math.max(1, dash), /* 回避の動作は、いつでもできるので1回は数える */
      heal: tag('heal'), shield: tag('shield'), mate: k => mates.filter(id => MATE[k].includes(id)).length, stam: opt.foe ? Infinity : Math.max(1, dash + Object.entries(STAM).reduce((a, [id, n]) => a + (combo[id] || 0) * n, 0)),
      force: opt.fx || {}, res: reso(base, combo), el: E.CM.get(b.char).el, S: base.S, suit: E.suitOf(b), has: k => kit.has(k) ? 1 : 0,
    };
  }
  /* モーティヴの自動変換の効果：元の発動条件（x）から数える */
  const MISS = { battle: '', shield: '本人がシールドを付ける技', heal: '本人が回復する技', parry: 'パリィの成功', dodge: '回避の成功', resonance: '共振1回分のゲージ', taken: '攻撃を受けること', kill: '敵を倒すこと', stamina: 'スタミナの消費' };
  function auto(x) {
    const ty = x.ty || [], ok = m => (!x.ty || ty.includes(m.t)) && (!x.sk || x.sk.includes(m.k)), w = ty.map(k => k === 'dodge' ? '回避' : E.TY[k]).join('か') || '条件の技';
    if (x.ev === 'cast') return [c => c.castIf(ok) + (ty.includes('dodge') ? c.dash : 0), w];
    if (x.ev === 'hit') return [c => x.el && x.el !== c.el ? 0 : c.hitIf((m, id) => ok(m) && (!x.id || x.id.includes(id))), x.ty ? w : '攻撃'];
    const f = { battle: () => 1, shield: c => c.shield, heal: c => c.heal, parry: c => c.foe('parry'), dodge: c => c.foe('dodge'), resonance: c => c.res + 1e-9, taken: c => c.taken, kill: () => 0, stamina: c => c.stam }[x.ev];
    if (f) return [f, MISS[x.ev]];
    return x.ev === 'beforeHit' && x.tb ? [() => 0, `敵のHPが${x.tb * 100}%未満のとき（コンボから分からない）`] : null;
  }
  const keyOf = f => f.id.replace(/^my_/, ''), ruleOf = f => X.when[keyOf(f)] || f.x && auto(f.x) || null;
  /* 装備の効果 f がいくつ溜まるか。n 数、w 足りない物の名前、by 利用者が決めた（0・1）、late 最終ステータスで決まる、need 計算機にない追加の条件 */
  function judge(f, c) {
    if (f.mis) return { n: 0, w: '' };
    if (f.fixed || f.count) return { n: f.m, w: '' };
    const r = ruleOf(f), z = c.force[keyOf(f)]; if (z === 0) return { n: 0, w: r ? r[1] : '', by: 0 }; if (z === 1) return { n: f.def ?? f.m, w: r ? r[1] : '', by: 1 }; if (!r) return { n: 0, w: '条件が未登録', none: 1 };
    return { n: Math.max(0, Math.min(f.m, Math.floor(r[0](c) + 1e-9) || 0)), w: r[1], ...r[2] };
  }
  const GEAR = /^(my_|cat_)/, isGear = f => GEAR.test(f.id);
  /* 同じ全体効果を味方も持っているときの、味方の分のスタック数。計算機では1回だけ数え、本人の分が残る（engine.js の effects） */
  const mateFx = b => { const o = new Map(); E.effects({ ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [] }).forEach(f => f.key && f.ally && o.set(f.key, E.stackOf(b, f))); return o; };
  /* その設定の装備の効果を、コンボで発動できる数にそろえた「発動中の効果」。計算機の fx と同じ形。notes は画面用の内訳 */
  function settle(b, combo, opt, c0) {
    const c = { ...(c0 || facts(b, combo, opt)), suit: E.suitOf(b) }, kit = new Set([...b.cats, ...b.allies.flatMap(a => a.cats || [])]), mate = mateFx(b), fx = Object.fromEntries(Object.entries(b.fx || {}).filter(([k]) => !GEAR.test(k))), all = E.effects({ ...b, fx }).filter(isGear); c.has = k => kit.has(k) ? 1 : 0;
    const run = S => { c.S = S; const notes = []; for (const f of all) { const j = judge(f, c), a = mate.get(f.key) || 0; let n = Math.max(j.n, a); if (j.need && !(S[j.need[0]] >= j.need[1] - 1e-9)) n = a; if (!f.fixed) { fx[f.id] = n; if (n === (f.off ? 0 : f.def ?? f.m)) delete fx[f.id]; } notes.push({ f, n, w: j.w, by: j.by, say: j.say, mate: a > j.n }); } return notes; };
    let S = E.build({ ...b, fx }).S, notes = run(S); S = E.build({ ...b, fx }).S; notes = run(S); /* 最終ステータスで決まる数があるので、2回通す */
    return { fx, notes };
  }
  /* 候補の効果の一覧（「数える・数えない」を選ぶ欄に出す）。属性違いと、味方だけに掛かる効果と、いつも有効な効果は除く */
  function list(b, combo, opt) {
    const c = facts(b, combo, opt), bare = { ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [] }, cl = E.CM.get(b.char).cl;
    const see = (o, pre, x = {}) => E.effects({ ...bare, ...o }).filter(f => f.id.startsWith(pre) && !f.ally && !f.mis && !f.fixed && !f.count && f.s !== 'allies').map(f => ({ f, key: keyOf(f), ...judge(f, { ...c, ...x }) }));
    return [['suit', SP.suits.map(s => [s.n, see({ gear: b.gear.map(() => ({ suit: s.id, lv: 70, ra: 5, ref: 0 })) }, 'my_s', { suit: s.id })])], ['rev', SP.rev.map(r => [r.n, see({ rev: { id: r.a, add: [] } }, 'my_r', { suit: '2' })])], ['mot', SP.mot.filter(m => m.cl === cl).map(m => [m.n, see({ mot: { id: m.id, ref: 1 } }, 'my_m')])], ['cat', E.CAT.map(x => [x[1], see({ cats: [x[0]] }, 'cat_', { has: k => k === x[0] || c.has(k) ? 1 : 0 })])]].map(([k, l]) => [k, l.filter(x => x[1].length)]);
  }
  const score = (b, combo, opt, c) => { const s = settle(b, combo, opt, c), x = { ...b, fx: s.fx }, R = E.calc(x); return { v: total(R, combo), b: x, R, fx: s.fx, notes: s.notes }; };

  /* ---- 速い計算 ---- ステータスを番号付きの配列に置き、装備の1か所ごとの増分を足す */
  function table() {
    const ix = {}, names = [], id = k => ix[k] ??= names.push(k) - 1;
    return { id, get n() { return names.length; }, names };
  }
  const P0 = p => Math.min(1, Math.max(0, p));
  function engine(b, combo, T, loc) {
    const bare = { ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [] }, B = E.build(bare), e = E.enemyOf(b), el = B.c.el, I = k => T.id(k), co = B.c.co;
    ['atkPct', 'flatAtk', 'critRate', 'critDmg', 'ampRate', 'ampMult', 'allDmg', 'taken', 'deep', 'defIgnore', 'finalDmgPct', 'finalFlat', 'stunDmgBonus', 'breakBoost', 'resonancePen', 'resonanceEfficiency', 'ultChargeEff', 'critEl', 'scaleBonus', 'chainMultiplier', 'basicLevel', 'skillLevel', 'ultimateLevel', 'chainLevel', 'allSkillLevels'].forEach(I);
    const TB = { basic: 'basicDmg', charge: 'chargeDmg', skill: 'skillDmg', ult: 'ultDmg', chain: 'chainDmg', exec: 'execDmg' }, LVK = { basic: 'basicLevel', skill: 'skillLevel', ult: 'ultimateLevel', chain: 'chainLevel' };
    const G = new Map(), gains = [], xf = SP.xf[B.S.level - 1], cur = e.stunned;
    /* 同じ条件のヒット（種類・属性・追撃か・その技だけの効果）を1つにまとめる */
    for (const m of B.c.mv) {
      const k = combo[m.id] || 0; if (!k) continue; const mel = m.e || el, ex = m.t === 'exec';
      for (const [hid, a, n, fl, plain] of m.h) {
        const own = B.local.filter(([f]) => fits(f.only, m, hid, mel)), mods = loc.filter(l => fits(l.only, m, hid, mel)), pursue = fl !== undefined && !plain;
        const key = [m.t, mel, pursue, own.map(([f]) => f.id), mods.map(l => l.slot)].join('/');
        let g = G.get(key); if (!g) { const add = {}; own.forEach(([, n, v]) => Object.entries(v).forEach(([s, y]) => { add[s] = (add[s] || 0) + y * n; })); G.set(key, g = { t: I(TB[m.t]), e: I('el_' + mel), d: I('deep_' + mel), p: I('pen_' + mel), er: e.res[mel] ?? 0, lv: E.LV[m.t], L: I(LVK[E.LV[m.t]]), stun: ex || cur, loss: (ex || cur) && pursue ? e.defLoss || 1 : 1, dead: pursue && !(ex || cur), ch: m.t === 'chain', sc: Array(21).fill(0), fl: Array(21).fill(0), add: Object.entries(add).map(([s, y]) => [I(s), y]), mods: mods.map(l => [T.id(l.slot), I(l.stat)]) }); }
        for (let l = 1; l <= 20; l++) { g.sc[l] += SP.arr[a][l - 1] * n * k; if (fl !== undefined) g.fl[l] += SP.arr[fl][l - 1] * (plain ? 1 : xf) * n * k; }
      }
      if (m.r !== undefined && mel === el) gains.push({ lv: E.LV[m.t], L: I(LVK[E.LV[m.t]]), a: SP.arr[m.r].map(v => v * k * (ex && !m.h[0][4] ? e.defLoss : 1)) });
    }
    const gs = [...G.values()], A = Object.fromEntries(['atkPct', 'flatAtk', 'critRate', 'critDmg', 'ampRate', 'ampMult', 'allDmg', 'taken', 'deep', 'defIgnore', 'finalDmgPct', 'stunDmgBonus', 'resonancePen', 'resonanceEfficiency', 'critEl', 'scaleBonus', 'chainMultiplier', 'allSkillLevels'].map(k => [k, I(k)]));
    const dv = B.S.level * 10 + 200, st0 = 1 + (e.stunTaken || 0), hand = combo['@res'], re = I('el_' + el), rd = I('deep_' + el), rp = I('pen_' + el), rs = E.resonance(el, { ...B.S, atk: 0 }, e, b.char === '1008' && b.passive ? 2 : 0).scale, sk = b.sk;
    const lvl = (v, x) => { const l = +sk[x.lv] + v[x.L] + v[A.allSkillLevels]; return l > 20 ? 20 : l < 1 ? 1 : l; };
    const w = []; /* 技だけに効く効果を足すときの写し */
    function value(v, ba) {
      const atk = Math.max(0, ba * (1 + v[A.atkPct]) + v[A.flatAtk]); let out = 0;
      for (const g of gs) {
        let s = v; if (g.add.length || g.mods.length) { s = w; for (let i = 0; i < v.length; i++) s[i] = v[i]; for (const [i, y] of g.add) s[i] += y; for (const [i, j] of g.mods) s[j] += v[i]; }
        const l = lvl(v, g), dir = dv / (dv + e.def * (1 - P0(s[A.defIgnore]))), base = (g.dead ? 0 : atk * dir * g.sc[l] * (1 + Math.max(s[A.scaleBonus] + (g.ch ? s[A.chainMultiplier] : 0), -1))) + g.fl[l];
        const bn = s[A.allDmg] + s[g.t] + s[g.e] + s[A.taken], m2 = Math.max(0, 1 + bn), mc = Math.max(0, 1 + bn + s[A.critEl]), x = base * Math.max(0, 1 + s[A.deep] + s[g.d]) * (1 + Math.max(s[g.p] - g.er, -1));
        const p = P0(s[A.critRate]); out += x * (m2 * (1 - p) + mc * (1 + Math.max(0, s[A.critDmg])) * p + (g.stun ? 0 : m2 * co * s[A.stunDmgBonus])) * (g.stun ? st0 * g.loss : 1) * Math.max(0, 1 + s[A.finalDmgPct]);
      }
      let n = hand; if (n === undefined) { n = 0; for (const g of gains) n += g.a[lvl(v, g) - 1]; n *= 1.015 ** (v[A.resonanceEfficiency] / .015) / e.gauge; }
      if (n > 0) out += n * atk * rs * Math.max(0, 1 + v[A.allDmg] + v[re] + v[A.taken]) * Math.max(0, 1 + v[A.deep] + v[rd]) * (1 + Math.max(v[rp] - (e.res[el] ?? 0), -1)) * Math.max(0, 1 + (v[A.resonancePen] - e.abn) / 2) * (cur ? st0 : 1) * Math.max(0, 1 + v[A.finalDmgPct]) * (1 + P0(v[A.ampRate]) * Math.max(0, v[A.ampMult])); /* 共振会心の倍率の平均は、1＋倍率（engine.js の ampOutcomes を平均した値） */
      return out;
    }
    return { value, B, bare, e };
  }
  const NEAR = .93; /* 粗い見積もりが1位のこの割合以上なら、細かく直す */
  const fits = (o, m, id, el) => o.any ? o.any.some(x => fits(x, m, id, el)) : (!o.k || o.k.includes(m.k)) && (!o.id || o.id.includes(id)) && (!o.ty || o.ty.includes(m.t)) && (!o.el || o.el === el);

  function* go(b, combo, opt = {}) {
    b = { ...b, cats: b.cats.filter(Boolean) }; const me = E.CM.get(b.char), T = table(), I = k => T.id(k), c0 = facts(b, combo, opt), mate = mateFx(b), loc = [], MIN = opt.ult || 0, find = opt.cat !== 'keep', only = (k, l, id) => opt.lim && opt.lim[k] ? l.filter(x => opt.lim[k].map(String).includes(String(id(x)))) : l;
    const allyCat = b.allies.flatMap(a => a.char ? (a.cats || []).filter(Boolean) : []), power = b.allies.reduce((a, x) => a + (x.char ? COST[(x.cats || []).filter(Boolean).length] : 0), 0);
    const g0 = b.gear.map(g => ({ lv: g.lv || 70, ra: g.ra || 5, ref: g.ref || 0 })), wearSuit = (s, l) => ({ gear: g0.map((g, i) => ({ ...g, suit: l ? l[i] : s })) });
    const probe = (o, pre) => E.effects({ ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [], ...o }).filter(f => f.id.startsWith(pre) && !f.ally);
    /* 1か所分の増分。v 足す値 [番号, 値]、q 条件が付くもの（必要ステータスと変換） */
    function part(fs, stat = [], c = c0) {
      const v = stat.map(([k, x]) => [I(k), x]), q = [];
      for (const f of fs) {
        const j = judge(f, c), a = mate.get(f.key) || 0, n = Math.max(j.late ? f.m : j.n, a) - a, need = f.need || j.need; if (!(n > 0) || f.mis || j.late && !j.n && j.need && c.suit !== '2') continue;
        if (f.conv) { q.push({ conv: f.conv }); continue; }
        const l = Object.entries(f.v).map(([k, x]) => { if (!f.only) return [I(k), x * n]; const slot = `${f.id}:${k}`; if (!loc.some(z => z.slot === slot)) loc.push({ slot, stat: k, only: f.only }); return [I(slot), x * n]; });
        if (need) q.push({ need: [I(need[0]), need[1], need[2]], l }); else v.push(...l);
      }
      return { v, q };
    }
    const top = k => SP.ench[k].length - 1;
    /* セット（と、部位ごとに別のセット）・啓示・モーティヴ・触媒の候補 */
    const suits = only('suit', SP.suits, s => s.id).map(s => ({ id: s.id, o: wearSuit(s.id), ...part(probe(wearSuit(s.id), 'my_s'), [0, 1, 2, 3].flatMap(i => E.gearStat({ ...g0[i], suit: s.id }, i))) }));
    const revs = only('rev', SP.rev, r => r.a).map(r => { const o = { id: r.a, ra: b.rev.ra || 5, st: b.rev.st || 0, add: [] }, st = [[r.mk, r.mv[o.ra]], [r.sk, r.sv[o.ra][o.st]]]; return { id: r.a, o, p: ['', '2'].map(s => part(probe({ rev: o }, 'my_r'), st, { ...c0, suit: s })) }; }); /* p[1] は、奉仕と保護を付けたとき（魔犬の呪い） */
    const mots = only('mot', SP.mot, m => m.id).filter(m => m.cl === me.cl && (opt.mot !== 'keep' || m.id === b.mot.id)).map(m => { const o = { id: m.id, lv: b.mot.lv, ref: opt.mot === 'keep' ? b.mot.ref : opt.mot === 'max' || m.r < 5 ? m.p.length : 1 }; return { id: m.id, o, ba: E.build({ ...b, mot: o }).S.baseAtk, ...part(probe({ mot: o }, 'my_m'), [[m.sub[0], m.sub[1][Math.min(o.ref, m.sub[1].length) - 1]]]) }; });
    if (!mots.length) mots.push({ id: '', o: { ...b.mot, id: '' }, ba: E.build({ ...b, mot: { ...b.mot, id: '' } }).S.baseAtk, v: [], q: [] });
    const own = find ? only('cat', E.CAT.map(x => x[0]), k => k).filter(k => !allyCat.includes(k)) : b.cats, catPart = l => part(probe({ cats: l }, 'cat_'), [], { ...c0, has: k => l.includes(k) || allyCat.includes(k) ? 1 : 0 });
    const pick = (l, n) => { const out = [[]]; for (const x of l) for (const s of out.slice()) if (s.length < n) out.push([...s, x]); return out; };
    if (find) own.forEach(k => part(probe({ cats: [k] }, 'cat_'), [], { ...c0, has: () => 1 })); else catPart(own); /* 番号と、技だけに効く効果を先に登録する */
    const { value, B } = engine(b, combo, T, loc), N = () => T.n;
    Object.keys(B.S).forEach(k => /^(_|hp$|atk$|def$|level$|baseAtk$)/.test(k) || I(k)); Object.keys(SP.ench).forEach(I);
    const len = N(), base = new Float64Array(len); T.names.forEach((k, i) => { base[i] = B.S[k] || 0; }); const V = new Float64Array(len), iC = I('critRate'), iA = I('atkPct'), iB = I('breakBoost'), iM = I('ampMult'), iU = I('ultChargeEff');
    let calls = 0;
    /* 1件の計算。条件の順番は engine.js の build と同じ */
    function run(B0, q, ba, a1, a2) {
      calls++; V.set(B0); for (const x of a1) V[x[0]] += x[1]; for (const x of a2) V[x[0]] += x[1];
      if (q.length) {
        for (const x of q) if (x.conv === 'bb2crit') V[iC] += Math.min(.096, Math.max(0, (V[iB] - 180) * .0012)); else if (x.conv === 'bb2amp') V[iM] += Math.min(.192, Math.max(0, (V[iB] - 300) * .0024));
        for (const x of q) if (x.need && (x.need[2] ? V[x.need[0]] > x.need[1] + 1e-9 : V[x.need[0]] >= x.need[1] - 1e-9)) for (const y of x.l) V[y[0]] += y[1];
        for (const x of q) if (x.conv === 'crit2atk') V[iA] += Math.min(.16, V[iC]);
      }
      return MIN && V[iU] < MIN - 1e-9 ? 0 : value(V, ba);
    }
    const sum = (...l) => { const a = Float64Array.from(base); for (const p of l) for (const [i, x] of p.v) a[i] += x; return a; };
    /* 追記と触媒は、合計に効くものだけに絞ってから、組み合わせを作る */
    const mid = [[iC, .3], [I('ampRate'), .3], [I('critDmg'), .3], [iM, .3]], v0 = run(base, [], mots[0].ba, mid, []) || 1, needs = new Set([...suits, ...revs.flatMap(r => r.p)].flatMap(p => p.q.flatMap(x => x.need ? [x.need[0]] : x.conv === 'crit2atk' ? [iC] : x.conv ? [iB] : [])));
    const moves = l => { const keep = V.slice(); V.set(base); for (const x of mid) V[x[0]] += x[1]; for (const x of l) V[x[0]] += x[1]; const r = value(V, mots[0].ba); V.set(base); for (const x of mid) V[x[0]] += x[1]; const z = value(V, mots[0].ba); V.set(keep); return Math.abs(r / z - 1) > 1e-7; };
    const ENCH = only('ench', Object.keys(SP.ench), k => k).filter(k => k === 'ultChargeEff' ? MIN || needs.has(iU) : needs.has(I(k)) || moves([[I(k), SP.ench[k][top(k)]]]));
    const EV = ENCH.map(k => [I(k), SP.ench[k][top(k)]]), SIZE = Math.min(4, ENCH.length);
    const room = Math.max(0, COST.findLastIndex(x => x + power <= POWER)), useful = own.filter(k => { const p = catPart([k]); return p.v.length && moves(p.v) || ['sb', 'rh'].includes(k); }); /* sb・rh は、相手の触媒がそろったときだけ働く */
    const cats = (find ? pick([...useful, ...['gt', 'bs'].filter(k => own.includes(k) && !useful.includes(k))], Math.min(3, room)) : [own]).map(l => ({ l, v: catPart(l).v })).filter((x, i, a) => i === a.findIndex(y => JSON.stringify(y.v) === JSON.stringify(x.v) && y.l.length <= x.l.length)); /* 効き目が同じなら、数の少ない方だけ残す */
    /* 部位ごとに別のセット：1部位ずつ、合計に効くサブステータスだけを組み合わせる。4部位の1つでも違えばセット効果はない */
    const slot = [0, 1, 2, 3].map(i => { const seen = new Map(); SP.suits.forEach(s => { if (!seen.has(s.sub[i])) seen.set(s.sub[i], s.id); }); const l = [...seen].filter(([k]) => /^el_/.test(k) ? moves([[I(k), .2]]) : k === 'ultChargeEff' ? MIN || needs.has(iU) : k in B.S && (needs.has(I(k)) || moves([[I(k), .2]])) || !/^(hp|def|heal|flatHp)/.test(k) && moves([[I(k), .2]])); return l.length ? l : [[...seen][0]]; });
    const mixed = slot.reduce((a, l) => a.flatMap(x => l.map(y => [...x, y])), [[]]).map(l => { const ids = l.map(x => x[1]), k = l.map(x => x[0]); if (ids.every(x => x === ids[0])) { const o = SP.suits.find(s => s.id !== ids[0] && s.sub[0] === k[0]); if (!o) return null; ids[0] = o.id; } return { id: '', o: wearSuit('', ids), ...part([], [0, 1, 2, 3].flatMap(i => E.gearStat({ ...g0[i], suit: ids[i] }, i))) }; }).filter(Boolean);
    const S = [...suits, ...opt.lim && opt.lim.suit && !opt.lim.suit.includes('') ? [] : mixed], size = S.length * revs.length * mots.length;
    /* 1組のセット・啓示・モーティヴ。追記 e（ENCH の番号の並び）と触媒 c（cats の番号）を選ぶ */
    const tri = (s, r, m) => { const rp = r.p[s.id === '2' ? 1 : 0]; return { s, r, m, B0: sum(m, s, rp), q: [...m.q, ...s.q, ...rp.q], v: -1, e: null, c: 0 }; };
    const at = (x, e, c) => run(x.B0, x.q, x.m.ba, e.map(i => EV[i]), cats[c].v);
    /* 良くなる替え方がなくなるまで直す：追記を1つずつ、触媒は全部の組み合わせ。deep は、追記を2つ同時に替えることも試す（会心率と会心ダメージのように、組で効くものがあるため） */
    function tune(x, e, c, deep) {
      let v = at(x, e, c); const try1 = (f, d) => { const w = at(x, f, d); if (w > v * (1 + 1e-12)) { v = w; e = f; c = d; return true; } return false; };
      for (let up = true, n = 0; up && n < 12; n++) {
        up = false;
        for (let i = 0; i < e.length; i++) for (let k = 0; k < EV.length; k++) if (!e.includes(k)) up = try1(e.map((y, j) => j === i ? k : y), c) || up;
        for (let d = 0; d < cats.length; d++) if (d !== c) up = try1(e, d) || up;
        if (deep && !up) for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) for (let k = 0; k < EV.length; k++) for (let l = k + 1; l < EV.length; l++) if (!e.includes(k) && !e.includes(l)) up = try1(e.map((y, z) => z === i ? k : z === j ? l : y), c) || up;
      }
      if (v > x.v) { x.v = v; x.e = e; x.c = c; } return x;
    }
    /* 1. 出発点：会心寄り・共振会心寄り・制圧寄り・攻撃力寄りから、1か所ずつ替えて良くした形を作る */
    const fill = l => { const o = l.map(k => ENCH.indexOf(k)).filter(i => i >= 0); for (let i = 0; o.length < SIZE; i++) if (!o.includes(i)) o.push(i); return o.slice(0, SIZE); }, sets = new Map(), note = x => { if (x.e) sets.set([...x.e].sort().join() + '/' + x.c, [x.e, x.c]); };
    const starts = [['critRate', 'critDmg', 'atkPct'], ['ampRate', 'ampMult', 'atkPct'], ['stunDmgBonus', 'atkPct', 'allSkillLevels'], ['atkPct', 'allSkillLevels', 'critRate']].map(fill), tops = [];
    for (const e0 of starts) {
      let x = tune(tri(S[0], revs[0], mots[0]), e0, 0);
      for (let up = true, n = 0; up && n < 5; n++) { up = false; for (const [k, l] of [['m', mots], ['s', S], ['r', revs]]) for (const y of l) if (y !== x[k]) { const z = tri(k === 's' ? y : x.s, k === 'r' ? y : x.r, k === 'm' ? y : x.m); if (at(z, x.e, x.c) > x.v * .9) { tune(z, x.e, x.c); note(z); if (z.v > x.v) { x = z; up = true; } } } yield .05 + .02 * n; }
      note(tune(x, x.e, x.c, 1)); tops.push(x);
    }
    const lead = tops.reduce((a, x) => x.v > a.v ? x : a);
    for (const [k, l] of [['m', mots], ['s', S], ['r', revs]]) for (const y of l) { const z = tri(k === 's' ? y : lead.s, k === 'r' ? y : lead.r, k === 'm' ? y : lead.m); tune(z, lead.e, lead.c, k === 'm'); note(z); }
    yield .3;
    /* 2. 全部の組み合わせを、出発点で見つけた「追記と触媒の選び方」のすべてで測る */
    const forms = [...sets.values()], all = [], pre = forms.map(([e, c]) => [e.map(i => EV[i]), cats[c].v]); let done = 0;
    for (const m of mots) for (const s of S) { for (const r of revs) { const x = tri(s, r, m); let b1 = 0; pre.forEach(([e, c], i) => { const v = run(x.B0, x.q, m.ba, e, c); if (v > x.v) { x.v = v; b1 = i; } }); [x.e, x.c] = forms[b1]; all.push(x); } done += revs.length; yield .3 + done / size * .4; }
    /* 3. 上位と、項目ごとの上位を細かく直す */
    all.sort((x, y) => y.v - x.v);
    const cnt = new Map(), want = new Set(), lim = all[0].v * NEAR; all.forEach((x, i) => { let ok = i < 40 || x.v > lim && i < 400; for (const k of ['s' + x.s.id, 'r' + x.r.id, 'm' + x.m.id]) { const n = (cnt.get(k) || 0) + 1; cnt.set(k, n); if (n <= 3) ok = true; } if (ok) want.add(x); });
    let w = 0; for (const x of want) { const v = x.v, e = x.e; x.v = -1; tune(x, e, x.c); if (!(x.v >= v)) x.v = v; if (++w % 8 === 0) yield .7 + w / want.size * .15; }
    const fine = new Set([...want].sort((x, y) => y.v - x.v).slice(0, 30)); for (const k of ['s', 'r', 'm']) { const seen = new Set(); for (const x of [...want].sort((x, y) => y.v - x.v)) if (!seen.has(x[k].id)) { seen.add(x[k].id); fine.add(x); } }
    w = 0; for (const x of fine) { tune(x, x.e, x.c, 1); if (++w % 4 === 0) yield .85 + w / fine.size * .1; }
    /* 仕上げ：engine.js で計算し直す（端数の扱いも同じになる） */
    const full = x => x.done ||= (() => { const add = x.e.map(i => [ENCH[i], top(ENCH[i])]); while (add.length < 4) add.push(['', 0]); const o = { ...b, ...x.s.o, rev: { ...x.r.o, add }, mot: x.m.o, cats: find ? cats[x.c].l : b.cats }; return { ...score(o, combo, opt, c0), suit: x.s.id, rev: x.r.id, mot: x.m.id, quick: x.v }; })();
    const rank = [...fine].filter(x => x.v > 0).map(full).sort((x, y) => y.v - x.v); yield .98;
    const by = k => { const o = new Map(); for (const x of rank) if (!o.has(x[k])) o.set(x[k], x); return [...o.values()]; };
    const now = score(b, combo, opt), max = b.rev.id ? score({ ...b, rev: { ...b.rev, add: b.rev.add.map(([k, n]) => [k, k ? top(k) : n]) } }, combo, opt) : now;
    return { best: rank[0] || null, suit: by('suit'), rev: by('rev'), mot: by('mot'), now, top: max, calls, size: [S.length, revs.length, mots.length, ENCH.length, cats.length, forms.length, want.size], ench: ENCH, facts: c0 };
  }
  root.SPBEST = { go, list, keyOf, facts, judge, ruleOf, settle, score, total, reso, MATE, isGear };
})(typeof window === 'undefined' ? globalThis : window);
