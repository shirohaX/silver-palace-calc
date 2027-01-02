/* 最適装備の探索 window.SPBEST。1人分の装備（セット・啓示・追記・モーティヴ・触媒）を、計算機の味方・敵・レベルと、コンボの回数に合わせて探す（2026-12-29の利用者の指示）。DOMに触れない。画面は find.js。
   go(b, combo, opt) を少しずつ進める（1回の next() で進み具合 0〜1 を返す。終わると結果を返す）。
     b      計算機の設定（app.js の full()。味方と敵を含む）
     combo  { 技のID: 回数 }。'@res' があれば共振の回数（手入力）、なければ溜まる量から自動
     opt    mot 'mix'（★5は共感1、★4以下は共感5。初期値）か 'min'（全部共感1）か 'max'（全部共感5）か 'keep'（いまのモーティヴのまま）
            cat 'find'（初期値）か 'keep'　ult 必殺チャージ効率の下限（1.4 なら140%。0は指定なし）　foe パリィと回避を、条件の回数だけ成功させるか
            seq { キャラの番号: [技のID, …] } 技を出す順番（回数は combo と同じにする。合わなければ使わない）　fx { 効果の名前（keyOf）: 1（いつも最大まで数える）か 0（数えない）}　lim 候補を { suit rev mot ench cat: 番号の配列 } に絞る（画面で選んだ物の固定と、テストに使う。suit の '' は、部位ごとに別のセット）
   結果 { best 1位, suit rev mot 項目ごとの順位（それを使うときの最良の組み合わせ）, now いまの設定, top いまの設定で追記だけを最大にした物, calls 計算した回数 }。1件は { v 合計, b 計算機の設定, R 計算の結果, suit rev mot, fx }

   効果の数え方：装備の効果は、コンボの技で発動できるものだけを数える（update.js の WHEN）。溜まる数は、コンボの中で溜まる数まで。続く時間は見ない。
   順番：opt.seq がなければ、数えた効果を、技の全部に掛ける。あれば、戦闘開始から1回だけその順に出すとみなし、技ごとに、それまでに発動した分だけを掛ける（ordered）。「発動すると」はその技から、「命中すると」はそのヒットの次のヒットから（同じ技の残りのヒットにも乗る。docs/TRIGGERS.md）。共振は、溜めたヒットの時点の能力で、溜めた量の割合で足す（技の中では、ヒットごとに同じ量とみなす）。
   　　　探すときは、効果ごとに、掛かる技のダメージの重みで平均した数（means）を使い、上位を ordered で計算し直す。キャラ自身と味方の効果、味方へ配る効果は、順番を見ない。
   キャラ自身と味方の効果は、計算機の「発動中の効果」の設定のまま（どの装備でも同じなので、順位にはほとんど影響しない）。
   探し方：engine.js と同じ式を、同じ形のヒットごとにまとめた速い計算 value() で、セット×啓示×モーティヴの全部について、追記4枠と触媒の組み合わせを交互に選び直す。上位は、追記×触媒の全部の組み合わせを調べ、最後に engine.js で計算し直して順位を決める。
   支援・回復役：opt.team に味方の設定とコンボを渡すと、本人ではなく、攻撃役（火力・制圧の味方）のダメージの合計で選ぶ（crew）。攻撃役は、opt.aim（キャラの番号の配列）で、役割と関係なく決められる。同点なら、必殺チャージ効率が必要量に届く物、本人のダメージが大きい物の順。
   部位ごとに別のセットを付ける場合（セット効果なし）も調べる。確かめ方は tests/best.js（小さな範囲での総当たりとの一致）。 */
(function (root) {
  'use strict';
  const E = root.SPE, SP = root.SP, X = root.SPX, COST = [0, 1, 3, 7], POWER = 14;
  const TAG = Object.fromEntries(Object.entries(X.tag).filter(([, l]) => Array.isArray(l)).map(([k, l]) => [k, new Set(l)])), STAM = X.tag.stam, TICK = X.tag.tick;
  const MATE = { shield: ['1502', '1014'] }; /* シールドができるキャラ。TAG の shield の持ち主 */

  /* ---- コンボの合計 ---- 計算機の結果欄（app.js の inCombo・comboSum）と同じ */
  const charge = (R, combo) => R.moves.reduce((a, y) => a + y.gain * (combo[y.m.id] || 0), 0);
  const reso = (R, combo) => combo['@res'] !== undefined ? combo['@res'] : charge(R, combo) / R.e.gauge;
  const total = (R, combo) => R.moves.reduce((a, y) => a + y.exp * (combo[y.m.id] || 0), 0) + R.res.exp * reso(R, combo);

  /* ---- コンボの中身を、発動条件の判定（WHEN）が見る形にする ---- */
  const seqOf = (b, combo, opt) => { const l = opt.seq && opt.seq[b.char]; if (!l || !l.length) return null; const n = tally(l); return [...new Set([...Object.keys(n), ...Object.keys(combo)])].every(i => i === '@res' || (n[i] || 0) === (combo[i] || 0)) ? l : null; }, tally = l => l.reduce((o, i) => { o[i] = (o[i] || 0) + 1; return o; }, {});
  const real = m => !TAG.add.has(m.id) && !TAG.sub.has(m.id), KIND = { shield: m => TAG.shield.has(m.id) }, hitsOf = m => m.h.reduce((a, h) => a + h[2], 0); /* real＝発動の回数に数える技 */
  const head = (m, n) => { const o = []; for (const h of m.h) { if (n <= 0) break; o.push([h[0], h[1], Math.min(h[2], n)]); n -= h[2]; } return o; }; /* 技の、始めの n ヒット */
  function facts(b, combo, opt = {}) {
    const list = E.CM.get(b.char).mv, mates = b.allies.map(a => a.char).filter(Boolean), kit = new Set([...b.cats, ...b.allies.flatMap(a => a.cats || [])]), seq = seqOf(b, combo, opt), base = seq ? E.calc(b) : E.gains(b), hand = combo['@res'], by = new Map(list.map(m => [m.id, m])), all = charge(base, combo);
    const same = { mate: k => mates.filter(id => MATE[k].includes(id)).length, force: opt.fx || {}, el: E.CM.get(b.char).el, S: base.S, suit: E.suitOf(b), has: k => kit.has(k) ? 1 : 0 };
    const gain = new Map(base.moves.map(y => [y.m.id, y.gain])), fill = m => m.r === undefined || (m.e || same.el) !== same.el ? 0 : SP.arr[m.r][b.sk[E.LV[m.t]] - 1] * (m.t === 'exec' && !m.h[0][4] ? base.e.defLoss : 1); /* fill＝溜まる量の比。装備で上がるレベルと共振効率を入れない（入れると、どの装備から探し始めるかで、夜明方の割合が変わる） */
    const cure = m => { const t = TICK[m.id]; return t && b.con >= t[1] ? t[0] : 0; }; /* その技で回復する回数。心象深度が足りなければ0（フェイスは深度1から） */
    /* cast 出した技の回数、past 当たり終えた技の回数。順番があるときは、seq の from〜to 番目。end＝to 番目の技も当たり終えている。part＝to 番目の技のうち、もう当たったヒットの数 */
    function view(cast, past, from, to, end, part = 0) {
      const of = k => list.filter(m => k[m.id] > 0).map(m => ({ m, k: k[m.id], n: hitsOf(m) })), mv = of(cast), full = past === cast ? mv : of(past), now = part ? by.get(seq[to]) : null, old = now ? [...full, { m: now, k: 1, n: part, h: head(now, part) }] : full, sum = (l, f, g) => l.reduce((a, x) => a + (f(x.m) ? g(x) : 0), 0);
      const tag = k => sum(mv, m => TAG[k].has(m.id), x => x.k), dash = tag('dash') + tag('dodge'), casts = (l, ty) => sum(l, m => m.t === ty && real(m), x => x.k), cut = (a, z, done, p) => view(tally(seq.slice(a, z + 1)), tally(seq.slice(a, done ? z + 1 : z)), a, z, done, p), got = charge(base, past) + (now ? gain.get(now.id) * part / hitsOf(now) : 0);
      const c = {
        ...same, cast: ty => casts(mv, ty), done: ty => casts(old, ty), castIf: f => sum(mv, m => !TAG.add.has(m.id) && f(m), x => x.k), hitIf: f => old.reduce((a, x) => a + (x.h || x.m.h).reduce((s, h) => s + (f(x.m, h[0]) ? h[2] : 0), 0) * x.k, 0),
        hit: ty => sum(old, m => !ty || m.t === ty, x => x.n * x.k), foe: k => opt.foe ? Infinity : k === 'parry' ? Math.max(cast.parry || 0, tag(k) - (cast.parry || 0)) : tag(k), /* パリィ1回に「パリィ」と「パリィ反撃」の両方が入るので、足さずに多いほうを数える */ taken: tag('taken'), dash: opt.foe ? Infinity : Math.max(1, dash), /* 回避の動作は、いつでもできるので1回は数える */
        heal: sum(mv, m => cure(m), x => x.k), deep: mv.reduce((a, x) => Math.max(a, TICK[x.m.id] && !cure(x.m) ? TICK[x.m.id][1] : 0), 0), /* deep＝心象深度が足りなくて回復にならない技があるとき、要る深度 */ heals: full.reduce((a, x) => a + cure(x.m) * x.k, 0), /* 回復は技の終わりから始まるので、次の技から数える */ shield: tag('shield'), stam: opt.foe ? Infinity : Math.max(1, dash + Object.entries(STAM).reduce((a, [id, n]) => a + (cast[id] || 0) * n, 0)), res: past === combo ? reso(base, past) : hand === undefined ? got / base.e.gauge : all ? hand * got / all : 0,
      };
      c.mid = !!seq && !end; /* 順番どおりに出している途中か */
      /* wheel(種類…)＝種類ごとに、次の1ヒットだけに掛かる効果（夜明方）が、いまのヒットに掛かるか。全部の種類を使い切るか、奇襲を出し直すと、また1ヒットずつ。出し終えたとき（end）は、どれかに掛かったか。
         順番がなければ、種類を交互に出したときに掛かるヒットが、共振ゲージを溜める割合（0〜1。共振にだけ効く効果のため） */
      c.wheel = (...l) => {
        if (!seq) { const g = l.map(ty => mv.filter(x => x.m.t === ty && x.n > 0).reduce((a, x) => [a[0] + x.k, a[1] + x.n * x.k, a[2] + fill(x.m) * x.k], [0, 0, 0])), lap = Math.min(...g.map(x => x[0])) + Math.max(1, c.cast('chain')), n = mv.reduce((a, x) => a + fill(x.m) * x.k, 0); return n > 0 ? g.reduce((a, [k, h, y]) => a + (h ? Math.min(k, lap) * y / h : 0), 0) / n : 0; }
        let have = new Set(), any = 0; for (let i = from; i <= to; i++) { const m = by.get(seq[i]); if (m.t === 'chain' && real(m)) have = new Set(l); for (let k = i < to || end ? hitsOf(m) : part; k > 0 && have.has(m.t); k--) { any = 1; have.delete(m.t); if (!have.size) have = new Set(l); } }
        return end ? any : have.has(by.get(seq[to]).t) ? 1 : 0;
      };
      /* first(種類, n)＝奇襲のあと、その種類を n 回出すと切り替わる効果（石灰岩）が、切り替わる前か。n 回目からは切り替わった後で、奇襲を出し直すと戻る。順番がなければ、その種類のうち、切り替わる前に出す割合 */
      c.first = (ty, n) => { if (!seq) { const k = c.cast(ty); return k < n ? 1 : (n - 1) / k; } let k = 0; for (let i = from; i <= to; i++) { const m = by.get(seq[i]); if (!real(m)) continue; if (m.t === 'chain') k = 0; if (m.t === ty) k++; } return k < n ? 1 : 0; };
      /* after(種類)＝その種類を初めて出した所から後だけを数える、at(種類)＝最後にその種類を出した時点まで。順番がなければ、どちらも全体 */
      const find = ty => KIND[ty] || (m => m.t === ty && real(m)); c.after = c.at = () => c;
      if (seq) { c.after = ty => { for (let i = from; i <= to; i++) if (find(ty)(by.get(seq[i]))) return cut(i, to, end, part); return c; }; c.at = ty => { for (let i = to; i >= from; i--) if (find(ty)(by.get(seq[i]))) return cut(from, i); return c; }; }
      return c;
    }
    const c = view(combo, combo, 0, seq ? seq.length - 1 : 0, 1); if (!seq) return c;
    let past = {}; c.steps = seq.map((id, i) => { const cast = { ...past, [id]: (past[id] || 0) + 1 }, x = view(cast, past, 0, i); const p = past, h = []; x.upto = n => n ? h[n] ||= view(cast, p, 0, i, 0, n) : x; past = cast; return x; }); c.seq = seq; /* upto(n)＝その技の n ヒットが当たった時点 */
    /* 技ごとの重み（いまの装備での1回分のダメージ）。t 直接攻撃、r その技が溜めた分の共振、w ヒットごとの直接攻撃、row ヒットが技の何行目か */
    const num = new Map(base.moves.map(y => [y.m.id, y])); c.load = seq.map(id => { const y = num.get(id); const m = by.get(id), row = m.h.flatMap((h, i) => Array(h[2]).fill(i)); return { m, row, w: row.map(i => y ? y.rows[i].exp : 0), t: y ? y.exp : 0, r: y && all ? base.res.exp * y.gain / all * reso(base, combo) : 0 }; });
    return c;
  }
  /* モーティヴの自動変換の効果：元の発動条件（x）から数える */
  const MISS = { battle: '', shield: '本人がシールドを付ける技', heal: '本人が回復する技', parry: 'パリィの成功', dodge: '回避の成功', resonance: '共振1回分のゲージ', taken: '攻撃を受けること', kill: '敵を倒すこと', stamina: 'スタミナの消費' };
  function auto(x) {
    const ty = x.ty || [], ok = m => (!x.ty || ty.includes(m.t)) && (!x.sk || x.sk.includes(m.k)), w = ty.map(k => k === 'dodge' ? '回避' : E.TY[k]).join('か') || '条件の技';
    if (x.ev === 'cast') return [c => c.castIf(ok) + (ty.includes('dodge') ? c.dash : 0), w];
    if (x.ev === 'hit') return [c => x.el && x.el !== c.el ? 0 : c.hitIf((m, id) => ok(m) && (!x.id || x.id.includes(id))), x.ty ? w : '攻撃'];
    const f = { battle: () => 1, shield: c => c.shield, heal: c => x.m > 1 ? c.heals : c.heal, parry: c => c.foe('parry'), dodge: c => c.foe('dodge'), resonance: c => c.res + 1e-9, taken: c => c.taken, kill: () => 0, stamina: c => c.stam }[x.ev];
    if (f) return [f, MISS[x.ev]];
    return x.ev === 'beforeHit' && x.tb ? [() => 0, `敵のHPが${x.tb * 100}%未満のとき（コンボから分からない）`] : null;
  }
  const keyOf = f => f.id.replace(/^(my|al\d)_/, ''), ruleOf = f => X.when[keyOf(f)] || f.x && auto(f.x) || null;
  /* 装備の効果 f がいくつ溜まるか。n 数、w 足りない物の名前、by 利用者が決めた（0・1）、late 最終ステータスで決まる、need 計算機にない追加の条件 */
  function judge(f, c) {
    if (f.mis) return { n: 0, w: '' };
    if (f.fixed || f.count) return { n: f.m, w: '' };
    const r = ruleOf(f), z = c.force[keyOf(f)]; if (z === 0) return { n: 0, w: r ? r[1] : '', by: 0 }; if (z === 1) return { n: f.def ?? f.m, w: r ? r[1] : '', by: 1 }; if (!r) return { n: 0, w: '条件が未登録', none: 1 };
    const n = r[0](c) || 0; return { n: Math.max(0, Math.min(f.m, r[2] && r[2].part ? n : Math.floor(n + 1e-9))), w: r[1] === MISS.heal && c.deep ? `心象深度${c.deep}以上（${r[1]}）` : r[1], ...r[2] }; /* part＝割合のまま数える効果 */
  }
  const GEAR = /^(my_|cat_)/, isGear = f => GEAR.test(f.id);
  /* 同じ全体効果を味方も持っているときの、味方の分のスタック数。計算機では1回だけ数え、本人の分が残る（engine.js の effects） */
  const mateFx = b => { const o = new Map(); E.effects({ ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [] }).forEach(f => f.key && f.ally && o.set(f.key, E.stackOf(b, f))); return o; };
  /* 設定 b の装備の効果を数える。read(c, S) は、コンボの中身 c と最終ステータス S での数 { fx 計算機の「発動中の効果」と同じ形, notes 画面用の内訳 }、all は全部の効果、fx は装備以外の分 */
  function reader(b) {
    const kit = new Set([...b.cats, ...b.allies.flatMap(a => a.cats || [])]), has = k => kit.has(k) ? 1 : 0, suit = E.suitOf(b), mate = mateFx(b), fx0 = Object.fromEntries(Object.entries(b.fx || {}).filter(([k]) => !GEAR.test(k))), all = E.effects(b), mine = all.filter(f => isGear(f) || b.take && b.take.includes(f.id)); /* take＝味方の装備の効果のうち、受け取る本人の技で付くもの（魂なき者の謎） */
    return { all, fx: fx0, read(c0, S) {
      const c = { ...c0, suit, has, S }, fx = { ...fx0 }, notes = [];
      for (const f of mine) { const j = judge(f, c), a = mate.get(f.key) || 0; let n = Math.max(j.n, a); if (j.need && !(S[j.need[0]] >= j.need[1] - 1e-9)) n = a; if (!f.fixed && (f.ally || n !== (f.off ? 0 : f.def ?? f.m))) fx[f.id] = n; notes.push({ f, n, w: j.w, by: j.by, say: j.say, wait: j.wait, each: j.each, mate: a > j.n }); }
      return { fx, notes };
    } };
  }
  const alike = (a, b) => { let n = 0; for (const k in a) { if (a[k] !== b[k]) return false; n++; } for (const k in b) n--; return !n; };
  /* その設定の装備の効果を、コンボで発動できる数にそろえた「発動中の効果」。順番があるときは、全部出し終えたときの数 */
  function settle(b, combo, opt, c0) {
    const c = c0 || facts(b, combo, opt), r = reader(b), fx1 = r.read(c, E.build({ ...b, fx: r.fx }, r.all).S).fx, B = E.build({ ...b, fx: fx1 }, r.all), z = r.read(c, B.S); return alike(fx1, z.fx) ? { ...z, B } : z; /* 最終ステータスで決まる数があるので、2回通す。B＝答えの数での E.build（同じ数のまま変わらなければ） */
  }
  /* 候補の効果の一覧（「数える・数えない」を選ぶ欄に出す）。属性違いと、味方だけに掛かる効果と、いつも有効な効果は除く */
  function list(b, combo, opt) {
    const c = facts(b, combo, opt), bare = { ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [] }, cl = E.CM.get(b.char).cl;
    const see = (o, pre, x = {}) => E.effects({ ...bare, ...o }).filter(f => f.id.startsWith(pre) && !f.ally && !f.mis && !f.fixed && !f.count && f.s !== 'allies').map(f => ({ f, key: keyOf(f), ...judge(f, { ...c, ...x }) })).map(j => c.steps && j.wait && !opt.team ? { ...j, n: 0 } : j);
    return [['suit', SP.suits.map(s => [s.n, see({ gear: b.gear.map(() => ({ suit: s.id, lv: 70, ra: 5, ref: 0 })) }, 'my_s', { suit: s.id })])], ['rev', SP.rev.map(r => [r.n, see({ rev: { id: r.a, add: [] } }, 'my_r', { suit: '2' })])], ['mot', SP.mot.filter(m => m.cl === cl).map(m => [m.n, see({ mot: { id: m.id, ref: 1 } }, 'my_m')])], ['cat', E.CAT.map(x => [x[1], see({ cats: [x[0]] }, 'cat_', { has: k => k === x[0] || c.has(k) ? 1 : 0 })])]].map(([k, l]) => [k, l.filter(x => x[1].length)]);
  }
  const score = (b, combo, opt, c = facts(b, combo, opt)) => { if (c.steps) return ordered(b, combo, opt, c); const s = settle(b, combo, opt, c), x = { ...b, fx: s.fx }, R = E.calc(x, s.B); return { v: total(R, combo), b: x, R, fx: s.fx, notes: s.notes }; };
  /* 順番どおりに1回だけ出したときの合計。v のほかに、rn 共振の回数、rs 共振の合計、steps 技ごとのダメージを返す。
     効果の数は、ヒットごとに、その直前までに溜まった数で掛ける。技の始めと最後のヒットで数が同じなら、技をまとめて計算する（数は、技の途中で増えるだけか、夜明方のように1から0へ変わるだけなので、途中だけ違うことはない）。
     notes の n は技に掛かった数の最大、from は、初めて掛かる技が何番目か（0から）、half は、その技の途中から、uses は、掛かった技の回数、hits は、掛かったヒットの数、stop は、途中で切れたか。どの技にも掛からなければ n は0で、never が付く。味方のダメージで選ぶとき（opt.crew）の、味方にも掛かる効果は、出し終えたときの数のまま */
  function ordered(b, combo, opt, c) {
    const r = reader(b), e = E.enemyOf(b), S0 = E.build({ ...b, fx: r.fx }, r.all).S, seen = new Map(), hand = combo['@res'], ice = b.char === '1008' && b.passive ? 2 : 0, last = settle(b, combo, opt, c), top = last.notes.map(y => ({ ...y, n: 0, end: y.n })); let v = 0, got = 0, held = 0, steps = [];
    const at = x => {
      const key = JSON.stringify(r.read(x, S0).notes.map(y => y.n)); let z = seen.get(key);
      if (!z) { const { fx, notes } = r.read(x, E.build({ ...b, fx: r.read(x, S0).fx }, r.all).S), y = { ...b, fx }, B = E.build(y, r.all); seen.set(key, z = { y, B, notes, res: E.resonance(B.c.el, B.S, e, ice).exp, d: new Map() }); } return z;
    };
    c.steps.forEach((x, i) => {
      const { m, row } = c.load[i], H = row.length, was = v, used = new Set(), dmg = z => { let d = z.d.get(m.id); if (!d) z.d.set(m.id, d = E.moveDamage(z.y, z.B, m, e)); return d; };
      const add = (z, exp, gain, n, j) => { v += exp; got += gain; held += gain * z.res; z.notes.forEach((q, k) => { const t = top[k]; if (q.n > 0) { if (t.from === undefined) { t.from = i; t.half = j > 0; } used.add(k); t.hits = (t.hits || 0) + n; } if (q.n > t.n) t.n = q.n; }); };
      const first = at(x), end = H > 1 ? at(x.upto(H - 1)) : first; let j = 0, z = first;
      if (z !== end) for (; z !== end; z = at(x.upto(j))) { const d = dmg(z); add(z, d.rows[row[j]].exp, d.gain / H, 1, j); j++; }
      const d = dmg(z); if (!j) add(z, d.exp, d.gain, H, 0); else add(z, row.slice(j).reduce((a, k) => a + d.rows[k].exp, 0), d.gain * (H - j) / H, H - j, j);
      steps.push(v - was); used.forEach(k => { top[k].uses = (top[k].uses || 0) + 1; });
    });
    const whole = y => opt.crew && y.f.s !== 'self' && !y.f.ally, notes = top.map(y => whole(y) ? { ...y, n: y.end, from: 0, half: false } : y.end > 0 && !y.n ? { ...y, never: 1 } : y.n > 0 && !y.end ? { ...y, stop: 1 } : y), fx = { ...r.fx }; notes.forEach(({ f, n, end }) => { const k = f.alt ? end : n; if (!f.fixed && (f.ally || k !== (f.off ? 0 : f.def ?? f.m))) fx[f.id] = k; }); /* 切り替わる効果（石灰岩）は、両方が付いた形にならないように、出し終えたときの数にする */
    const x = { ...b, fx }, R = E.calc(x), rn = hand === undefined ? got / e.gauge : hand, rs = hand === undefined ? held / e.gauge : got ? hand * held / got : hand * R.res.exp;
    return { v: v + rs, rn, rs, steps, b: x, R, fx, notes };
  }
  /* 効果 f が、ステータス k を通して技に掛かる重み。共振だけ、ある種類の技だけに効くものがある */
  const TYPE = { basicDmg: 'basic', chargeDmg: 'charge', skillDmg: 'skill', ultDmg: 'ult', chainDmg: 'chain', execDmg: 'exec', chainMultiplier: 'chain' }, ONLYRES = /^(ampRate|ampMult|resonancePen|resonanceEfficiency)$/, BOTH = /^(atkPct|flatAtk|allDmg|taken|deep|finalDmgPct|el_|deep_|pen_)/;
  const fits = (o, m, id, el) => o.any ? o.any.some(x => fits(x, m, id, el)) : (!o.k || o.k.includes(m.k)) && (!o.id || o.id.includes(id)) && (!o.ty || o.ty.includes(m.t)) && (!o.el || o.el === el);
  const heft = (f, k, { m, t, r }, el) => f.only ? t * m.h.filter(h => fits(f.only, m, h[0], m.e || el)).length / (m.h.length || 1) : ONLYRES.test(k) ? r : TYPE[k] ? m.t === TYPE[k] ? t : 0 : t + (BOTH.test(k) ? r : 0);
  /* 探すとき用：順番どおりに出したときの、効果 f の平均の数 { ステータス: 数 }。c は付ける装備に合わせた facts、less は味方が持っている分。技の途中で数が変わるときは、直接攻撃はヒットのダメージ、共振はヒットの数の割合で平均する */
  function means(f, c, less = 0) {
    const l = c.steps.map((x, i) => {
      const { w, row } = c.load[i], H = row.length, n = p => Math.max(0, judge(f, { ...x.upto(p), S: c.S, suit: c.suit, has: c.has }).n - less), end = H > 1 ? n(H - 1) : n(0); let j = 0, a = H > 1 ? n(0) : end, d = 0, r = 0, sum = 0; if (a === end) return [end, end];
      for (; a !== end; a = n(j)) { d += a * w[j]; sum += w[j]; r += a; j++; } const all = w.reduce((p, q) => p + q, 0); return [all > 0 ? (d + end * (all - sum)) / all : end, (r + end * (H - j)) / H];
    }), at = Object.keys(f.v).length ? Object.keys(f.v) : ['atkPct'];
    return Object.fromEntries(at.map(k => { const w = c.load.map(y => heft(f, k, y, c.el)), s = w.reduce((a, y) => a + y, 0), q = ONLYRES.test(k) ? 1 : 0; return [k, s > 0 ? l.reduce((a, n, i) => a + n[q] * w[i], 0) / s : 0]; }));
  }

  /* ---- 支援・回復役 ---- 装備を、攻撃役のダメージの合計で選ぶ（2026-12-30の利用者の指示）。4人の合計で選ぶと、支援役にも火力用の装備が付くため、使わない（docs/SPEC.md）
     opt.team は、味方の枠の順の [{ b 計算機の設定, k コンボ }]（空の枠は null）。本人の設定 b と同じ形。
     装備の効果は、4人とも「自分の技で発動でき、自分のステータスが条件に届くもの」だけを数える。キャラ自身の効果は、計算機の「発動中の効果」のまま */
  const ATK = /火力|制圧/, isAtk = id => ATK.test(E.CM.get(id).role), hits = (opt, id) => opt.aim ? opt.aim.includes(id) : isAtk(id), /* hits＝ダメージを合計に入れる人（攻撃役）か */ suffix = f => f.id.replace(/^my_/, '');
  const formOf = b => ({ char: b.char, con: b.con, suit: E.suitOf(b) || '', mot: b.mot.id || '', ref: b.mot.ref, rev: b.rev.id || '', cats: b.cats.filter(Boolean) }); /* 味方の枠に入れる形 */
  const bareOf = b => ({ ...b, mot: { ...b.mot, id: '' }, gear: b.gear.map(g => ({ ...g, suit: '' })), rev: { ...b.rev, id: '', add: [] }, cats: [] }), pad = l => [...l, {}, {}, {}].slice(0, 3);
  const reach = (f, from, to) => !(f.s === 'self' || (f.s === 'same' || f.s === 'sameall') && from !== to || (f.s === 'grav' || f.s === 'rad') && f.s !== to); /* 味方の効果 f が、属性 to のキャラに届くか（engine.js の effects と同じ） */
  const WORN = /^(s\d|r\d|mx?\d|cat_)/; /* 味方の効果のうち、装備の分（al0_ のあとの名前） */
  /* 利用者が「発動中の効果」で決めた数を、だれの効果かで分ける。先頭が本人、あとは味方の枠の順。装備の効果は、技とステータスから数え直すので入れない */
  function setsOf(b, slot) {
    const l = [{}, ...slot.map(() => ({}))];
    Object.entries(b.fx || {}).forEach(([k, n]) => { const m = /^al(\d)_(.*)$/.exec(k), j = m ? slot.indexOf(+m[1]) + 1 : 0; if (m) { if (j && !WORN.test(m[2])) l[j][m[2]] = n; } else if (/^self_/.test(k)) l[0][k.slice(5)] = n; });
    return l;
  }
  /* 装着者 x の装備が、ほかの人に配る効果の数。x の技と、x の最終ステータスで決める */
  function given(x, k, opt, c0) {
    const s = settle(x, k, opt, c0), S = (s.B || E.build({ ...x, fx: s.fx })).S, kit = new Set([...x.cats, ...x.allies.flatMap(a => a.cats || [])]), c = { ...c0, S, suit: E.suitOf(x), has: y => kit.has(y) ? 1 : 0 }, rad = e => [x.char, ...x.allies.map(a => a.char)].filter(i => i && E.CM.get(i).el === e).length;
    const l = E.ownFx(x).filter(f => isGear(f) && f.s !== 'self').map(f => { const j = f.mis ? { n: 0, w: '' } : f.count ? { n: rad(f.count), w: '' } : judge(f, c), q = [f.need, j.need].filter(Boolean), ok = q.every(([s, v, over]) => over ? S[s] > v + 1e-9 : S[s] >= v - 1e-9); return { f, ...j, m: j.n, n: ok ? j.n : 0, short: !ok }; });
    return { S, l };
  }
  /* 必殺技を laps 周に1回出すのに要る、必殺チャージ効率。本人の技の回復量には効率が掛かり、味方の技の分は半分が効率なしで入る */
  const charged = (id, k) => { const v = X.ue[id][1].split(' '); return E.CM.get(id).mv.reduce((a, m, i) => a + v[i] * (k[m.id] || 0), 0); };
  function needUlt(id, k, team, laps) { const me = charged(id, k), sub = team.reduce((a, p) => a + (p ? charged(p.b.char, p.k) / 2 : 0), 0); return me > 0 ? Math.max(0, (X.ue[id][0] / laps - sub) / me) : 0; }
  function crew(b, combo, opt) {
    const slot = b.allies.map((a, i) => a.char && opt.team[i] ? i : -1).filter(i => i >= 0), P = [{ b, k: combo }, ...slot.map(i => opt.team[i])], sets = setsOf(b, slot), aim = P.map((p, j) => j).filter(j => hits(opt, P[j].b.char)), mine = aim[0] === 0, el = P.map(p => E.CM.get(p.b.char).el), foe = { foe: opt.foe, fx: opt.fx, seq: opt.seq, crew: 1 };
    const own = P.map((p, j) => Object.fromEntries(j ? Object.entries(p.b.fx || {}).filter(([k]) => /^self_/.test(k)) : Object.entries(sets[0]).map(([k, n]) => ['self_' + k, n]))); let facts0 = null;
    /* 本人が g（装備）を付けたときの、4人の設定。味方どうしの効果でチャージ効率が変わるので、数え方は2回通す */
    function seat(g) {
      const Q = P.map((p, j) => j ? p.b : g), form = Q.map(formOf); let give, bs = Q.map((q, j) => ({ ...q, enemy: b.enemy, cats: q.cats.filter(Boolean), allies: pad(form.filter((_, i) => i !== j)), fx: { ...own[j] } }));
      facts0 ||= bs.map((x, j) => facts(x, P[j].k, foe));
      for (let t = 0; t < 2; t++) {
        give = bs.map((x, j) => given(x, P[j].k, foe, facts0[j])); const mine = (f, j) => judge(f, { ...facts0[j], S: give[j].S, suit: E.suitOf(bs[j]) }).n; give.forEach((g, i) => g.l.forEach(y => { if (y.to) { y.led = y.to(facts0[i]) > 0; y.got = P.map((_, j) => j === i || !y.led || !reach(y.f, el[i], el[j]) ? 0 : mine(y.f, j)); y.n = Math.max(...y.got); } })); /* to＝受け取る人が、自分の技で付ける効果。to(c) は、そのために装着者に要る行動（c は装着者の facts）。got は人ごとの数 */
        bs = bs.map((x, j) => { const fx = { ...own[j] }, most = new Map(), take = []; let at = 0; P.forEach((_, i) => i !== j && give[i].l.forEach(y => y.f.key && reach(y.f, el[i], el[j]) && most.set(y.f.key, Math.max(most.get(y.f.key) || 0, y.n))));
          P.forEach((_, i) => { if (i === j) return; const pre = `al${at++}_`; give[i].l.forEach(y => { const k = pre + suffix(y.f); if (y.led) take.push(k); fx[k] = y.to ? y.got[j] : y.f.key ? most.get(y.f.key) ?? 0 : y.n; }); Object.entries(sets[i]).forEach(([k, n]) => { fx[pre + k] = n; }); }); return { ...x, fx, take }; });
      }
      return { bs, give };
    }
    const hurt = bs => aim.map(j => ({ id: P[j].b.char, ...score(bs[j], P[j].k, foe, facts0[j]) })), needs = P.map((p, j) => [2, 1].map(n => needUlt(p.b.char, p.k, P.filter((_, i) => i !== j), n))), sum = l => l.reduce((a, x) => a + x.v, 0); if (opt.lite) return { v: g => sum(hurt(seat(g).bs)) }; /* lite＝攻撃役の合計だけが要るとき */
    /* 探すとき用の速い計算。攻撃役の設定を1度だけ作り、支援役の装備が足すステータスだけを替えて、engine.js で計算する。同じ足し方なら、値を使い回す */
    const base = seat(bareOf(b)), at = aim.filter(j => j).map(j => {
      const s = settle(base.bs[j], P[j].k, foe, facts0[j]), x = { ...base.bs[j], fx: { ...s.fx } }, all = E.effects(x), e = E.enemyOf(x), mv = E.CM.get(x.char).mv.filter(m => P[j].k[m.id] > 0), have = new Map(); if (facts0[j].steps) s.notes.forEach(({ f, wait }) => { if ((f.s === 'self' || wait || f.ally) && !f.fixed) { const a = Object.values(means(f, { ...facts0[j], S: base.give[j].S })); x.fx[f.id] = a.reduce((p, q) => p + q, 0) / a.length; } }); /* 順番を決めてある人の、本人だけの効果は平均の数にする */ s.notes.forEach(y => y.f.key && have.set(y.f.key, y.n)); base.give.forEach((g, i) => i && i !== j && g.l.forEach(y => y.f.key && reach(y.f, el[i], el[j]) && have.set(y.f.key, Math.max(have.get(y.f.key) || 0, y.n))));
      return { el: el[j], have, own: f => { const c = { ...facts0[j], S: base.give[j].S, suit: E.suitOf(x) }; if (!c.steps) return judge(f, c).n; const a = Object.values(means(f, c)); return a.reduce((p, q) => p + q, 0) / a.length; }, hit: v => { const man = { ...x.man }; for (const k in v) man[k] = (+man[k] || 0) + (E.FLAT.has(k) ? v[k] : v[k] * 100); const y = { ...x, man }, B = E.build(y, all); return total({ e, moves: mv.map(m => ({ m, ...E.moveDamage(y, B, m, e) })), res: E.resonance(B.c.el, B.S, e, x.char === '1008' && x.passive ? 2 : 0) }, P[j].k); } };
    });
    const zero = at.reduce((a, x) => a + x.hit({}), mine ? score(base.bs[0], combo, foe, facts0[0]).v : 0) || 1, kinds = [], known = new Map(), mem = new Map(), near = new Map();
    const kind = v => { const k = JSON.stringify(v.map(o => Object.entries(o).sort())); if (!known.has(k)) { known.set(k, kinds.length); kinds.push(v); } return known.get(k); };
    /* 装備1か所分（l は E.ownFx の効果）が、攻撃役それぞれに足すステータスの組の番号を返す関数。必要ステータスの条件があるものは、本人の最終ステータスで決める */
    /* 本人の触媒 l がそろうと働き出す、味方の触媒の効果（金黄玉と異火塩は、ほかの人が付けた輝朝星と薔薇輝を働かせる） */
    const wake = l => slot.flatMap((_, i) => { const x = base.bs[i + 1], has = k => l.includes(k) || base.bs.some((y, j) => j && y.cats.includes(k)) ? 1 : 0, c = { ...facts0[i + 1], S: base.give[i + 1].S, suit: E.suitOf(x) }; return E.ownFx({ ...bareOf(x), cats: x.cats }).filter(f => /^cat_/.test(f.id) && f.s !== 'self').map(f => ({ f, n: judge(f, { ...c, has }).n, q: [] })).filter(y => y.n > base.give[i + 1].l.find(z => z.f.id === y.f.id).n); });
    function part(l, c, more = []) {
      const fs = l.filter(f => isGear(f) && f.s !== 'self' && !f.mis).map(f => { const j = f.count ? { n: el.filter(e => e === f.count).length } : judge(f, c); return { f, n: j.to ? f.m : j.n, to: j.to && at.map(a => j.to(c) > 0 ? a.own(f) : 0), late: j.late && ruleOf(f)[0], q: [f.need, j.need].filter(Boolean) }; }).filter(y => y.late || y.n > 0).concat(more);
      const put = (o, y, n) => at.forEach((a, i) => { const k = y.to ? y.to[i] : Math.max(0, n - (y.f.key && a.have.get(y.f.key) || 0)); if (k && reach(y.f, el[0], a.el)) Object.entries(y.f.v).forEach(([s, v]) => { o[i][s] = (o[i][s] || 0) + v * k; }); }), fixed = fs.filter(y => !y.late && !y.q.length), loose = fs.filter(y => y.late || y.q.length), fresh = l => { const o = at.map(() => ({})); fixed.forEach(y => put(o, y, y.n)); l.forEach(([y, n]) => put(o, y, n)); return kind(o); }, one = fresh([]), seen = new Map();
      return !loose.length ? () => one : stat => { const n = loose.map(y => y.q.every(([s, v, over]) => over ? stat(s) > v + 1e-9 : stat(s) >= v - 1e-9) ? y.late ? Math.min(y.f.m, Math.floor(y.late({ S: { atk: stat('atk') } }))) : y.n : 0), k = n.join(); if (!seen.has(k)) seen.set(k, fresh(loose.map((y, i) => [y, n[i]]))); return seen.get(k); };
    }
    function all(ids) { let k = 0; for (const i of ids) k = k * 4096 + i; let v = mem.get(k); if (v === undefined) { const o = at.map((_, i) => { const z = {}; for (const d of ids) for (const s in kinds[d][i]) z[s] = +((z[s] || 0) + kinds[d][i][s]).toFixed(9); return z; }), t = JSON.stringify(o.map(z => Object.entries(z).sort())); v = near.get(t); if (v === undefined) near.set(t, v = at.reduce((a, x, i) => a + x.hit(o[i]), 0)); mem.set(k, v); } return v; }
    /* 選ぶ基準。攻撃役の伸びがほぼすべてで、同点のとき（差が0.1%未満）だけ、チャージ効率と本人のダメージで決まる */
    const goal = (v, me, eff) => Math.max(1e-9, v / zero - 1 + 5e-4 * Math.min(1, needs[0][0] > 0 ? eff / needs[0][0] : 1) + (mine ? 0 : 1e-3 * me / zero));
    /* 1件を、4人とも engine.js で計算し直す。b は計算機に入れる形（味方の効果の数は、元の設定のまま） */
    function rate(g) {
      const { bs, give } = seat(g), l = hurt(bs), v = sum(l), me = mine ? l[0] : score(bs[0], combo, foe, facts0[0]), eff = give[0].S.ultChargeEff, fx = { ...Object.fromEntries(Object.entries(b.fx || {}).filter(([k]) => !GEAR.test(k))), ...Object.fromEntries(Object.entries(me.fx).filter(([k]) => GEAR.test(k))) };
      /* al＝味方の効果の数を、計算機の初期値（最大）と違う物だけ、キャラごとに { 味方: { al0_ のあとの名前: 数 } } */
      const al = {}; Object.entries(bs[0].fx).forEach(([k, n]) => { const m = /^al(\d)_(.*)$/.exec(k); if (!m) return; const i = +m[1] + 1, y = WORN.test(m[2]) && give[i].l.find(y => suffix(y.f) === m[2]), f = y && y.f; if (f && (f.fixed || f.count || !reach(f, el[i], el[0]) || n === (f.off ? 0 : f.def ?? f.m))) return; (al[P[i].b.char] ||= {})[m[2]] = n; });
      return { v, al, goal: goal(v, me.v, eff), own: me.v, eff, hits: l.map(({ id, v }, i) => ({ id, v, eff: give[aim[i]].S.ultChargeEff, need: needs[aim[i]] })), b: { ...g, fx }, R: me.R, fx, notes: me.notes.filter(y => isGear(y.f)).concat(give[0].l.filter(y => y.f.s === 'allies' || y.f.s === 'same')) };
    }
    return { base: base.bs[0], mine, wake, part, all, goal, rate, need: needs[0], aim: aim.map(j => P[j].b.char) };
  }
  /* 何人かの装備をまとめて選ぶ。基準は、攻撃役のダメージの合計。選ぶ人は、opt.all なら編成の全員、なければ本人と、ほかの支援・回復役。
     1人ずつ、ほかの人の装備を固定して選び直し、全員が替わらなくなるまで続ける。支援、回復、攻撃役の順に選ぶ（火力役から選ぶと、支援役の効果と重なる装備で止まりやすい）。
     止まったら、触媒・セット・啓示を人の間で入れ替えてから選び直し、良くなればまた続ける。無作為の20編成で、24通りの順番の全部から始めた中の最高と比べると、17編成は差が0.1%未満、最大で1.55%低い（2026-12-30）
     { v 攻撃役の合計, gear [本人, 味方の枠1〜3] の設定（空の枠は null）, slots { 味方の枠: 味方の枠に入れる形 }, none チャージ効率の下限に届かなかった人の番号 }
     opt.swift なら、その入れ替えをしない（順位の当たりを付けるとき。時間は約1/3。合計は、ふつう1〜2%、まれに6%低い）。opt.from は、その続きから始めるときの4人の設定（前の結果の g）。
     opt.lims は、全員の分の固定 [本人, 味方の枠1〜3]。なければ、固定（lim）とチャージ効率の下限（ult）は本人だけに使う */
  function* pair(b, combo, opt) {
    const P = [{ b, k: combo }, ...opt.team], sets = [setsOf(b, [])[0], ...[0, 1, 2].map(i => setsOf(b, [i])[1])], who = [0, 1, 2, 3].filter(i => !i || P[i] && (opt.all || !hits(opt, P[i].b.char))), { lim, lims, ult, all, ...rest } = opt, limit = j => lims ? lims[j] : j ? undefined : lim, wear = x => JSON.stringify([formOf(x), x.gear, x.rev.add]);
    /* 番号 j の人から見た設定。g は4人の設定 */
    const view = (g, j) => {
      const l = [0, 1, 2, 3].filter(i => i !== j && P[i]), fx = j ? Object.fromEntries(Object.entries(P[j].b.fx || {}).filter(([k]) => /^self_/.test(k))) : b.fx; if (j) l.forEach((i, n) => Object.entries(sets[i]).forEach(([k, v]) => { fx[`al${n}_${k}`] = v; }));
      return [{ ...g[j], fx, enemy: b.enemy, allies: j ? pad(l.map(i => formOf(g[i]))) : b.allies.map((a, i) => P[i + 1] ? formOf(g[i + 1]) : a) }, P[j].k, { ...rest, ult: j && !all ? 0 : ult, lim: limit(j), team: j ? [0, 1, 2].map(n => l[n] === undefined ? null : { b: g[l[n]], k: P[l[n]].k }) : [1, 2, 3].map(i => P[i] && { b: g[i], k: P[i].k }) }];
    };
    const turn = i => { const id = P[i].b.char; return (hits(opt, id) ? 2e4 : /回復/.test(E.CM.get(id).role) ? 1e4 : 0) + +id; }, order = who.slice().sort((i, j) => turn(i) - turn(j)), /* 支援、回復、攻撃役の順。だれを選んでいても同じ答えになるように、同じ役の中は番号の順 */ known = new Map(), none = new Set(), value = g => { const [x, k, q] = view(g, 0); return crew(x, k, { ...q, lite: 1 }).v(x); }; let done = 0;
    const far = () => 1 - .5 ** (done / (order.length * 3)); /* 進み具合。何回かかるかは先に分からないので、だんだん1に近づける */
    /* 1人ずつ選び直す。rough＝全員が1回ずつ選んで合計が上がらなければ、そこでやめる（見込みを調べるとき） */
    function* solve(g, rough) {
      let v = rough ? value(g) : 0;
      for (let n = 0, calm = 0; n < order.length * 6 && calm < order.length; n++) {
        const j = order[n % order.length], key = j + [0, 1, 2, 3].map(i => i === j || !P[i] ? '' : wear(g[i])).join(); let y = known.get(key);
        if (!y) { const [x, k, q] = view(g, j); let z = null; none.delete(j);
          for (const u of all && q.ult ? [q.ult, 0] : [q.ult]) { const it = go(x, k, { ...q, ult: u, brief: 1 }); let r; while (!(r = it.next()).done) yield far(); z = r.value.best; if (z) break; none.add(j); } /* 全員分を選ぶとき、チャージ効率の下限に届かない人は、下限なしで選ぶ */
          done++; y = z ? { ...g[j], gear: z.b.gear, rev: z.b.rev, mot: z.b.mot, cats: z.b.cats } : g[j]; known.set(key, y); }
        if (rough) { const h = g.map((z, i) => i === j ? y : z), w = wear(y) === wear(g[j]) ? v : value(h); if (w > v * (1 + 1e-6)) { calm = 1; v = w; } else calm++; g = h; } else if (wear(y) === wear(g[j])) calm++; else { g = g.map((z, i) => i === j ? y : z); calm = 1; }
      }
      return { v: value(g), g };
    }
    const now = P.map(p => p && p.b); let top = opt.from ? { v: value(opt.from), g: opt.from } : yield* solve(P.map((p, i) => p && (who.includes(i) ? { ...bareOf(p.b), mot: opt.mot === 'keep' ? p.b.mot : bareOf(p.b).mot, cats: opt.cat === 'keep' ? p.b.cats.filter(Boolean) : [] } : p.b)));
    /* 止まったところから抜け出すための、入れ替えの案。2人の間でセット・啓示・触媒を入れ替える案と、使っている触媒を分け直す案 */
    function* moves(g, first) {
      const free = k => opt[k] !== 'keep', held = (i, k) => (limit(i) || {})[k];
      for (const [x, i] of order.entries()) for (const j of order.slice(x + 1)) for (const ks of [['cats'], ['gear'], ['gear', 'cats'], ['gear', 'rev'], ['gear', 'rev', 'cats']]) {
        if (ks.includes('cats') && !free('cat') || ks.includes('gear') && (held(i, 'suit') || held(j, 'suit')) || ks.includes('rev') && (held(i, 'rev') || held(j, 'rev'))) continue;
        const of = (a, b) => ({ ...a, ...Object.fromEntries(ks.map(k => [k, k === 'rev' ? { ...a.rev, id: b.rev.id } : b[k]])) }); yield g.map((z, k) => k === i ? of(z, g[j]) : k === j ? of(z, g[i]) : z);
      }
      const all = order.flatMap(i => g[i].cats); if (!first || !free('cat') || all.length !== 6) return;
      for (const i of order) for (const j of order) if (i !== j) for (let a = 1; a < 6; a++) for (let c = a + 1; c < 6; c++) { const mine = [all[0], all[a], all[c]], rest = all.filter(k => !mine.includes(k)); yield g.map((z, k) => z && order.includes(k) ? { ...z, cats: k === i ? mine : k === j ? rest : [] } : z); } /* 触媒は、3つずつ2人に付けるとパワーの上限になる。1つ目の触媒が付く人を i とすれば、同じ分け方は2度出ない */
    }
    for (let up = !opt.swift, n = 0; up && n < 5; n++) {
      up = false; const l = []; let t = 0; for (const g of moves(top.g, !n)) { const v = value(g); if (v > top.v * .97 && !near1(v, top.v) && !l.some(x => near1(x.v, v))) l.push({ v, g }); if (++t % 8 === 0) yield far(); }
      for (const x of l.sort((p, q) => q.v - p.v).slice(0, n ? 1 : 2)) { const r = yield* solve(x.g, 1); if (r.v > top.v * (1 + 1e-6)) { top = yield* solve(r.g); up = true; break; } }
    }
    if (value(now) > top.v * (1 + 1e-9) && !who.some(j => limit(j)) && !ult) { const r = yield* solve(now); if (r.v > top.v) top = r; } /* いまの装備の方が高ければ、そこからも探す */
    const gear = top.g.map((x, j) => { if (!x) return null; const [y, k, q] = view(top.g, j), r = crew(y, k, q).rate(y); return { ...x, al: r.al, fx: Object.fromEntries(Object.entries(r.fx).filter(([k]) => GEAR.test(k))) }; }); /* fx＝自分の装備の効果のうち、数えた数が初期値と違う物、al＝味方の効果の分（rate） */
    return { v: top.v, g: top.g, gear, slots: Object.fromEntries(who.filter(i => i).map(i => [i - 1, formOf(top.g[i])])), none: [...none].sort() };
  }
  /* ---- 編成を並べる（「ダメージが伸びる味方を探す」。2027-01-01の試作） ---- */
  /* 1編成の装備を探す仕事 { b, k, opt, how, from }。how は swift（入れ替えを省く）、deep（from の装備から、入れ替えまで入れて調べ直す）、both（swift のあとに deep） */
  function* work({ b, k, opt, how, from }) { let y = null; if (how !== 'deep') y = yield* pair(b, k, { ...opt, all: 1, swift: 1 }); return how === 'swift' ? y : yield* pair(b, k, { ...opt, all: 1, from: y ? y.g : from }); }
  /* 仕事を順番に片付ける係。仕事には rank（小さいほど先）を付けて渡し、終わると done と結果 y が付く。part は進み。
     solo は、このスレッドで1件ずつ計算する。step() を呼んだ分だけ進む。別のスレッドに分ける係は find.js の desk で、同じ形をしている（step() は false を返す） */
  const solo = () => { const l = []; let j = null; return { add(x) { l.push(x); return x; }, step() { if (!j) { l.sort((p, q) => p.rank - q.rank); j = l.shift(); } if (!j) return false; const r = (j.it ||= work(j)).next(); if (r.done) { j.y = r.value; j.done = true; j = null; } else j.part = r.value; return true; } }; };
  /* 別のスレッドの側の受け口。post は、親へ送る関数。0.2秒ごとに進みを送る（止まっていないことの合図にもなる） */
  const serve = post => { post({ up: 1 }); return j => { const it = work(j); let r, at = performance.now(); while (!(r = it.next()).done) if (performance.now() - at > 200) { at = performance.now(); post({ part: r.value }); } post({ y: r.value }); }; };
  /* 編成を、ダメージを出す人（opt.aim）のダメージの大きい順に並べる。l は編成 [{ ids, kin }]、make(x) は、その編成の { b, k, opt }（pair に渡す物）、goal() は調べる編成の数。kin は、ほぼ同じとみなして l から省いた編成 [{ ids }]（同じ枠の人だけを替えた物）。desk は、装備探しを片付ける係（solo の形）。
     全部の編成の装備を探すと長いので、いまの装備で全部を並べて（scan）、上の編成から装備を探す（swift）。1位が替わるたびに、見つけた装備（book）を付けて並べ直す。goal() まで調べたら、全部を、入れ替えまで入れて調べ直す（deep。swift だけだと、最大6%低い）。先に、上位5つに入りうる編成を調べる。
     次に、1位の TWIN 倍までの編成は kin も1から調べ、いちばん高い人に替える（kin どうしの差は、調べた63通りで最大3.5%。それより下の編成は、替えても1位に届かない。替える前の人の装備から探し始めると、最大7%低く出たので、1から探す）。
     計算は WIDE 件まで先に出しておき、調べ直しも空いた係に先回りで頼む（ahead）。結果は、いつも決まった順番に受け取るので、係の数や速さで答えは変わらない。
     途中の状態 { rows 装備を探し終えた編成（大きい順。x 編成、v 合計、y pair の結果、fine 調べ直したか、kin 替えた場合 [{ x, v, y, set }]）, all 編成の数, todo 調べ直す残り, part 調べている編成の進み（件数の小数）, rest goal() まで終わったか, hold 別のスレッドの答えを待っているか } を返し続ける。goal() が増えれば続きから調べる。確かめ方は tests/best.js のa部 */
  const TWIN = .96, ROUGH = 1.065, WIDE = 4; /* ROUGH＝調べ直すと上がりうる割合 */
  function* board(l, make, goal, desk = solo()) {
    const book = new Map(), rows = [], line = []; let pool = l.map(x => ({ x, g: 0, v: 0 })), old = true; /* line＝装備を探しに出した編成（順位の順） */
    const near = top => rows.filter((r, i) => !r.fine && (!top || i < 5 || r.v * ROUGH >= rows[4].v)), twin = () => rows.filter(r => !r.kin && r.x.kin && r.x.kin.length && r.v >= rows[0].v * TWIN), set = r => r.set ||= make(r.x), sort = () => rows.sort((p, q) => q.v - p.v);
    const now = (rest, hold) => ({ rows, all: l.length, todo: near().length + twin().length, part: line.reduce((a, r) => a + (r.on.done ? 1 : r.on.part || 0), 0), rest, hold });
    /* 見つけた装備を付けた形。触媒は、先の人が使っていない物だけ */
    const dress = ({ b, k, opt }) => { const used = new Set(), on = z => { const g = book.get(z.char); if (!g) return z; const cats = g.cats.filter(c => c && !used.has(c)); cats.forEach(c => used.add(c)); return { ...z, gear: g.gear, rev: g.rev, mot: g.mot, cats }; }, me = on(b), team = opt.team.map(p => p && { ...p, b: on(p.b) }); return [{ ...me, allies: b.allies.map((a, i) => team[i] ? formOf(team[i].b) : a) }, k, { ...opt, team }]; };
    /* 頼む（頼んであれば、急ぐ方に直すだけ）・待つ・受け取る */
    const ask = (r, how, rank) => { if (r.on) r.on.rank = Math.min(r.on.rank, rank); else r.on = desk.add({ ...set(r), how, from: how === 'deep' ? r.y.g : null, rank }); return r; }, wait = function* (r) { while (!r.on.done) { const own = desk.step(); yield now(false, !own); } }, take = r => { r.y = r.on.y; r.v = r.y.v || 1e-9; r.on = null; };
    const ahead = () => { near(1).forEach(r => ask(r, 'deep', 1)); twin().forEach(r => { if (r.fine) r.more ||= r.x.kin.map(x => ask({ x }, 'both', 2)); }); near().forEach(r => ask(r, 'deep', 3)); };
    for (;;) {
      if (old) { old = false; for (const r of pool) { r.g = rate(...dress(set(r))).v; yield now(); } pool.sort((p, q) => q.g - p.g).splice(150); }
      while (line.length < WIDE && rows.length + line.length < goal() && pool.length) line.push(ask(pool.shift(), 'swift', 0));
      ahead();
      if (line.length) { const r = line[0], top = rows.length ? rows[0].v : 0; yield* wait(r); line.shift(); take(r); rows.push(r); sort(); r.y.gear.forEach(g => { if (g && (r.v > top || !book.has(g.char))) book.set(g.char, g); }); old = r.v > top; yield now(); continue; }
      const w = near(1).length ? null : twin()[0], r = w ? null : near()[0]; if (r) { yield* wait(r); take(r); r.fine = true; sort(); yield now(); continue; }
      if (w) { const kin = w.more || w.x.kin.map(x => ask({ x }, 'both', 2)); for (const q of kin) { yield* wait(q); take(q); } const [a, ...rest] = [{ x: w.x, v: w.v, y: w.y, set: w.set }, ...kin].sort((p, q) => q.v - p.v); Object.assign(w, a, { kin: rest, more: null }); sort(); yield now(); continue; }
      yield now(true);
    }
  }
  /* 味方の枠 i の人の力（装備を除く）が、ダメージを出す人を強くしないか。強くしない人どうしは、だれを入れてもほぼ同じになる */
  const still = ({ b, k, opt }, i) => { const q = opt.team[i], v = p => rate({ ...b, allies: b.allies.map((a, j) => j !== i ? a : p ? formOf(p.b) : {}) }, k, { ...opt, team: opt.team.map((z, j) => j === i ? p : z) }).v; return Math.abs(v({ ...q, b: bareOf(q.b) }) / v(null) - 1) < 1e-3; };
  const near1 = (a, b) => Math.abs(a / b - 1) < 1e-9;
  const led = (b, opt) => !!opt.team && [{ b }, ...opt.team].some(p => p && hits(opt, p.b.char)), rate = (b, combo, opt) => led(b, opt) ? crew(b, combo, opt).rate(b) : score(b, combo, opt);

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
    const gs = [...G.values()]; gs.forEach(g => { g.at = [...new Set([...g.add.map(x => x[0]), ...g.mods.map(x => x[1])])]; }); const A = Object.fromEntries(['atkPct', 'flatAtk', 'critRate', 'critDmg', 'ampRate', 'ampMult', 'allDmg', 'taken', 'deep', 'defIgnore', 'finalDmgPct', 'stunDmgBonus', 'resonancePen', 'resonanceEfficiency', 'critEl', 'scaleBonus', 'chainMultiplier', 'allSkillLevels'].map(k => [k, I(k)]));
    const dv = B.S.level * 10 + 200, st0 = 1 + (e.stunTaken || 0), hand = combo['@res'], re = I('el_' + el), rd = I('deep_' + el), rp = I('pen_' + el), rs = E.resonance(el, { ...B.S, atk: 0 }, e, b.char === '1008' && b.passive ? 2 : 0).scale, sk = b.sk;
    const lvl = (v, x) => { const l = +sk[x.lv] + v[x.L] + v[A.allSkillLevels]; return l > 20 ? 20 : l < 1 ? 1 : l; };
    const keep = []; /* 技だけに効く効果を足す前の値 */
    function value(v, ba) {
      const atk = Math.max(0, ba * (1 + v[A.atkPct]) + v[A.flatAtk]); let out = 0;
      for (const g of gs) {
        const s = v, l = lvl(v, g), own = g.at.length; if (own) { for (let i = 0; i < own; i++) keep[i] = v[g.at[i]]; for (const [i, y] of g.add) s[i] += y; for (const [i, j] of g.mods) s[j] += v[i]; }
        const dir = dv / (dv + e.def * (1 - P0(s[A.defIgnore]))), base = (g.dead ? 0 : atk * dir * g.sc[l] * (1 + Math.max(s[A.scaleBonus] + (g.ch ? s[A.chainMultiplier] : 0), -1))) + g.fl[l];
        const bn = s[A.allDmg] + s[g.t] + s[g.e] + s[A.taken], m2 = Math.max(0, 1 + bn), mc = Math.max(0, 1 + bn + s[A.critEl]), x = base * Math.max(0, 1 + s[A.deep] + s[g.d]) * (1 + Math.max(s[g.p] - g.er, -1));
        const p = P0(s[A.critRate]); out += x * (m2 * (1 - p) + mc * (1 + Math.max(0, s[A.critDmg])) * p + (g.stun ? 0 : m2 * co * s[A.stunDmgBonus])) * (g.stun ? st0 * g.loss : 1) * Math.max(0, 1 + s[A.finalDmgPct]);
        for (let i = 0; i < own; i++) s[g.at[i]] = keep[i]; /* 元に戻す */
      }
      let n = hand; if (n === undefined) { n = 0; for (const g of gains) n += g.a[lvl(v, g) - 1]; n *= 1.015 ** (v[A.resonanceEfficiency] / .015) / e.gauge; }
      if (n > 0) out += n * atk * rs * Math.max(0, 1 + v[A.allDmg] + v[re] + v[A.taken]) * Math.max(0, 1 + v[A.deep] + v[rd]) * (1 + Math.max(v[rp] - (e.res[el] ?? 0), -1)) * Math.max(0, 1 + (v[A.resonancePen] - e.abn) / 2) * (cur ? st0 : 1) * Math.max(0, 1 + v[A.finalDmgPct]) * (1 + P0(v[A.ampRate]) * Math.max(0, v[A.ampMult])); /* 共振会心の倍率の平均は、1＋倍率（engine.js の ampOutcomes を平均した値） */
      return out;
    }
    return { value, B, bare, e };
  }
  const NEAR = .93; /* 粗い見積もりが1位のこの割合以上なら、細かく直す */

  function* go(b, combo, opt = {}) {
    b = { ...b, cats: b.cats.filter(Boolean) }; const aid = led(b, opt) ? crew(b, combo, opt) : null; if (aid) b = { ...b, fx: aid.base.fx }; const me = E.CM.get(b.char), T = table(), I = k => T.id(k), c0 = facts(b, combo, opt), mate = mateFx(b), loc = [], MIN = opt.ult || 0, find = opt.cat !== 'keep', only = (k, l, id) => opt.lim && opt.lim[k] ? l.filter(x => opt.lim[k].map(String).includes(String(id(x)))) : l;
    const allyCat = b.allies.flatMap(a => a.char ? (a.cats || []).filter(Boolean) : []), power = b.allies.reduce((a, x) => a + (x.char ? COST[(x.cats || []).filter(Boolean).length] : 0), 0);
    const g0 = b.gear.map(g => ({ lv: g.lv || 70, ra: g.ra || 5, ref: g.ref || 0 })), wearSuit = (s, l) => ({ gear: g0.map((g, i) => ({ ...g, suit: l ? l[i] : s })) });
    const gives = (o, c, more) => aid ? aid.part(E.ownFx({ ...bareOf(b), ...o }), c || c0, more) : null; /* 攻撃役に配る効果 */
    const probe = (o, pre) => E.effects({ ...b, mot: { id: '', ref: 1 }, gear: b.gear.map(() => ({ suit: '' })), rev: { id: '', add: [] }, cats: [], ...o }).filter(f => f.id.startsWith(pre) && !f.ally);
    /* 1か所分の増分。v 足す値 [番号, 値]、q 条件が付くもの（必要ステータスと変換） */
    function part(fs, stat = [], c = c0) {
      const v = stat.map(([k, x]) => [I(k), x]), q = [];
      for (const f of fs) {
        const j = judge(f, c), a = mate.get(f.key) || 0, n = Math.max(j.late ? f.m : j.n, a) - a, need = f.need || j.need; if (f.mis || j.late && !j.n && j.need && c.suit !== '2') continue;
        const avg = c.steps && !f.fixed && !f.count && !j.late && j.by === undefined ? means(f, c, a) : null; /* 順番があるときは、平均の数 */ if (!(n > 0 || avg && Object.values(avg).some(x => x > 0))) continue; /* n が1以上で平均が0の物（本人の技に掛からない輝朝星など）も残す。味方には掛かるので、触媒の候補から外さないため */
        if (f.conv) { q.push({ conv: f.conv, w: avg ? avg.atkPct : 1 }); continue; }
        const l = Object.entries(f.v).map(([k, y]) => { const x = y * (avg && k !== 'ultChargeEff' ? avg[k] : n); if (!f.only) return [I(k), x]; const slot = `${f.id}:${k}`; if (!loc.some(z => z.slot === slot)) loc.push({ slot, stat: k, only: f.only }); return [I(slot), x]; });
        if (need) q.push({ need: [I(need[0]), need[1], need[2]], l }); else v.push(...l);
      }
      return { v, q };
    }
    const top = k => SP.ench[k].length - 1;
    /* セット（と、部位ごとに別のセット）・啓示・モーティヴ・触媒の候補 */
    const suits = only('suit', SP.suits, s => s.id).map(s => ({ id: s.id, o: wearSuit(s.id), g: gives(wearSuit(s.id), { ...c0, suit: s.id }), ...part(probe(wearSuit(s.id), 'my_s'), [0, 1, 2, 3].flatMap(i => E.gearStat({ ...g0[i], suit: s.id }, i))) }));
    const revs = only('rev', SP.rev, r => r.a).map(r => { const o = { id: r.a, ra: b.rev.ra || 5, st: b.rev.st || 0, add: [] }, st = [[r.mk, r.mv[o.ra]], [r.sk, r.sv[o.ra][o.st]]]; return { id: r.a, o, g: gives({ rev: o }), p: ['', '2'].map(s => part(probe({ rev: o }, 'my_r'), st, { ...c0, suit: s })) }; }); /* p[1] は、奉仕と保護を付けたとき（魔犬の呪い） */
    const mots = only('mot', SP.mot, m => m.id).filter(m => m.cl === me.cl && (opt.mot !== 'keep' || m.id === b.mot.id)).map(m => { const o = { id: m.id, lv: b.mot.lv, ref: opt.mot === 'keep' ? b.mot.ref : opt.mot === 'min' ? 1 : opt.mot === 'max' || m.r < 5 ? m.p.length : 1 }; return { id: m.id, o, g: gives({ mot: o }), ba: E.build({ ...b, mot: o }).S.baseAtk, ...part(probe({ mot: o }, 'my_m'), [[m.sub[0], m.sub[1][Math.min(o.ref, m.sub[1].length) - 1]]]) }; });
    if (!mots.length) mots.push({ id: '', o: { ...b.mot, id: '' }, g: gives({}), ba: E.build({ ...b, mot: { ...b.mot, id: '' } }).S.baseAtk, v: [], q: [] });
    const own = find ? only('cat', E.CAT.map(x => x[0]), k => k).filter(k => !allyCat.includes(k)) : b.cats, catPart = l => part(probe({ cats: l }, 'cat_'), [], { ...c0, has: k => l.includes(k) || allyCat.includes(k) ? 1 : 0 });
    const pick = (l, n) => { const out = [[]]; for (const x of l) for (const s of out.slice()) if (s.length < n) out.push([...s, x]); return out; };
    if (find) own.forEach(k => part(probe({ cats: [k] }, 'cat_'), [], { ...c0, has: () => 1 })); else catPart(own); /* 番号と、技だけに効く効果を先に登録する */
    const { value, B } = engine(b, combo, T, loc), N = () => T.n;
    Object.keys(B.S).forEach(k => /^(_|hp$|atk$|def$|level$|baseAtk$)/.test(k) || I(k)); Object.keys(SP.ench).forEach(I);
    const len = N(), base = new Float64Array(len); T.names.forEach((k, i) => { base[i] = B.S[k] || 0; }); const V = new Float64Array(len), iC = I('critRate'), iA = I('atkPct'), iB = I('breakBoost'), iM = I('ampMult'), iU = I('ultChargeEff'), iF = I('flatAtk');
    let calls = 0;
    /* 1件の計算。条件の順番は engine.js の build と同じ */
    function run(B0, q, ba, a1, a2, x, cg) {
      calls++; V.set(B0); for (const x of a1) V[x[0]] += x[1]; for (const x of a2) V[x[0]] += x[1];
      if (q.length) {
        for (const x of q) if (x.conv === 'bb2crit') V[iC] += Math.min(.096, Math.max(0, (V[iB] - 180) * .0012)); else if (x.conv === 'bb2amp') V[iM] += Math.min(.192, Math.max(0, (V[iB] - 300) * .0024));
        for (const x of q) if (x.need && (x.need[2] ? V[x.need[0]] > x.need[1] + 1e-9 : V[x.need[0]] >= x.need[1] - 1e-9)) for (const y of x.l) V[y[0]] += y[1];
        for (const x of q) if (x.conv === 'crit2atk') V[iA] += Math.min(.16, V[iC]) * x.w;
      }
      if (MIN && V[iU] < MIN - 1e-9) return 0; const v = value(V, ba); if (!aid || !x) return v;
      const stat = k => k === 'atk' ? Math.max(0, ba * (1 + V[iA]) + V[iF]) : V[I(k)]; return aid.goal(aid.all([x.s.g(stat), x.r.g(stat), x.m.g(stat), cg(stat)]) + (aid.mine ? v : 0), v, V[iU]);
    }
    const sum = (...l) => { const a = base.slice(); for (const p of l) for (const [i, x] of p.v) a[i] += x; return a; };
    /* 追記と触媒は、合計に効くものだけに絞ってから、組み合わせを作る */
    const mid = [[iC, .3], [I('ampRate'), .3], [I('critDmg'), .3], [iM, .3]], v0 = run(base, [], mots[0].ba, mid, []) || 1, needs = new Set([...suits, ...revs.flatMap(r => r.p)].flatMap(p => p.q.flatMap(x => x.need ? [x.need[0]] : x.conv === 'crit2atk' ? [iC] : x.conv ? [iB] : [])));
    const moves = l => { const keep = V.slice(); V.set(base); for (const x of mid) V[x[0]] += x[1]; for (const x of l) V[x[0]] += x[1]; const r = value(V, mots[0].ba); V.set(base); for (const x of mid) V[x[0]] += x[1]; const z = value(V, mots[0].ba); V.set(keep); return Math.abs(r / z - 1) > 1e-7; };
    const ENCH = only('ench', Object.keys(SP.ench), k => k).filter(k => k === 'ultChargeEff' ? aid || MIN || needs.has(iU) : needs.has(I(k)) || moves([[I(k), SP.ench[k][top(k)]]]));
    const EV = ENCH.map(k => [I(k), SP.ench[k][top(k)]]), SIZE = Math.min(4, ENCH.length);
    const room = Math.max(0, COST.findLastIndex(x => x + power <= POWER)), useful = own.filter(k => { const p = catPart([k]); return p.v.length && moves(p.v) || ['sb', 'rh'].includes(k); }); /* sb・rh は、相手の触媒がそろったときだけ働く */
    const cats = (find ? pick([...useful, ...['gt', 'bs'].filter(k => own.includes(k) && !useful.includes(k))], Math.min(3, room)) : [own]).map(l => { const more = aid ? aid.wake(l) : []; return { l, v: [...catPart(l).v, ...more.flatMap(({ f, n }) => Object.entries(f.v).map(([k, x]) => [I(k), x * n]))], g: gives({ cats: l }, { ...c0, has: k => l.includes(k) || allyCat.includes(k) ? 1 : 0 }, more) }; }).filter((x, i, a) => i === a.findIndex(y => JSON.stringify(y.v) === JSON.stringify(x.v) && y.l.length <= x.l.length)); /* 効き目が同じなら、数の少ない方だけ残す */
    /* 部位ごとに別のセット：1部位ずつ、合計に効くサブステータスだけを組み合わせる。4部位の1つでも違えばセット効果はない */
    const slot = [0, 1, 2, 3].map(i => { const seen = new Map(); SP.suits.forEach(s => { if (!seen.has(s.sub[i])) seen.set(s.sub[i], s.id); }); const l = [...seen].filter(([k]) => /^el_/.test(k) ? moves([[I(k), .2]]) : k === 'ultChargeEff' ? MIN || needs.has(iU) : k in B.S && (needs.has(I(k)) || moves([[I(k), .2]])) || !/^(hp|def|heal|flatHp)/.test(k) && moves([[I(k), .2]])); return l.length ? l : [[...seen][0]]; });
    const mixed = slot.reduce((a, l) => a.flatMap(x => l.map(y => [...x, y])), [[]]).map(l => { const ids = l.map(x => x[1]), k = l.map(x => x[0]); if (ids.every(x => x === ids[0])) { const o = SP.suits.find(s => s.id !== ids[0] && s.sub[0] === k[0]); if (!o) return null; ids[0] = o.id; } return { id: '', o: wearSuit('', ids), g: gives({}), ...part([], [0, 1, 2, 3].flatMap(i => E.gearStat({ ...g0[i], suit: ids[i] }, i))) }; }).filter(Boolean);
    const S = [...suits, ...opt.lim && opt.lim.suit && !opt.lim.suit.includes('') ? [] : mixed], size = S.length * revs.length * mots.length;
    /* 1組のセット・啓示・モーティヴ。追記 e（ENCH の番号の並び）と触媒 c（cats の番号）を選ぶ */
    let half = {}; const tri = (s, r, m) => { const rp = r.p[s.id === '2' ? 1 : 0]; if (half.s !== s || half.m !== m) half = { s, m, v: sum(m, s) }; const B0 = half.v.slice(); for (const x of rp.v) B0[x[0]] += x[1]; return { s, r, m, B0, q: [...m.q, ...s.q, ...rp.q], v: -1, e: null, c: 0 }; };
    const at = (x, e, c) => run(x.B0, x.q, x.m.ba, e.map(i => EV[i]), cats[c].v, x, cats[c].g);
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
    const starts = [['critRate', 'critDmg', 'atkPct'], ['ampRate', 'ampMult', 'atkPct'], ['stunDmgBonus', 'atkPct', 'allSkillLevels'], ['atkPct', 'allSkillLevels', 'critRate'], ...aid ? [['ultChargeEff', 'atkPct', 'critRate', 'critDmg']] : []].map(fill), tops = [];
    for (const e0 of starts) {
      let x = tune(tri(S[0], revs[0], mots[0]), e0, 0);
      for (let up = true, n = 0; up && n < 5; n++) { up = false; for (const [k, l] of [['m', mots], ['s', S], ['r', revs]]) for (const y of l) if (y !== x[k]) { const z = tri(k === 's' ? y : x.s, k === 'r' ? y : x.r, k === 'm' ? y : x.m); if (at(z, x.e, x.c) > x.v * .9) { tune(z, x.e, x.c); note(z); if (z.v > x.v) { x = z; up = true; } } } yield .05 + .02 * n; }
      note(tune(x, x.e, x.c, 1)); tops.push(x);
    }
    const lead = tops.reduce((a, x) => x.v > a.v ? x : a);
    for (const [k, l] of [['m', mots], ['s', S], ['r', revs]]) for (const y of l) { const z = tri(k === 's' ? y : lead.s, k === 'r' ? y : lead.r, k === 'm' ? y : lead.m); tune(z, lead.e, lead.c, k === 'm'); note(z); }
    yield .3;
    /* 2. 全部の組み合わせを、出発点で見つけた「追記と触媒の選び方」のすべてで測る */
    const forms = [...sets.values()], all = [], pre = forms.map(([e, c]) => [e.map(i => EV[i]), cats[c].v, cats[c].g]); let done = 0;
    const slim = opt.brief ? (l => l.filter(s => s.id || l.indexOf(s) < 0).concat(l.filter(s => !s.id).map(s => [at(tri(s, lead.r, lead.m), lead.e, lead.c), s]).sort((x, y) => y[0] - x[0]).slice(0, 3).map(x => x[1])))(S) : S; /* brief（まとめて選ぶとき）は、部位ごとに別のセットを上位3つに絞る */
    for (const m of mots) for (const s of slim) { for (const r of revs) { const x = tri(s, r, m); let b1 = 0; pre.forEach(([e, c, g], i) => { const v = run(x.B0, x.q, m.ba, e, c, x, g); if (v > x.v) { x.v = v; b1 = i; } }); [x.e, x.c] = forms[b1]; all.push(x); } done += revs.length; yield .3 + done / size * .4; }
    /* 3. 上位と、項目ごとの上位を細かく直す */
    all.sort((x, y) => y.v - x.v);
    const cnt = new Map(), want = new Set(), lim = all[0].v * NEAR; if (opt.brief) all.length = Math.min(all.length, 4); all.forEach((x, i) => { let ok = i < 40 || x.v > lim && i < 400; for (const k of ['s' + x.s.id, 'r' + x.r.id, 'm' + x.m.id]) { const n = (cnt.get(k) || 0) + 1; cnt.set(k, n); if (n <= 3) ok = true; } if (ok) want.add(x); });
    let w = 0; for (const x of want) { const v = x.v, e = x.e; x.v = -1; tune(x, e, x.c); if (!(x.v >= v)) x.v = v; if (++w % 8 === 0) yield .7 + w / want.size * .15; }
    const fine = new Set([...want].sort((x, y) => y.v - x.v).slice(0, 30)); for (const k of ['s', 'r', 'm']) { const seen = new Set(); for (const x of [...want].sort((x, y) => y.v - x.v)) if (!seen.has(x[k].id)) { seen.add(x[k].id); fine.add(x); } }
    w = 0; for (const x of fine) { tune(x, x.e, x.c, 1); if (++w % 4 === 0) yield .85 + w / fine.size * .1; }
    /* 仕上げ：engine.js で計算し直す（端数の扱いも同じになる） */
    const full = x => x.done ||= (() => { const add = x.e.map(i => [ENCH[i], top(ENCH[i])]); while (add.length < 4) add.push(['', 0]); const o = { ...b, ...x.s.o, rev: { ...x.r.o, add }, mot: x.m.o, cats: find ? cats[x.c].l : b.cats }; return { ...aid ? aid.rate(o) : score(o, combo, opt, c0), suit: x.s.id, rev: x.r.id, mot: x.m.id, quick: x.v, x }; })();
    const rank = []; w = 0; for (const x of fine) if (x.v > 0) { rank.push(full(x)); if (++w % 8 === 0) yield .95 + w / fine.size * .04; } const sort = () => rank.sort((x, y) => aid ? y.goal - x.goal : y.v - x.v); sort();
    /* 順番があるときは、探す間の値が平均なので、上位5つだけ、追記と触媒を1つずつ替えて、正確な値で良くなるかを見る */
    if (c0.steps && !aid) { const good = x => x.v * (!MIN || x.R.S.ultChargeEff >= MIN - 1e-9); for (const r0 of rank.slice(0, 5)) { let x = r0.x, r = r0; for (let up = true, n = 0; up && n < 4; n++) { up = false; const see = z => { const q = full({ ...x, ...z, done: null }); if (good(q) > r.v * (1 + 1e-9)) { r = q; x = q.x; up = true; } }; for (let i = 0; i < x.e.length; i++) { for (let k = 0; k < EV.length; k++) if (!x.e.includes(k)) see({ e: x.e.map((y, j) => j === i ? k : y) }); yield .99; } for (let d = 0; d < cats.length; d++) { if (d !== x.c) see({ c: d }); if (d % 12 === 11) yield .99; } } if (r !== r0) rank.push(r); } sort(); }
    yield .99;
    const by = k => { const o = new Map(); for (const x of rank) if (!o.has(x[k])) o.set(x[k], x); return [...o.values()]; };
    if (opt.brief) return { best: rank[0] || null }; const mark = aid ? aid.rate : z => score(z, combo, opt), now = mark(b), max = b.rev.id ? mark({ ...b, rev: { ...b.rev, add: b.rev.add.map(([k, n]) => [k, k ? top(k) : n]) } }) : now;
    return { best: rank[0] || null, suit: by('suit'), rev: by('rev'), mot: by('mot'), now, top: max, calls, size: [S.length, revs.length, mots.length, ENCH.length, cats.length, forms.length, want.size], ench: ENCH, facts: c0, ...aid && { aim: aid.aim, need: aid.need } };
  }
  root.SPBEST = { go, pair, board, solo, serve, still, WORN, rate, isAtk, needUlt, list, keyOf, facts, judge, ruleOf, settle, score, total, reso, MATE, isGear };
})(typeof window === 'undefined' ? globalThis : window);
