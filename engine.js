/* 白銀の城 ダメージ計算エンジン（DOM非依存）。式の根拠はページの「仕様」を参照。 */
(function (root) {
  'use strict';
  const EL = { fire: '燃焼', ice: '凍結', elec: '電撃', grav: '重力', rad: '輝核', pur: '純化', cor: '腐食' };
  const TY = { basic: '通常攻撃', charge: 'チャージ攻撃', skill: 'スキル', ult: '必殺技', chain: '奇襲', exec: '致命攻撃' };
  /* 技の一覧の見出し。basic には、通常攻撃（段数の決まった連続攻撃）のほかに、反撃・追撃なども入っている */
  const TG = { ...TY, basic: '通常攻撃・反撃など' };
  /* レベルの名前（ゲーム内の分類）。「基本攻撃」は、通常攻撃・チャージ攻撃・パリィ・反撃・追撃・致命攻撃をまとめたもの */
  const LN = { basic: '基本攻撃', skill: 'スキル', ult: '必殺技', chain: '奇襲' };
  const LV = { basic: 'basic', charge: 'basic', exec: 'basic', skill: 'skill', ult: 'ult', chain: 'chain' };
  const STAT = {
    flatHp: 'HP', flatAtk: '攻撃力', flatDef: '防御力', hpPct: 'HP', atkPct: '攻撃力', defPct: '防御力',
    critRate: '会心率', critDmg: '会心ダメージ', ampRate: '共振会心', ampMult: '共振会心倍率', allDmg: '与ダメージ',
    basicDmg: '通常攻撃ダメージ', chargeDmg: 'チャージ攻撃ダメージ', skillDmg: 'スキルダメージ', ultDmg: '必殺技ダメージ', chainDmg: '奇襲ダメージ',
    stunDmgBonus: '制圧ダメージ', ultChargeEff: '必殺チャージ効率', breakBoost: '撃破モメンタム', healBonus: '与える回復量',
    deep: 'ダメージブースト', taken: '敵の被ダメージ', defIgnore: '防御力無視', finalDmgPct: '最終ダメージ', resonancePen: '共振耐性貫通',
    resonanceEfficiency: '共振効率', chainMultiplier: '奇襲倍率', scaleBonus: '倍率', critEl: '会心時の属性ダメージ',
    basicLevel: '基本攻撃レベル', skillLevel: 'スキルレベル', ultimateLevel: '必殺技レベル', chainLevel: '奇襲レベル', allSkillLevels: '4種のスキルレベル',
  };
  const FLAT = new Set(['flatHp', 'flatAtk', 'flatDef', 'breakBoost']);
  const statName = k => k.startsWith('el_') ? EL[k.slice(3)] + 'ダメージ' : k.startsWith('deep_') ? EL[k.slice(5)] + 'ダメージブースト'
    : k.startsWith('pen_') ? EL[k.slice(4)] + '耐性貫通' : STAT[k] || k;
  const num = (v, d = 2) => String(+v.toFixed(d));
  const statText = (k, v) => /Levels?$/.test(k) ? `${statName(k)} +${v}`
    : `${statName(k)} ${v < 0 ? '−' : '+'}${FLAT.has(k) ? num(Math.abs(v), 1) : num(Math.abs(v) * 100) + '%'}`;

  /* ---- 固定小数点: 乗算ごとに小数第4位で切り捨て ---- */
  const t4 = v => { if (!Number.isFinite(v)) return 0; const s = v * 1e4; return Math.trunc(s >= 0 ? s + 1e-9 : s - 1e-9) / 1e4; };
  const rate = p => (1e4 + Math.round(p * 1e4)) / 1e4;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fin = v => Math.abs(v) <= 1e-8 ? 0 : Math.ceil(clamp(v, 1, 9e8) - 1e-12);
  function defRatio(lv, def, ignore) {
    const b = lv * 10 + 200, eff = t4(def * (1e4 - clamp(ignore, 0, 1) * 1e4) / 1e4);
    return Math.trunc(b * 1e4 / Math.max(b + eff, 1) + 1e-9) / 1e4;
  }
  const roll = r => (Math.round(clamp(r, 0, 1) * 1e4) + 1) / 10001;

  /* 共振会心: 倍率が 1,2,3… と段階的に当たる二段抽選 */
  function ampOutcomes(r, mult) {
    const t = Math.max(0, mult), off = t >= 2 ? Math.floor(t - 1) : 0, p = roll(r);
    const a = t <= 1 ? [1e4, 0, 0, 0, 0] : [2000, 6500, 1000, 500, 0], b = t <= 1 ? [2000, 6500, 1000, 500, 0] : [0, 2000, 6500, 1000, 500];
    const u = t <= 1 ? t : t % 1, out = [[1, 1 - p]];
    let edge = 0, used = 0;
    a.forEach((x, k) => {
      edge += Math.round((1 - u) * x + u * b[k]);
      const c = k === 4 ? 10001 : Math.min(10001, edge + 1);
      if (c > used) out.push([1 + off + k, p * (c - used) / 10001]);
      used = c;
    });
    return out;
  }

  /* 1ヒット分。h: {scale, flat, pursue, type, el}  s: ステータス  e: 敵  c: 係数 */
  function hit(h, s, e, coef) {
    const lv = s.level, dir = defRatio(lv, e.def, s.defIgnore || 0);
    const post = h.pursue && !e.stunned ? 0 : t4(s.atk * dir);
    const pool = Math.max((h.type === 'chain' ? s.chainMultiplier || 0 : 0) + (s.scaleBonus || 0), -1);
    const eff = t4(h.scale * rate(pool) + (h.scaleAdd || 0));
    const base = t4(t4(post * eff) + (h.flat || 0));
    const tb = { basic: 'basicDmg', charge: 'chargeDmg', skill: 'skillDmg', ult: 'ultDmg', chain: 'chainDmg', exec: 'execDmg' }[h.type];
    const bonus = (s.allDmg || 0) + (s[tb] || 0) + (h.el ? s['el_' + h.el] || 0 : 0) + (s.taken || 0);
    const m2 = Math.max(0, rate(bonus)), m3 = Math.max(0, rate((s.deep || 0) + (h.el ? s['deep_' + h.el] || 0 : 0)));
    const res = h.el ? 1 + Math.max((s['pen_' + h.el] || 0) - (e.res[h.el] ?? 0), -1) : 1;
    const cur = t4(t4(t4(base * m2) * m3) * res);
    const mc = s.critEl ? Math.max(0, rate(bonus + s.critEl)) : m2, cb = s.critEl ? t4(t4(t4(base * mc) * m3) * res) : cur; /* mc＝会心が出たときの与ダメージ枠 */
    const cf = rate(Math.max(0, s.critDmg - (e.critRes || 0))), p = roll(s.critRate);
    const nbRate = e.stunned ? 0 : t4(coef * (s.stunDmgBonus || 0)), nb = t4(cur * nbRate);
    const st2 = e.stunned ? (1 + (e.stunTaken || 0)) * (h.pursue ? e.defLoss || 1 : 1) : 1;
    const fd = Math.max(0, rate(s.finalDmgPct || 0));
    const end = v => fin(t4(t4(v * st2) * fd) + (s.finalFlat || 0));
    return {
      non: end(cur + nb), crit: end(t4(cb * cf) + nb), exp: end(t4(cur * (1 - p) + cb * cf * p) + nb),
      parts: { atk: s.atk, dir, eff, base, bonus, m2, mc, m3, res, cf, p, nbRate, st2, fd },
    };
  }

  const RES = {
    fire: { n: '超高温', h: [3.9], t: '390%を1回（周囲の敵へ97.53%）' }, ice: { n: '極低温', h: [.46816, .46816, .46816, .46816, .46816], t: '46.816%×5' },
    elec: { n: '電界共振', h: Array(5).fill(.936315), t: '被弾のたびに93.63%（最大5回）' }, grav: { n: '高重力', h: [1.87263, 1.4044725, 1.4044725], t: '187.26%＋140.45%×2' },
    rad: { n: '崩壊', h: Array(5).fill(.936315), t: '93.63%×5' }, pur: { n: '浄化', h: [1.560525, 1.560525], t: '156.05%×2' },
    cor: { n: '分解', h: [.62421, .62421, .62421, 4.36947], t: '62.42%×3＋436.95%' },
  };
  /* 共振をコンボに入れるときの注意。計算機の技の一覧と「仕様」が同じ文を使う */
  const RESNOTE = ['回数は「コンボの技で溜まる量 ÷ 敵のゲージの大きさ」です。溢れた分は次のゲージに持ち越されるので、同じコンボを繰り返したときの平均として小数で出します。ゲージが空の状態から1回だけなら、小数点以下は切り捨てです。', 'ゲージの大きさは敵のランクで違い、解析データではボス2,000、精鋭1,500、通常の敵1,000です。実機で確かめたのは、仮想実験のLv.80のボスとLv.35の通常の敵の2体だけです。「敵」で変えられます。', '計算中のキャラが1人で溜めた場合の値です。同じ属性の味方がいると回数は増え、1回の威力は溜めた全員の能力の平均になります。パリィで溜まる分は、コンボに「パリィ」を入れたときだけ入ります。', '「会心」の合計は、共振会心で最大の倍率が出た場合の上限です。毎回は出ないので、設定を比べるときは期待値を見てください。'];
  /* 共振効率によるゲージの溜まり方の倍率 */
  const gaugeRate = eff => Math.round(1.015 ** t4((eff || 0) / .015) * 1e4) / 1e4;
  function resonance(el, s, e, iceExtra) {
    const hs = el === 'ice' && iceExtra ? Array(5 + iceExtra).fill(.46816) : RES[el].h;
    const m2 = Math.max(0, rate((s.allDmg || 0) + (s['el_' + el] || 0) + (s.taken || 0))), m3 = Math.max(0, rate((s.deep || 0) + (s['deep_' + el] || 0)));
    const res = 1 + Math.max((s['pen_' + el] || 0) - (e.res[el] ?? 0), -1);
    const rr = Math.max(0, 1 + Math.round(((s.resonancePen || 0) - e.abn) * 5000) / 1e4);
    const st2 = e.stunned ? 1 + (e.stunTaken || 0) : 1, fd = Math.max(0, rate(s.finalDmgPct || 0)), out = ampOutcomes(s.ampRate, s.ampMult);
    const o = { non: 0, crit: 0, exp: 0, rows: [], n: RES[el].n, hits: hs.length, scale: 0, avg: out.reduce((a, [k, p]) => a + k * p, 0), rr };
    const top = Math.max(...out.filter(x => x[1] > 0).map(x => x[0]));
    for (const raw of hs) {
      const sc = t4(raw), cur = t4(t4(t4(t4(s.atk * sc) * m2) * m3) * res);
      const end = v => fin(t4(t4(t4(v * st2) * rr) * fd) + (s.finalFlat || 0));
      o.non += end(cur); o.crit += end(t4(cur * top)); o.scale += sc;
      const x = Math.round(out.reduce((a, [k, p]) => a + p * end(t4(cur * k)), 0)); o.exp += x; o.rows.push(x);
    }
    return o;
  }

  /* ---- 条件付き効果の文章化 ---- */
  const EV = { battle: '戦闘開始時', shield: 'シールド付与時', heal: '回復した時', parry: 'パリィ成功後', dodge: '回避成功後', resonance: '共振効果の発動時', taken: '被弾後', kill: '敵の撃破後', stamina: 'スタミナ消費時' };
  const TN = { ...TY, dodge: '回避' };
  const names = x => {
    const o = new Set();
    root.SP.chars.forEach(c => c.mv.forEach(m => { if (x.sk && x.sk.includes(m.k) || x.id && m.h.some(h => x.id.includes(h[0]))) { const s = m.n.replace(/（.*/, ''); o.add(s === 'スキル' ? m.n : s); } }));
    const a = [...o]; return a.length > 2 ? a[0] + 'など' : a.join('・');
  };
  function cond(x) {
    if (x.ev === 'always') return '常時';
    if (x.ev === 'beforeHit') return x.tb ? `HP${x.tb * 100}%未満の敵へ` : (names(x) || (x.ty || []).map(k => TY[k]).join('・') || '対象の技') + 'のみ';
    if (EV[x.ev]) return EV[x.ev];
    const t = (x.ty || []).map(k => TN[k] || k).join('か');
    return (t || names(x) || (x.ev === 'hit' ? '攻撃' : '特定の技')) + (x.ev === 'hit' ? '命中時' : '発動時');
  }
  /* ---- 効果の収集 ---- 手書きの効果は update.js。未登録なら空として扱う */
  const { char: CHAR, fix: FIX, mot: MOT, suit: SUIT, rev: REV, cat: CAT } = root.SPX, got = (t, id, ...a) => t[id] ? t[id](...a) : [];
  const db = root.SP, byId = a => new Map(a.map(x => [String(x.id ?? x.a), x]));
  const CM = byId(db.chars), MM = byId(db.mot), SM = byId(db.suits), RM = byId(db.rev), KM = new Map(CAT.map(c => [c[0], c]));
  /* 同じ入力なら、前に作った答えを使い回す（装備を探すときは、同じ効果の一覧を何万回も作る）。返した物は書き替えないこと */
  const memo = f => { const m = new Map(); return (k, ...a) => { let v = m.get(k); if (v === undefined) { if (m.size >= 5000) m.clear(); m.set(k, v = f(...a)); } return v; }; };
  const conv = (x, i, id) => ({ id, x, s: x.s, c: cond(x), v: x.v[Math.min(i, x.v.length - 1)], m: x.m || 1, d: x.d, fixed: x.ev === 'always' || x.ev === 'beforeHit' && !x.tb || x.ev === 'battle' && x.s === 'team', only: x.ev === 'beforeHit' && (x.sk || x.id || x.ty) ? { k: x.sk, id: x.id, ty: x.ty } : undefined });
  const charMemo = memo(charList), charFx = (cid, C, passive, src) => charMemo(`${src}/${cid}/${C}/${passive ? 1 : 0}`, cid, C, passive, src);
  function charList(cid, C, passive, src) {
    const c = CM.get(cid), out = [], n = shortName(c);
    for (const f of got(CHAR, cid, C)) if (f.kit || passive) out.push({ ...f, id: `${src}${f.id}`, from: `${n}・${f.c0 ? '心象深度' + 'ⅠⅡⅢⅣⅤⅥ'[f.c0 - 1] : f.kit ? 'スキル効果' : 'パッシブ'}` });
    c.cs.slice(0, C).forEach((list, i) => list.forEach((x, j) => {
      const fix = FIX[`${cid}_${i + 1}_${j}`]; if (fix === 0) return;
      out.push({ ...conv(x, 0, `${src}c${i + 1}_${j}`), ...fix, from: `${n}・心象深度${'ⅠⅡⅢⅣⅤⅥ'[i]}` });
    }));
    return out;
  }
  const shortName = c => c.n.replace(/（.*/, '');
  /* el＝装着者の属性。効果が別の属性のダメージを条件にしていれば mis（必要な属性）を付け、計算に入れない */
  const gearMemo = memo(gearList), gearFx = (o, src, who, el) => gearMemo(`${src}/${who}/${el}/${o.mot}/${o.ref}/${o.suit}/${o.rev}`, o, src, who, el);
  const catMemo = memo((k, pre, who) => KM.has(k) ? KM.get(k)[2].map(f => ({ ...f, id: `${pre}cat_${k}_${f.id}`, key: `cat${k}${f.id}`, from: `${who}触媒「${KM.get(k)[1]}」` })) : []), catFx = (k, pre, who) => catMemo(`${pre}/${who}/${k}`, k, pre, who);
  function gearList(o, src, who, el) {
    const out = [], m = MM.get(o.mot), chk = f => f.el && f.el !== el ? { ...f, mis: f.el } : f;
    if (m) {
      const i = Math.min(o.ref, m.p.length) - 1;
      m.fx.forEach((x, j) => out.push({ ...conv(x, i, `${src}m${m.id}_${j}`), from: `${who}モーティヴ「${m.n}」` }));
      got(MOT, m.id, m.p[i]).forEach(f => out.push({ ...f, id: `${src}mx${m.id}`, from: `${who}モーティヴ「${m.n}」` }));
    }
    if (o.suit) got(SUIT, o.suit).map(chk).forEach(f => out.push({ ...f, id: `${src}s${o.suit}${f.id}`, key: `suit${o.suit}${f.id}`, from: `${who}装備「${SM.get(o.suit).n}」` }));
    if (o.rev) got(REV, o.rev).map(chk).forEach(f => out.push({ ...f, id: `${src}r${o.rev}${f.id}`, key: `rev${o.rev}${f.id}`, from: `${who}啓示「${RM.get(String(o.rev)).n}」` }));
    return out;
  }
  function suitOf(b) { const s = b.gear.map(g => g.suit); return s[0] && s.every(x => x === s[0]) ? s[0] : null; }

  /* 1人が持つ効果のすべて。味方だけに掛かるものも含む。x は自動変換の元（発動条件）。 */
  function ownFx(b) {
    const me = CM.get(b.char), own = [...charFx(b.char, b.con, b.passive, 'self_'), ...gearFx({ mot: b.mot.id, ref: b.mot.ref, suit: suitOf(b), rev: b.rev.id }, 'my_', '', me.el)];
    b.cats.forEach(k => own.push(...catFx(k, '', '')));
    return own;
  }
  const fxMemo = memo(fxList), effects = b => fxMemo([b.char, b.con, b.passive ? 1 : 0, b.mot.id, b.mot.ref, suitOf(b), b.rev.id, b.cats, ...b.allies.map(a => a.char ? [a.char, a.con, a.suit, a.mot, a.ref, a.rev, a.cats] : '')].join('/'), b);
  function fxList(b) {
    const me = CM.get(b.char), list = [];
    ownFx(b).forEach(f => { if (f.s !== 'allies' && f.s !== 'same' && !(f.s === 'grav' && me.el !== 'grav') && !(f.s === 'rad' && me.el !== 'rad')) list.push(f); });
    b.allies.forEach((a, i) => {
      if (!a.char) return;
      const c = CM.get(a.char), who = shortName(c) + 'の';
      const all = [...charFx(a.char, a.con, true, `al${i}_`), ...gearFx(a, `al${i}_`, who, c.el)];
      (a.cats || []).forEach(k => all.push(...catFx(k, `al${i}_`, who)));
      all.forEach(f => {
        if (f.s === 'self' || (f.s === 'same' || f.s === 'sameall') && c.el !== me.el || (f.s === 'grav' || f.s === 'rad') && f.s !== me.el) return;
        list.push({ ...f, need: undefined, ally: 1 });
      });
    });
    /* 同じ全体効果は1回だけ。ただし自分の分に必要ステータスがあるときは、味方の分を控え（dup）として残し、自分が届かなければ build が使う */
    const seen = new Map();
    return list.flatMap(f => {
      if (!f.key || f.mis) return [f];
      const own = seen.get(f.key);
      seen.set(f.key, own ? {} : f);
      return !own ? [f] : own.need ? [{ ...f, dup: own.id }] : [];
    }).map(f => ({ ...f, max: f.count ? 1 + 0 : f.m }))
      .map(f => f.count ? { ...f, m: teamCount(b, f.count), max: teamCount(b, f.count), fixed: 1 } : f);
  }
  const teamCount = (b, el) => [b.char, ...b.allies.map(a => a.char)].filter(c => c && CM.get(c).el === el).length;
  const stackOf = (b, f) => f.fixed ? f.m : clamp(b.fx[f.id] ?? (f.off ? 0 : f.def ?? f.m), 0, f.m);

  function gearStat(g, slot) {
    if (!g.suit) return [];
    const k = SM.get(g.suit).sub[slot], el = k.startsWith('el_'), [mk, mv] = db.gm[`${slot + 1}_${g.lv}_${g.ra}`];
    return [[mk, mv], [k, db.gs[`${el ? 'el' : k}_${slot + 1}_${g.lv}_${g.ra}`][g.ref]]];
  }
  const growth = (t, key) => { const [l, bs] = String(key).split('b'), o = t[l]; return o[bs] || o[Object.keys(o).pop()]; };
  const levelKeys = t => Object.entries(t).flatMap(([l, o]) => Object.keys(o).map((b, i, a) => [l + 'b' + b, l + (a.length > 1 ? (i ? '（突破後）' : '（突破前）') : '')])).reverse();

  /* ---- ステータス集計 ---- all＝計算に入れる効果の一覧。省けば、設定から集めた全部。編成の計算は、その時刻に有効なものだけを渡す */
  function build(b, all = effects(b)) {
    const c = CM.get(b.char), lv = parseInt(b.lv, 10), S = {}, src = {};
    const add = (k, v, from) => { if (!v) return; S[k] = (S[k] || 0) + v; (src[k] ||= []).push([from, v]); };
    const [gh, ga, gd] = growth(db.cg, b.lv), m = MM.get(b.mot.id), mg = m && growth(db.mg, b.mot.lv);
    const bh = t4(t4(c.b[0] * gh) + (m ? t4(m.b[0] * mg[0]) : 0)), ba = t4(t4(c.b[1] * ga) + (m ? t4(m.b[1] * mg[1]) : 0)), bd = t4(c.b[2] * gd);
    ['critRate', 'critDmg', 'ampRate', 'ampMult', 'ultChargeEff', 'breakBoost', 'stunDmgBonus'].forEach((k, i) => add(k, c.s[i], '初期値'));
    if (b.nodes) c.nd.forEach(([k, v, need]) => lv >= need && add(k, v, 'ステータスノード'));
    if (b.passive) { const p = c.ps; ['breakBoost', 'resonancePen', 'resonanceEfficiency'].forEach(k => add(k, p[k], 'パッシブ')); add('ultChargeEff', p.teamUltChargeEff, 'パッシブ'); }
    b.allies.forEach(a => a.char && add('ultChargeEff', CM.get(a.char).ps.teamUltChargeEff, shortName(CM.get(a.char)) + 'のパッシブ'));
    if (m) add(m.sub[0], m.sub[1][Math.min(b.mot.ref, m.sub[1].length) - 1], 'モーティヴ');
    b.gear.forEach((g, i) => gearStat(g, i).forEach(([k, v]) => add(k, v, '装備・' + ['頭', '首飾り', 'サブ武器', 'アクセサリー'][i])));
    const r = RM.get(String(b.rev.id));
    if (r) {
      add(r.mk, r.mv[b.rev.ra], '啓示'); add(r.sk, r.sv[b.rev.ra][b.rev.st], '啓示（研究）');
      const used = new Set();
      b.rev.add.forEach(([k, n]) => { if (k && !used.has(k) && !/Levels?$/.test(k)) { used.add(k); add(k, db.ench[k][n], '啓示（追記）'); } });
    }
    if (b.enemy.env) add('atkPct', .3, '長期課題の効果');
    Object.entries(b.man || {}).forEach(([k, v]) => v && add(k, FLAT.has(k) ? +v : v / 100, '手動補正'));
    const local = [];
    const apply = (f, n) => {
      if (!n) return;
      const v = f.v;
      if (f.only) local.push([f, n, v]); else Object.entries(v).forEach(([k, x]) => add(k, x * n, f.from));
    };
    const late = [];
    const met = {};
    all.forEach(f => { if (f.dup) return; if (f.mis) { met[f.id] = false; return; } const n = stackOf(b, f); if (f.need || f.conv) late.push([f, n]); else apply(f, n); });
    const cv = { bb2crit: ['critRate', () => clamp((S.breakBoost - 180) * .0012, 0, .096)], bb2amp: ['ampMult', () => clamp((S.breakBoost - 300) * .0024, 0, .192)], crit2atk: ['atkPct', () => Math.min(.16, S.critRate)] };
    late.filter(x => x[0].conv && x[0].conv !== 'crit2atk').forEach(([f, n]) => n && add(cv[f.conv][0], cv[f.conv][1](), f.from));
    late.filter(x => x[0].need).forEach(([f, n]) => { const [k, v, strict] = f.need, ok = strict ? S[k] > v + 1e-9 : S[k] >= v - 1e-9; met[f.id] = ok; if (ok) apply(f, n); });
    const fxs = all.filter(f => !f.dup || !met[f.dup]);
    fxs.forEach(f => f.dup && apply(f, stackOf(b, f)));
    late.filter(x => x[0].conv === 'crit2atk').forEach(([f, n]) => n && add(...['atkPct', cv.crit2atk[1](), f.from]));
    const pan = (x, p, f) => t4(x + t4(x * (S[p] || 0) + (S[f] || 0)));
    S._atk = pan(ba, 'atkPct', 'flatAtk');
    S.hp = pan(bh, 'hpPct', 'flatHp'); S.atk = S._atk = Math.max(0, S._atk); S.def = pan(bd, 'defPct', 'flatDef'); S.level = lv; S.baseAtk = ba;
    return { S, src, local, fxs, met, c };
  }
  const RESV = { fire: 0, ice: 0, elec: 0, grav: 0, rad: 0, pur: 0, cor: 0 };
  function enemyOf(b) {
    const e = b.enemy, res = {};
    for (const k in RESV) res[k] = (e.res[k] ?? 10) / 100;
    return { def: Math.max(0, +e.def || 0), res, abn: e.abn / 100, stunned: !!e.stun, defLoss: e.loss / 100, stunTaken: e.st / 100, critRes: 0, gauge: +(e.gauge ?? 2000) || +e.gv || 2000 };
  }
  function skillLv(b, t) {
    const k = LV[t], ench = { basic: 'basicLevel', skill: 'skillLevel', ult: 'ultimateLevel', chain: 'chainLevel' }[k], seen = new Set();
    let n = +b.sk[k];
    if (b.rev.id) b.rev.add.forEach(([a, r]) => { if (!a || seen.has(a)) return; seen.add(a); if (a === ench || a === 'allSkillLevels') n += db.ench[a][Math.min(r, 2)]; });
    return clamp(n, 1, 20);
  }
  const hitOk = (o, mv, id, el) => {
    if (o.any) return o.any.some(x => hitOk(x, mv, id, el));
    return (!o.k || o.k.includes(mv.k)) && (!o.id || o.id.includes(id)) && (!o.ty || o.ty.includes(mv.t)) && (!o.el || o.el === el);
  };
  /* 1回で溜まる、自分の属性の共振ゲージ。致命攻撃は、防御損耗と同じ倍率（共振累積速度）が掛かる。直接攻撃の扱い（フェイス）は除く */
  const gainOf = (b, B, mv, e) => mv.r === undefined || (mv.e || B.c.el) !== B.c.el ? 0 : db.arr[mv.r][skillLv(b, mv.t) - 1] * gaugeRate(B.S.resonanceEfficiency) * (mv.t === 'exec' && !mv.h[0][4] ? e.defLoss : 1);
  function moveDamage(b, B, mv, enemy) {
    const ex = mv.t === 'exec', en = ex ? { ...enemy, stunned: true } : enemy, lv = skillLv(b, mv.t), el = mv.e || B.c.el, out = { non: 0, crit: 0, exp: 0, scale: 0, hits: 0, lv, rows: [] };
    out.gain = gainOf(b, B, mv, enemy);
    for (const [id, a, n, fl, plain] of mv.h) { /* plain＝固定値はあるが直接攻撃の扱い（フェイスの致命攻撃）。固定値にレベルの係数が掛からず、防御損耗も乗らない */
      let s = B.S; const loc = B.local.filter(([f]) => hitOk(f.only, mv, id, el));
      if (loc.length) { s = { ...s }; loc.forEach(([, k, v]) => Object.entries(v).forEach(([x, y]) => { s[x] = (s[x] || 0) + y * k; })); }
      const flat = fl === undefined ? 0 : db.arr[fl][lv - 1] * (plain ? 1 : db.xf[s.level - 1]);
      const h = hit({ scale: db.arr[a][lv - 1], flat, pursue: fl !== undefined && !plain, type: mv.t, el }, s, en, B.c.co);
      out.non += h.non * n; out.crit += h.crit * n; out.exp += h.exp * n; out.scale += db.arr[a][lv - 1] * n; out.hits += n; out.rows.push({ n, sc: db.arr[a][lv - 1], flat, plain, s, ...h });
    }
    return out;
  }
  /* 計算の内訳に出す値。順に掛けると期待値になる。ヒットごとに掛かる効果が違う技は、いちばん強い1ヒットで示す（one）。
     eff＝奇襲倍率などの上昇を含む倍率、flat＝固定値、k＝会心の期待値（会心時だけの属性ダメージを含む） */
  function breakdown(x) {
    const key = r => { const p = r.parts; return [p.dir, p.m2, p.mc, p.m3, p.res, p.cf, p.p, p.nbRate, p.st2, p.fd].join(); };
    const big = x.rows.slice().sort((a, b) => b.parts.base - a.parts.base)[0], one = x.rows.some(r => key(r) !== key(big)), rs = one ? [{ ...big, n: 1 }] : x.rows, p = big.parts;
    const sum = f => rs.reduce((a, r) => a + f(r) * r.n, 0);
    return { one, big, p, s: big.s, scale: sum(r => r.sc), eff: sum(r => r.parts.eff), flat: sum(r => r.flat), k: 1 + p.p * (p.cf * (p.m2 ? p.mc / p.m2 : 1) - 1), exp: one ? big.exp : x.exp };
  }
  const movesOf = (b, B) => B.c.mv.filter(m => m.id !== 'lightning' || b.char !== '1503' || b.con >= 6);
  /* B＝build(b) が済んでいれば渡す */
  function calc(b, B = build(b)) {
    const e = enemyOf(b), moves = movesOf(b, B).map(m => ({ m, ...moveDamage(b, B, m, e) }));
    return { ...B, e, moves, res: resonance(B.c.el, B.S, e, b.char === '1008' && b.passive ? 2 : 0) };
  }
  /* ダメージは要らず、ステータスと、溜まる量だけが要るとき */
  function gains(b) { const B = build(b), e = enemyOf(b); return { S: B.S, e, moves: movesOf(b, B).map(m => ({ m, gain: gainOf(b, B, m, e) })) }; }
  root.SPE = { EL, TY, TG, LN, LV, STAT, FLAT, statName, statText, num, t4, hit, defRatio, ampOutcomes, resonance, gaugeRate, RES, RESNOTE, effects, ownFx, stackOf, build, calc, gains, enemyOf, moveDamage, breakdown, skillLv, suitOf, gearStat, levelKeys, CM, MM, SM, RM, CAT, KM, shortName, RESV, SUIT, REV };
})(typeof window === 'undefined' ? globalThis : window);
