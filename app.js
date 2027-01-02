(function () {
  'use strict';
  const E = SPE, $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const COL = { fire: '#a82a1c', ice: '#1c6f8f', elec: '#3f4fb5', grav: '#5b2a86', rad: '#8a6100', pur: '#5d6672', cor: '#3f6a35' };
  const fmt = n => Math.round(n).toLocaleString('ja-JP'), SLOT = ['頭', '首飾り', 'サブ武器', 'アクセサリー'], KEY = 'sp-calc-v1';
  const ENEMY = [['te', '仮想実験 長期課題（Lv.75・防御950）', { lv: 75, def: 950, abn: 100, env: true, res: {} }], ['b80', '標準ボス Lv.80（防御1000）', { lv: 80, def: 1000, abn: 100, env: false, res: {} }],
    ['car', '「シンデレラ」車両（凍結弱点）', { lv: 75, def: 950, abn: 100, env: false, res: { fire: 0, ice: -20, elec: 0, grav: 0, rad: 0, pur: 0, cor: 0 } }], ['b110', '高難度 Lv.110（防御1300）', { lv: 110, def: 1300, abn: 100, env: false, res: {} }],
    ['dum', '防御0・耐性0の的（検算用）', { lv: 80, def: 0, abn: 50, env: false, res: { fire: 0, ice: 0, elec: 0, grav: 0, rad: 0, pur: 0, cor: 0 } }], ['cus', '自分で入力', null]];
  const ENCH = Object.keys(SP.ench), SUP = /支援/, HEAL = /回復/;

  /* 旧版の自動選択。保存データが「触っていない初期値」かの判定にだけ使う */
  function legacy(id) {
    const c = E.CM.get(id), rl = c.role, dmgSuit = { fire: '13', grav: '1', elec: '2', ice: '7', pur: '9', rad: '10', cor: '15' }[c.el];
    const suit = HEAL.test(rl) ? '5' : SUP.test(rl) ? '15' : /制圧/.test(rl) ? (c.el === 'pur' ? '9' : '8') : dmgSuit;
    const rev = SUP.test(rl) || HEAL.test(rl) ? { fire: 9251, ice: 9301, elec: 9271, grav: 9151, rad: 9112, pur: 9261, cor: 9101 }[c.el] : { fire: 9181, ice: 9231, elec: 9211, grav: 9191, rad: 9201, pur: 9141, cor: 9101 }[c.el];
    const amp = /共振火力/.test(rl), brk = /制圧/.test(rl), ms = SP.mot.filter(m => m.cl === c.cl);
    const want = amp ? 'ampRate' : brk ? 'stunDmgBonus' : /火力/.test(rl) ? (c.el === 'fire' ? 'critRate' : 'atkPct') : 'ultChargeEff';
    const m = ms.find(m => m.sub[0] === want && m.r === 5) || ms.find(m => m.sub[0] === want && m.r === 4) || ms[0];
    return { char: id, lv: '80b6', con: 0, nodes: true, passive: true, sk: { basic: 8, skill: 8, ult: 8, chain: 8 }, mot: { id: m.id, lv: '80b7', ref: 1 },
      gear: SLOT.map(() => ({ suit, lv: 70, ra: 5, ref: 0 })), rev: { id: rev, ra: 5, st: 0, add: [[amp ? 'ampRate' : brk ? 'stunDmgBonus' : 'critRate', 1], ['atkPct', 1], ['', 0], ['', 0]] }, cats: [], fx: {}, man: {} };
  }
  /* 選べないキャラ。data.js にないもの（未実装で載せていない）と、update.js の soon にあるもの（実装日時まで。日時が空なら、ずっと） */
  const locked = id => !E.CM.has(id) || id in SPX.soon && !(Date.now() >= Date.parse(SPX.soon[id]));
  const dueText = id => SPX.soon[id] ? new Date(SPX.soon[id]).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric' }) + '予定' : '時期未定';
  /* 初期値：ゲームエイトの「最もおすすめ」（rec.js）。未掲載は空欄 */
  const rec = id => SPREC[id] || ['', '', '', ['', '', '', ''], 0];
  const build = (id, suit, rev, mot, add) => ({ ...legacy(id), mot: { id: mot, lv: '80b7', ref: 1 }, gear: SLOT.map(() => ({ suit, lv: 70, ra: 5, ref: 0 })), rev: { id: rev, ra: 5, st: 0, add: add.map(k => [k, !k || /Levels?$/.test(k) ? 0 : 1]) } });
  /* 装備と啓示の研究段階は最大の5から始める（2026-12-30の利用者の指定）。build と legacy の0は、版7までの初期値と見比べるために残す */
  const REF = 5, fresh = id => { const b = build(id, ...rec(id)); return { ...b, gear: b.gear.map(g => ({ ...g, ref: REF })), rev: { ...b.rev, st: REF } }; };
  const ally = id => { const r = rec(id); return { char: id, con: 0, suit: r[0], mot: r[2], ref: 1, rev: r[1], cats: [] }; };
  const join = id => ({ ...ally(id), con: +(st.b[id] || {}).con || 0 }); /* 味方に足すとき。心象深度は、キャラごとに1つ（計算するキャラのときに決めた深度を使う） */
  /* 旧初期値のまま触られていない項目だけを、新しい初期値へ置き換える。装備が全部空の味方にはおすすめを入れる */
  function migrate(s) {
    if (s.v < 4) toV4(s);
    if (s.v < 5) toV5(s);
    if (s.v < 6) toV6(s);
    if (s.v < 7) toV7(s);
    if (s.v < 8) toV8(s);
    if (s.v < 9) toV9(s);
    return s;
  }
  /* 版9：啓示の研究段階も同じく0から最大の5へ。★5・研究0（前の初期値のまま）の啓示だけ直す。「記録した値」の扱いは版8と同じ */
  function toV9(s) {
    const was = b => b && b.rev && +b.rev.ra === 5 && !+b.rev.st;
    if (s.pin && (!s.b[s.pin.char] || was(s.b[s.pin.char]) && s.b[s.pin.char].rev.id)) s.pin = null;
    for (const id in s.b) if (was(s.b[id])) s.b[id].rev = { ...s.b[id].rev, st: REF };
    s.v = 9;
  }
  /* 版8：装備の研究段階の初期値を0から最大の5へ。4部位とも★5・Lv.70・研究0（前の初期値のまま）のキャラだけ直す。1つでも変えてあれば触らない。値が変わるキャラの「記録した値」は比べられなくなるので消す */
  function toV8(s) {
    const was = b => b && Array.isArray(b.gear) && b.gear.every(g => +g.lv === 70 && +g.ra === 5 && !+g.ref);
    if (s.pin && (!s.b[s.pin.char] || was(s.b[s.pin.char]))) s.pin = null;
    for (const id in s.b) if (was(s.b[id])) s.b[id].gear = s.b[id].gear.map(g => ({ ...g, ref: REF }));
    s.v = 8;
  }
  /* 版7：仮想実験の環境効果を「攻撃力+20%」から長期課題の+30%へ（根拠は docs/DATA.md）。「シンデレラ」車両は仮想実験の敵ではないので外す。効果がオンだった「記録した値」は比べられなくなるので消す */
  function toV7(s) {
    const e = s.enemy;
    if (!e || e.env) { s.pin = null; if (e && e.key === 'car') s.enemy = { ...e, env: false }; }
    s.v = 7;
  }
  /* 版6：敵の共振耐性の初期値を50%から100%へ（根拠は docs/DATA.md）。50%のままなら直し、共振を含む「記録した値」は比べられなくなるので消す。検算用の的（dum）は変えない */
  function toV6(s) {
    const e = s.enemy;
    if (e && e.key !== 'dum' && +e.abn === 50) { s.enemy = { ...e, abn: 100 }; if (s.pin && /^@/.test(s.pin.sel)) s.pin = null; }
    s.v = 6;
  }
  /* 版5：味方の触媒を1つ（cat）から3つ（cats）へ。効果のオン・オフとスタック数も、新しい名前へ引き継ぐ */
  function toV5(s) {
    s.allies = (s.allies || [{}, {}, {}]).map((a, i) => {
      const { cat, ...o } = a, pre = `al${i}_cat`;
      for (const id in s.b) { const x = s.b[id].fx || {}; for (const k of Object.keys(x)) if (k.startsWith(pre)) { if (cat) x[`${pre}_${cat}_${k.slice(pre.length)}`] = x[k]; delete x[k]; } }
      return a.char ? { ...o, cats: cat ? [cat] : [] } : o;
    });
    s.v = 5;
  }
  function toV4(s) {
    const O = SPREC_OLD[s.v];
    for (const id in s.b) { if (!E.CM.has(id)) continue; const o = O ? build(id, ...O[id]) : legacy(id), n = fresh(id); for (const k of ['mot', 'gear', 'rev']) if (JSON.stringify(s.b[id][k]) === JSON.stringify(o[k])) s.b[id][k] = n[k]; }
    s.allies = (s.allies || [{}, {}, {}]).map(a => {
      if (!a.char) return a;
      const n = ally(a.char), o = O && O[a.char];
      if ((!a.suit && !a.mot && !a.rev) || (s.v === 3 && a.suit === o[0] && String(a.rev) === String(o[1]) && a.mot === o[2])) return { ...a, suit: n.suit, mot: n.mot, rev: n.rev, ref: a.ref || 1, con: a.con || 0, cat: a.cat || '' };
      return a;
    });
    s.v = 4;
  }
  const blank = () => ({ v: 9, cur: '1001', b: {}, enemy: { key: 'te', stun: false, loss: 100, st: 0, gauge: 2000, gv: 0, ...ENEMY[0][2], res: { ...ENEMY[0][2].res } }, allies: [{}, {}, {}], sel: '', combo: {}, pin: null, cmp: 'ench', filt: '' });
  let st = blank(), undo = null, sheet = false; /* sheet＝画面下のコンボ内訳を開いているか、undo＝直前のリセット前の状態（下の「リセット」） */
  /* 全キャラの装備・啓示・追記・モーティヴと、味方の装備だけを初期値へ。レベルや心象深度、触媒は残す */
  function regear() {
    for (const id in st.b) { if (!E.CM.has(id)) continue; const n = fresh(id); for (const k of ['mot', 'gear', 'rev']) st.b[id][k] = n[k]; }
    st.allies = st.allies.map(a => a.char ? { ...ally(a.char), con: a.con, cats: a.cats } : a);
  }
  /* 保存データの編成に未実装のキャラがいれば外す。そのキャラの設定（st.b）は残す。載せていないモーティヴは、おすすめに替える */
  function vacate() {
    const gone = m => m && !E.MM.has(m);
    for (const id in st.b) if (E.CM.has(id) && gone(st.b[id].mot.id)) st.b[id].mot = fresh(id).mot;
    st.allies = st.allies.map(a => a.char && !locked(a.char) && gone(a.mot) ? { ...a, mot: rec(a.char)[2] } : a);
    st.allies = st.allies.map(a => a.char && locked(a.char) ? {} : a);
    if (locked(st.cur)) { st.cur = SP.chars.find(c => !locked(c.id) && !st.allies.some(a => a.char === c.id)).id; st.sel = ''; st.combo = {}; }
  }
  const load = s => { if (s && s.b && s.cur) { st = { ...st, ...migrate({ v: 1, ...s }) }; vacate(); } };
  try { load(JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* 保存なし */ }
  const me = () => (st.b[st.cur] ||= fresh(st.cur));
  const full = o => ({ ...me(), enemy: st.enemy, allies: st.allies, ...o });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 保存不可 */ } };
  const opened = new Set(['b', 'z']);

  /* ---- 部品 ---- */
  /* 画面の差分更新。操作中の選択欄を作り直さないので、スマホで選択画面が開き直さない */
  function morph(a, b) {
    const picked = b.nodeName === 'SELECT' && ([...b.options].find(o => o.hasAttribute('selected')) || b.options[0] || {}).value; /* 選択肢が a へ移る前に控える */
    for (const x of [...a.attributes]) if (!b.hasAttribute(x.name) && x.name !== 'selected') a.removeAttribute(x.name);
    for (const x of b.attributes) if (x.name !== 'selected' && a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
    const n = [...b.childNodes];
    n.forEach((y, i) => {
      const x = a.childNodes[i];
      if (!x) a.appendChild(y); else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || x.type !== y.type) a.replaceChild(y, x);
      else if (x.nodeType === 1) morph(x, y); else if (x.data !== y.data) x.data = y.data;
    });
    while (a.childNodes.length > n.length) a.lastChild.remove();
    if (a.nodeName === 'SELECT') { if (picked !== undefined && a.value !== picked) a.value = picked; }
    else if (a.nodeName === 'INPUT') { if (a.type === 'checkbox') a.checked = b.hasAttribute('checked'); else if (a !== document.activeElement && a.value !== (b.getAttribute('value') || '')) a.value = b.getAttribute('value') || ''; }
  }
  function put(el, html) { const t = el.cloneNode(false); t.innerHTML = html; morph(el, t); }
  const opt = (list, v) => list.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
  let uid = 0;
  const sel = (label, path, list, v) => `<label class="f">${label}<select id="i-${path.replace(/\W/g, '-')}" data-p="${path}">${opt(list, v)}</select></label>`;
  const inp = (label, path, v, step = 'any') => `<label class="f">${label}<input type="number" inputmode="decimal" step="${step}" id="i-${path.replace(/\W/g, '-')}" data-p="${path}" data-n="1" value="${esc(v ?? '')}"></label>`;
  const chk = (label, path, v) => `<label class="chk"><input class="sw" type="checkbox" id="i-${path.replace(/\W/g, '-')}" data-p="${path}"${v ? ' checked' : ''}><span>${label}</span></label>`;
  const sec = (k, t, sum, body) => `<details class="sec" data-k="${k}"${opened.has(k) ? ' open' : ''}><summary><b>${t}</b><span>${esc(sum)}</span></summary><div class="body">${body}</div></details>`;
  const range = (a, b, f = x => x) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, f(a + i)]);
  const ROM = ['なし', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'], CLV = E.levelKeys(SP.cg), MLV = E.levelKeys(SP.mg);
  const enchLabel = (k, i) => E.statText(k, SP.ench[k][i]), suitList = [['', 'なし'], ...SP.suits.map(s => [s.id, s.n])], revList = [['', 'なし'], ...SP.rev.map(r => [r.a, r.n])];
  const mateCats = [['', 'なし'], ...E.CAT.filter(x => x[2].some(f => f.s !== 'self')).map(x => [x[0], x[1]])]; /* 味方の触媒は、全体か敵に効くものだけ */
  /* 触媒は、同じものを編成に1つだけ。ほかの人が付けているものを選ぶと、その人から外れる。パワーは1人に1・2・4と増え、編成の上限は14 */
  const catHolder = (k, skip) => { const i = st.allies.findIndex((a, j) => j !== skip && a.char && a.cats.includes(k)); return skip !== 'me' && me().cats.includes(k) ? E.shortName(E.CM.get(st.cur)) : i >= 0 ? E.shortName(E.CM.get(st.allies[i].char)) : ''; };
  const catList = (list, skip) => list.map(([k, t]) => { const w = k && catHolder(k, skip); return [k, w ? `${t}（${w}が装着中）` : t]; });
  const catWarn = (own = me().cats) => {
    const l = [own, ...st.allies.filter(a => a.char).map(a => a.cats)].map(c => c.filter(Boolean)), all = l.flat(), pow = l.reduce((a, c) => a + [0, 1, 3, 7][c.length], 0), dup = [...new Set(all.filter((k, i) => all.indexOf(k) !== i))];
    return (dup.length ? `<p class="note"><b>${dup.map(k => E.KM.get(k)[1]).join('、')}が重なっています。同じ触媒は、1つの編成に1つだけ付けられます。</b></p>` : '') + (pow > 14 ? `<p class="note"><b>リアクターパワーが${pow}で、編成の上限の14を超えています。</b>1人に付けると、1個目から順に1・2・4を使います。</p>` : '');
  };
  /* 味方1人の装備の選択欄。計算機と「最適装備」で共通。mk(見出し, 欄の名前, 選択肢, 値) が欄を作る */
  const mateForm = (a, i, mk) => {
    const am = E.MM.get(a.mot);
    return `<div class="g">${mk('心象深度', `al.${i}.con`, ROM.map((t, j) => [j, t]), a.con)}${mk('装備セット', `al.${i}.suit`, suitList, a.suit)}${mk('モーティヴ', `al.${i}.mot`, motList(E.CM.get(a.char).cl), a.mot)}${am ? mk('共感', `al.${i}.ref`, range(1, am.p.length), a.ref) : ''}${mk('啓示', `al.${i}.rev`, revList, a.rev)}${[0, 1, 2].map(j => mk(`触媒 ${j + 1}`, `al.${i}.cats.${j}`, catList(mateCats, i), a.cats[j])).join('')}</div>${look({ suits: [a.suit], mot: a.mot, ref: a.ref, rev: a.rev, cats: a.cats })}`;
  };
  /* 敵の設定欄。計算機と「最適装備」で共通。{ sel, inp, chk } が欄を作る。els＝耐性の欄を出す属性 */
  const enemyForm = ({ sel, inp, chk }, els) => { const e = st.enemy; return `${sel('プリセット', 'en.key', ENEMY.map(x => [x[0], x[1]]), e.key)}<div class="g">${inp('防御力', 'en.def', e.def)}${inp('共振耐性（%）', 'en.abn', e.abn)}${els.map(k => inp(`${E.EL[k]}耐性（%）`, 'en.res.' + k, e.res[k] ?? 10)).join('')}</div><div class="g">${sel('共振ゲージの大きさ', 'en.gauge', [[2000, 'ボス 2,000'], [1500, '精鋭 1,500'], [1000, '通常の敵 1,000'], [0, '自分で入力']], e.gauge ?? 2000)}${e.gauge === 0 ? inp('ゲージの大きさ', 'en.gv', e.gv || 2000, 1) : ''}</div>${chk('攻撃力+30%（長期課題の最初の60秒）', 'en.env', e.env)}${chk('ブレイク中（制圧ダメージの上乗せなし）', 'en.stun', e.stun)}<div class="g">${sel('防御損耗（致命攻撃に乗算）', 'en.loss', range(0, 10, i => `${100 + i * 5}%`).map(([i, t]) => [100 + i * 5, t]), e.loss)}${sel('ブレイク中の被ダメージ増', 'en.st', [[0, '0%（実測と一致）'], [20, '20%（実測なし）']], e.st)}</div>${e.key === 'car' ? '<p class="note">車両の耐性は、資料で食い違います（凍結−20%・ほか0%と、すべて10%）。実機では確かめていません。</p>' : ''}`; };
  /* 敵の設定の短い文。初期値のままなら空 */
  const enemyText = () => { const e = st.enemy, k = x => JSON.stringify([E.enemyOf({ enemy: x }), !!x.env, x.lv]); return k(e) === k(blank().enemy) ? '' : `Lv.${e.lv}・防御${e.def}${e.env ? '・攻撃力+30%' : ''}${e.stun ? '・ブレイク中' : ''}`; };
  /* 押すと性能の小窓（item.js）が開く名前。at＝"種類:ID:共感"。look は、それを並べた行 */
  const it = (at, n) => `<button type="button" class="it" data-it="${esc(at)}" aria-haspopup="dialog">${esc(n)}</button>`;
  const look = o => {
    const m = E.MM.get(o.mot), r = E.RM.get(String(o.rev)), l = [m && it(`mot:${m.id}:${o.ref || 1}`, m.n), ...[...new Set(o.suits || [])].filter(Boolean).map(s => it(`suit:${s}`, E.SM.get(s).n)), r && it(`rev:${r.a}`, r.n), ...(o.cats || []).filter(Boolean).map(k => it(`cat:${k}`, E.KM.get(k)[1]))].filter(Boolean);
    return l.length ? `<div class="lk"><span>性能を見る</span>${l.join('')}</div>` : '';
  };
  /* 効果の出どころ（「モーティヴ「人魚姫の謎」」など）の名前を、押せる形にする。効果のid（engine.js の gearFx）から、どの装備かを読む */
  const source = f => {
    const x = /^(?:my_|al(\d)_)?(?:s(\d+)|r(\d+)|mx?(\d+)|cat_([a-z]+)_)/.exec(f.id), h = esc(f.from); if (!x || f.id.startsWith('self_')) return h;
    const at = x[2] ? `suit:${x[2]}` : x[3] ? `rev:${x[3]}` : x[4] ? `mot:${x[4]}:${x[1] ? st.allies[x[1]].ref : me().mot.ref}` : `cat:${x[5]}`, n = /「(.+)」/.exec(f.from);
    return n ? `${esc(f.from.slice(0, n.index))}「${it(at, n[1])}」` : h;
  };
  const vText = f => Object.entries(f.v).map(([k, v]) => E.statText(k, v)).join('、') || '変換効果';
  const target = { self: '自分', team: '味方全体', allies: '自分以外の味方', target: '敵', sameall: '同属性', same: '同属性の味方', grav: '重力の味方', rad: '輝核の味方' };

  function motList(cl) { return [['', 'なし'], ...SP.mot.filter(m => m.cl === cl).map(m => [m.id, `★${m.r} ${m.n}`])]; }

  const medal = el => `<img class="md" src="${SPP.base}m-${el}.webp" alt="" width="46" height="46">`;
  /* ---- キャラ選択 ---- 上段＝いまの編成、一覧（dialog）＝選び直し。pk＝開いた枠（'main' か味方の 0〜2）。
     計算するキャラは、押すとすぐに替わる。味方は3人をまとめて選び、「決定」で入れる。それまでは下書き（trio）で、「やめる」なら何も変わらない */
  const art = id => `url(${SPP.base}b-${id}.webp)`;
  const face = id => `<img src="${SPP.base}f-${id}.webp" alt="" width="256" height="320" loading="lazy">`;
  const ROLE = [['', 'すべて'], ['火力', '火力'], ['制圧', '制圧'], ['支援', '支援'], ['回復', '回復']];
  let pk = 'main', fEl = '', fRole = '';
  let trio = ['', '', ''], aim = -1, over = false, left = null; /* trio＝選んでいる味方のID、aim＝次に入れる枠（−1は、空いている先頭）、over＝4人目を押した、left＝全員外す前の味方 */
  const seat = id => id === st.cur ? 'main' : (i => i < 0 ? null : i)(pk === 'main' ? st.allies.findIndex(a => a.char === id) : trio.indexOf(id));
  function renderPick() {
    const m = E.CM.get(st.cur);
    put($('team'), `<button class="lead" data-pk="main" aria-haspopup="dialog" style="--c:${COL[m.el]}"><img src="${SPP.base}b-${m.id}.webp" alt="" width="600" height="720"><span class="who"><small>計算するキャラ</small><b>${esc(m.n)}</b><span class="tag">${medal(m.el)}${E.EL[m.el]}・★${m.r}・${m.role}</span></span><span class="chg">変更</span></button><div class="mates">` +
      st.allies.map((a, i) => { const c = a.char && E.CM.get(a.char); return `<button data-pk="${i}" aria-haspopup="dialog"${c ? ` style="--c:${COL[c.el]}"` : ' class="none"'}>${c ? face(c.id) : '<i>＋</i>'}<span><small>味方 ${i + 1}</small><b>${c ? esc(E.shortName(c)) : '選ぶ'}</b></span></button>`; }).join('') + '</div>');
    put($('mall'), mateAll('btn'));
    const main = pk === 'main', list = SP.chars.filter(c => (!fEl || c.el === fEl) && c.role.includes(fRole));
    put($('pkh'), `<h2 id="pkt">${main ? $('gear').classList.contains('on') ? '装備を探すキャラ' : '計算するキャラ' : '味方'}を選ぶ</h2>${main ? '' : `<button class="btn" data-none="1"${trio.some(Boolean) ? '' : ' disabled'}>全員外す</button>`}<button class="btn" data-pkx="1">${main ? '閉じる' : 'やめる'}</button>`);
    put($('elf'), [['', 'すべて'], ...Object.entries(E.EL)].map(([k, t]) => `<button data-fel="${k}" aria-pressed="${fEl === k}">${k ? medal(k) : '<i>全</i>'}<span>${t}</span></button>`).join(''));
    put($('rlf'), ROLE.map(([k, t]) => `<button data-frl="${k}" aria-pressed="${fRole === k}">${t}</button>`).join(''));
    put($('chars'), list.map(c => {
      const at = seat(c.id), soon = locked(c.id), off = soon || !main && at === 'main', tag = soon ? '未実装' : at === null ? '' : at === 'main' ? '計算中' : `味方 ${at + 1}`;
      return `<button data-char="${c.id}" aria-pressed="${main ? at === 'main' : typeof at === 'number'}"${off ? ' disabled' : ''}${soon ? ' class="soon"' : ''} style="--c:${COL[c.el]}"><span class="ph">${face(c.id)}${medal(c.el)}${tag && `<em>${tag}</em>`}</span><b>${esc(E.shortName(c))}</b><small>${soon ? dueText(c.id) : `★${c.r} ${c.role}`}</small></button>`;
    }).join('') || '<p class="note">この組み合わせのキャラはいません。<button class="btn" data-fel="" data-frl="">絞り込みを解除</button></p>');
    put($('pkf'), main ? '' : foot());
  }
  /* 味方を選ぶときの、一覧の下の帯。いま選んでいる3人と「決定」 */
  function foot() {
    const n = trio.filter(Boolean).length, nm = id => esc(E.shortName(E.CM.get(id))), to = aim >= 0 ? aim : trio.indexOf('');
    const tip = over ? '3人までです。先に、外す人を押してください' : trio[aim] ? `次に押すと、${nm(trio[aim])}と替わります` : n > 2 ? '3人そろいました。もう一度押すと外れます' : n ? `あと${3 - n}人。もう一度押すと外れます` : '3人まで続けて選べます';
    return `<p role="status"${over ? ' class="ov"' : ''}>${tip}</p><div class="trio">${trio.map((id, i) => `<button data-seat="${i}" class="${id ? '' : 'none'}${i === to ? ' nx' : ''}"${id ? ` style="--c:${COL[E.CM.get(id).el]}" aria-label="${nm(id)}を外す"` : ` aria-label="味方 ${i + 1}：空き"`}>${id ? `${face(id)}<b>${nm(id)}</b><u>×</u>` : `<i>＋</i><b>味方 ${i + 1}</b>`}</button>`).join('')}<button class="btn on" data-ok="1">決定<small>${n ? `${n}人` : '味方なし'}</small></button></div>`;
  }
  /* 一覧のキャラか、下の帯の枠を押したとき。選んでいる人なら外し、外した枠に次の人を入れる */
  function toggle(id) {
    const i = trio.indexOf(id), j = aim >= 0 ? aim : trio.indexOf(''); over = false;
    if (i >= 0) { trio[i] = ''; aim = i; } else if (j < 0) over = true; else { trio[j] = id; aim = -1; }
  }
  /* 味方3人を入れ替える。前からいる人の装備と深度は残し、新しい人にはおすすめ装備を入れる */
  function settle() {
    const l = trio.map(id => id ? st.allies.find(a => a.char === id) || join(id) : {}), same = l.every((a, i) => a.char === st.allies[i].char);
    shut(); if (!same) crew(l);
  }
  function crew(l) {
    const any = l.some(a => a.char), to = st.allies.map(a => a.char ? l.findIndex(x => x.char === a.char) : -1);
    /* 効果のオン・オフの名前には枠の番号が入る（al0_…）。残る人の分は新しい枠へ移し、いなくなった人の分は消す（次の人に引き継がないため）。全員外したときは、戻せるように残す */
    if (any) for (const b of Object.values(st.b)) b.fx = Object.fromEntries(Object.entries(b.fx || {}).map(([k, v]) => { const m = /^al(\d)_(.*)/.exec(k); return !m ? [k, v] : to[m[1]] >= 0 ? [`al${to[m[1]]}_${m[2]}`, v] : null; }).filter(Boolean));
    left = any ? null : st.allies; st.allies = l; render(1);
  }
  /* 一覧を開かずに、全員を外すボタンと、その取り消し。計算機と「最適装備」で共通 */
  const mateAll = (cls = '') => (k => k ? `<button${cls && ` class="${cls}"`} data-mall="${k}" aria-label="${k === 'out' ? '味方を全員外す' : '外した味方を戻す'}">${k === 'out' ? '全員外す' : '味方を戻す'}</button>` : '')(st.allies.some(a => a.char) ? 'out' : left ? 'back' : '');
  const mall = k => { if (k === 'out') crew([{}, {}, {}]); else if (left) { const l = left; left = null; rearm(l.map(a => a.char === st.cur ? {} : a)); } };
  const dlg = $('picker');
  const shut = () => { if (dlg.open) dlg.close(); pk = 'main'; };
  dlg.addEventListener('close', () => { if (!dlg.open) pk = 'main'; }); /* Escキーで閉じた場合も */
  function openPick(slot) { pk = slot; fEl = fRole = ''; if (slot !== 'main') { trio = st.allies.map(a => a.char || ''); aim = slot; over = false; } renderPick(); dlg.showModal(); $('pkb').scrollTop = 0; }
  /* 計算するキャラを替える。味方にいるキャラを選んだら、枠どうしを入れ替える */
  function choose(id) {
    if (locked(id) || id === st.cur) return;
    const at = st.allies.findIndex(a => a.char === id), con = at >= 0 && +st.allies[at].con, b = me();
    if (at >= 0) st.allies[at] = { ...ally(st.cur), con: +b.con || 0, suit: E.suitOf(b) || '', mot: b.mot.id, ref: b.mot.ref, rev: b.rev.id, cats: b.cats.filter(k => k && !(st.b[id] || { cats: [] }).cats.includes(k)) };
    /* 残りの味方が持つ「発動中の効果」の番号（al0_…）も、入れ替わった枠に合わせる。その人を計算するとき、その人がいた枠には、計算していたキャラが入る */
    if (at >= 0) st.allies.forEach((a, m) => { const o = m !== at && a.char && st.b[a.char]; if (o) o.fx = Object.fromEntries(Object.entries(o.fx || {}).map(([k, v]) => [k.replace(/^al(\d)_/, (t, i) => +i === at ? `al${m}_` : +i === m ? `al${at}_` : t), v])); });
    st.cur = id; st.sel = ''; st.combo = {}; if (con) me().con = con;
  }

  /* ---- リセット ---- 「最適装備」と計算機で共通。どれも確認の画面を出し、直後なら元に戻せる（2026-12-31の利用者の要望）。
     undo＝{ t 知らせる文, s 戻す前の st, g 戻す前の「最適装備」の条件（find.js の memo）, to 戻した直後の状態 }。そのあとに何か変えたら、変えた分まで消さないように、取り消しは終わりにする（render） */
  const RESET = {
    one: { b: 'このキャラをおすすめ構成に戻す', q: () => `${esc(E.shortName(E.CM.get(st.cur)))}の設定を<wbr>リセットしますか？`, p: () => '<p>レベル、スキルレベル、心象深度、装備、触媒、発動中の効果、手動補正が、おすすめ構成に戻ります。</p><p>味方、敵、技の回数は変わりません。</p>', t: 'リセットしました。', f() { delete st.b[st.cur]; st.sel = ''; } },
    gear: { b: '全キャラの装備をおすすめに戻す', q: () => '全キャラの装備を<wbr>リセットしますか？', p: () => '<p>装備、啓示、追記、モーティヴと、味方の装備が、おすすめに戻ります（研究段階と共感も）。</p><p>レベル、スキルレベル、心象深度、触媒、敵の設定は変わりません。</p>', t: 'おすすめに戻しました。', f: regear },
    all: { b: 'すべての設定をリセット', q: () => 'すべての設定を<wbr>リセットしますか？', p: () => `<p>「最適装備」と計算機の次の設定が、最初の状態に戻ります。</p><ul><li>全キャラのレベル、心象深度、装備、効果のオン・オフ</li><li>味方の装備、使う技の回数、装備を調べる人数（1人）</li><li>くわしい条件、敵、効果の数え方、装備の固定、記録した値</li><li>「ダメージが伸びる味方を探す」の条件と、外したキャラ</li></ul><p>選んでいるキャラ（${[st.cur, ...st.allies.map(a => a.char).filter(Boolean)].map(id => esc(E.shortName(E.CM.get(id)))).join('、')}）は、そのままです。</p>`, t: 'リセットしました。', f() { st = { ...blank(), cur: st.cur, allies: st.allies.map(a => a.char ? ally(a.char) : {}) }; left = prev = null; window.SPFIND.renew(); } },
  };
  const mark = () => JSON.stringify([st.cur, st.b, st.enemy, st.allies, st.combo, st.pin, window.SPFIND.memo()]), undone = () => undo && undo.to === mark() ? `<div class="row und" role="status"><b>${undo.t}</b><button class="btn" data-tool="undo">元に戻す</button></div>` : '';
  let rsd = null;
  /* k＝RESET の名前なら確認の画面を出す、undo なら元に戻す */
  function tool(k) {
    if (k === 'undo') { const u = undone() && undo; undo = null; if (u) { st = JSON.parse(u.s); window.SPFIND.renew(JSON.parse(u.g)); } return render(1); }
    if (!rsd) {
      rsd = document.createElement('dialog'); rsd.id = 'rsd'; rsd.setAttribute('aria-labelledby', 'rsh'); document.body.append(rsd);
      rsd.addEventListener('click', e => { const t = e.target.closest('button'), go = t && t.dataset.go; if (t || e.target === rsd) rsd.close(); if (go) wipe(go); }); /* 枠の外を押したら、やめる */
    }
    const r = RESET[k]; rsd.innerHTML = `<div><h2 id="rsh">${r.q()}</h2>${r.p()}<p class="note">リセットした直後なら、「元に戻す」で取り消せます。</p><div class="row"><button class="btn" type="button" autofocus>やめる</button><button class="btn on" type="button" data-go="${k}">リセットする</button></div></div>`; rsd.showModal();
  }
  function wipe(k) {
    const s = JSON.stringify(st), g = JSON.stringify(window.SPFIND.memo()), { t, f } = RESET[k]; undo = null; f(); me(); undo = { t, s, g, to: mark() }; render(1);
    const n = [...document.querySelectorAll('[data-tool=undo]')].find(x => x.offsetParent); if (n) n.scrollIntoView({ block: 'center', behavior: 'instant' }); /* 上の欄が短くなっても、「元に戻す」が見えるようにする */
  }

  /* 数字を入れる欄の見出し。入力中は欄を作り直さないので、render() が見出しだけを毎回そろえる */
  const SUM = {
    e: () => `Lv.${st.enemy.lv}・防御${st.enemy.def}${st.enemy.stun ? '・ブレイク中' : ''}`,
    x: () => Object.values(me().man).some(Boolean) ? '入力あり' : 'なし',
  };
  function renderInputs(R) {
    const b = me(), c = R.c, m = E.MM.get(b.mot.id), r = E.RM.get(String(b.rev.id)), suit = E.suitOf(b);
    const g0 = b.gear[0], same = b.gear.every(g => g.suit === g0.suit && g.lv === g0.lv && g.ra === g0.ra && g.ref === g0.ref);
    const cnt = R.fxs.filter(f => !f.fixed && !f.mis), on = cnt.filter(f => E.stackOf(b, f) > 0 && R.met[f.id] !== false).length;
    const fxRow = f => {
      const n = E.stackOf(b, f), bad = R.met[f.id] === false;
      const ctl = f.mis ? '<small>属性違い</small>' : f.fixed ? `<small>${bad ? '条件未達' : '自動'}</small>` : f.m > 1 ? `<select aria-label="スタック数" data-fx="${f.id}">${opt(range(0, f.m), n)}</select>` : `<input class="sw" type="checkbox" aria-label="${esc(f.c)}" data-fx="${f.id}"${n ? ' checked' : ''}>`;
      return `<div class="fx${!n || bad ? ' off' : ''}"><div><b>${esc(vText(f))}</b><small>${source(f)}｜${esc(f.c)}${f.m > 1 ? `｜最大${f.m}` : ''}${n > 0 && n < 1 ? `｜平均${Math.max(1, Math.round(n * 100))}%で計算中` : ''}${f.d ? `｜${f.d}秒` : ''}｜${target[f.s]}${f.mis ? `｜装着者が${E.EL[f.mis]}属性でないため無効` : bad && !f.fixed ? '｜条件未達のため無効' : ''}</small></div>${ctl}</div>`;
    };
    const own = R.fxs.filter(f => !f.ally), al = R.fxs.filter(f => f.ally), skN = E.LN;
    const real = t => E.skillLv(full(), t), bonus = ['basic', 'skill', 'ult', 'chain'].map(t => real(t) - b.sk[t]);
    const rc = rec(st.cur), why = (id, map, cur) => `<p class="note">${id ? `おすすめ：${esc(map.get(String(id)).n)}${cur ? '' : '。いまは別のものを選択中'}` : 'おすすめがまだ決まっていないため、初期値は空欄です。'}</p>`;
    /* update.js に効果が書かれていないもの。黙って低い数値を出さない */
    const lack = [[SPX.char, st.cur, c.n], [SPX.suit, suit, suit && E.SM.get(suit).n], [SPX.rev, b.rev.id, r && r.n], ...st.allies.filter(a => a.char).flatMap(a => [[SPX.char, a.char, E.shortName(E.CM.get(a.char))], [SPX.suit, a.suit, a.suit && E.SM.get(a.suit).n], [SPX.rev, a.rev, a.rev && E.RM.get(String(a.rev)).n]])].filter(([t, id]) => id && !t[id]).map(x => x[2]);
    put($('inp'),
      sec('b', 'キャラクター', `Lv.${parseInt(b.lv, 10)}・心象深度${ROM[b.con]}`, `<div class="g">${sel('レベル', 'lv', CLV, b.lv)}${sel('心象深度', 'con', ROM.map((t, i) => [i, t]), b.con)}</div>${chk('ステータスノードをレベル上限まで解放', 'nodes', b.nodes)}${chk('パッシブを解放', 'passive', b.passive)}`) +
      sec('sk', 'スキルレベル', Object.keys(skN).map((k, i) => skN[k][0] + b.sk[k] + (bonus[i] ? `+${bonus[i]}` : '')).join(' / '), `<div class="g">${Object.keys(skN).map(k => sel(skN[k], 'sk.' + k, range(1, 10), b.sk[k])).join('')}</div><p class="note">通常攻撃・チャージ攻撃・パリィ・反撃・追撃・致命攻撃は、どれも「基本攻撃」のレベルで伸びます。啓示の追記で上がる分は自動で加算されます。</p>`) +
      sec('m', 'モーティヴ', m ? `${m.n}・共感${b.mot.ref}` : 'なし', `${sel(`モーティヴ（${c.cl}）`, 'mot.id', motList(c.cl), b.mot.id)}${look({ mot: b.mot.id, ref: b.mot.ref })}<div class="g">${sel('レベル', 'mot.lv', MLV, b.mot.lv)}${sel('共感（重複）', 'mot.ref', range(1, m ? m.p.length : 5), b.mot.ref)}</div>${m ? `<p class="note">副ステータス：${E.statText(m.sub[0], m.sub[1][Math.min(b.mot.ref, m.sub[1].length) - 1])}</p>` : ''}${why(rc[2], E.MM, b.mot.id === rc[2])}`) +
      sec('g', '装備', suit ? `${E.SM.get(suit).n} 4部位` : b.gear.some(g => g.suit) ? '混合（セット効果なし）' : 'なし',
        `<div class="slot"><h3>4部位をまとめて変更</h3>${sel('セット', 'all.suit', same || suit ? suitList : [['*', '部位ごとに設定中'], ...suitList], suit ?? (same ? g0.suit : '*'))}${look({ suits: b.gear.map(g => g.suit) })}<div class="g">${sel('装備レベル', 'all.lv', [[70, 70], [60, 60], [40, 40], [20, 20]], g0.lv)}${sel('レア度', 'all.ra', [[5, '★5'], [4, '★4'], [3, '★3'], [2, '★2'], [1, '★1']], g0.ra)}${sel('装備の研究段階', 'all.ref', range(0, 5), g0.ref)}</div>${why(rc[0], E.SM, suit === rc[0])}</div>` +
        b.gear.map((g, i) => `<div class="slot"><h3>${SLOT[i]}<small>${E.gearStat(g, i).map(([k, v]) => E.statText(k, v)).join(' / ') || 'なし'}</small></h3><div class="g">${sel('セット', `gear.${i}.suit`, suitList, g.suit)}${sel('装備の研究段階', `gear.${i}.ref`, range(0, 5), g.ref)}</div></div>`).join('')) +
      sec('r', '啓示', r ? `${r.n}・研究${b.rev.st}` : 'なし', `${sel('啓示', 'rev.id', revList, b.rev.id)}${look({ rev: b.rev.id })}<div class="g">${sel('レア度', 'rev.ra', [[5, '★5'], [4, '★4'], [3, '★3'], [2, '★2'], [1, '★1']], b.rev.ra)}${sel('研究段階', 'rev.st', range(0, 5), b.rev.st)}</div>${r ? `<p class="note">${E.statText(r.mk, r.mv[b.rev.ra])} / ${E.statText(r.sk, r.sv[b.rev.ra][b.rev.st])}</p>` : ''}${why(rc[1], E.RM, String(b.rev.id) === String(rc[1]))}` +
        b.rev.add.map(([k, n], i) => `<div class="g" style="grid-template-columns:3fr 2fr">${sel(`追記 ${i + 1}`, `rev.add.${i}.0`, [['', 'なし'], ...ENCH.map(x => [x, E.statName(x) + (/Pct$/.test(x) ? '（%）' : /^flat/.test(x) ? '（実数）' : '')])], k)}${sel('段階', `rev.add.${i}.1`, k ? SP.ench[k].map((_, j) => [j, enchLabel(k, j).replace(/^\S+ /, '')]) : [[0, '—']], n)}</div>`).join('') + '<p class="note">同じ追記は1つだけ有効です。「4種のスキルレベル」と個別のスキルレベルは、両方が足し算で効きます。</p>') +
      sec('c', '触媒', b.cats.filter(Boolean).map(k => E.KM.get(k)[1]).join('・') || 'なし', [0, 1, 2].map(i => sel(`触媒 ${i + 1}`, `cats.${i}`, [['', 'なし'], ...catList(E.CAT.map(x => [x[0], `${x[1]}：${x[2].map(vText).join(' → ')}`]), 'me')], b.cats[i])).join('') + look({ cats: b.cats }) + catWarn() + '<p class="note">直接ダメージに関わる触媒だけを載せています。同じ触媒は、1つの編成に1つだけです。味方が付けているものを選ぶと、味方から外れます。</p>') +
      sec('t', '味方3人', st.allies.filter(a => a.char).map(a => E.shortName(E.CM.get(a.char))).join('・') || 'なし', st.allies.map((a, i) => {
        const ac = a.char && E.CM.get(a.char);
        return `<div class="slot"><h3>味方 ${i + 1}</h3><button class="mate${ac ? '' : ' none'}" data-pk="${i}" aria-haspopup="dialog">${ac ? face(ac.id) : '<i>＋</i>'}<span><b>${ac ? esc(E.shortName(ac)) : 'キャラクターを選ぶ'}</b>${ac ? `<small>${E.EL[ac.el]}・${ac.role}</small>` : ''}</span>${ac ? '<u>変更</u>' : ''}</button>${ac ? mateForm(a, i, sel) : ''}</div>`;
      }).join('') + catWarn() + '<p class="note">キャラクターを選ぶと、おすすめ装備が入ります。味方からは、チーム全体・敵に効く効果だけを取り込みます。触媒も、その効果を持つものだけを載せています。同じ触媒は、1つの編成に1つだけです。ほかの人が付けているものを選ぶと、その人から外れます。同じ装備セットと啓示の全体効果は重複しません。装着者側の条件（チャージ効率など）は満たしている前提です。</p>') +
      sec('fx', '発動中の効果', `${on} / ${cnt.length} 件`, `<div class="row"><button class="btn" data-allfx="1">すべて発動</button><button class="btn" data-allfx="0">すべて解除</button></div>${lack.length ? `<p class="note"><b>効果が未登録のため、計算に含まれていません：${esc([...new Set(lack)].join('、'))}</b></p>` : ''}<div>${own.map(fxRow).join('') || '<p class="note">条件付きの効果はありません。</p>'}</div>${al.length ? `<h3 style="font-size:17px">味方から</h3><div>${al.map(fxRow).join('')}</div>` : ''}<p class="note">初期状態は全効果が最大の「理想条件」です。実戦に合わせて外してください。</p>`) +
      sec('e', '敵', SUM.e(), `${enemyForm({ sel, inp, chk }, [c.el])}<p class="note">攻撃力+30%は、仮想実験の長期課題で、戦闘開始から60秒間だけ効きます。ほかの敵や60秒を過ぎたあとは、オフにしてください。ブレインストーミングの効果は期間ごとに変わるため、入れていません。オフにして、ゲーム内の説明にある値を「手動補正」か敵の耐性に入れてください。</p><p class="note">共振ゲージの大きさは、コンボの共振の回数に使います。プリセットを替えても変わらないので、別に選んでください。</p><p class="note">ブレイク中の+20%は情報源で食い違います。詳しくは「出典と注意」へ。</p>`) +
      sec('x', '手動補正', SUM.x(), `<div class="g">${['atkPct', 'flatAtk', 'critRate', 'critDmg', 'ampRate', 'ampMult', 'allDmg', 'el_' + c.el, 'deep', 'taken', 'defIgnore', 'pen_' + c.el, 'finalDmgPct', 'stunDmgBonus', 'resonanceEfficiency'].map(k => inp(E.statName(k) + (k === 'flatAtk' ? '（実数）' : '（%）'), 'man.' + k, b.man[k])).join('')}</div>`) +
      sec('z', 'リセット', '設定を最初の状態に戻す', `<div class="rst">${Object.keys(RESET).map(k => `<button class="btn" data-tool="${k}">${RESET[k].b}</button>`).join('')}</div>${undone()}<p class="note">押すと確認の画面が出ます。「すべての設定」には、「最適装備」の条件と装備の固定も入ります。</p>`));
  }

  /* ---- 結果 ---- */
  /* コンボの回数。共振（'@res'）は、st.combo に数字がなければ自動（溜まる量÷敵のゲージの大きさ。溢れた分は持ち越すので、平均として端数のまま使う）、あれば手入力（0回も手入力） */
  const byHand = () => st.combo['@res'] !== undefined;
  const charge = R => R.moves.reduce((a, y) => a + y.gain * (st.combo[y.m.id] || 0), 0);
  const times = (R, id) => id !== '@res' ? st.combo[id] || 0 : byHand() ? st.combo['@res'] : charge(R) / R.e.gauge;
  const gp = v => v < .0995 ? (v * 100).toFixed(1) : Math.round(v * 100); /* 技1回で溜まる割合（％） */
  const tm = n => Number.isInteger(n) ? String(n) : n < .095 ? n.toFixed(2) : n.toFixed(1);
  /* コンボに入っている技（1回分の値）と回数 k */
  const inCombo = R => [{ ...R.res, m: { id: '@res', n: `共振「${R.res.n}」` } }, ...R.moves].map(y => ({ ...y, k: times(R, y.m.id) })).filter(y => y.k > 0);
  const comboSum = (R, k) => inCombo(R).reduce((a, y) => a + y[k] * y.k, 0);
  const comboSize = R => { const l = inCombo(R), r = l.find(y => y.m.id === '@res'), n = l.reduce((a, y) => a + (y === r ? 0 : y.k), 0); return r ? [n && `技${n}回`, `共振${tm(r.k)}回`].filter(Boolean).join('・') : `${n}回`; };
  const metric = R => st.sel === '@combo' ? comboSum(R, 'exp') : st.sel === '@res' ? R.res.exp : (R.moves.find(x => x.m.id === st.sel) || R.moves[0]).exp;
  const defSel = R => { const g = /共振/.test(R.c.role) ? '@res' : null; if (g) return g; const t = /スキル/.test(R.c.role) ? 'skill' : 'ult'; return R.moves.filter(x => x.m.t === t).sort((a, b) => b.exp - a.exp)[0].m.id; };
  /* 結果欄のコンボ内訳。何種入れても高さが変わらないよう、大きい順に3種と残りの合計だけにする（全部は画面下の「内訳・増減」） */
  const brief = l => { l = l.slice().sort((a, b) => b[1] - a[1]); return l.length < 5 ? l : [...l.slice(0, 3), [`ほか${l.length - 3}種（下の「内訳・増減」に表示）`, l.slice(3).reduce((a, x) => a + x[1], 0)]]; };
  /* ローテーション例（update.js の ROT）。prev＝例を入れる前のコンボ。押し間違いで消えないように、「前のコンボに戻す」で使う */
  let prev = null;
  const inUse = x => !byHand() && Object.keys(st.combo).length === Object.keys(x.k).length && Object.keys(x.k).every(i => st.combo[i] === x.k[i]);
  function rotation() {
    const r = SPX.rot[st.cur]; if (!r) return put($('rot'), '');
    const any = r.l.some(inUse);
    put($('rot'), `<div class="rl ro"><p class="rh"><b>ローテーション例</b><span>1周分${r.w.some(t => t.includes('暫定値')) ? '・暫定値あり' : ''}</span></p>${r.l.map((x, i) => { const on = inUse(x); return `<div class="rx">${x.t ? `<p><b>${x.t}</b></p>` : ''}<p>${x.o}</p><div class="ra"><button class="btn${on ? ' on' : ''}" data-rot="${i}" aria-pressed="${on}">${on ? 'コンボに入っています' : 'この例をコンボに入れる'}</button>${on && prev && prev.cur === st.cur ? '<button class="btn" data-back="1">前のコンボに戻す</button>' : ''}</div></div>`; }).join('')}
      <details data-k="rot"${opened.has('rot') ? ' open' : ''}><summary>回数の根拠と注意</summary><ul>${[...r.w, '攻略サイトや動画をもとに組んだ一例です。いちばん強い手順とは限りません。', '必殺技がすぐ撃てる状態から始めた1周です。ゲージが足りない周は、これより低くなります。', ...(r.l[0].o.includes('致命攻撃') ? ['致命攻撃は、常にブレイク中の敵に当てた値です。'] : []), ...(last.S.stunDmgBonus > 0 ? ['制圧ダメージの上乗せは、ブレイク前の敵にだけ乗ります。「敵」の欄で「ブレイク中（制圧ダメージの上乗せなし）」をオンにすると、合計は下がります。'] : []), '1周にかかる秒数は計算していないので、キャラどうしの強さは比べられません。'].map(t => `<li>${t}</li>`).join('')}</ul><p>参考にした動画と記事は、<a href="#sources-rot">出典</a>にあります。</p></details></div>`);
  }
  let last, noteOpen = false, bump = 0; /* noteOpen＝共振の「計算のしかたと注意」を開いているか、bump＝いま足した技で共振が何回増えたか */
  function render(panel) {
    if (undo && undo.to !== mark()) { undo = null; panel = 1; }
    const R = E.calc(full()); last = R;
    if (st.sel !== '@res' && !(st.sel === '@combo' && Object.values(st.combo).some(Boolean)) && !R.moves.some(x => x.m.id === st.sel)) st.sel = defSel(R);
    document.documentElement.style.setProperty('--el', COL[R.c.el]);
    if (panel) { renderPick(); renderInputs(R); }
    else for (const k in SUM) { const s = $('inp').querySelector(`[data-k="${k}"] > summary > span`); if (s) s.textContent = SUM[k](); }
    const cs = inCombo(R), total = comboSum(R, 'exp'), rn = times(R, '@res'), rc = rn > 0, hand = byHand(); /* rn＝共振の回数、rc＝コンボに共振が入っているか、hand＝回数が手入力か */
    if (!cs.length) sheet = false;
    const g = charge(R), au = g / R.e.gauge, fills = Math.floor(au + 1e-9), pct = Math.max(0, Math.floor((au - fills) * 100 + 1e-9)), bar = `<span class="gb"><i style="width:${pct}%"></i></span>`; /* au＝自動の回数、fills＝満タンになった回数、pct＝次のゲージの溜まり具合 */
    const el = R.c.el, x = R.moves.find(y => y.m.id === st.sel), v = metric(R), name = st.sel === '@combo' ? 'コンボ合計' : st.sel === '@res' ? `共振「${R.res.n}」` : x.m.n;
    const z = st.sel === '@combo' ? { non: comboSum(R, 'non'), crit: comboSum(R, 'crit') } : st.sel === '@res' ? R.res : x;
    const pin = st.pin && st.pin.char === st.cur && st.pin.sel === st.sel ? st.pin.v : 0;
    $('hero').style.setProperty('--pt', art(st.cur));
    $('hero').innerHTML = `<h2>${esc(E.shortName(R.c))}｜${esc(name)}</h2><div class="big">${fmt(v)}</div><div>期待値（会心の出方をならした平均）${pin ? `<br><b>記録した値 ${fmt(pin)} から ${v >= pin ? '+' : '−'}${Math.abs((v / pin - 1) * 100).toFixed(1)}%</b>` : ''}</div>${st.sel === '@combo' ? `<ul class="cl">${brief(cs.map(y => [`${y.m.n} ×${tm(y.k)}`, y.exp * y.k])).map(([n, d]) => `<li><span>${esc(n)}</span><b>${fmt(d)}</b></li>`).join('')}</ul>${rc ? `<p class="rn">共振は、${hand ? '自分で決めた回数' : '技で溜まるゲージから自動で出した平均の回数'}です。1人で溜めた場合の値で、味方と溜めるとずれます。</p>` : ''}` : ''}<dl><dt>非会心</dt><dt>会心${st.sel === '@res' ? '（最大）' : st.sel === '@combo' && rc ? '（共振は最大）' : ''}</dt><dt>攻撃力</dt><dd>${fmt(z.non)}</dd><dd>${fmt(z.crit)}</dd><dd>${fmt(Math.floor(R.S.atk))}</dd></dl><button data-pin="1">${pin ? '記録し直す' : 'この値を記録して比較'}</button>${pin ? ' <button data-pin="0">比較をやめる</button>' : ''} <button data-card="1">画像で保存・共有</button>`;
    const dock = $('dock'); dock.classList.toggle('cb', !!cs.length); document.body.classList.toggle('has-cb', !!cs.length);
    put(dock, cs.length ? `<div class="cbs" id="cbs"${sheet ? '' : ' hidden'}><ul>${cs.map(y => `<li><span>${esc(y.m.n)}<small>1回 ${fmt(y.exp)}${y.m.id === '@res' ? hand ? '・手入力' : '・自動' : ''}</small></span><b>${fmt(y.exp * y.k)}</b><span class="cnt">${y.m.id === '@res' && !hand ? `<b>${tm(y.k)}回</b>` : `<button data-del="${y.m.id}" aria-label="${esc(y.m.n)}を1回減らす">−</button><b>${tm(y.k)}回</b><button data-add="${y.m.id}" aria-label="${esc(y.m.n)}を1回増やす">＋</button>`}</span></li>`).join('')}</ul>
      <div class="acts"><button data-sel="${st.sel === '@combo' ? '' : '@combo'}">${st.sel === '@combo' ? '技ごとに戻す' : '結果欄も合計に'}</button><a href="#hero" data-close="1">結果を見る</a><a href="#gear" data-close="1">最適装備を探す</a><button data-clear="1">空にする</button></div></div>
      <button class="cbb" data-sheet="1" aria-expanded="${sheet}" aria-controls="cbs"><span class="tot">コンボ合計（技${cs.reduce((a, y) => a + (y.m.id === '@res' ? 0 : y.k), 0)}回）<b>${fmt(total)}</b></span><span class="tg">${sheet ? '閉じる' : '内訳・増減'}</span><span class="lw"><span class="dg${bump > 0 ? ' up' : ''}"><span>共振 ${tm(rn)}回</span>${hand ? '<small>自分で決めた回数</small>' : `${bar}<small>${bump > 0 ? `共振＋${bump}` : `次まで${100 - pct}%`}</small>`}</span><span class="ls">${cs.filter(y => y.m.id !== '@res').map(y => `<i>${esc(y.m.n)} ×${tm(y.k)}</i>`).join('')}</span></span></button>` :
      `<div><span id="dk">${esc(name)}</span><b id="dv">${fmt(v)}</b></div><a href="#hero">結果を見る</a>`);
    const cnt = (id, n, k) => `<td class="ct"><span class="${k ? 'on' : ''}"><button data-del="${id}" aria-label="${esc(n)}をコンボから1回減らす"${k ? '' : ' disabled'}>−</button><b>${tm(k || 0)}</b><button class="plus" data-add="${id}" aria-label="${esc(n)}をコンボに1回追加">＋</button></span></td>`;
    rotation();
    let gr = ''; const rows = [];
    for (const y of R.moves) {
      if (y.m.t !== gr) { gr = y.m.t; rows.push(`<tr><th class="gr" colspan="3">${E.TG[gr]} Lv.${y.lv}</th><th class="gr num"></th></tr>`); }
      rows.push(`<tr data-m="${y.m.id}" class="${st.sel === y.m.id ? 'sel' : ''}"><td><button class="mb">${esc(y.m.n)}</button><small>${(y.scale * 100).toFixed(2)}%${y.hits > 1 ? `・${y.hits}ヒット` : ''}</small>${y.gain ? `<small class="gz">ゲージ+${gp(y.gain / R.e.gauge)}%</small>` : ''}</td><td class="num">${fmt(y.non)}<br><b>${fmt(y.crit)}</b></td><td class="num"><b>${fmt(y.exp)}</b></td>${cnt(y.m.id, y.m.n, times(R, y.m.id))}</tr>`);
    }
    const box = $('moves').querySelector('.rl details'); if (box) noteOpen = box.open; /* 作り直しても、開閉はいまの画面に合わせる */
    const names = f => cs.filter(y => y.m.id !== '@res' && f(y.m)).map(y => esc(y.m.n)).join('、'), lost = names(m => m.r === undefined), temp = names(m => m.q);
    $('moves').innerHTML = `<div class="rl"><p class="rh"><b>共振ゲージ</b><span>${hand ? '自分で決めた回数' : '自動で加算'}</span></p>
      <p class="rq"><b>共振 ${tm(rn)}回</b><span>${hand ? `自動なら ${tm(au)}回` : `満タン ${fills}回＋次のゲージ ${pct}%`}</span></p>${hand ? '' : bar}
      <p>${hand ? '共振の−と＋で決めた回数を、合計に足しています。' : g ? `満タンになるたびに共振が1回起きます。溢れた分は次のコンボに持ち越すので、平均の${tm(au)}回分のダメージを合計に足しています。` : '下の＋で技を足すと、ここにゲージが溜まります。満タンになるたびに共振が1回増え、ダメージも合計に自動で足されます。'}</p>${lost ? `<p>溜まる量のデータがない技が入っています（0として計算）：${lost}</p>` : ''}${temp ? `<p>溜まる量が暫定値の技が入っています：${temp}</p>` : ''}
      <div class="ra"><details${noteOpen ? ' open' : ''}><summary>計算のしかたと注意</summary><p>溜まる量 ${fmt(g)} ÷ 敵のゲージの大きさ ${fmt(R.e.gauge)} ＝ 約${tm(au)}回</p><ul>${E.RESNOTE.map(t => `<li>${t}</li>`).join('')}</ul></details>${hand ? '<button class="btn" data-auto="1">共振の回数を自動に戻す</button>' : '<button class="btn" data-hand="1">回数を自分で決める</button>'}</div></div><table><thead><tr><th>技と倍率</th><th class="num">非会心<br>会心</th><th class="num">期待値</th><th></th></tr></thead><tbody><tr data-m="@res" class="${st.sel === '@res' ? 'sel' : ''}"><td><button class="mb">共振「${R.res.n}」1回分</button><small>${E.RES[el].t}${R.res.hits > 5 ? `（${R.res.hits}回）` : ''}</small></td><td class="num">${fmt(R.res.non)}<br><b>${fmt(R.res.crit)}</b></td><td class="num"><b>${fmt(R.res.exp)}</b></td>${hand ? cnt('@res', `共振「${R.res.n}」`, rn) : `<td class="ct"><span class="au${rc ? ' on' : ''}"><small>自動</small><b>${tm(rn)}回</b></span></td>`}</tr>${rows.join('')}</tbody></table><p class="note">致命攻撃は常にブレイク中として計算します。</p>`;
    steps(R, x); stats(R); compare();
    save(); bump = 0; dispatchEvent(new Event('sp-draw')); /* find.js が、条件の変化を見て描き直す */
  }
  const pc = v => E.num(v * 100, 2) + '%', mul = v => '×' + E.num(v, 4);
  function steps(R, x) {
    const rows = [];
    if (st.sel === '@res' || st.sel === '@combo' && !x) {
      if (st.sel === '@combo') { $('steps').innerHTML = '<p class="note">計算の内訳は、1つの技のダメージが、攻撃力・倍率・会心などをどう掛け合わせて出たのかを示す欄です。<br>上の「技ごとのダメージ」で技の名前を押すと、その技の計算がここに表示されます。</p>'; return; }
      const S = R.S, el = R.c.el, b2 = (S.allDmg || 0) + (S['el_' + el] || 0) + (S.taken || 0), b3 = (S.deep || 0) + (S['deep_' + el] || 0), out = E.ampOutcomes(S.ampRate, S.ampMult);
      rows.push(['攻撃力', fmt(Math.floor(S.atk)), '共振は敵の防御力を無視します'], ['共振の合計倍率', pc(R.res.scale), E.RES[el].t], ['与ダメージ枠', mul(1 + b2), `与ダメージ・${E.EL[el]}ダメージ・敵の被ダメージの合計 ${pc(b2)}`], ['ダメージブースト', mul(1 + b3), `合計 ${pc(b3)}`],
        ['属性耐性', mul(1 + Math.max((S['pen_' + el] || 0) - R.e.res[el], -1)), '1＋貫通−耐性'], ['共振耐性', mul(R.res.rr), `1＋（共振耐性貫通 ${pc(S.resonancePen || 0)}−共振耐性 ${pc(R.e.abn)}）÷2`],
        ['共振会心の平均', mul(R.res.avg), `発生率 ${pc(Math.min(1, S.ampRate))}。内訳：${out.map(([k, p]) => `${k}倍 ${(p * 100).toFixed(1)}%`).join('、')}`], ...(R.e.stunned ? [['ブレイク中の補正', mul(1 + (R.e.stunTaken || 0)), '被ダメージ増の設定値']] : []), ['最終ダメージ', mul(1 + (S.finalDmgPct || 0)), 'ヒットごとに端数を切り上げ'], ['期待値', fmt(R.res.exp), '上を順に掛けた値']);
    } else {
      /* 順に掛けると期待値になる。技だけに効く効果（s と R.S の差）も含める */
      const d = E.breakdown(x), { p, s } = d, S = R.S, el = x.m.e || R.c.el, tk = { basic: 'basicDmg', charge: 'chargeDmg', skill: 'skillDmg', ult: 'ultDmg', chain: 'chainDmg' }[x.m.t], ex = x.m.t === 'exec', stun = ex || R.e.stunned;
      const own = k => Math.abs((s[k] || 0) - (S[k] || 0)) > 1e-9 ? '（この技だけの効果を含む）' : '', up = d.eff / d.scale - 1;
      if (d.one) rows.push(['1ヒット分の計算', '', `この技はヒットごとに掛かる効果が違うため、いちばん強い1ヒットで示します（全${x.hits}ヒット）`]);
      rows.push(['攻撃力', fmt(Math.floor(S.atk)), '（キャラ＋モーティヴの基礎値）×（1＋攻撃力%）＋実数'], ['防御係数', mul(p.dir), `敵の防御 ${fmt(R.e.def)}、防御力無視 ${pc(s.defIgnore || 0)}${own('defIgnore')}`],
        ['倍率', pc(d.eff), `${E.LN[E.LV[x.m.t]]} Lv.${x.lv}${d.one ? '' : `・${x.hits}ヒットの合計`}${Math.abs(up) > 5e-4 ? `。元の${pc(d.scale)}に、倍率の上昇 ${pc(up)}を掛けた値` : ''}`]);
      if (d.flat) rows.push(['固定値', '+' + E.num(d.flat, 1), (d.big.plain ? 'スキルレベルで伸びる値（この技はキャラのレベルの係数が掛からない）' : 'レベルで伸びる値') + '。攻撃力×防御係数×倍率に足し算']);
      rows.push(['与ダメージ枠', mul(p.m2), `足し算の合計 ${pc(p.bonus)}：与ダメージ ${pc(s.allDmg || 0)}${own('allDmg')}、${E.EL[el]} ${pc(s['el_' + el] || 0)}${own('el_' + el)}${tk ? `、${E.TY[x.m.t]} ${pc(s[tk] || 0)}${own(tk)}` : ''}、敵の被ダメージ ${pc(s.taken || 0)}`], ['ダメージブースト', mul(p.m3), '別枠の掛け算'], ['属性耐性', mul(p.res), `1＋貫通−耐性${own('pen_' + el)}`],
        ['会心の期待値', mul(d.k), `会心率 ${pc(Math.min(1, s.critRate))}、会心ダメージ ${pc(p.cf - 1)}${own('critDmg')}${s.critEl ? `、会心時だけの${E.EL[el]}ダメージ ${pc(s.critEl)}` : ''}`],
        ['制圧ダメージの上乗せ', stun ? 'なし' : '+' + E.num(p.nbRate, 4), stun ? 'ブレイク中は乗りません' : `制圧ダメージ ${pc(s.stunDmgBonus || 0)} × 固有係数 ${R.c.co}。会心の期待値に足し算`]);
      if (stun) rows.push(['ブレイク中の補正', mul(p.st2), ex ? '防御損耗とブレイク中の被ダメージ増' : '被ダメージ増の設定値']);
      rows.push(['最終ダメージ', mul(p.fd), `最後に端数を切り上げ${own('finalDmgPct')}`]);
      if (d.one) rows.push([`この1ヒットの期待値`, fmt(d.exp), '上を順に掛けた値']);
      rows.push(['期待値', fmt(x.exp), d.one ? `全${x.hits}ヒットの合計` : '上を順に掛けた値']);
      rows.push(['溜まる共振ゲージ', x.m.r === undefined ? '不明' : fmt(x.gain), x.m.r === undefined ? 'この技はデータがないため、コンボの共振の回数には0として入ります' : `敵のゲージ ${fmt(R.e.gauge)} の${pc(x.gain / R.e.gauge)}。共振効率 ${pc(S.resonanceEfficiency || 0)} の倍率 ${mul(E.gaugeRate(S.resonanceEfficiency))}${ex && !d.big.plain ? 'と、防御損耗と同じ倍率' : ''}を含む。${x.m.q ? 'この技の値は暫定値です。' : ''}ダメージの計算には関係しません`]);
    }
    $('steps').innerHTML = rows.map(([a, b, c]) => `<div class="step"><span>${a}</span><b>${b}</b><small>${esc(c)}</small></div>`).join('');
  }
  function stats(R) {
    const S = R.S, el = R.c.el, L = [['hp', 'HP'], ['atk', '攻撃力'], ['def', '防御力'], ...['critRate', 'critDmg', 'ampRate', 'ampMult', 'el_' + el, 'allDmg', 'basicDmg', 'chargeDmg', 'skillDmg', 'ultDmg', 'chainDmg', 'taken', 'deep', 'deep_' + el, 'defIgnore', 'pen_' + el, 'resonancePen', 'finalDmgPct', 'stunDmgBonus', 'breakBoost', 'ultChargeEff', 'resonanceEfficiency'].map(k => [k, E.statName(k)])];
    $('stats').innerHTML = L.filter(([k]) => S[k] || /^(crit|amp)/.test(k)).map(([k, n]) => {
      const src = k === 'atk' ? [...(R.src.atkPct || []).map(([f, v]) => [f, '+' + pc(v)]), ...(R.src.flatAtk || []).map(([f, v]) => [f, '+' + E.num(v, 1)])] : (R.src[k] || []).map(([f, v]) => [f, E.FLAT.has(k) ? E.num(v, 1) : pc(v)]);
      const val = /^(hp|atk|def)$/.test(k) ? fmt(Math.floor(S[k])) : E.FLAT.has(k) ? E.num(S[k], 0) : pc(S[k]);
      return `<details class="step" style="display:block"><summary style="display:flex;justify-content:space-between;cursor:pointer;min-height:30px"><span>${n}</span><b>${val}</b></summary><small>${k === 'atk' ? `基礎値 ${E.num(S.baseAtk, 1)}<br>` : ''}${src.map(([f, v]) => `${esc(f)} ${v}`).join('<br>') || '内訳なし'}</small></details>`;
    }).join('');
  }
  const CMP = { ench: '追記', suit: '装備セット', rev: '啓示', mot: 'モーティヴ', ally: '味方1人' };
  /* 比較で替えたもの（idの先頭が pre）の発動条件。属性違いと、満たしていないステータス条件（必要な値と、付けたときの値）も出す */
  function when(R, pre) {
    const ok = new Set(), ng = new Set(), val = (k, v) => E.FLAT.has(k) ? E.num(v, 1) : E.num(v * 100, 1) + '%';
    R.fxs.filter(f => f.id.startsWith(pre)).forEach(f => {
      if (f.mis) ng.add(`${E.EL[f.mis]}属性のキャラが必要`);
      else if (R.met[f.id] === false) { const [k, v, over] = f.need; ng.add(`${E.statName(k)}${val(k, v)}${over ? '超' : '以上'}が必要（装備時${val(k, R.S[k] || 0)}）`); }
      else if (!f.fixed) { const t = [f.m > 1 && `最大${f.m}`, f.d && `${f.d}秒`].filter(Boolean).join('・'); ok.add(f.c + (t ? `（${t}）` : '')); }
    });
    return (ok.size ? `<small>${esc([...ok].join('／'))}</small>` : '') + [...ng].map(t => `<small class="ng">条件未達：${esc(t)}</small>`).join('');
  }
  const ENCHD = ENCH.filter(k => !/^(flatHp|flatDef|hpPct|defPct|ultChargeEff)$/.test(k)); /* ダメージに関わる追記 */
  /* 追記の伸び。付いているものは最大まで上げる（up）、空き枠には最大で付ける（add）、空きがなければ、どちらも最大として最も得な枠と入れ替える（swap）。
     one＝1段階ぶんの伸び、sub＝補足の文、no＝その技に効かない。list.full＝すでに最大の追記、list.none＝啓示がない */
  function enchRanks(b, base, list) {
    const top = k => SP.ench[k].length - 1, seen = new Set(), add = b.rev.add.map(([k, n]) => !k || seen.has(k) ? ['', 0] : (seen.add(k), [k, n])), pc2 = v => (v < 0 ? '−' : '+') + Math.abs(v * 100).toFixed(2) + '%';
    list.full = []; list.none = !b.rev.id; if (list.none) return;
    const run = (i, k, n) => { const R = E.calc(full({ rev: { ...b.rev, add: add.map((x, j) => j === i ? [k, n] : x) } })); return { R, v: metric(R) }; };
    add.forEach(([k, n], i) => {
      if (!k) return; if (n >= top(k)) { list.full.push(enchLabel(k, n)); return; } if (!ENCHD.includes(k)) return;
      const m = run(i, k, top(k)), one = run(i, k, n + 1).v / base - 1;
      list.push({ n: `${enchLabel(k, n)} → ${enchLabel(k, top(k)).replace(/^.* /, '')}`, d: m.v / base - 1, cur: false, id: k, R: m.R, how: 'up', one, sub: `装備中の${n + 1}段階から最大（${top(k) + 1}段階）へ${n + 1 < top(k) ? `。次の1段階だけなら ${pc2(one)}` : ''}` });
    });
    const free = add.findIndex(x => !x[0]), rest = ENCHD.filter(k => !seen.has(k));
    if (free >= 0) return rest.forEach(k => { const m = run(free, k, top(k)), one = run(free, k, 0).v / base - 1; list.push({ n: enchLabel(k, top(k)), d: m.v / base - 1, cur: false, id: k, R: m.R, how: 'add', one, sub: `空き枠に最大（${top(k) + 1}段階）で付けた場合。1段階なら ${pc2(one)}` }); });
    const was = add.map(([k], i) => run(i, k, top(k)).v), empty = Math.max(...add.map((_, i) => run(i, '', 0).v / was[i] - 1));
    rest.forEach(k => {
      const o = add.map((_, i) => { const m = run(i, k, top(k)); return { i, R: m.R, d: m.v / was[i] - 1 }; }).sort((x, y) => y.d - x.d)[0], out = add[o.i][0];
      list.push({ n: enchLabel(k, top(k)), d: o.d, cur: false, id: k, R: o.R, how: 'swap', one: o.d, out: enchLabel(out, top(out)), no: o.d <= empty + 5e-5, sub: `「${enchLabel(out, top(out))}」と入れ替え${add[o.i][1] < top(out) ? '（どちらも最大の場合）' : ''}` });
    });
  }
  /* 替える枠（idの先頭が pre）のオン・オフを外した写し。その枠の効果は、いまのものも候補も発動中として比べる。ほかの効果は設定のまま */
  const eased = pre => Object.fromEntries(Object.entries(me().fx).filter(([k]) => !pre.some(p => k.startsWith(p))));
  const PRE = { suit: 'my_s', rev: 'my_r', mot: 'my_m' }; /* 効果のidの先頭（engine.js の gearFx） */
  /* 1つだけ替えたときの伸び（d）を大きい順に並べる。比較欄と「質問」（chat.js）が同じ値を使う。
     list.shown＝いまの値、list.base＝替える枠の効果を発動させた、いまの構成の値。効果を外していなければ同じ */
  function ranks(kind) {
    const b = me(), list = [], cats = [0, 1, 2].map(i => b.cats[i] || ''), ci = Math.max(0, cats.indexOf('')), ai = Math.max(0, st.allies.findIndex(a => !a.char));
    const pre = PRE[kind] ? [PRE[kind]] : kind === 'cat' && cats[ci] ? [`cat_${cats[ci]}_`] : kind === 'ally' && st.allies[ai].char ? [`al${ai}_`] : [];
    const shown = metric(E.calc(full())), base = pre.length ? metric(E.calc(full({ fx: eased(pre) }))) : shown;
    const test = (n, o, cur, id) => { const R = E.calc(full({ fx: eased([...pre, ...kind === 'cat' ? [`cat_${id}_`] : kind === 'ally' ? [`al${ai}_`] : []]), ...o })); list.push({ n, d: metric(R) / base - 1, cur, id, R }); };
    list.shown = shown; list.base = base;
    if (kind === 'ench') enchRanks(b, base, list);
    else if (kind === 'suit') SP.suits.forEach(s => test(s.n, { gear: b.gear.map(g => ({ ...g, suit: s.id })) }, E.suitOf(b) === s.id, s.id));
    else if (kind === 'rev') SP.rev.forEach(r => test(r.n, { rev: { ...b.rev, id: r.a } }, String(b.rev.id) === String(r.a), r.a));
    else if (kind === 'mot') SP.mot.filter(m => m.cl === E.CM.get(st.cur).cl).forEach(m => test(`★${m.r} ${m.n}`, { mot: { ...b.mot, id: m.id } }, b.mot.id === m.id, m.id));
    else if (kind === 'cat') E.CAT.filter(x => !cats.includes(x[0]) && !catHolder(x[0], 'me')).forEach(x => test(x[1], { cats: cats.map((y, j) => j === ci ? x[0] : y) }, false, x[0]));
    else SP.chars.filter(c => c.id !== st.cur && !locked(c.id) && !st.allies.some(a => a.char === c.id)).forEach(c => test(E.shortName(c), { allies: st.allies.map((a, j) => j === ai ? join(c.id) : a) }, false, c.id));
    return list.sort((a, z) => z.d - a.d);
  }
  function compare() {
    const pre = PRE[st.cmp], all = ranks(st.cmp), list = all.map(x => [x.n, x.d, x.cur, pre ? when(x.R, pre) : x.sub ? `<small class="lv">${esc(x.sub)}</small>` : '', x.no, st.cmp !== 'ally' && `${st.cmp}:${x.id}${st.cmp === 'mot' ? `:${me().mot.ref}` : ''}`]);
    const mx = Math.max(.0001, ...list.map(x => Math.abs(x[1])));
    $('cmpt').innerHTML = Object.entries(CMP).map(([k, t]) => `<button class="btn${st.cmp === k ? ' on' : ''}" data-cmp="${k}">${t}</button>`).join('');
    const T = CMP[st.cmp], W = `${T}の効果は、いまのものも含めて発動中として比べます。名前の下は発動条件と続く時間です。条件未達の効果は含みません。`;
    const gap = Math.abs(all.base / all.shown - 1) > 5e-5 ? `いまの${st.cmp === 'ally' ? '味方' : T}の効果を外しているため、発動させた ${fmt(all.base)} が基準です（いまの表示は ${fmt(all.shown)}）。` : '';
    $('cmpn').textContent = `いま表示中のダメージ（期待値）が何%変わるか。${{ ench: '付いている追記は最大まで上げた場合、空き枠には最大の段階で付けた場合。空き枠がなければ、最も得な1つと入れ替えた場合（どちらも最大）。必殺技の溜まりやすさなど、ダメージに出ない効果は比べません。', suit: `レベルと研究段階はそのまま、セットだけ替えた場合。${W}`, rev: `追記と研究段階はそのまま、啓示だけ替えた場合。${W}`, mot: `レベルと共感はそのまま、モーティヴだけ替えた場合。${W}`, ally: '心象深度なし・おすすめ装備の味方を加えた場合（空き枠がなければ1人目と交代）。' }[st.cmp]}${gap}${st.cmp === 'ally' ? '' : '名前を押すと、性能が出ます。'}`;
    const no = x => x[4] || Math.abs(x[1]) < 5e-5 && !x[2], nil = list.filter(no).map(x => x[0]), shown = list.filter(x => !no(x));
    $('cmp').innerHTML = shown.map(([n, d, c, w, , at]) => `<div class="bar${d < 0 ? ' neg' : ''}${c ? ' cur' : ''}"><span>${at ? it(at, n) : esc(n)}${c ? '（装備中）' : ''}</span><span class="num">${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(2)}%</span>${w}<i style="--w:${Math.abs(d) / mx * 100}%"></i></div>`).join('') + (nil.length ? `<p class="note">${st.cmp === 'ench' ? 'いまのダメージには効かない' : '変化なし'}：${nil.map(esc).join('、')}</p>` : '') + (all.full && all.full.length ? `<p class="note">すでに最大：${all.full.map(esc).join('、')}</p>` : '') + (all.none ? '<p class="note">啓示が「なし」のため、追記は付けられません。啓示を選ぶと比べられます。</p>' : '');
  }

  /* ---- 操作 ---- */
  function set(p, raw, el) {
    const b = me(), k = p.split('.'), v = el.type === 'checkbox' ? el.checked : el.dataset.n ? (raw === '' ? '' : Number(raw)) : raw !== '' && /^-?\d+$/.test(raw) && !/(suit|id|char|mot)$/.test(p) ? +raw : raw;
    if (k[0] === 'all') { if (v !== '*') b.gear.forEach(g => { g[k[1]] = v; }); return; }
    if (k[0] === 'en') {
      if (k[1] === 'key') { const e = ENEMY.find(x => x[0] === v); st.enemy = { ...st.enemy, key: v, ...(e[2] ? { ...e[2], res: { ...e[2].res } } : {}) }; } else { if (k[1] === 'res') st.enemy.res[k[2]] = +v || 0; else st.enemy[k[1]] = el.dataset.n ? +v || 0 : v; if (el.dataset.n && k[1] !== 'gv') st.enemy.key = 'cus'; }
      return;
    }
    if (v && k[k.length - 2] === 'cats') for (const l of [b.cats, ...st.allies.map(a => a.cats || [])]) l.forEach((c, i) => { if (c === v) l[i] = ''; }); /* 同じ触媒は編成に1つ。先に付けていた枠から外す */
    if (k[0] === 'al') {
      const a = st.allies[k[1]];
      if (k[2] === 'cats') a.cats[k[3]] = v; else a[k[2]] = v;
      if (k[2] === 'con' && a.char) (st.b[a.char] ||= fresh(a.char)).con = v; /* そのキャラを計算するときも、同じ深度にする */
      return;
    }
    let o = b; for (let i = 0; i < k.length - 1; i++) o = o[k[i]];
    o[k[k.length - 1]] = v;
    if (/^rev\.add\.\d\.0$/.test(p) && v) o[1] = Math.min(o[1] || 0, SP.ench[v].length - 1);
    if (p === 'mot.id') b.mot.ref = 1;
  }
  /* 「質問」（chat.js）用の試算。list＝[項目名, 値, 入力欄の種類] の並び。写しに当てて計算するので、画面と保存データは変わらない */
  function sandbox(list, f) {
    const keep = st; st = JSON.parse(JSON.stringify(keep)); me();
    try {
      for (const [p, v, el] of list) if (p.startsWith('fx.')) me().fx[p.slice(3)] = +v; else set(p, v, el);
      return f();
    } finally { st = keep; }
  }
  const trial = list => sandbox(list, () => E.calc(full()));
  /* 技 sel で見た伸びの順位。list の条件（敵の防御など）を当ててから比べる */
  const rank = (kind, sel, list = []) => sandbox(list, () => { st.sel = sel; return ranks(kind); });
  /* 装備・啓示・モーティヴをまとめて替えたときの伸び（どれも省略できる） */
  const mix = ({ suit, rev, mot }, sel, list = []) => sandbox(list, () => { st.sel = sel; const b = me(), fx = eased([suit && PRE.suit, rev && PRE.rev, mot && PRE.mot].filter(Boolean)), base = metric(E.calc(full({ fx }))); return metric(E.calc(full({ gear: suit ? b.gear.map(g => ({ ...g, suit })) : b.gear, rev: rev ? { ...b.rev, id: rev } : b.rev, mot: mot ? { ...b.mot, id: mot } : b.mot, fx }))) / base - 1; });
  $('calc').addEventListener('change', e => {
    const t = e.target; 
    if (t.dataset.fx) { me().fx[t.dataset.fx] = t.type === 'checkbox' ? +t.checked : +t.value; render(1); } else if (t.dataset.n) setTimeout(() => { if (!document.activeElement || !document.activeElement.dataset.n) render(1); }, 250); else if (t.dataset.p) { set(t.dataset.p, t.value, t); render(1); }
  });
  $('calc').addEventListener('input', e => { const t = e.target; if (t.dataset.n) { set(t.dataset.p, t.value, t); render(0); } });
  $('calc').addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.k) opened[d.open ? 'add' : 'delete'](d.dataset.k); }, true);
  /* 結果欄に出すものを替える。空文字なら、コンボの前に見ていた技（なければ既定の技） */
  let was = {};
  function show(sel) { if (st.sel !== '@combo') was = { cur: st.cur, sel: st.sel }; st.sel = sel || (was.cur === st.cur ? was.sel : ''); }
  /* 結果欄の高さが変わっても、押したボタン（画面下の帯なら技の一覧）を画面の同じ位置に保つ。続けて押したときの押し間違いを防ぐ（iPhoneはブラウザの自動補正がない） */
  function steady(t, f) {
    const r = t.closest('tr[data-m]'), el = () => r ? $('moves').querySelector(`tr[data-m="${CSS.escape(r.dataset.m)}"]`) : t.closest('#rot') || $('moves'); /* 一覧は毎回作り直されるので、同じ技の行を探し直す */
    if (!r && $('hero').getBoundingClientRect().bottom > 0) return f();
    const root = document.documentElement, y = el().getBoundingClientRect().top; root.style.overflowAnchor = 'none'; f();
    if (el()) scrollBy({ top: el().getBoundingClientRect().top - y, behavior: 'instant' });
    requestAnimationFrame(() => requestAnimationFrame(() => { root.style.overflowAnchor = ''; }));
  }
  const click = e => {
    const t = e.target.closest('button,tr[data-m],.ct'); if (!t || t.disabled || t.classList.contains('ct')) return; const d = t.dataset;
    if (d.pk) openPick(d.pk === 'main' ? 'main' : +d.pk);
    else if (d.pkx) shut();
    else if (d.char && pk === 'main') { choose(d.char); shut(); render(1); }
    else if (d.char || d.seat || d.none) { if (d.none) { trio = ['', '', '']; aim = -1; over = false; } else if (d.seat && !trio[d.seat]) { aim = +d.seat; over = false; } else toggle(d.char || trio[d.seat]); renderPick(); }
    else if (d.ok) settle();
    else if (d.mall) mall(d.mall);
    else if (d.fel !== undefined || d.frl !== undefined) { if (d.fel !== undefined) fEl = d.fel; if (d.frl !== undefined) fRole = d.frl; renderPick(); }
    else if (d.allfx) { const b = me(); last.fxs.forEach(f => { if (!f.fixed) { if (+d.allfx) delete b.fx[f.id]; else b.fx[f.id] = 0; } }); render(1); }
    else if (d.tool) tool(d.tool);
    else if (d.card) window.SPCARD.open('calc'); /* card.js */
    else if (d.pin) { st.pin = +d.pin ? { char: st.cur, sel: st.sel, v: metric(last) } : null; render(0); }
    else if (d.add || d.del || d.hand) { /* コンボを増減したら、結果欄もコンボの合計にする。空になったら、前に見ていた技へ戻す */
      const id = d.hand ? '@res' : d.add || d.del, was = Math.floor(charge(last) / last.e.gauge + 1e-9);
      if (d.hand) st.combo[id] = Math.max(1, Math.round(times(last, id))); /* 「回数を自分で決める」：自動の回数に近い整数から始める */
      else if (id === '@res') { const n = times(last, id); st.combo[id] = d.add ? Math.floor(n + 1e-9) + 1 : Math.max(0, Math.ceil(n - 1e-9) - 1); }
      else if (d.add) st.combo[id] = (st.combo[id] || 0) + 1; else if (!(--st.combo[id] >= 1)) delete st.combo[id];
      if (!Object.values(st.combo).some(Boolean)) st.combo = {}; /* 技がなくなったら、共振の0回（手入力）も消して自動に戻す */
      bump = byHand() ? 0 : Math.floor(charge(last) / last.e.gauge + 1e-9) - was;
      if (Object.values(st.combo).some(Boolean)) show('@combo'); else if (st.sel === '@combo') show('');
      steady(t, () => render(0));
    }
    else if (d.rot) { /* ローテーション例を入れる。いまのコンボは置き換える（例から例へ替えたときは、最初のコンボを覚えたままにする） */
      const l = SPX.rot[st.cur].l; if (inUse(l[d.rot])) return;
      if (!l.some(inUse)) prev = Object.values(st.combo).some(Boolean) ? { cur: st.cur, combo: st.combo } : null;
      st.combo = { ...l[d.rot].k }; show('@combo'); steady(t, () => render(0));
    }
    else if (d.back) { st.combo = prev.combo; prev = null; steady(t, () => render(0)); }
    else if (d.auto) { delete st.combo['@res']; if (!Object.values(st.combo).some(Boolean) && st.sel === '@combo') show(''); steady(t, () => render(0)); }
    else if (d.sheet) { sheet = !sheet; render(0); }
    else if (d.clear) { st.combo = {}; if (st.sel === '@combo') show(''); steady(t, () => render(0)); }
    else if (d.sel !== undefined) { show(d.sel); steady(t, () => render(0)); }
    else if (d.cmp) { st.cmp = d.cmp; compare(); save(); }
    else { const r = t.closest('tr[data-m]'); if (r) { st.sel = r.dataset.m; steady(r, () => render(0)); } }
  };
  $('calc').addEventListener('click', click); dlg.addEventListener('click', click);
  dlg.addEventListener('click', e => { if (e.target === dlg) shut(); }); /* 枠の外を押したら閉じる */
  $('dock').addEventListener('click', e => { if (e.target.closest('[data-close]')) { sheet = false; render(0); } else click(e); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { sheet = false; render(0); } });
  /* 最適装備の探索（find.js）の口。setup＝いまの設定とコンボの写し、equip＝計算するキャラの装備一式（gear・rev・mot・cats・fx）を替える。どちらも写しを渡すので、互いに書き換わらない */
  const copy = x => JSON.parse(JSON.stringify(x));
  const setup = () => copy({ b: full(), combo: st.combo });
  /* 味方の枠の3人（l。なければいまの3人）を、計算機の設定の形（full() と同じ）にする。装備と心象深度は味方の枠の物、レベル・スキル・追記などは、そのキャラを計算機で開いたときの物。空の枠は null */
  const squad = (l = st.allies) => copy(l.map(a => {
    if (!a.char) return null; const b = st.b[a.char] || fresh(a.char), keep = (E.suitOf(b) || '') === (a.suit || '');
    return { ...b, con: a.con, mot: { ...b.mot, id: a.mot || '', ref: a.ref || 1 }, gear: keep ? b.gear : b.gear.map(g => ({ ...g, suit: a.suit || '' })), rev: { ...b.rev, id: a.rev || '', add: a.rev ? b.rev.add : [] }, cats: (a.cats || []).filter(Boolean) };
  }));
  function equip(o) { Object.assign(me(), copy(o)); render(1); }
  /* 編成の全員の装備一式を替える。l は { キャラ: { gear rev mot cats fx } か null（まだ開いていないキャラに戻す）}、allies は味方の枠（なければ l から作る）。元に戻すための、替える前の l と allies を返す */
  function outfit(l, allies) {
    const was = { l: Object.fromEntries(Object.keys(l).map(id => [id, st.b[id] ? (({ gear, rev, mot, cats, fx }) => copy({ gear, rev, mot, cats, fx }))(st.b[id]) : null])), allies: copy(st.allies) };
    for (const id in l) if (l[id]) st.b[id] = { ...st.b[id] || fresh(id), ...copy(l[id]) }; else if (id !== st.cur) delete st.b[id];
    st.allies = copy(allies || st.allies.map(a => { const g = l[a.char]; return g ? { ...a, suit: E.suitOf(g) || '', mot: g.mot.id, ref: g.mot.ref, rev: g.rev.id, cats: g.cats } : a; })); render(1); return was;
  }
  /* 「最適装備」のページからの操作。take＝キャラを替える、combine＝コンボを入れ替える、rearm＝味方3人の設定を入れ替える、edit＝計算機の入力欄1つ（data-p の名前）を書き換える。el＝押した欄（数字の欄とオン・オフのときに要る） */
  function take(id) { pk = 'main'; choose(id); render(1); }
  function combine(k) { st.combo = copy(k); show(Object.values(st.combo).some(Boolean) ? '@combo' : ''); render(0); }
  /* 味方3人の設定を入れ替える。計算するキャラが付けている触媒は、同じ物を2人に付けられないので外す */
  function rearm(l) { st.allies = copy(l).map(a => a.char ? { ...a, cats: a.cats.map(k => me().cats.includes(k) ? '' : k) } : a); render(1); }
  /* 心象深度をまとめて替える。l は { キャラ: 深度 } */
  function deepen(l) { for (const id in l) (st.b[id] ||= fresh(id)).con = l[id]; st.allies.forEach(a => { if (a.char in l) a.con = l[a.char]; }); render(1); }
  function edit(p, v, el) { set(p, String(v), el || { dataset: {} }); render(1); }
  const PAGES = ['gear', 'calc', 'data', 'help', 'rules', 'sources']; /* 先頭が、最初に開くページ */
  function route() {
    if (SPP.page !== 'gear') return; /* 公開版で切り替えるのは、先頭のページの最適装備と計算機だけ */
    const h = location.hash.slice(1), v = PAGES.find(x => h === x || h.startsWith(x + '-')) || (h === 'hero' ? 'calc' : PAGES[0]);
    PAGES.forEach(x => $(x) && $(x).classList.toggle('on', x === v));
    document.querySelectorAll('nav.top a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (h.includes('-') || h === 'hero') { const n = $(h); if (n) n.scrollIntoView(); } else if (h) scrollTo(0, 0);
  }
  addEventListener('hashchange', route);
  const day = d => d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日');
  $('upd').firstElementChild.textContent = `最終更新 ${day(SPX.log[0][0])}`;
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => st);
  const start = d => { load(d && d.b ? d : null); render(1); dispatchEvent(new Event('sp-start')); };
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
  /* 装備の研究段階の短い表示。4部位でそろっていなければ出さない */
  const study = b => { const l = new Set(b.gear.map(g => +g.ref || 0)); return l.size === 1 ? `研究${[...l][0]}` : ''; };
  window.SPA = { route, day, rec, locked, study, fmt, COL, put, face, art, medal, setup, squad, outfit, equip, take, combine, edit, ally, rearm, crew, deepen, openPick, mateAll, mall, tool, undone, settled: () => { if (undo && undo.to !== mark()) render(1); }, mateForm, enemyForm, enemyText, catWarn, slots: SLOT, catHolder, vText, target, trial, rank, mix, enchLabel, enchIds: ENCHD, it, get last() { return last; }, get sel() { return st.sel; }, inCombo, comboSum, comboSize, byHand, tm };
  route();
})();
