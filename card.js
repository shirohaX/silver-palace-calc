/* 結果を1枚の画像（PNG）にして、保存・共有する。「最適装備」と「計算機」の「画像で保存・共有」から開く。
   画像はこの端末の中（canvas）で描く。通信はしない。値は、画面に出ているもの（SPFIND.shown と SPA.last）をそのまま使い、計算し直さない。
   画像だけが広まっても条件が分かるように、育成・味方・技・敵と、非公式ファン作品の表記・権利の帰属を必ず入れる */
(function () {
  'use strict';
  const E = SPE, A = SPA, F = SPFIND, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), { fmt, tm } = A;
  const SITE = 'https://shirohax.github.io/silver-palace-calc/'; /* 公開先。tools/publish.json の url と同じ（tests/card.py が確かめる） */
  let art = false; /* true＝見出しにキャラの絵を使う。画像は見る人の手でSNSに広まるので、利用者が決めるまでは自作の街の絵にする */
  const boxed = !!window.claude; /* アーティファクトの中。保存（download）も共有（navigator.share）も止められるので、長押しを案内する */
  const ROM = ['なし', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'], SLOT = { mot: 'モーティヴ', suit: '装備セット', rev: '啓示' };

  /* ---- 画像に入れる内容 ---- */
  const levels = b => [`Lv.${parseInt(b.lv, 10)}`, `心象深度${ROM[b.con]}`, `スキルレベル ${['basic', 'skill', 'ult', 'chain'].map(k => b.sk[k]).join('/')}`, `装備★${b.gear[0].ra}・Lv.${b.gear[0].lv}`];
  const mates = b => { const l = b.allies.filter(a => a.char); return l.length ? l.map(a => E.shortName(E.CM.get(a.char)) + (a.con ? `（心象深度${ROM[a.con]}）` : '')) : ['なし']; };
  const enemy = (b, ...el) => { const e = b.enemy; return [`Lv.${e.lv}`, `防御${fmt(e.def)}`, ...new Set(el.map(x => `${E.EL[x]}耐性${e.res[x] ?? 10}%`)), `共振耐性${e.abn}%`, (e.gauge ?? 2000) !== 2000 && `共振ゲージ${fmt(e.gauge || e.gv || 2000)}`, e.env && '攻撃力+30%（長期課題）', e.stun && 'ブレイク中', e.loss > 100 && `防御損耗${e.loss}%`, e.st > 0 && `ブレイク中の被ダメージ+${e.st}%`].filter(Boolean); };
  const gearOf = b => {
    const m = E.MM.get(b.mot.id), s = E.suitOf(b), r = E.RM.get(String(b.rev.id));
    return [['モーティヴ', m ? `★${m.r} ${m.n}` : 'なし', m ? `Lv.${parseInt(b.mot.lv, 10)}・共感${b.mot.ref}` : ''], s ? ['装備セット', E.SM.get(s).n, ['4部位', A.study(b)].filter(Boolean).join('・')] : ['装備', b.gear.some(g => g.suit) ? '部位ごとに別のセット' : 'なし', b.gear.some(g => g.suit) ? A.study(b) : '', b.gear.map((g, i) => `${A.slots[i]}：${g.suit ? E.SM.get(g.suit).n : 'なし'}`)],
      ['啓示', r ? r.n : 'なし', r ? `★${b.rev.ra}・研究${b.rev.st}` : ''], ['触媒', b.cats.filter(Boolean).map(k => E.KM.get(k)[1]).join('・') || 'なし', '']];
  };
  const adds = b => b.rev.id ? b.rev.add.filter(a => a[0]).map(([k, n]) => A.enchLabel(k, n)) : [];
  const swap = b => b.allies.some(a => { if (!a.char) return false; const o = A.ally(a.char), k = z => JSON.stringify([z.suit, z.rev, z.mot, z.ref, z.cats.filter(Boolean)].map(String)); return k(a) !== k(o); }) && '味方の装備は変更あり';
  const man = b => Object.values(b.man).some(Boolean) && '手動補正あり';
  const base = (b, c) => ({ id: c.id, el: c.el, name: E.shortName(c), tag: `${E.EL[c.el]}・★${c.r}・${c.role}`, gear: gearOf(b), add: adds(b) });
  /* 編成の全員の装備をまとめて選んだとき。4人分の装備を並べる */
  function four(s, y) {
    const o = F.opt, { gear, none } = F.shown.plan, nm = i => E.shortName(E.CM.get(i)), hit = i => (y.hits.find(h => h.id === i) || { v: 0 }).v, l = Object.keys(gear).sort((a, b) => hit(b) - hit(a) || a - b), at = l.filter(i => s.dealer.includes(i)), own = at.some(i => !SPBEST.isAtk(i)) || l.some(i => SPBEST.isAtk(i) && !at.includes(i)), of = i => i === s.id ? y.b : { ...s.team.find(p => p && p.b.char === i).b, ...gear[i] };
    return { id: 'team', name: nm(s.id), tag: l.map(nm).join('・'), kind: 'gear', title: `${l.length}人の最適装備`, big: fmt(y.v), sub: `${at.map(nm).join('と')}の${at.length > 1 ? '合計' : ''}ダメージ（期待値）`, mark: s.held.length ? `1位の${(y.v / F.shown.top * 100).toFixed(1)}%（${[...new Set(s.held.map(x => nm(x[0])))].map(n => `${n}の${s.held.filter(x => nm(x[0]) === n).map(x => SLOT[x[1]]).join('・')}`).join('、')}を固定）` : '調べた組み合わせの中で1位', add: [],
      gear: l.map(i => { const b = of(i), g = gearOf(b); return [nm(i), g[1][1], '', [...g[1][3] || [], `モーティヴ：${g[0][1]}${b.mot.id ? `（共感${b.mot.ref}）` : ''}`, `啓示：${g[2][1]}`, ...b.cats.filter(Boolean).length ? [`触媒：${g[3][1]}`] : [], `追記：${adds(b).join('・')}`]]; }),
      cond: [['技', ['それぞれの「ローテーション例」の1周分', s.odd.length && `${s.odd.map(nm).join('と')}は別の回数`, s.told.length && `${s.told.length === l.length ? '' : `${s.told.map(nm).join('と')}は`}例の順番で計算`, Object.keys(s.seq).length > s.told.length && `${Object.keys(s.seq).filter(i => !s.told.includes(i)).map(nm).join('と')}は順番も指定`].filter(Boolean)], ['育成', l.map(i => `${nm(i)} Lv.${parseInt(of(i).lv, 10)}${of(i).con ? `・心象深度${ROM[of(i).con]}` : ''}`)], ['敵', enemy(y.b, ...at.map(i => E.CM.get(i).el))],
        ['設定', [own && `ダメージを出すキャラは${at.map(nm).join('と')}`, o.mot === 'keep' && 'モーティヴは指定', o.cat === 'keep' && '触媒は指定', +o.ult && `必殺チャージ効率${Math.round(o.ult * 100)}%以上${none.length ? `（${none.map(nm).join('と')}は届かず）` : ''}`, o.foe === '1' && 'パリィと回避は必ず成功', Object.keys(o.fx).length && '効果の数え方を変更', l.some(i => man(of(i))) && '手動補正あり'].filter(Boolean)]],
      note: `${own ? `${at.map(nm).join('と')}` : '火力役と制圧役'}のダメージ${own && at.length < 2 ? '' : 'の合計'}が、いちばん大きくなる装備です。追記は最大の段階です。${Object.keys(s.seq).length ? '' : '技の順番と'}効果の続く時間は見ていない、計算上の値です。`, url: SITE };
  }
  function gear() {
    const s = F.now(), y = !F.busy && F.shown && F.shown.id === s.id && F.shown.cur.best; if (!y) return null; if (s.full) return four(s, y);
    const c = E.CM.get(s.id), o = F.opt, n = y.steps ? y.rn : SPBEST.reso(y.R, s.combo), by = !!s.line, mn = i => c.mv.find(m => m.id === i).n, k = Object.entries(s.combo).filter(x => x[0] !== '@res' && x[1] > 0), size = k.reduce((a, x) => a + x[1], 0), pin = Object.keys(F.shown.p), best = y.v / F.shown.top;
    return { ...base(y.b, c), kind: 'gear', title: `${E.shortName(c)}の最適装備`, big: fmt(y.v), sub: y.hits ? `${y.hits.map(h => E.shortName(E.CM.get(h.id))).join('と')}の合計ダメージ（期待値）` : `技${size}回${n > 0 ? `と共振${tm(n)}回` : ''}の合計ダメージ（期待値）`, mark: pin.length ? `1位の${(best * 100).toFixed(1)}%（${pin.map(x => SLOT[x]).join('・')}を固定）` : '調べた組み合わせの中で1位', addNote: '最大の段階',
      cond: [by ? ['技の順番', s.line.map(([i, x], j) => `${j + 1}. ${mn(i)}${x > 1 ? ` ×${x}` : ''}`)] : ['技', k.map(([i, x]) => `${mn(i)} ×${x}`)], ['味方', mates(s.b)], ['育成', levels(s.b)], ['敵', enemy(y.b, c.el)],
        ['設定', [o.mot === 'keep' && 'モーティヴは指定', o.cat === 'keep' && '触媒は指定', +o.ult && `必殺チャージ効率${Math.round(o.ult * 100)}%以上`, o.foe === '1' && 'パリィと回避は必ず成功', Object.keys(o.fx).length && '効果の数え方を変更', swap(s.b), man(s.b)].filter(Boolean)]],
      note: `${y.hits ? '味方の火力役と制圧役のダメージが、いちばん大きくなる装備です。味方の技は「ローテーション例」の1周分です。' : /支援|回復/.test(c.role) ? '本人のダメージだけを最大にした結果です。' : ''}${by ? '技を上の順に1回だけ出したときの値です。' : '技の順番と'}効果の続く時間は見ていない、計算上の値です。`, url: SITE };
  }
  function calc() {
    const R = A.last, b = A.setup().b, c = R.c, sel = A.sel, all = sel === '@combo', x = sel === '@res' ? R.res : R.moves.find(y => y.m.id === sel), v = k => all ? A.comboSum(R, k) : x[k], cs = A.inCombo(R).map(y => [`${y.m.n} ×${tm(y.k)}`, y.exp * y.k]).sort((p, q) => q[1] - p[1]);
    const name = all ? 'コンボ合計' : sel === '@res' ? `共振「${R.res.n}」` : x.m.n, fx = R.fxs.filter(f => !f.fixed && !f.mis), on = fx.filter(f => E.stackOf(b, f) > 0 && R.met[f.id] !== false).length, pc = k => `${E.num((R.S[k] || 0) * 100, 1)}%`;
    return { ...base(b, c), kind: 'calc', title: `${E.shortName(c)}｜${name}`, big: fmt(v('exp')), sub: all ? `${A.comboSize(R)}の合計ダメージ（期待値）` : '期待値（会心の出方をならした平均）', mark: '',
      trio: [['非会心', fmt(v('non'))], [`会心${sel === '@res' || all && cs.some(y => y[0].startsWith('共振「')) ? '（共振は最大）' : ''}`, fmt(v('crit'))]],
      rows: all ? cs.length > 6 ? [...cs.slice(0, 5), [`ほか${cs.length - 5}種`, cs.slice(5).reduce((a, y) => a + y[1], 0)]] : cs : [],
      cond: [['ステータス', [`攻撃力 ${fmt(Math.floor(R.S.atk))}`, `会心率 ${pc('critRate')}`, `会心ダメージ ${pc('critDmg')}`]], ['味方', mates(b)], ['育成', levels(b)], ['敵', enemy(b, c.el)], ['設定', [fx.length && `条件付きの効果 ${on}/${fx.length}件が発動中`, all && A.byHand() && '共振の回数は手入力', swap(b), man(b)].filter(Boolean)]],
      note: '効果の続く時間は見ていない、計算上の値です。', url: `${SITE}#calc` };
  }

  /* ---- 描く ---- 同じ paint を、文字と高さを測るとき（draw＝false）と、本番の2回使う */
  const W = 1080, P = 60, C = { bg: '#0c0f1d', box: '#151a2f', line: '#3a4370', ink: '#f4f5fa', sub: '#b3bbd6', gold: '#ecd9a0' };
  const SER = '"Shippori Mincho B1","Hiragino Mincho ProN","Noto Serif JP",serif', NUM = `"Bodoni Moda",${SER}`, SAN = '"Zen Kaku Gothic New","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';
  function paint(x, m, pic, draw, used) {
    const face = (w, s, f) => { x.font = `${w} ${s}px ${f}`; }, wide = t => x.measureText(t).width;
    const put = (t, a, y, col, max) => { used.set(x.font, (used.get(x.font) || '') + t); if (draw) { x.fillStyle = col; x.fillText(t, a, y); } };
    /* 1行に収める。入らなければ、下限まで字を小さくする */
    const fit = (t, w, s, f, max, min) => { for (face(w, s, f); wide(t) > max && s > min; face(w, s, f)) s -= 1; return s; };
    /* 折り返す。並びは項目の間で切り、1項目が1行より長いときだけ途中で切る。行頭に句読点や閉じかっこを置かない */
    const lines = (l, max, sep = '、') => {
      const out = []; let cur = '';
      l.forEach((t, i) => {
        const one = t + (i < l.length - 1 ? sep : ''); if (cur && wide(cur + one.trimEnd()) > max) { out.push(cur); cur = ''; }
        for (const ch of one) { if (wide(cur + ch) > max && !/[、。）」・％%\s]/.test(ch)) { out.push(cur); cur = ''; } cur += ch; }
      });
      return cur ? [...out, cur] : out;
    };
    const rule = (y, col = C.line) => { if (draw) { x.fillStyle = col; x.fillRect(P, y, W - P * 2, 2); } };
    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    /* 見出し */
    const top = 486; let y = 0;
    if (draw) {
      x.fillStyle = C.bg; x.fillRect(0, 0, W, x.canvas.height);
      if (pic.art) {
        const [px, py, pw, ph] = pic.face ? [W - 540, 0, 540, top] : [0, 0, W, top], i = pic.art, k = Math.max(pw / i.naturalWidth, ph / i.naturalHeight), sw = pw / k, sh = ph / k;
        x.drawImage(i, (i.naturalWidth - sw) * (pic.face ? .5 : .82), (i.naturalHeight - sh) * (pic.face ? .16 : .3), sw, sh, px, py, pw, ph);
        const g = x.createLinearGradient(pic.face ? W - 540 : 0, 0, W, 0); g.addColorStop(0, pic.face ? C.bg : '#0c0f1df2'); g.addColorStop(pic.face ? .5 : .55, pic.face ? '#0c0f1d00' : '#0c0f1dc0'); g.addColorStop(1, pic.face ? '#0c0f1d00' : '#0c0f1d40'); x.fillStyle = g; x.fillRect(0, 0, W, top);
        const d = x.createLinearGradient(0, top - 190, 0, top); d.addColorStop(0, '#0c0f1d00'); d.addColorStop(1, C.bg); x.fillStyle = d; x.fillRect(0, top - 190, W, 190);
      }
      x.shadowColor = C.bg; x.shadowBlur = 18;
    }
    if (pic.logo) { if (draw) x.drawImage(pic.logo, P - 8, 30, 278, 124); } else { face(800, 34, SER); put('白銀の城 ダメージ検証室', P, 100, C.ink); }
    face(700, 25, SAN); put('非公式ファン作品', pic.logo ? P + 296 : P, 138, C.ink);
    const tx = P + (pic.medal ? 84 : 0); if (draw && pic.medal) x.drawImage(pic.medal, P - 6, 180, 80, 80);
    face(500, 28, SAN); put(m.tag, tx, 196, C.ink);
    fit(m.title, 800, 54, SER, W - P - tx, 32); put(m.title, tx, 256, C.ink);
    fit(m.big, 700, 128, NUM, W - P * 2, 60); put(m.big, P - 4, 386, C.ink);
    face(500, 31, SAN); put(m.sub, P, 444, C.ink);
    if (draw) x.shadowColor = 'transparent';
    y = 460;
    if (m.mark) { face(700, 31, SAN); put(m.mark, P, y + 28, C.gold); y += 48; }
    if (m.trio) { let a = P; for (const [t, v] of m.trio) { face(500, 27, SAN); put(t, a, y + 30, C.sub); const w = wide(t); face(700, 40, SAN); put(v, a, y + 76, C.ink); a += Math.max(w, wide(v)) + 56; } y += 96; }
    /* コンボの内訳 */
    if (m.rows && m.rows.length) {
      y += 14; const all = m.rows.reduce((a, r) => a + r[1], 0);
      for (const [t, v] of m.rows) {
        const r = `${fmt(v)}（${Math.round(v / all * 100)}%）`; face(700, 31, SAN); const w = wide(r); put(r, W - P - w, y + 32, C.ink);
        fit(t, 500, 31, SAN, W - P * 2 - w - 24, 21); put(t, P, y + 32, C.ink);
        if (draw) { x.fillStyle = C.line; x.fillRect(P, y + 44, W - P * 2, 6); x.fillStyle = C.gold; x.fillRect(P, y + 44, (W - P * 2) * v / all, 6); } y += 64;
      }
    }
    /* 装備 */
    y += 12; const L = 200;
    for (const [t, n, small, more] of m.gear) {
      rule(y); face(500, 28, SAN); put(t, P, y + 50, C.sub); const w = small ? wide(small) + 20 : 0;
      fit(n, 800, 42, SER, W - P * 2 - L - w, 26); put(n, P + L, y + 52, C.ink); const at = P + L + wide(n) + 20; face(500, 28, SAN); if (small) put(small, at, y + 50, C.sub);
      y += 76; if (more) { for (const l of lines(more, W - P * 2 - L, '　')) { put(l, P + L, y + 16, C.ink); y += 40; } y += 8; }
    }
    if (m.add.length) {
      rule(y); face(500, 28, SAN); put('追記', P, y + 56, C.sub); if (m.addNote) { face(500, 23, SAN); put(m.addNote, P, y + 90, C.sub); }
      const w = (W - P * 2 - L - 16) / 2; m.add.forEach((t, i) => { const a = P + L + (i % 2) * (w + 16), b = y + 16 + (i >> 1) * 72; if (draw) { x.fillStyle = C.box; x.fillRect(a, b, w, 60); x.strokeStyle = C.line; x.lineWidth = 2; x.strokeRect(a + 1, b + 1, w - 2, 58); } fit(t, 700, 31, SAN, w - 32, 20); put(t, a + 16, b + 41, C.ink); });
      y += 32 + Math.ceil(m.add.length / 2) * 72;
    }
    /* 条件 */
    rule(y, C.gold); y += 18; face(500, 27, SAN);
    for (const [t, l] of m.cond) { if (!l.length) continue; put(t, P, y + 28, C.gold); for (const s of lines(l, W - P * 2 - L)) { put(s, P + L, y + 28, C.ink); y += 38; } y += 8; }
    for (const s of lines([m.note], W - P * 2)) { put(s, P, y + 28, C.sub); y += 38; }
    /* 下の帯 */
    y += 20; if (draw) { x.fillStyle = '#070914'; x.fillRect(0, y, W, 132); x.fillStyle = C.gold; x.fillRect(0, y, W, 3); }
    face(700, 28, SAN); put(SITE.replace(/^https:\/\/|\/$/g, ''), P, y + 46, C.gold); face(500, 23, SAN); const v = `ゲームデータ Ver.${SP.ver}`; put(v, W - P - wide(v), y + 46, C.sub);
    const own = '『白銀の城』の二次創作で、非公式ファン作品です。ゲームの権利はElementaに帰属します。'; fit(own, 500, 23, SAN, W - P * 2, 20); put(own, P, y + 92, C.ink);
    return y + 132;
  }
  const load = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  const srcOf = html => { const t = document.createElement('template'); t.innerHTML = html; const i = t.content.querySelector('img'); return i && i.getAttribute('src'); };
  async function make(m) {
    const logo = document.querySelector('svg.logo'), city = document.querySelector('.city img'), cv = document.createElement('canvas'), x = cv.getContext('2d'), used = new Map();
    const all = { face: art }; [all.art, all.medal, all.logo] = await Promise.all([load(art ? A.art(m.id).slice(4, -1) : city && city.getAttribute('src')), load(m.el && srcOf(A.medal(m.el))), load(logo && 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(logo).replace(/ class="logo"/, ' width="894" height="399"')))]);
    /* 使う字だけフォントを読む（日本語のフォントは、字ごとに分かれて届く）。届かなければ、端末のフォントで描く */
    paint(x, m, all, false, used); await Promise.race([Promise.all([...used].map(([f, t]) => document.fonts.load(f, t).catch(() => 0))), new Promise(ok => setTimeout(ok, 5000))]);
    /* index.html を直接開いたとき（file://）は、画像を入れると書き出しを止められる。その場合は画像を外して描き直す */
    for (const pic of [all, { logo: all.logo }, {}]) try { cv.width = W; cv.height = Math.ceil(paint(x, m, pic, false, new Map())); paint(x, m, pic, true, new Map()); const b = await new Promise(ok => cv.toBlob(ok, 'image/png')); if (b) return { blob: b, w: cv.width, h: cv.height, pic }; } catch (e) { if (e.name !== 'SecurityError') throw e; }
    throw new Error('画像を書き出せない');
  }

  /* ---- 画面 ---- */
  const box = document.createElement('dialog'); box.id = 'card'; box.setAttribute('aria-labelledby', 'cdt');
  box.innerHTML = '<div id="cdh"><h2 id="cdt">画像で保存・共有</h2><button class="btn" type="button" data-cx="1">閉じる</button></div><div id="cdb"></div>'; document.body.append(box);
  const body = box.lastElementChild; let now = null, url = '', turn = 0;
  const tell = t => { const p = body.querySelector('[role=status]'); if (p) p.textContent = t; };
  const TAG = '#白銀の城', touch = matchMedia('(pointer:coarse)').matches;
  const able = d => { try { return !boxed && !!navigator.canShare && navigator.canShare(d); } catch (e) { return false; } };
  async function open(kind) {
    const m = kind === 'gear' ? gear() : calc(), id = ++turn; if (!m) return;
    now = null; body.innerHTML = '<p role="status">画像を作っています…</p>'; if (!box.open) box.showModal(); body.scrollTop = 0;
    try {
      const r = await make(m); if (id !== turn || !box.open) return;
      const file = new File([r.blob], `silver-palace-${m.id}-${kind}.png`, { type: 'image/png' }), data = { files: [file], text: `${TAG}\n${m.url}` }; /* リンクは url に分けず、文に入れる。分けると、iPhoneのXでは文が落ちる（2026-12-30に実機で確認） */
      const clip = !boxed && !!window.ClipboardItem && !!(navigator.clipboard && navigator.clipboard.write), share = able(data) && (touch || !clip), copy = clip && !share && !touch; /* PCの共有画面にはXがないことがあるので、PCではコピーを使う */
      const post = `https://x.com/intent/tweet?text=${encodeURIComponent(TAG)}&url=${encodeURIComponent(m.url)}`;
      if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(r.blob); now = { m, r, file, data, post };
      const x = t => `<a class="btn" href="${esc(post)}" target="_blank" rel="noopener">${t}</a>`;
      body.innerHTML = `<div class="row">${share ? '<button class="btn on" type="button" data-cs="1">画像を共有する</button>' : ''}${copy ? '<button class="btn on" type="button" data-cc="x">画像をコピーしてXを開く</button>' : ''}${boxed ? '' : `<a class="btn${share || copy ? '' : ' on'}" href="${url}" download="${file.name}">画像を保存する</a>`}${copy ? '<button class="btn" type="button" data-cc="1">画像をコピーする</button>' : ''}${boxed ? x('Xに投稿（画像なし）') : share || copy ? '' : x('Xの投稿画面を開く')}</div>
        <p class="note">${boxed ? '<b>画像を長押し（PCは右クリック）すると保存できます。</b>この画面では、保存と共有のボタンは使えません。公開サイトでは使えます。' : share ? `<b>次の画面でXを選ぶと、画像、${TAG}、リンクが入ります。</b>画像が付かないアプリでは、画像を保存してから送ってください。画像の長押しでも保存できます。` : copy ? `<b>Xの投稿画面が開いたら、貼り付け（WindowsはCtrl+V、Macは⌘+V）で画像が付きます。</b>${TAG}とリンクは入力済みです。` : '<b>Xの投稿画面には画像が付かないので、保存した画像を付けてください。</b>保存のボタンが動かないときは、画像を長押し（PCは右クリック）してください。'}</p><p role="status"></p>
        <img src="${url}" width="${r.w}" height="${r.h}" alt="${esc([m.title, m.big, m.sub, ...m.gear.map(g => `${g[0]} ${g[1]}`), ...m.add].join('、'))}">`;
    } catch (e) { if (id === turn) tell('画像を作れませんでした。閉じて、もう一度押してください。'); throw e; }
  }
  box.addEventListener('close', () => { turn++; });
  box.addEventListener('click', async e => {
    if (e.target === box || e.target.closest('[data-cx]')) return box.close(); /* 枠の外を押したときも閉じる */
    if (!now) return;
    const { r, data, post } = now, c = e.target.closest('[data-cc]');
    if (e.target.closest('[data-cs]')) {
      try { await navigator.share(data); } catch (x) { if (x.name !== 'AbortError') tell('共有の画面を開けませんでした。画像を保存してから投稿してください。'); }
    } else if (c) {
      let ok = true; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': r.blob })]); } catch (x) { ok = false; }
      tell(ok ? '画像をコピーしました。' : 'コピーできませんでした。画像を保存してください。'); if (c.dataset.cc !== 'x') return;
      const w = ok && window.open(post, '_blank'); if (w) return void (w.opener = null);
      body.querySelector('[role=status]').insertAdjacentHTML('beforeend', `<a href="${esc(post)}" target="_blank" rel="noopener">Xの投稿画面を開く</a>`); /* 自動で開けなかったとき */
    }
  });
  window.SPCARD = { open, gear, calc, make, SITE, get now() { return now; }, set art(v) { art = v; } }; /* open のほかはテスト用 */
})();
