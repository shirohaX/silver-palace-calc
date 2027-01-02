/* 「質問」ボタンと自動応答。AIも通信も使わない。質問を言葉の一致で型に分け、engine.js の計算結果と画面・「仕様」・「検索」の文章から答えを組み立てる。
   項目名・値・説明文は画面から毎回読み取るので、キャラや設定欄が増えてもここを直さなくてよい。
   答え方を足すときは TOPICS に1行足す（t＝候補に出す質問文、re＝当てはまる言葉、a＝答え。答えが空なら次の型を試す）。 */
(function () {
  'use strict';
  const E = SPE, A = SPA, $ = id => document.getElementById(id), KEY = 'sp-chat-v2';
  const box = $('chat'), log = $('chl'), inp = $('cht'), ask = $('ask'), wide = matchMedia('(min-width:900px)');
  const fmt = A.fmt, pc = (v, d = 2) => E.num(v * 100, d) + '%', dif = v => (v < 0 ? '−' : '+') + Math.abs(v * 100).toFixed(1) + '%';
  const norm = s => String(s).normalize('NFKC').toLowerCase().replace(/[\s「」『』、。,・!?()]/g, '');

  /* 話し言葉を、このサイトの言葉にそろえる。質問だけに使う。上から順に置き換える（項目名が変わってしまわないことは tests/chat.py で確かめる） */
  const SAY = [[/そうび/g, '装備'], [/(?<!ふ)ぶき/g, 'モーティヴ'], [/かりょく/g, '火力'], [/けいじ/g, '啓示'], [/しょくばい/g, '触媒'], [/みかた/g, '味方'], [/かいしん/g, '会心'], [/ついき/g, '追記'], [/せってい/g, '設定'], [/こうか/g, '効果'], [/ぼうぎょ/g, '防御'], [/ひっさつ(わざ|技)?/g, '必殺技'], [/こうげき/g, '攻撃'], [/けいさん/g, '計算'],
    [/切り?替え|付け替え|つけ替え|着け替え|着替え|取り?替え|入れ?替え|乗り換え|持ち替え|差し替え|(?<![引見])替え|換え|チェンジ|変更/g, '変え'], [/アップ/g, '上がる'], [/(?<=(火力|ダメージ|dmg)が?)で(?=る|な[いく]|ま[すせ]|た|そ)/g, '出'],
    [/モーティブ|モチーフ|光円錐|音動機|(?<!サブ)武器/g, 'モーティヴ'], [/聖遺物|遺物|防具|ディスク|装備品/g, '装備'], [/パーティー?|\bpt\b|仲間|メンバー|チーム|編成|サポーター|サポート役|相方/g, '味方'],
    [/サブステータス|サブステ|サブオプション|サブオプ|副ステ|厳選/g, '追記'], [/ウルト|必殺(?!技)|奥義/g, '必殺技'], [/クリティカル|クリ(?=率|ダメ)/g, '会心'], [/dmg|(?<=会心|与|被|火力|総|最大|合計)ダメ(?!ージ)|ダメ(?=を|が出|が上|が伸|量)/g, 'ダメージ'], [/ステ(?=が|を|は|の|$)/g, 'ステータス'],
    [/なに/g, '何'], [/だれ/g, '誰'], [/どちら/g, 'どっち'], [/いちばん|1番|いっちゃん/g, '一番'], [/(?<![見身])つけ|着け/g, '付け'], [/つよ/g, '強'], [/よわ/g, '弱'], [/たかく/g, '高く'], [/のび/g, '伸び'], [/のば/g, '伸ば'], [/あげ/g, '上げ'], [/あが/g, '上が'], [/いれ(?=る|た|て|ら|れ)/g, '入れ'], [/か[えわ](?=る|た|ら|て|れ|よう)/g, '変え'], [/オススメ|お勧め|推奨|オヌヌメ/g, 'おすすめ'], [/星(?=[1-5])|レア(?=[1-5])/g, '★'],
    /* 以前このサイトで使っていた訳語、ゲームエイトの表記、よくある別の呼び方を、サイトの用語にそろえる */
    [/気絶|スタン(?=中|し|さ|状態)/g, 'ブレイク'], [/ダメージ深化|(?:与ダメージ)?深化|ダメージブースト|ブースト/g, 'ダメージブースト'], [/防御無視/g, '防御力無視'], [/思考実験/g, '仮想実験'], [/短剣|投げ矢/g, '投げナイフ'], [/(?:灰燼に|共に)燃え尽き(?:るまで|る)/g, '共に燃え尽きるまで'], [/煩わしさ払い|払いのける/g, '気晴らし'], [/マインドパレス/g, '思考の宮殿'], [/塔を渡る翼/g, '塔間の羽ばたき'], [/働く蜂たち/g, '働き蜂の群れ'], [/昔の面影/g, '在りし日の面影'], [/(?:装備の?)?精錬/g, '装備の研究'],
    /* レベルは「基本攻撃」のもの。以前のゲーム内の名前「通常攻撃レベル」で聞かれても通じるようにする */
    [/通常攻撃(?=の?(?:スキル)?(?:レベル|lv))/g, '基本攻撃']];
  const plain = q => SAY.reduce((a, [re, b]) => a.replace(re, b), norm(q));

  /* ---- 画面の読み取り ---- */
  const BLOCK = /^(P|DIV|LI|H2|H3|TR|SMALL|BR)$/;
  const words = el => [...el.childNodes].map(n => n.nodeType === 3 ? n.data : n.nodeType !== 1 || n.matches('#flow,.toc,svg,button') ? '' : words(n) + (BLOCK.test(n.nodeName) ? '\n' : n.nodeName === 'TD' || n.nodeName === 'B' ? ' ' : '')).join('');
  const text = el => words(el).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
  const secs = () => [...$('inp').querySelectorAll('details.sec')], secOf = k => secs().find(d => d.dataset.k === k);
  const secName = d => d.querySelector('summary b').textContent;
  const inputs = () => [...$('inp').querySelectorAll('[data-p]')], inputOf = p => inputs().find(e => e.dataset.p === p);
  const label = el => { const l = el.closest('label'); return (l.querySelector('span') || l.firstChild).textContent; };
  const value = el => el.type === 'checkbox' ? el.checked ? 'オン' : 'オフ' : el.nodeName === 'SELECT' ? (el.selectedOptions[0] || {}).textContent : el.value === '' ? '空欄' : el.value;
  const OUT = { moves: '技ごとのダメージ', steps: '計算の内訳', cmp: '何を変えると伸びるか', stats: '最終ステータス', team: 'キャラと味方の枠', gear: '最適装備', mates: 'ダメージが伸びる味方を探す' };
  /* 答えの [[印]] が指す場所の名前。ない場所なら空 */
  function place(k) {
    const d = secOf(k); if (d) return secName(d);
    if (OUT[k]) return OUT[k]; if (k === 'help') return '使い方'; if (k === 'data') return '検索'; if (/^data-/.test(k)) return window.SPITEM.KIND[k.slice(5)] ? `検索「${window.SPITEM.KIND[k.slice(5)]}」` : ''; if (k === 'rules') return '仕様'; if (k === 'sources') return '出典と注意'; if (k === 'sources-contact') return 'お問い合わせ';
    const a = /^rules-[a-z]+$/.test(k) && document.querySelector(`.toc a[href="#${k}"]`);
    return a ? `仕様「${a.textContent}」` : '';
  }

  /* ---- 試算 ---- 画面と保存データは変えない（app.js の trial） */
  /* 項目名と値を画面の入力欄に照らして確かめ、試算用の形にする */
  function change(p, v) {
    if (p.startsWith('fx.')) return [p, +v];
    const el = inputOf(p); if (!el) throw new Error('いまの構成では変えられない項目です。');
    const like = { type: el.type, dataset: el.dataset }, s = String(v);
    if (el.type === 'checkbox') return [p, '', { ...like, checked: !!v }];
    if (el.type === 'number') return [p, s, like];
    const os = [...el.options], o = os.find(x => x.value === s) || os.find(x => x.textContent === s) || os.find(x => x.textContent.startsWith(s + '（'));
    if (!o) throw new Error(`「${label(el)}」で選べる値は、${os[0].textContent}〜${os[os.length - 1].textContent} のうち画面の一覧にあるものだけです。`);
    return [p, o.value, like];
  }
  const run = set => A.trial(Object.entries(set).map(([p, v]) => change(p, v)));
  const TYPE = { basic: '通常攻撃', charge: 'チャージ攻撃', skill: 'スキル', ult: '必殺技', chain: '奇襲', exec: '致命攻撃' };
  /* 質問に出てくる技の種類を、技を絞り込む関数で返す。「基本攻撃」はゲーム内の分類で、レベルを共にする技の全部。「通常攻撃」は、その中の段数の決まった連続攻撃だけ（反撃・追撃は入らない） */
  const typeIn = q => { const k = [...Object.entries(TYPE), ['base', '基本攻撃']].filter(x => q.includes(x[1])).sort((a, b) => b[1].length - a[1].length)[0]; return k && (k[0] === 'base' ? m => E.LV[m.t] === 'basic' : k[0] === 'basic' ? m => m.t === 'basic' && /^通常攻撃.*段目/.test(m.n) : m => m.t === k[0]); };
  const cur = () => A.sel === '@combo' ? combo().sort((a, b) => b[0].exp * b[1] - a[0].exp * a[1])[0][0].m.id : A.sel; /* コンボ表示中は、合計にいちばん効いている技 */
  const find = (R, id) => id === '@res' ? R.res : R.moves.find(x => x.m.id === id);
  /* コンボに入っている技と回数。「何に変えると伸びるか」「変えるとどうなるか」は、コンボがあればその合計、なければ表示中の技で答える */
  const combo = () => A.inCombo(A.last).map(x => [x, x.k]);
  const hasRes = () => combo().some(([x]) => x.m.id === '@res'); /* コンボに共振が入っているか */
  const main = () => combo().length ? '@combo' : A.sel;
  const amount = (R, id, k = 'exp') => id === '@combo' ? A.comboSum(R, k) : find(R, id)[k]; /* 共振の自動の回数は、R の共振効率で数え直す */
  /* 共振の回数と、技ごとに溜まる量 */
  function resoTimes() {
    const R = A.last, G = R.e.gauge, c = combo(), r = c.find(([x]) => x.m.id === '@res'), l = c.filter(([x]) => x.m.id !== '@res'), g = l.reduce((a, [x, n]) => a + x.gain * n, 0), note = `\n敵のゲージの大きさは ${fmt(G)} で計算しています（ボス2,000、精鋭1,500、通常の敵1,000）。1人で溜めた場合の値で、パリィで溜まる分は、コンボに「パリィ」を入れたときだけ入ります。\n[[moves]] [[e]] [[rules-res]]`;
    if (!l.length) { const t = R.moves.filter(x => x.gain).sort((a, b) => b.gain - a.gain).slice(0, 5); return `**コンボに技を入れると、共振の回数が出ます。**\n${E.shortName(R.c)}の技1回で溜まる割合（多い順）：\n${t.map(x => `- ${x.m.n}：${pc(x.gain / G, 1)}`).join('\n')}${note}`; }
    return `**いまのコンボでは、共振は平均 約${A.tm(g / G)}回です。**\n溜まる量 ${fmt(g)} ÷ 敵のゲージ ${fmt(G)}。溢れた分は次に持ち越します。${A.byHand() ? `\nただし、合計には手で入れた${A.tm(r ? r[1] : 0)}回を使っています。` : ''}\n技ごとの溜まる割合（多い順）：\n${l.sort((a, b) => b[0].gain * b[1] - a[0].gain * a[1]).slice(0, 5).map(([x, n]) => `- ${x.m.n}×${n}：${pc(x.gain * n / G, 1)}`).join('\n')}${note}`;
  }
  const nameOf = (R, id) => id === '@res' ? `共振「${R.res.n}」1回` : find(R, id).m.n;
  const live = (R, f) => !f.fixed && !f.mis && R.met[f.id] !== false;
  const count = f => { const e = $('inp').querySelector(`[data-fx="${CSS.escape(f.id)}"]`); return !e ? 0 : e.type === 'checkbox' ? +e.checked : +e.value; };
  /* いま効いている効果を1つずつ切ったときの下がり幅。大きい順 */
  function impact(id) {
    const base = amount(A.last, id);
    return A.last.fxs.filter(f => live(A.last, f) && count(f)).map(f => ({ f, d: amount(run({ ['fx.' + f.id]: 0 }), id) / base - 1 })).filter(x => x.d < -5e-5).sort((a, b) => a.d - b.d);
  }
  const allOff = R => Object.fromEntries(R.fxs.filter(f => !f.fixed && !f.mis).map(f => ['fx.' + f.id, 0]));
  const fxText = f => `${A.vText(f)}${f.m > 1 ? `（最大${f.m}）` : ''}｜${f.from}｜${f.c}`;

  /* ---- 答え：数値の説明 ---- */
  function chain(id) {
    const R = A.last, x = find(R, id), S = R.S, li = [];
    if (id === '@res') {
      const el = R.c.el, m2 = 1 + (S.allDmg || 0) + (S['el_' + el] || 0) + (S.taken || 0), m3 = 1 + (S.deep || 0) + (S['deep_' + el] || 0), re = 1 + Math.max((S['pen_' + el] || 0) - R.e.res[el], -1), st2 = R.e.stunned ? 1 + R.e.stunTaken : 1, fd = 1 + (S.finalDmgPct || 0);
      li.push(['', S.atk, `攻撃力 ${fmt(Math.floor(S.atk))}`], ['', x.scale, `共振の合計倍率 ${pc(x.scale)}（${x.hits}ヒット）`], ['', m2, '与ダメージ枠'], ['', m3, 'ダメージブースト'], ['', re, '属性耐性'], ['', x.rr, '共振耐性'], ['', st2, 'ブレイク中の補正'], ['', fd, '最終ダメージ']);
      return { li, non: li.reduce((a, y) => a * y[1], 1), one: false, x };
    }
    const { one, big, p, eff: sc, flat } = E.breakdown(x);
    li.push(['', S.atk, `攻撃力 ${fmt(Math.floor(S.atk))}`], ['', p.dir, `防御係数（敵の防御${fmt(R.e.def)}）`], ['', sc, `倍率 ${pc(sc)}（${E.LN[E.LV[x.m.t]]} Lv.${x.lv}${!one && x.hits > 1 ? `・${x.hits}ヒットの合計` : ''}）`]);
    if (flat) li.push(['+', flat, `固定値 ${fmt(flat)}`]);
    li.push(['', p.m2, `与ダメージ枠（足し算の合計 ${pc(p.bonus)}）`], ['', p.m3, 'ダメージブースト'], ['', p.res, '属性耐性'], ['', 1 + p.nbRate, '制圧ダメージの上乗せ'], ['', p.st2, 'ブレイク中の補正'], ['', p.fd, '最終ダメージ']);
    return { li, non: li.reduce((a, [k, v]) => k ? a + v : a * v, 1), one, x, big, p };
  }
  function explain(id) {
    const R = A.last;
    if (!id && A.sel === '@combo') {
      const sum = amount(R, '@combo'), l = combo().sort((a, b) => b[0].exp * b[1] - a[0].exp * a[1]), fx = impact('@combo').slice(0, 3);
      return `**いまの値は、コンボに入れた技の期待値の合計で、${fmt(sum)} です。**\n合計に占める割合の大きい順：\n${l.slice(0, 8).map(([x, n]) => `- ${fmt(x.exp * n)}（${pc(x.exp * n / sum, 1)}）：${x.m.n}${n !== 1 ? ` ${fmt(x.exp)}×${A.tm(n)}回` : ''}`).join('\n')}${l.length > 8 ? `\nほか${l.length - 8}種の技が入っています。` : ''}${fx.length ? `\n**値を押し上げている効果**（切った場合の合計の変化）\n${fx.map(({ f, d }) => `- ${dif(d)}：${fxText(f)}`).join('\n')}` : ''}\n技の順番と、効果が切れる時間は考えていません。${hasRes() ? `\n**共振の回数（${A.byHand() ? '手入力' : '自動計算'}）についての注意**\n${E.RESNOTE.map(t => `- ${t}`).join('\n')}` : ''}\n[[moves]] [[fx]] ${l.slice(0, 2).map(([x]) => `[[?${x.m.id === '@res' ? '共振' : `「${x.m.n}」`}の計算は？]]`).join(' ')}`;
    }
    id ||= A.sel; const c = chain(id), { x } = c, res = id === '@res', n = nameOf(R, id), ref = c.one ? c.big : x;
    const rows = c.li.map(([k, v, t], i) => [k, v, t, i]).filter(([k, v, , i]) => k || i === 0 || Math.abs(v - 1) > 5e-5).map(([k, v, t, i]) => `- ${i === 0 ? t : k ? `＋ ${t}` : /倍率 /.test(t) ? `× ${t}` : `× ${E.num(v, 4)} … ${t}`}`);
    const top = impact(id).slice(0, 3);
    return `**${n}の期待値は ${fmt(x.exp)} です。**\n${res ? `共振会心の出方をならした平均で、会心なしなら ${fmt(x.non)} です。` : `会心の出方をならした平均なので、ゲームに出る値とは違います。ゲームに出るのは、非会心の ${fmt(x.non)} か会心の ${fmt(x.crit)} です${x.hits > 1 ? `（${x.hits}ヒットの合計）` : ''}。`}\n${c.one ? 'ヒットごとに掛かる効果が違うため、いちばん強い1ヒットで示します。' : '計算の順番：'}\n${rows.join('\n')}\n→ ${res ? '会心なし' : '非会心'} ${fmt(ref.non)}。${res ? `共振会心の平均 ×${E.num(x.avg, 4)} を掛けて期待値になります。` : `会心なら、会心ダメージ +${pc(c.p.cf - 1)}${c.p.mc - c.p.m2 > 5e-5 ? `と、会心時だけの属性ダメージ +${pc(c.p.mc - c.p.m2)}` : ''} が加わって ${fmt(ref.crit)}。`}${top.length ? `\n**値を押し上げている効果**（切った場合の変化）\n${top.map(({ f, d }) => `- ${dif(d)}：${fxText(f)}`).join('\n')}` : ''}\n[[steps]] [[fx]] [[?ゲームで出るダメージと合わない]] [[?実戦に近い数値にするには？]]`;
  }
  function real() {
    const R = A.last, id = main(), base = amount(R, id), off = amount(run(allOff(R)), id), top = impact(id), n = selName(id);
    if (!top.length) return `**いまは、${n}を押し上げる条件付きの効果が入っていません。**\n初期状態は全部オンの「理想条件」です。「発動中の効果」で、実戦で続いているものだけをオンにしてください。\n[[fx]] [[e]]`;
    return `**「発動中の効果」で、実戦では切れているものをオフにします。**\n初期状態は、全部が最大まで発動した「理想条件」です。${n}の期待値は、いまの設定で ${fmt(base)}、全部切ると ${fmt(off)}。実戦の値はこの間です。\n影響の大きい順：\n${top.slice(0, 5).map(({ f, d }) => `- ${dif(d)}：${fxText(f)}${f.d ? `｜${f.d}秒` : ''}`).join('\n')}\nあわせて「敵」で、防御力と「攻撃力+30%」（仮想実験の長期課題で、最初の60秒だけ効く）を、戦う相手に合わせてください。\n[[fx]] [[e]]`;
  }
  function unmet() {
    const R = A.last, bad = R.fxs.filter(f => f.mis || R.met[f.id] === false), off = R.fxs.filter(f => live(R, f) && !count(f));
    const val = (k, v) => E.FLAT.has(k) ? E.num(v, 1) : pc(v, 1);
    const l = bad.map(f => { if (f.mis) return `- ${A.vText(f)}（${f.from}）：装着者が${E.EL[f.mis]}属性でないため無効`; const [k, v, over] = f.need; return `- ${A.vText(f)}（${f.from}）：${E.statName(k)}${val(k, v)}${over ? '超' : '以上'}が必要。いまは${val(k, R.S[k] || 0)}`; });
    const no = secOf('fx').querySelector('p.note b'); /* 「効果が未登録のため…」の行 */
    return `**${bad.length ? `条件を満たさず、計算に入っていない効果が${bad.length}件あります。` : '条件を満たしていない効果はありません。'}**\n${l.join('\n')}${off.length ? `\nオフになっている効果：\n${off.slice(0, 6).map(f => `- ${A.vText(f)}（${f.from}）`).join('\n')}` : ''}${no ? `\n${no.textContent}` : ''}\nほかに、対象の技が違う効果（スキルダメージなど）は、ほかの技の値を変えません。「検索」にない効果は「手動補正」で足せます。\n[[fx]] [[stats]] [[x]]`;
  }

  /* ---- 答え：ステータス ---- */
  const ALIAS = { クリ率: '会心率', クリティカル率: '会心率', クリダメ: '会心ダメージ', 会心ダメ: '会心ダメージ', 与ダメ: '与ダメージ', 攻撃: '攻撃力' };
  /* 用語の一言説明。内容は「仕様」ページと同じ。式を変えたらここも直す */
  const GLOSS = { atk: 'すべてのダメージの元になる値。（キャラ＋モーティヴの基礎値）×（1＋攻撃力%）＋実数で決まります。', critRate: '会心が出る確率です。', critDmg: '会心が出たときに増える割合です。', allDmg: '属性ダメージ、技種ダメージ、敵の被ダメージ増加と足し算される枠。合計が大きいほど、1つあたりの伸びは小さくなります。', taken: '敵が受けるダメージの増加。与ダメージと同じ足し算の枠です。',
    deep: '与ダメージとは別に掛け算される枠。ほかの効果が多くても、伸びが薄まりません。', defIgnore: '敵の防御を割合で無視します。防御が高い敵ほど効き、共振には関係しません。', ampRate: '共振で会心の抽選に入る確率。当たっても1倍が出ることがあります。', ampMult: '共振会心の平均倍率を決める値。当たったときの平均は「1＋この値」倍です。', resonancePen: '敵の共振耐性を下げます。効き目は表記の半分です。', resonanceEfficiency: '共振ゲージの溜まりやすさ。共振1回のダメージは変わらず、コンボの共振の回数が増えます。',
    stunDmgBonus: 'ブレイクしていない敵への上乗せ。会心とは掛け合わさらず、キャラごとの固有係数で効き目が変わります。', breakBoost: '攻撃したときに、敵の防御損耗と共振累積速度が上がる速さに関わります。ブレイク前から上がります。', finalDmgPct: '最後に掛かる独立した倍率です。', el: 'その属性の攻撃だけに効きます。与ダメージと同じ足し算の枠です。', pen: '敵の属性耐性を下げます。倍率は「1＋貫通−耐性」です。', Dmg: 'その技の種類だけに効きます。与ダメージと同じ足し算の枠です。' };
  const gloss = k => GLOSS[k] || GLOSS[k.replace(/_.*/, '')] || (/Dmg$/.test(k) ? GLOSS.Dmg : '');
  const RULE = { atk: 'atk', critRate: 'crit', critDmg: 'crit', stunDmgBonus: 'crit', allDmg: 'bonus', deep: 'bonus', taken: 'bonus', defIgnore: 'def', ampRate: 'res', ampMult: 'res', resonancePen: 'res', resonanceEfficiency: 'res', breakBoost: 'break' };
  function statKeys() {
    const el = A.last.c.el, o = [['atk', '攻撃力'], ['hp', 'HP'], ['def', '防御力']];
    for (const k of Object.keys(E.STAT)) if (!/^(flat|hpPct|atkPct|defPct|scaleBonus|critEl|chainMultiplier)|Level/.test(k)) o.push([k, E.statName(k)]);
    for (const p of ['el_', 'deep_', 'pen_']) o.push([p + el, E.statName(p + el)]);
    return o.sort((a, b) => b[1].length - a[1].length);
  }
  /* 質問に出てくるステータスを、長い名前から順に拾う */
  function statsIn(q) { for (const a in ALIAS) if (!q.includes(norm(ALIAS[a]))) q = q.replace(norm(a), norm(ALIAS[a])); const o = []; for (const s of statKeys()) if (q.includes(norm(s[1]))) { o.push([...s, q.indexOf(norm(s[1]))]); q = q.replace(norm(s[1]), m => '#'.repeat(m.length)); } return o.sort((a, b) => a[2] - b[2]); }
  const statIn = q => statsIn(q)[0];
  function stat([k, n]) {
    const { S, src } = A.last, pan = /^(atk|hp|def)$/.test(k), sh = (key, v) => E.FLAT.has(key) ? E.num(v, 1) : pc(v), from = {};
    for (const key of pan ? [k + 'Pct', 'flat' + k[0].toUpperCase() + k.slice(1)] : [k]) for (const [f, v] of src[key] || []) { const id = key + '|' + f; from[id] = (from[id] || 0) + v; }
    const rows = Object.entries(from).map(([id, v]) => { const [key, f] = id.split('|'); return `- ${f} ${v < 0 ? '−' : '+'}${sh(key, Math.abs(v))}`; }), v = pan ? fmt(Math.floor(S[k])) : sh(k, S[k] || 0);
    const w = norm(n), at = [...new Set(inputs().filter(e => /^(man|rev\.add|cats|en)\./.test(e.dataset.p) && (norm(label(e)).startsWith(w) || [...e.options || []].some(o => norm(o.textContent).startsWith(w) || /^cats/.test(e.dataset.p) && norm(o.textContent).includes(w)))).map(e => secName(e.closest('details.sec'))))];
    const r = RULE[k.replace(/_.*/, '')] || (/^(el|deep)_/.test(k) || /Dmg$/.test(k) ? 'bonus' : /^pen_/.test(k) ? 'bonus' : '');
    return `**いまの${n}は ${v} です。**${gloss(k) ? '\n' + gloss(k) : ''}${k === 'stunDmgBonus' ? `${E.shortName(A.last.c)}の固有係数は ${A.last.c.co} です。` : ''}${k === 'atk' ? `\nいまの基礎値は ${E.num(S.baseAtk, 1)}。戦闘中の効果と環境効果も含むため、ゲームのステータス画面より高く出ます。` : ''}\n${rows.length ? `出どころ：\n${rows.join('\n')}` : '上げている装備や効果はありません。'}${at.length ? `\n変える場所：${at.map(x => `「${x}」`).join('')}。付けている装備、モーティヴ、味方の効果で変わることもあります。` : ''}\n[[stats]]${at.includes('手動補正') ? ' [[x]]' : ''}${r ? ` [[rules-${r}]]` : ''}`;
  }

  /* ---- 答え：もし〜なら ---- */
  const NUM = '(\\d+(?:\\.\\d+)?)', G = '[^\\d]{0,6}?(?:\\d+%?(?:から|→))?', SK = `(?:の)?(?:スキル)?(?:レベル|lv\\.?)${G}${NUM}`; /* G：間の言葉。「8から10に」は後ろの数を読む。SK：技のレベル。「必殺技のスキルレベル」「スキルLv.10」も読む */
  /* 「1上げると」は、いまの値に足し引きする。「10に上げると」は、その値 */
  const step = (p, m) => { const s = /\+[\d.]+$/.test(m[0]) ? '+' : (m.input.slice(m.index + m[0].length).match(/^%?(?:つ|段階|レベル|lv|凸)?(?:だけ|分|ぶん)?(上げ|上が|増|足|プラス|下げ|下が|減)/) || [])[1]; return { [p]: s ? String(parseFloat(inputOf(p).value) + (/下|減/.test(s) ? -m[1] : +m[1])) : m[1] }; };
  const IF = [[`防御(?!力?(?:無視|係数|損耗))力?${G}${NUM}`, m => step('en.def', m)], [`共振耐性${G}${NUM}`, m => step('en.abn', m)], [`(?<!共振)耐性(?!貫通)${G}${NUM}`, m => step('en.res.' + A.last.c.el, m)],
    [`(?:心象深度|凸)${G}([0-6])`, m => step('con', m)], ['([1-6])凸', m => step('con', m)], ['完凸', () => ({ con: 6 })], ['無凸', () => ({ con: 0 })],
    [`(?:共感|重ね|重複)${G}${NUM}`, m => step('mot.ref', m)], [`装備の研究${G}${NUM}`, m => step('all.ref', m)], [`(?<!装備の)研究${G}${NUM}`, m => step('rev.st', m)],
    [`(?:基本|通常)攻撃${SK}`, m => step('sk.basic', m)], [`必殺技${SK}`, m => step('sk.ult', m)], [`奇襲${SK}`, m => step('sk.chain', m)], [`スキル${SK}`, m => step('sk.skill', m)],
    [`(?<!敵の?|装備の?)(?:レベル|lv\\.?)${G}${NUM}`, m => step('lv', m)], ['ブレイク(?:中|し|さ|状態)', () => ({ 'en.stun': true })]];
  const given = q => { for (const [re, f] of IF) { const m = q.match(new RegExp(re)); if (m) return f(m); } };
  function whatIf(q) {
    if (!/なら|たら|場合|すると|すれば|上げ|上が|下げ|下が|増|減|足す|足し|\+|変え|だと|どうなる/.test(q) || /どこ|方法|やり方|仕方/.test(q)) return '';
    let set = given(q), what, s = statIn(q.replace(/基本攻撃(?=の?(?:スキル)?(?:レベル|lv))/g, '')); /* 「攻撃」を攻撃力と読まない */
    const n = s && q.slice(q.indexOf(norm(s[1])) + norm(s[1]).length).match(/^[^\d]{0,6}?(\d+(?:\.\d+)?)(%?)/);
    if (n && !(set && !/^(atk|hp)$/.test(s[0]) && 'en.def' in set)) { /* ステータスの増減。「+10%」は足し、「50%なら」はその値に合わせる */
      const S = A.last.S, flat = s[0] === 'atk' && !n[2], k = s[0] === 'atk' ? flat ? 'flatAtk' : 'atkPct' : s[0], plus = /\+|増|足|上げ|プラス/.test(q), el = inputOf('man.' + k);
      if (el) { const now = flat ? S.atk : k === 'atkPct' ? 0 : (S[k] || 0) * 100, sign = /下げ|減/.test(q) ? -1 : 1, add = plus || sign < 0 || k === 'atkPct' ? sign * n[1] : n[1] - now; set = { ['man.' + k]: E.num((+el.value || 0) + add, 4) }; what = `${s[1]}${plus || sign < 0 || k === 'atkPct' ? `を ${add < 0 ? '−' : '+'}${Math.abs(add)}${n[2]} する` : `が ${n[1]}${n[2]} になる`}`; }
    }
    if (!set) return '';
    const [p, v] = Object.entries(set)[0], el = inputOf(p), sec = el && el.closest('details.sec');
    try { return compare(set, what || (v === true ? '敵がブレイク中になる' : `「${label(el)}」を ${shown(el, p, v)} にする`), `実際に変えるなら「${secName(sec)}」の「${label(el)}」です。`) + `\n[[${sec.dataset.k}]]`; }
    catch (e) { return `**その値では計算できません。**\n${e.message}${sec ? `\n[[${sec.dataset.k}]]` : ''}`; }
  }
  const shown = (el, p, v) => { const x = change(p, v)[1]; return x === String(v) || el.nodeName !== 'SELECT' ? v : [...el.options].find(o => o.value === x).textContent; };
  function compare(set, what, tail) {
    const id = main(), R = run(set), v = k => amount(R, id, k), a = amount(A.last, id), b = v('exp'), same = a === b, one = A.sel !== id && A.sel !== '@combo' ? [amount(A.last, A.sel), amount(R, A.sel)] : null;
    return `**${what}と、${selName(id)}の期待値は ${same ? `${fmt(a)} のまま変わりません` : `${fmt(b)}（${dif2(b / a - 1)}）`}。**\n${same ? `${id === '@combo' ? 'コンボの技' : 'この技'}には関係しない項目か、いまと同じ値です。` : `いまは ${fmt(a)}。変えた場合の非会心は ${fmt(v('non'))}、会心は ${fmt(v('crit'))}${id === '@combo' && hasRes() ? '（共振は最大の倍率）' : ''} です。`}${one ? `\n表示中の「${nameOf(A.last, A.sel)}」だけなら ${fmt(one[0])} → ${fmt(one[1])}（${dif2(one[1] / one[0] - 1)}）です。` : ''}\n試算なので、画面の設定は変えていません。${tail || ''}`;
  }

  /* ---- 答え：名前（装備・啓示・モーティヴ・触媒・キャラ） ---- */
  const NAMES = [...SP.suits.map(x => ['suit', x.id, x.n]), ...SP.rev.map(x => ['rev', x.a, x.n]), ...SP.mot.map(x => ['mot', x.id, x.n]), ...E.CAT.map(x => ['cat', x[0], x[1]]), ...SP.chars.filter(c => c.id !== '1002').map(c => ['char', c.id, c.id === '1001' ? '探偵' : E.shortName(c)])];
  const KIND = { suit: '装備セット', rev: '啓示', mot: 'モーティヴ', cat: '触媒', char: 'キャラ' };
  function named(q) { const h = NAMES.filter(x => q.includes(norm(x[2]))); return h.filter(x => !h.some(y => y !== x && y[2] !== x[2] && y[2].includes(x[2]))); }
  function item(kind, id, n) {
    if (kind === 'char') return chara(id);
    const lines = window.SPITEM.told(kind, String(id)).map(t => '- ' + t).join('\n'), R0 = A.last, on = p => String((inputOf(p) || {}).value) === String(id);
    let now = '', sec = { suit: 'g', rev: 'r', mot: 'm', cat: 'c' }[kind], set;
    if (kind === 'suit') set = { 'all.suit': id }; else if (kind === 'rev') set = { 'rev.id': id }; else if (kind === 'mot') set = { 'mot.id': id };
    else { const i = [0, 1, 2].find(i => !inputOf('cats.' + i).value); if (i !== undefined) set = { ['cats.' + i]: id }; }
    const p = kind === 'cat' ? ['cats.0', 'cats.1', 'cats.2'].find(on) : Object.keys(set)[0];
    if (kind === 'mot' && E.MM.get(id).cl !== R0.c.cl) now = `${E.MM.get(id).cl}用なので、${E.shortName(R0.c)}（${R0.c.cl}）には付けられません。`;
    else if (p && on(p)) now = 'いま装備しています。';
    else if (kind === 'cat' && A.catHolder(id, 'me')) now = `いま、味方の${A.catHolder(id, 'me')}が装着しています。同じ触媒は、1つの編成に1つだけです。`;
    else if (!set) now = '触媒は3枠とも埋まっています。';
    else {
      const R = run(set), pre = { suit: 'my_s', rev: 'my_r', mot: 'my_m', cat: `cat_${id}_` }[kind], bad = R.fxs.filter(f => f.id.startsWith(pre) && (f.mis || R.met[f.id] === false));
      now = compare(set, `これを${kind === 'cat' ? '空き枠に足す' : '付ける'}`, 'レベルなどはいまのまま、効果は発動した状態の値です。') + (bad.length ? `\n条件を満たさない効果：${bad.map(f => A.vText(f) + (f.mis ? `（${E.EL[f.mis]}属性が必要）` : `（${E.statName(f.need[0])}が不足）`)).join('、')}` : '');
    }
    return `**${KIND[kind]}「${n}」**\n${lines}\n${now}\n[[${sec}]] [[data-${kind}]]`;
  }
  const nm = (m, id) => id ? `「${m.get(String(id)).n}」` : '未掲載';
  function rec(id) {
    const r = A.rec(id), n = E.shortName(E.CM.get(id));
    return r[0] || r[1] || r[2] ? `**${n}のおすすめ装備**\n- 装備セット：${nm(E.SM, r[0])}\n- 啓示：${nm(E.RM, r[1])}\n- モーティヴ：${nm(E.MM, r[2])}${r[3].some(Boolean) ? `\n- 追記：${r[3].filter(Boolean).map(k => E.statName(k)).join('、')}` : ''}\nキャラを選んだときの初期値にも入っています。変えたあとは「このキャラをおすすめ構成に戻す」で戻せます。` : `**${n}のおすすめ装備は、まだ決まっていません。**\nそのため初期値も空欄にしています。`;
  }
  function chara(id) {
    const c = E.CM.get(id), n = E.shortName(c), al = A.last.fxs.filter(f => f.ally && f.from.startsWith(n));
    if (A.locked(id)) return `**${n}はまだ実装されていないため、選べません。**\n[[team]]`;
    const at = A.last.c.id === id ? '計算中のキャラです。' : al.length ? `味方として編成中で、次の効果を計算に入れています。\n${al.map(f => `- ${A.vText(f)}｜${f.from.replace(/^[^の・]*[の・]/, '')}｜${f.c}`).join('\n')}` : '計算するには、いちばん上の「計算するキャラ」か「味方」の枠を押して選びます。';
    return `**${n}（${E.EL[c.el]}・${c.role}・${c.cl}）**\n${at}\n${rec(id)}\n[[team]]${al.length ? ' [[fx]]' : ''}`;
  }

  /* ---- 答え：何に替えると伸びるか ---- 順位は app.js の rank（画面の「何を変えると伸びるか」と同じ計算） */
  const dif2 = v => (v < 0 ? '−' : '+') + Math.abs(v * 100).toFixed(2) + '%';
  const SLOT = { suit: ['装備セット', 'g', 'my_s'], rev: ['啓示', 'r', 'my_r'], mot: ['モーティヴ', 'm', 'my_m'], cat: ['触媒', 'c', ''], ally: ['味方', 't', ''], ench: ['追記', 'r', ''], train: ['育成', 'b', ''] };
  const KINDS = { train: /育|鍛え|素材|レベル|凸|心象深度|共感|研究|強化|(スキル|技)(から|を|は)?(先に|優先)?.{0,3}(上げ(る|れ|た)|優先|先)|上げる.{0,4}(スキル|技)/, ench: /追記|ステータス/, mot: /モーティヴ/, rev: /啓示/, cat: /触媒/, ally: /味方|誰|相性のいいキャラ|キャラ.*(入れ|組|合う|加え)|組ま|組む/, suit: /装備|セット/ };
  const UP = /(火力|ダメージ|威力|数値|期待値|数字|値|率|力)[^\d]{0,8}?(上|伸|増|出(?!し方?て|ど|所|典)|高[いくめ]|稼|盛|最大)|(上が|伸び|増え)る|強く|強い|強め|最強|最大|伸び|伸ば|火力(が|の)?(足り|不足|低|弱)|効率よく|弱い|弱すぎ|強化したい/;
  const PICK = /最も|どれ(?!くらい|ぐらい|だけ|ほど)|どの(?!くらい|ぐらい|程度|よう)|どいつ|何(?!%|倍|段|故|度|回|秒|者|も|で(?!も|伸|上|火))|誰|どっち|一番|最(強|適|大|高|良|善|優)|ベスト|べき|優先|選び方|おすすめ|もっと|より(も)?(強|良|いい|上|高|火力)|候補|順位|ランキング|tier|正解|(まま|これ|それ|今の.*)でいい|大丈夫|微妙|弱い|相性|狙|迷|悩|合う|合った|当たり|強さ|順に|並べ|火力比較|コツ|(強い|高い|出る|上がる|伸びる|増える|高くなる)(装備|セット|モーティヴ|啓示|触媒|味方|追記)|ほうがいい|方がいい|どうすれば/;
  /* 順位で答える質問か。答えるなら、比べるもの（kinds）と、見る技・条件を返す */
  function wants(q, force) {
    const up = UP.test(q), pick = PICK.test(q);
    if (!force) {
      if (/合わない|合ってない|合いません|合わん|ずれ|ズレ|違和感|おかし(?:い|く)|再現|なぜ|なんで|どうして|理由|原因|とは|って何(?![をがにかで])|って誰|意味|違い|違う|違っ|異な|間違|反映|無効|未達|効(い|か)?て?(い)?ない|発動し|保存|戻|リセット|作っ|秒間|分間|やり直|実戦|現実|記録|(?<!火力)比較(?!して)|変え(る)?前|前後|引き継|期待値(って|は何)/.test(q)) return null;
      if (/コンボ/.test(q) && (/作|合計を|合計.*(出|計算|見)|追加|足/.test(q) || !up && !Object.values(KINDS).some(r => r.test(q)))) return null; /* コンボの使い方の質問 */
      if (/どこ|どうやって|やり方|変え方|入れ方|付け方|外し方|設定(?!を?(変|見直))|入力|手動|にはどうす/.test(q) && !up) return null;
    }
    const names = nick(q), mine = names.filter(x => x[0] !== 'char'), who = names.find(x => x[0] === 'char'), star = /★\d|無課金|配布/.test(q) ? /無課金|配布/.test(q) ? 4 : +q.match(/★(\d)/)[1] : 0;
    let kinds = Object.keys(KINDS).filter(k => KINDS[k].test(q)), l = statsIn(q);
    if (kinds.includes('train') && !/レベルと|と(装備の研究|研究|レベル|凸)/.test(q) && kinds.length > 1) kinds = /育|レベル|凸|共感|研究/.test(q) ? ['train'] : kinds.filter(k => k !== 'train');
    if (kinds.includes('train')) kinds = ['train'];
    if (kinds.includes('ench') && kinds.length > 1) kinds = kinds.filter(k => k !== 'suit' && (k !== 'ench' || !/ステータス/.test(q)));
    if (!/味方/.test(q) && kinds.length > 1) kinds = kinds.filter(k => k !== 'ally');
    /* 名前が2つ以上なら、その中で比べる */
    const same = mine.filter(x => x[0] === (mine[0] || [])[0]); if (same.length > 1 && (pick || /比べ|比較|vs|差|と|か/.test(q))) return { kinds: [same[0][0]], vs: same, set: null, sel: aim(q) };
    if (mine.length && !force && (!pick || /効果|性能/.test(q) || !/より|一番|最|でいい|べき|まま|迷|悩/.test(q))) return null;
    if (mine.length) kinds = [mine[0][0]];
    if (who && who[1] !== A.last.c.id && !kinds.includes('ally')) return null; /* 別のキャラの装備は計算できないので「おすすめ」で答える */
    if (/効果|性能/.test(q) && !up && !/一番|最|どれ/.test(q)) return null;
    if (/(今|いま)の[^は]*(は|って)何$/.test(q)) return null;
    /* 「会心率はもっと上げるべき？」「攻撃力と会心率どっち」は追記の伸びで比べる */
    const LV = l.filter(x => A.enchIds.includes(x[0]) || x[0] === 'atk');
    if (!kinds.length && LV.length && /べき|どっち|優先|ほうがいい|方がいい|もっと|狙|どれ/.test(q)) return { kinds: ['ench'], stats: LV, sel: aim('') };
    if (!force && /おすすめ/.test(q) && !up && !kinds.some(k => /cat|ally|train/.test(k))) return null; /* 「おすすめ」はゲームエイトの掲載で答える */
    if (!force && !kinds.length && (!up || /\d/.test(q) || /ゲーム|実機|実際|本当/.test(q) || /(高い|大きい|強い)(の|ん|です|$)|高すぎ|どのくらい|どれくらい/.test(q))) return null;
    if (!force && kinds.length && !up && !pick) return null;
    if (!force && kinds.length && !pick && (given(q) || l.length && /\d/.test(q))) return null;
    const st = kinds.length === 1 && /suit|rev|mot|cat|ally/.test(kinds[0]) && l.find(x => !typeOf(q.replace(norm(x[1]), '')) || !/Dmg$/.test(x[0])) || null;
    return { kinds, sel: aim(q), set: pick ? given(q) : null, star, stat: st && /上|伸|増|高|盛|多/.test(q) ? st : null, mark: mine[0] };
  }
  /* 質問に技の名前 n が出てくるか。「パリィ」は短く、「特殊パリィ」「パリィ反撃」「パリィが必要な装備」などにも含まれるので、パリィそのものを指すときだけにする */
  const PARRY = /(?<!特殊|弱|強)パリィ(?!反撃|派生|動作|後|した|して|すると|できる|成功|(が|の)?必要|(と|や|か)?回避|の(後|あと|やり方|方法|コツ|タイミング))/;
  const says = (q, n) => n === 'パリィ' ? PARRY.test(q) : q.includes(n);
  const typeOf = q => typeIn(q.replace(/スキルレベル/g, ''));
  /* 質問に出てくる技。なければ、いま見ている技 */
  function aim(q) {
    const R = A.last, m = R.moves.filter(x => says(q, norm(x.m.n))).sort((a, b) => b.m.n.length - a.m.n.length)[0]; if (m) return m.m.id;
    if (/共振(?!効率|耐性|会心)/.test(q)) return '@res';
    const t = !/追記|育|レベル|どのスキル/.test(q) && typeOf(q), l = t ? R.moves.filter(x => t(x.m)).sort((a, b) => b.exp - a.exp) : [];
    return l.length ? l[0].m.id : /(この|表示中の?|選んで(い)?る|今の)技|単発/.test(q) ? cur() : main();
  }
  const selName = id => id === '@combo' ? `コンボ合計（${A.comboSize(A.last)}）` : nameOf(A.last, id), hold = set => Object.entries(set || {}).map(([p, v]) => change(p, v));
  const support = () => /支援|回復/.test(A.last.c.role) ? `\n${E.shortName(A.last.c)}は「${A.last.c.role}」です。ここで比べたのは本人のダメージだけなので、味方を強くする効果は順位に入っていません。味方のダメージで選ぶときは、「最適装備」のページを使います。` : '';
  /* 何を基準に比べたか。画面の比較欄と基準が違うときは、数字が違う理由も書く */
  function basis(w) {
    const l = combo(), o = [];
    if (w.sel === '@combo') o.push(`コンボの中身：${l.slice(0, 6).map(([x, n]) => `${x.m.n}×${A.tm(n)}`).join('、')}${l.length > 6 ? `、ほか${l.length - 6}種` : ''}`);
    if (w.sel !== A.sel) o.push(`画面の「何を変えると伸びるか」は、${A.sel === '@combo' ? 'コンボ合計' : `表示中の「${nameOf(A.last, A.sel)}」`}の値なので、数字が違います。${w.sel === '@combo' ? '画面下の「内訳・増減」で「結果欄も合計に」を押すと、そろいます。' : ''}`);
    if (w.sel === '@combo' && hasRes()) o.push(A.byHand() ? '共振は、手で入れた回数ぶんを、1人で溜めた場合の値で足しています。溜まりやすさによる回数の増加は、順位に入っていません。' : '共振は、溜まる量から自動で出した平均の回数ぶんを、1人で溜めた場合の値で足しています。');
    else if (w.sel === '@combo' && /共振/.test(A.last.c.role)) o.push('コンボの共振が0回になっているため、共振向けのものは実際より低く出ます。「技ごとのダメージ」の「共振の回数を自動に戻す」を押すか、＋で回数を入れてください。');
    if (!l.length) o.push('コンボに技を入れると、その合計で比べます。');
    return o.length ? '\n' + o.join('\n') : '';
  }
  /* 発動条件。満たしていないものは必要な値を出す */
  function cond(k, x) {
    const pre = SLOT[k][2] || (k === 'cat' ? `cat_${x.id}_` : ''); if (!pre) return '';
    const ok = new Set(), ng = new Set();
    for (const f of x.R.fxs) if (f.id.startsWith(pre)) { if (f.mis) ng.add(`${E.EL[f.mis]}属性用`); else if (x.R.met[f.id] === false) ng.add(`${E.statName(f.need[0])}不足`); else if (!f.fixed) ok.add(f.c + (f.m > 1 ? `×${f.m}` : '')); }
    return (ok.size ? `｜${[...ok].slice(0, 2).join('、')}` : '') + (ng.size ? `｜条件未達：${[...ng].join('、')}` : '');
  }
  /* 育成を1つ進めた場合。レベルは上限まで、ほかは1段階 */
  function train(sel, set) {
    const base = amount(run(set || {}), sel), o = [], add = (n, s) => { try { const R = run({ ...set, ...s }); o.push({ n, d: amount(R, sel) / base - 1, R }); } catch (e) { /* 選べない値 */ } };
    if (!base) return o;
    for (const [p, n, up] of [['lv', 'レベル', 0], ['con', '心象深度', 1], ['sk.basic', '基本攻撃のスキルレベル', 1], ['sk.skill', 'スキルのスキルレベル', 1], ['sk.ult', '必殺技のスキルレベル', 1], ['sk.chain', '奇襲のスキルレベル', 1], ['mot.lv', 'モーティヴのレベル', 0], ['mot.ref', 'モーティヴの共感', 1], ['all.lv', '装備レベル', 0], ['all.ra', '装備のレア度', 0], ['all.ref', '装備4つの研究段階', 1], ['rev.ra', '啓示のレア度', 0], ['rev.st', '啓示の研究段階', 1]]) {
      const e = inputOf(p); if (!e || e.selectedIndex < 0) continue; const os = [...e.options], i = up ? e.selectedIndex + 1 : 0; if (i >= os.length || i === e.selectedIndex) continue;
      add(`${n}を ${os[e.selectedIndex].textContent.split('（')[0]} → ${os[i].textContent.split('（')[0]}`, { [p]: os[i].value });
    }
    for (const [p, n] of [['nodes', 'ステータスノードを解放'], ['passive', 'パッシブを解放']]) { const e = inputOf(p); if (e && !e.checked) add(n, { [p]: true }); }
    return o.sort((a, b) => b.d - a.d);
  }
  const ASK = { suit: '火力が最も伸びる装備は？', rev: '火力が最も伸びる啓示は？', mot: '火力が最も伸びるモーティヴは？', cat: '火力が最も伸びる触媒は？', ally: '味方は誰を入れると伸びる？', ench: '追記は何を狙えばいい？', train: '次に何を育てればいい？' };
  const pickOf = (k, w) => k === 'train' ? train(w.sel, w.set) : A.rank(k, w.sel, hold(w.set));
  const title = (k, x) => k === 'ench' ? x.n : k === 'train' ? x.n : `「${x.n}」`;
  let last = null; /* 直前の順位の質問。「じゃあ啓示は？」「ほかには？」に使う */
  function pick(w, from = 0) {
    last = { w, from };
    const with_ = Object.entries(w.set || {}).map(([p, v]) => v === true ? 'ブレイク中' : `${label(inputOf(p))} ${shown(inputOf(p), p, v)}`).join('、'), head = `${selName(w.sel)}の期待値${with_ ? `（${with_}の場合）` : ''}`;
    if (w.kinds.length !== 1) return all(w, head);
    const k = w.kinds[0], [name, sec] = SLOT[k]; let l = pickOf(k, w);
    if (w.star) l = l.filter(x => k !== 'mot' || +E.MM.get(x.id).r === w.star);
    if (w.vs) return versus(k, l, w, head);
    if (w.stat) return byStat(k, l, w);
    const now = l.find(x => x.cur), off = Math.abs(l.base / l.shown - 1) > 5e-5, li = x => `- ${dif2(x.d)}：${x.n}${x.cur ? '（装備中）' : ''}${x.sub ? `｜${x.sub}` : cond(k, x)}`;
    const good = l.filter(x => !x.no && (Math.abs(x.d) > 5e-5 || x.cur)), top = good[0], more = good.slice(from, from + 5); if (l.none) return `**啓示が「なし」のため、追記は付けられません。**\n啓示を選ぶと、追記の伸びを比べられます。\n[[r]] [[?${ASK.rev}]]`;
    if (!top) return `**${name}を替えても、${head}は変わりません。**${basis(w)}${support()}\n[[${sec}]] [[?何を変えると伸びる？]]`;
    if (from) return more.length ? `**${name}の${from + 1}番目からです。**\n${more.map(li).join('\n')}\n${head}で比べています。\n[[cmp]]${good.length > from + 5 ? ' [[?ほかには？]]' : ''}` : `**${name}で伸びが出るものは、これで全部です。**\n[[cmp]]`;
    const ofStat = s => good.find(x => x.id === s[0] || s[0] === 'atk' && x.id === 'atkPct'), pair = (w.stats || []).map(s => [s, ofStat(s)]).filter(y => y[1]).sort((a, b) => b[1].d - a[1].d);
    const maxed = s => (l.full || []).some(n => n.startsWith(E.statName(s[0] === 'atk' ? 'atkPct' : s[0]) + ' ') && (s[0] !== 'atk' || /%$/.test(n))), way = x => ({ up: '最大まで上げると', add: '空き枠に最大で付けると' }[x.how] || `「${x.out}」と入れ替えると`);
    const lead = pair.length > 1 ? `${pair[0][0][1]}のほうが${pair[0][1].d > 0 ? '伸びます' : '下がり方が小さいです'}。${pair.map(([s, x]) => `${s[1]}は ${dif2(x.d)}`).join('、')} です。` : pair.length ? `${pair[0][0][1]}は、${way(pair[0][1])} ${dif2(pair[0][1].d)} で、${pair[0][1].d > 0 ? `追記の中では${good.indexOf(pair[0][1]) + 1}番目に伸びます` : 'いまより下がります'}。` : (w.stats || []).some(maxed) ? `${w.stats.filter(maxed).map(x => x[1]).join('と')}の追記はすでに最大で、これ以上は上がりません。` : top.cur ? `いまの「${top.n}」が、計算上は最も高い${name}です。` : top.d <= 5e-5 ? `いまより伸びる${name}はありません。` : { ench: `追記は「${top.n}」が最も伸びます。${way(top)} ${dif2(top.d)} です。`, train: `育成は「${top.n}」が最も伸びて ${dif2(top.d)} です。`, ally: `味方は「${top.n}」が最も伸びて ${dif2(top.d)} です。`, cat: `触媒は「${top.n}」が最も伸びて ${dif2(top.d)} です。` }[k] || `${name}は「${top.n}」に変えると、最も伸びて ${dif2(top.d)} です。`;
    const how = { suit: 'レベルと研究段階はそのまま、4部位ともそのセットに替え、', rev: '追記と研究段階はそのまま、', mot: 'レベルと共感はそのまま、', cat: '空き枠（なければ触媒1）に入れ、', ally: '空き枠（なければ味方1）に、心象深度なし・おすすめ装備で入れ、' }[k];
    const mark = w.mark && good.findIndex(x => x.id == w.mark[1]), rk = now && !top.cur ? good.indexOf(now) + 1 : 0, out = [];
    if (mark > 4) out.push(`「${w.mark[2]}」は${mark + 1}番目で ${dif2(good[mark].d)} です。`);
    if (rk > 5) out.push(`いまの「${now.n}」は${rk}番目です。`);
    if (w.stats) for (const s of w.stats) if (!ofStat(s) && !(maxed(s) && !pair.length)) out.push(maxed(s) ? `${s[1]}の追記は、すでに最大です。` : `${s[1]}は、比べている技には効きません。`);
    if (k === 'ench' && !w.stats && l.full.length) out.push(`すでに最大の追記：${l.full.join('、')}。`);
    if (k === 'ench' && A.last.S.critRate >= 1) out.push(`会心率はすでに ${pc(A.last.S.critRate)} で、100%を超えた分は無駄になります。`);
    if (off) out.push(`いまの${name}の効果に、「発動中の効果」で切っているものがあります。発動させた ${fmt(l.base)} を基準に比べています（いまの値は ${fmt(l.shown)}）。`);
    if (w.star && k === 'mot') out.push(`★${w.star}だけで比べました。`);
    out.push(k === 'ench' ? `追記を最大まで上げた場合の伸びです。${good.some(x => x.how === 'swap') ? '空き枠がないので、付いていない追記は入れ替えで比べています。' : ''}必殺技の溜まりやすさなど、ダメージに出ない効果は比べていません。` : k === 'train' ? '心象深度・スキルレベル・研究段階などは1段階、レベルとレア度は上限まで上げた場合です。必要な素材の量は考えていません。' : `${how}${name}の効果が、いまのものも含めて全部発動した場合の値です。ほかの効果は「発動中の効果」の設定のままです。条件が続かない効果は、実戦ではこれより低くなります。`);
    if (k === 'ally') out.push('1人ずつ、装備を変えずに入れた場合の比較です。空いた枠に入れる組み合わせを、全員の装備も選び直して比べるときは、「最適装備」の「ダメージが伸びる味方を探す」を使います。');
    const r = A.rec(A.last.c.id), g = { suit: nm(E.SM, r[0]), rev: nm(E.RM, r[1]), mot: nm(E.MM, r[2]) }[k];
    const extra = k === 'suit' && !w.mark ? ['rev', 'mot'].map(j => { const x = A.rank(j, w.sel, hold(w.set))[0]; return x && x.d > 5e-5 && !x.cur ? `- ${SLOT[j][0]}：「${x.n}」で ${dif2(x.d)}` : `- ${SLOT[j][0]}：いまのままが最も高い`; }) : [];
    return `**${lead}**\n${head}で比べた順位：\n${more.map(li).join('\n')}${extra.length ? `\n装備以外の枠：\n${extra.join('\n')}` : ''}\n${out.join('\n')}${basis(w)}${support()}${g && g !== '未掲載' ? `\nこれは計算上の順位です。おすすめ装備では${g}です。` : ''}\n${k === 'ally' ? '[[mates]] ' : ''}[[cmp]] [[${sec}]]${top.cur || !/suit|rev|mot|cat/.test(k) || top.d <= 5e-5 ? '' : ` [[?「${top.n.replace(/^★\d /, '')}」の効果は？]]`}${good.length > 5 ? ' [[?ほかには？]]' : ''}${extra.length ? ` [[?${ASK.rev}]]` : ''}`;
  }
  /* 枠ごとの1位をまとめて出す。kinds が空なら全部の枠 */
  function all(w, head) {
    const ks = w.kinds.length ? w.kinds : Object.keys(SLOT), o = ks.map(k => ({ k, x: pickOf(k, w)[0] })).filter(y => y.x).sort((a, b) => b.x.d - a.x.d), up = o.filter(y => y.x.d > 5e-5 && !y.x.cur), no = o.filter(y => !up.includes(y)).map(y => SLOT[y.k][0]);
    const three = Object.fromEntries(up.filter(y => /suit|rev|mot/.test(y.k)).map(y => [y.k, y.x.id])), n = Object.keys(three).length;
    if (!up.length) return `**${head}は、${no.join('・')}を1つ替えるだけでは伸びません。**${basis(w)}${support()}\n[[cmp]] [[?${ASK.train}]]`;
    return `**${head}は、${SLOT[up[0].k][0]}を変えるのが最も伸びます。**\nそれぞれの1位：\n${up.map(y => `- ${dif2(y.x.d)}：${SLOT[y.k][0]}${{ ench: y.x.how === 'swap' ? `の入れ替え（${y.x.out} → ` : 'を最大まで（', train: '（' }[y.k] || 'を'}${title(y.k, y.x)}${/ench|train/.test(y.k) ? '）' : y.k === 'ally' || y.k === 'cat' ? 'を追加' : 'に'}`.replace('味方を「', '味方に「').replace('触媒を「', '触媒に「')).join('\n')}${no.length ? `\n${no.join('・')}は、いまのままが最も高いです。` : ''}${n > 1 ? `\n${Object.keys(three).map(k => SLOT[k][0]).join('と')}を同時に替えると ${dif2(A.mix(three, w.sel, hold(w.set)))} です（伸びは単純な足し算になりません）。` : ''}\n替える枠の効果が、いまのものも含めて全部発動した場合の値です。必要な素材の量は考えていません。計算上の順位なので、おすすめ装備とは別です。\n1つずつではなく、組み合わせごと選ぶなら「最適装備」のページを使います。${basis(w)}${support()}\n[[gear]] [[cmp]] ${up.slice(0, 2).map(y => `[[?${ASK[y.k]}]]`).join(' ')}`;
  }
  function versus(k, l, w, head) {
    const o = w.vs.map(v => l.find(x => x.id == v[1])).filter(Boolean).sort((a, b) => b.d - a.d), out = w.vs.filter(v => !l.some(x => x.id == v[1])).map(v => `「${v[2]}」は、いまのキャラでは比べられません${k === 'mot' ? `（${E.MM.get(v[1]).cl}用）` : ''}。`);
    if (o.length < 2) return `**${out.join('')}**\n[[data-${k}]]`;
    const g = (1 + o[0].d) / (1 + o[1].d) - 1;
    return `**${g < 5e-5 ? 'どちらも同じ値です。' : `「${o[0].n}」のほうが ${dif2(g)} 高くなります。`}**\n${head}で、いまの設定からの変化：\n${o.map(x => `- ${dif2(x.d)}：${x.n}${x.cur ? '（装備中）' : ''}${cond(k, x)}`).join('\n')}\n${out.join('')}${SLOT[k][0]}の効果が全部発動した場合の値です。ほかの効果は「発動中の効果」の設定のままです。${basis(w)}${support()}\n[[${SLOT[k][1]}]] ${o.slice(0, 2).map(x => `[[?「${x.n.replace(/^★\d /, '')}」の効果は？]]`).join(' ')}`;
  }
  /* 指定したステータスが上がるもの */
  function byStat(k, l, w) {
    const [key, n] = w.stat, S0 = run(w.set || {}).S, v0 = S0[key] || 0, sh = v => /^(atk|hp|def)$/.test(key) ? fmt(Math.floor(v)) : E.FLAT.has(key) ? E.num(v, 1) : pc(v, 1);
    const o = l.map(x => ({ x, v: x.R.S[key] || 0 })).filter(y => y.v > v0 + 1e-9).sort((a, b) => b.v - a.v || b.x.d - a.x.d);
    if (!o.length) return `**いまより${n}が上がる${SLOT[k][0]}はありません。**\nいまの${n}は ${sh(v0)} です。\n[[stats]] [[data-${k}]]`;
    return `**${n}が最も上がる${SLOT[k][0]}は「${o[0].x.n}」で、${sh(v0)} → ${sh(o[0].v)} です。**\n${o.slice(0, 5).map(y => `- ${sh(y.v)}：${y.x.n}${cond(k, y.x)}｜ダメージは ${dif2(y.x.d)}`).join('\n')}\nダメージは、${selName(w.sel)}の期待値の変化です。${n}が最も上がるものが、最も強いとは限りません。${basis(w)}\n[[stats]] [[${SLOT[k][1]}]] [[?${ASK[k]}]]`;
  }
  function best(q) {
    const R = run(given(q) || {}), l = [...R.moves.map(x => [x.m.n, x.exp, TYPE[x.m.t], x.m.id]), [nameOf(R, '@res'), R.res.exp, '共振', '@res']].filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    return `**期待値が最も高い技は「${l[0][0]}」で、${fmt(l[0][1])} です。**\n${l.slice(0, 5).map(x => `- ${fmt(x[1])}：${x[0]}（${x[2]}）`).join('\n')}\n1回あたりの値です。使える頻度や動作の長さは入っていないので、時間あたりの火力の順とは限りません。\n[[moves]] [[?「${l[0][0]}」の計算は？]]`;
  }
  /* 「じゃあ啓示は？」「ほかには？」のような続きの質問 */
  function follow(q) {
    if (!last) return '';
    if (/^(ほか|他|続き|次|もっと)(に|の|は|も)?(は|も|ある|見せて|見たい|教えて|ない)*$/.test(q)) return last.w.kinds.length === 1 && !last.w.vs && !last.w.stat ? pick(last.w, last.from + 5) : '';
    const m = q.match(/^(じゃあ|では|それなら|なら|あと|で)?(装備|セット|啓示|モーティヴ|触媒|味方|追記|育成)(は|だと|なら|の場合は|ならどう|はどう)$/); if (!m || last.w.vs) return '';
    return pick({ ...last.w, kinds: [{ 装備: 'suit', セット: 'suit', 啓示: 'rev', モーティヴ: 'mot', 触媒: 'cat', 味方: 'ally', 追記: 'ench', 育成: 'train' }[m[2]]], stat: null, stats: null, mark: null, star: 0 });
  }

  /* ---- 答え：設定の仕方 ---- */
  const HOW = { b: 'レベル、心象深度（凸）、ステータスノード、パッシブを、ゲームの育成状況に合わせます。', sk: '4種のスキルレベルを合わせます。通常攻撃・チャージ攻撃・致命攻撃と、反撃・追撃は、「基本攻撃」のレベルを使います。', m: '付けているモーティヴ、レベル、共感（重ねた数）を合わせます。', g: '4部位をまとめて選ぶか、部位ごとに選びます。4部位が同じセットのときだけ、セット効果が入ります。',
    r: '啓示、レア度、研究段階と、付いている追記4つを合わせます。', c: '使っている触媒を3つまで選びます。', t: '味方の枠を押すと、3人まで続けて選べます。「決定」を押すと、おすすめ装備で入ります。心象深度や装備は、そのあと変えられます。', fx: '条件付きの効果を、1つずつオン・オフします。重なるものは個数を選びます。初期状態は全部最大の理想条件です。',
    e: '「プリセット」で相手を選ぶか、防御力と耐性を直接入れます。「攻撃力+30%」は仮想実験の長期課題の最初の60秒だけなので、それ以外ではオフにします。ブレインストーミングの効果は期間ごとに変わるため、「手動補正」か敵の耐性に入れます。', x: '設定欄にない効果を足します。ゲームの値と差があるときは、差の分だけ入れます。マイナスも入れられます。', z: '全キャラの装備だけをおすすめに戻すか、保存データをすべて消すかを選べます。直後なら「元に戻す」が使えます。' };
  const WORD = { b: /心象深度|凸|ノード|パッシブ|キャラ(クター)?の?レベル|限界突破|^レベル/, sk: /スキルレベル|技のレベル|天賦/, m: /モーティヴ|モーティブ|武器|共感/, g: /装備|セット|部位|首飾り|アクセ/, r: /啓示|追記|(?<!装備の)研究/, c: /触媒/, t: /味方|編成|パーティ|サポーター/, fx: /発動中|効果|バフ|スタック/, e: /敵|ボス|耐性|防御|プリセット|仮想実験|長期課題|ブレインストーミング|環境|ブレイク|防御損耗/, x: /手動|補正|直接入力/, z: /リセット|初期化|消去/ };
  function setting(k) {
    const d = secOf(k), f = k === 'g' ? [] : [...d.querySelectorAll('[data-p]')].filter(e => k !== 't' && value(e) !== '空欄').slice(0, 9);
    return `**「${secName(d)}」で設定します。**\n${HOW[k] || ''}${f.length ? `\nいまの値：\n${f.map(e => `- ${label(e)}：${value(e).split('：')[0]}`).join('\n')}` : `\nいまの設定：${d.querySelector('summary span').textContent}`}\n[[${k}]]${k === 't' ? ' [[team]]' : ''}`;
  }
  /* 欄の名前か、言い換え（WORD）のうち、いちばん長く一致したものの欄 */
  function field(q) {
    const c = inputs().map(e => [e.closest('details.sec').dataset.k, norm(label(e).replace(/（.*/, ''))]).filter(([, n]) => n.length > 1 && (q.includes(n) || n === '基本攻撃' && q.includes('通常攻撃'))).map(([k, n]) => [k, n.length]);
    for (const k in WORD) { const m = q.match(WORD[k]); if (m) c.push([k, m[0].length + .5]); }
    return (c.sort((a, b) => b[1] - a[1])[0] || [])[0];
  }

  /* ---- 答え：仕様の文章を探す ---- */
  function chunks() {
    const o = [];
    for (const b of [...$('rules').querySelectorAll('.band'), $('sources').querySelector('.band')]) { let c; b.querySelectorAll('h2,h3,p,li').forEach(e => { if (/^H/.test(e.nodeName)) o.push(c = { h: e.textContent, id: b.id || (b.closest('#sources') ? 'sources' : 'rules'), t: [] }); else if (c) c.t.push(text(e)); }); }
    return o;
  }
  const terms = q => [...new Set(q.match(/[一-龠々]+[ァ-ヶー]+|[一-龠々]{2,}|[ァ-ヶー]{2,}/g) || [])].filter(w => !/^(計算|計算式|キャラ|火力|実際|一番|最強|味方|戦闘|画面|設定|方法|仕組|意味|説明|違|何|ダメージ|ゲーム|教|場合|数値)$/.test(w));
  function rule(q, min = 1) {
    const ws = terms(q); if (!ws.length) return '';
    const best = chunks().map(c => ({ c, s: ws.reduce((a, w) => a + (norm(c.h).includes(w) ? 4 : 0) + (c.t.some(t => norm(t).includes(w)) ? 1 : 0), 0) })).sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < min) return '';
    const hit = best.c.t.filter(t => ws.some(w => norm(t).includes(w))), out = []; let n = 0;
    for (const t of hit.length ? hit : best.c.t) if (n < 260) { out.push(t); n += t.length; }
    return `**${best.c.h}**\n${out.join('\n')}\n[[${best.c.id}]]`;
  }

  /* 名前と、1つに決まる略称（「王権」など） */
  const VAGUE = /^(装備|啓示|触媒|効果|追記|モーティ.|武器|段階|おすすめ|謎|時代|守護者|シンデレラ|共振|必殺技|火力)/;
  function nick(q) {
    const h = named(q); let r = q; h.forEach(x => { r = r.replace(norm(x[2]), ' '); });
    for (const w of terms(r).filter(w => !VAGUE.test(w))) { const l = NAMES.filter(x => norm(x[2]).includes(w)); if (l.length === 1 && !h.includes(l[0])) h.push(l[0]); }
    return h;
  }
  /* 名前の一部だけが入っている質問（「王権の装備」など） */
  function partial(q) {
    const ws = terms(q).filter(w => !/^(装備|啓示|触媒|効果|追記|モーティ.|武器|段階|おすすめ|謎|時代)/.test(w)), h = NAMES.filter(x => ws.some(w => norm(x[2]).includes(w)));
    return h.length === 1 ? item(...h[0]) : h.length > 1 && h.length < 6 ? `**どれのことですか？**\n${h.map(x => `[[?${KIND[x[0]]}「${x[2]}」の効果は？]]`).join(' ')}` : '';
  }

  /* 効果の文章に出てくる言葉（「黒いネコ」など）を、説明文から探す */
  function inData(q) {
    const X = window.SPITEM, all = X.ALL.filter(x => x[0] !== 'ench').map(([k, id]) => ({ k, n: X.nameOf(k, id), t: X.told(k, id) })), hit = (x, w) => [x.n, ...x.t].some(t => norm(t).includes(w));
    const w = terms(q).find(w => all.some(x => hit(x, w))); if (!w) return '';
    const l = all.filter(x => hit(x, w));
    return `**「${w}」が効果に出てくるもの（${l.length}件）**\n${l.slice(0, 4).map(x => { const h = x.t.filter(t => norm(t).includes(w)); return `- ${x.n}：${(h.length ? h : x.t).join(' ／ ')}`; }).join('\n')}\n[[data-${l[0].k}]]`;
  }

  /* ---- 答え：キャラ名・技名つきの質問 ---- 計算中のキャラなら計算の説明、ほかのキャラなら倍率と選び方を答える（ほかのキャラの値を、いまのキャラの値で答えない） */
  const OTHER = /装備|セット|啓示|モーティヴ|触媒|味方|追記|おすすめ|育|優先|レベル|上げ|凸|心象|付け|設定|どこ|変え|合う|合わない|相性|違|ずれ|なら|たら|\d{3,}|%/;
  function owner(q) {
    const c = SP.chars.find(c => q.includes(norm(E.shortName(c)))); if (c) return [c, q.replace(norm(E.shortName(c)), '')];
    return q.includes('探偵') ? [E.CM.get(/^100[12]$/.test(A.last.c.id) ? A.last.c.id : '1001'), q.replace('探偵', '')] : null;
  }
  const bare = m => norm(m.n.replace(/（.*/, ''));
  /* 質問に出てくる技。正式な名前、かっこの前まで、名前の一部、技の種類の順に探す */
  function movesIn(c, q, loose) {
    const long = f => { const l = c.mv.filter(m => says(q, f(m))), n = Math.max(0, ...l.map(m => f(m).length)); return l.filter(m => f(m).length === n); };
    let l = long(m => norm(m.n)); if (!l.length || l.some(m => bare(m) === norm(m.n))) { const b = long(bare); if (b.length && !(l.length && bare(l[0]).length >= bare(b[0]).length && l.some(m => /（/.test(m.n)))) l = b; }
    if (l.length || !loose) return l;
    if (/長押し/.test(q)) l = c.mv.filter(m => m.n.includes('長押し')); if (l.length) return l;
    const w = q.replace(/(って|とは|は)?(何|いくつ|どのくらい|どれくらい|どう|なぜ|なんで).*$|(を|が)?(教え|知りた|見た|出し).*$/, '').replace(/^の|の?(ダメージ|倍率|威力|火力|計算|数値|ヒット数|内訳)+(は|って)?$|(は|って|とは)$/g, '');
    if (w.length > 1 && !Object.values(TYPE).includes(w)) l = c.mv.filter(m => norm(m.n).includes(w)); if (l.length) return l;
    const t = typeIn(q); return t ? c.mv.filter(t) : [];
  }
  const quote = n => n.includes('「') ? n : `「${n}」`;
  const power = m => m.h.reduce((a, h) => a + SP.arr[h[1]][7] * h[2], 0);
  const spec = m => { const n = m.h.reduce((a, h) => a + h[2], 0); return `- ${m.n}：${pc(power(m))}${m.h.some(h => h[3] !== undefined) ? '＋固定値' : ''}${n > 1 ? `（${n}ヒットの合計）` : ''}`; };
  const away = (c, l, head) => `**${head}**\nいま計算しているのは${E.shortName(A.last.c)}なので、ダメージの代わりに倍率を出します（${l.every(m => E.LV[m.t] === E.LV[l[0].t]) ? { basic: '基本攻撃', skill: 'スキルの', ult: '必殺技', chain: '奇襲' }[E.LV[l[0].t]] : '4種のスキル'}レベルが8のとき）。\n${l.slice(0, 8).map(spec).join('\n')}${l.length > 8 ? `\nほか${l.length - 8}種` : ''}\nダメージを見るには、いちばん上の枠で${E.shortName(c)}を選んでから、もう一度聞いてください。\n[[team]]`;
  function skill(q) {
    const o = owner(q), me = A.last.c, all = o ? [o[0]] : SP.chars; /* 技名の中の数字や言葉（「研究結果300」など）は、ほかの質問の印とみなさない */
    if (OTHER.test(all.flatMap(c => c.mv).map(m => norm(m.n)).sort((a, b) => b.length - a.length).reduce((a, n) => a.replace(n, ''), q))) return '';
    if (!o) { /* キャラ名がなく、いまのキャラにない技名なら、その技を持つキャラを答える */
      const part = m => m.n.replace(/（.*/, '').split(/[・「」]/).map(norm).filter(w => w.length > 3 && !Object.values(TYPE).includes(w));
      if (movesIn(me, q).length || me.mv.some(m => part(m).some(w => q.includes(w)))) return '';
      const l = SP.chars.filter(c => !A.locked(c.id)).map(c => { const s = movesIn(c, q).filter(m => bare(m).length > 3 && !Object.values(TYPE).includes(bare(m))); return [c, s.length ? s : c.mv.filter(m => part(m).some(w => q.includes(w)))]; }).filter(x => x[1].length);
      return !l.length || l.length > 3 ? '' : l.map(([c, m]) => away(c, m, `${quote(m[0].n.replace(/（.*/, ''))}は${E.shortName(c)}の技です。`)).join('\n');
    }
    const [c, r] = o; if (A.locked(c.id)) return '';
    if (/(一番|最も|最強|最大|どの|どれ|強い|高い|痛い).*(技|攻撃|スキル|火力|ダメージ)|(技|攻撃|スキル).*(一番|最も|最強|どれ|何)/.test(r)) return c === me ? best(r) : away(c, c.mv.slice().sort((a, b) => power(b) - power(a)).slice(0, 5), `${E.shortName(c)}の、倍率が高い技`);
    const n = E.shortName(c), l = movesIn(c, r, true);
    if (!l.length) { /* 「〜の共振」「〜の攻撃力」 */
      const s = statsIn(r)[0], rest = r.replace(s ? norm(s[1]) : '共振', '');
      if (!/^の?(ダメージ|倍率|計算)?(は|を|って|とは|いくつ|どのくらい|どれくらい|何|教えて|知りたい|見たい)*$/.test(rest) || !s && !r.includes('共振')) return '';
      if (c === me) return s ? stat(s) : explain('@res') + ' [[rules-res]]';
      const e = E.RES[c.el]; return s ? `**${n}の${s[1]}は、${n}を選ぶと「最終ステータス」に出ます。**\nいま計算しているのは${E.shortName(me)}です。\n[[team]]` : `**${n}が起こす共振は「${e.n}」（${E.EL[c.el]}）です。**\n倍率は合計で ${pc(e.h.reduce((a, b) => a + b, 0))} です。いま計算しているのは${E.shortName(me)}なので、ダメージはいちばん上の枠で${n}を選ぶと出ます。\n[[team]] [[rules-res]]`;
    }
    if (c !== me) return away(c, l, `${E.shortName(c)}の${l.length === 1 ? quote(l[0].n) : '技'}`);
    if (l.length === 1) return explain(l[0].id);
    return `**${E.shortName(c)}の当てはまる技（${l.length}種）**\n${l.slice(0, 8).map(m => find(A.last, m.id)).map(x => `- ${x.m.n}：期待値 ${fmt(x.exp)}（非会心 ${fmt(x.non)}、会心 ${fmt(x.crit)}）`).join('\n')}\n${l.slice(0, 3).map(m => `[[?「${m.n}」の計算は？]]`).join(' ')}\n[[moves]]`;
  }
  /* キャラの効果に付いた名前（「ほろ酔い」など） */
  const MARK = SP.chars.flatMap(c => { const seen = new Set(); return [0, 6].flatMap(con => E.effects({ char: c.id, con, passive: 1, mot: {}, gear: [{}, {}, {}, {}], rev: { add: [] }, cats: [], allies: [], fx: {} }).map(f => ({ ...f, deep: con }))).filter(f => !seen.has(f.id) && seen.add(f.id)).flatMap(f => [...f.c.matchAll(/「([^」]+)」|（([^）]+)）/g)].map(m => [norm(m[1] || m[2]), c, f])); }).filter(x => x[0].length > 2 || x[0] === '泥酔');
  function mark(q) {
    const l = MARK.filter(x => q.includes(x[0]) && !A.locked(x[1].id)); if (!l.length) return '';
    const c = l[0][1], n = E.shortName(c), on = A.last.c === c || A.last.fxs.some(f => f.ally && f.from.startsWith(n + 'の'));
    return `**${n}の効果です（心象深度なしの値）。**\n${[...new Set(l.filter(x => x[1] === c).map(([, , f]) => `- ${A.vText(f)}｜${f.c}${f.d ? `｜${f.d}秒` : ''}｜${A.target[f.s]}${f.deep ? '｜心象深度が必要' : ''}`))].slice(0, 5).join('\n')}\n${on ? '「発動中の効果」でオンとオフを切り替えられます。\n[[fx]]' : `${n}を計算するキャラか味方に選ぶと、「発動中の効果」に出ます。\n[[team]]`}`;
  }

  /* 1周の手順。名前が出たキャラ、なければ計算中のキャラ */
  function rotation(q) {
    const h = named(q).find(x => x[0] === 'char'), id = h ? String(h[1]) : A.last.c.id, r = SPX.rot[id], n = E.shortName(E.CM.get(id));
    if (!r) return `**${n}のローテーション例は、まだありません。**\n「技ごとのダメージ」の右端の＋で、技を1つずつ足せます。\n[[moves]]`;
    return `**${n}のローテーション例（1周分）です。**\n${r.l.map(x => `- ${x.t ? `${x.t}：` : ''}${x.o}`).join('\n')}\n${id === A.last.c.id ? '' : `${n}を計算するキャラに選んでから、`}「技ごとのダメージ」の「この例をコンボに入れる」を押すと、合計が出ます。攻略サイトや動画をもとに組んだ一例で、いちばん強い手順とは限りません。\n自分の順番で計算するときは、「最適装備」の「使う技」で「自分で決める」を押し、「技の順番も決める」をオンにします。[[gear]]\n${id === A.last.c.id ? '' : '[[team]] '}[[moves]]`;
  }

  /* ---- 質問の型 ---- 上から順に試す。k＝型の名前（tests/questions.txt と対応）、ex＝言い回しの例。どの型にも当てはまらない質問は、例文に近い型で答える */
  const TOPICS = [
    { k: 'pick', t: '', re: /./, a: follow },
    { k: 'calc', t: '', re: /./, a: skill },
    { k: 'contact', t: '問い合わせ先は？', ex: ['作った人に連絡したい', 'バグを報告したい', '要望を送りたい'], re: /問い?合わ?せ|連絡(先|し|を|方法)|報告|要望|(バグ|不具合|間違い|ミス).*(伝え|教え|知らせ|送)|ツイッター|twitter/, a: () => '**Xの @silverpalaceX で受け付けています。**\nDM、返信、@silverpalaceX を付けた投稿のどれでも送れます。書いてほしいことは、下のボタンの先にまとめています。[[sources-contact]]' },
    { k: 'twice', t: '同じ啓示を2人が付けたら重なる？', ex: ['味方と同じ装備セットの効果は2回入る？', '同じ啓示は重複する？', 'スキルレベルの追記は重なる？'], re: /(同じ|2人|二人|両方).*(重な|重複|2回|2人|二人|2つ|被)|重複|重なる|重なり/, a: q => { const m = mark(q); return m ? m.replace(/\n- /, '\n名前の違う効果どうしは、両方を計算に入れます。\n- ') : (/啓示|装備|セット|触媒|効果|レベル|追記/.test(q) ? '**味方全体に効く同じ啓示・装備・触媒を2人が付けても、1人分だけ計算します。**\nゲームで本当に1人分かは、まだ確かめていません。\n別の名前の効果どうしは、両方を計算に入れます。\n追記は、同じものを2つ付けても1つ分です。「4種のスキルレベル」と個別のスキルレベルは別の追記なので合計します（実機で確認済み）。\n[[fx]] [[sources]]' : ''); } },
    { k: 'share', t: '結果を画像で保存・共有するには？', ex: ['スクショの代わりに画像がほしい', 'SNSに載せたい', '友達に結果を送りたい'], re: /画像|スクショ|スクリーンショット|シェア|共有|sns|ツイート/i, a: () => '**「画像で保存・共有」を押すと、結果が1枚の画像になります。**\n「最適装備」では結果の下、「計算機」では大きな数字の下にあります。装備、技、味方、敵の設定も入ります。\n- スマホで画像つきの投稿をするときは「画像を共有する」を押し、次の画面でXなどのアプリを選びます。画像が付かないアプリでは、画像を保存してから送ってください。\n- PCでは「画像をコピーしてXを開く」を押し、投稿画面で貼り付けます（WindowsはCtrl+V、Macは⌘+V）。\n- どちらも出ないブラウザでは、画像を保存してから投稿してください。\n[[gear]] [[hero]]' },
    { k: 'find', t: '効果の言葉から装備を探すには？', ex: ['装備を検索したい', '説明文を全部読みたい', '啓示の説明はどこで見られる？'], re: /検索|説明文|全文|説明.*(どこ|読|見)|(言葉|名前|効果)(で|から).*(探|調べ)/, a: q => /最適|組み合わせ|コンボ/.test(q) ? '' : '**「検索」のページで、名前や効果の言葉から探せます。**\nモーティヴ・装備セット・啓示・触媒・追記が対象です。空白で区切ると、全部を含む物だけに絞ります。\n- 例：「シールド」「チーム全員 攻撃力」「会心 英雄」\n- 出てきた物を押すと、ゲーム内の説明文、ステータス、計算機での扱いが出ます。\n- 「最適装備」と「計算機」に出てくる装備も、名前か「性能」を押すと同じ画面が出ます。\n言葉を入れなければ、全部を種類ごとに並べます。\n[[data]]' },
    { k: 'mates', t: '味方の候補をランキングで見るには？', ex: ['編成ランキングを見たい', 'ダメージが伸びる味方を探すには？', '最強の編成を探したい', '推しのサポートを主力にした編成を探したい', '「強くしたいキャラ」って何？', '候補の条件を変えるには？', '使う技を変えるとランキングも変わる？'], re: /ランキング.*(更新|変わ)|味方.*(ランキング|順位|探|調べ|一覧)|(ランキング|順位).*味方|最(強|高)の?味方|強くしたいキャラ|候補の(条件|凸)/, /* 「編成」「パーティー」は、plain で「味方」に変わっている */ a: () => `**「最適装備」の「ダメージが伸びる味方を探す」で、空いた枠に入れる味方をランキングで出します。**\n使いたいキャラを1〜3人選んでから開くと、計算が始まります。編成ごとに、全員の装備も選び直して比べます。\n「目的」で、何を大きくするかを選びます。\n- 「◯◯を強くする」：主力や推しが決まっているとき。入れる味方のダメージは数えません。\n- 「火力役と制圧役の合計を伸ばす」：2人以上で攻めるとき。入れる味方のダメージも足します。\n2人以上選んでいるときは、「強くしたいキャラ」で、だれのダメージを大きくするかを替えられます。支援役や回復役も選べます。\n持っていないキャラは「持っていないキャラを外す」で、必ず入れる役割と候補の凸の数は「候補の条件を変える」で直します。\n「凸の数」「使う技」「くわしい条件」を変えると、ランキングも自動で更新されます。支援役や回復役をアタッカーとして使うなら、「使う技」の「自分で決める」で回数を増やしてください。最初は、サポート用の短い1周です。\n編成を選択することで、全員分の装備を確認できます。\n比べるのは、「ローテーション例」1周分の合計ダメージです。かかる時間は計算に入らないので、DPSで見た最適編成とは限りません。回復量、シールド量、ブレイクの早さも比べていません。\n[[mates]] [[?味方は誰を入れると伸びる？]]` },
    { k: 'gear', t: '最適な装備の組み合わせを探すには？', ex: ['コンボに合う装備を探したい', '装備の組み合わせを自動で選んで', '最適装備を探して', '4人全員の装備を選んで', 'サポートをアタッカーにして装備を選びたい'], re: /最適装備|(支援|回復|サポ).*(アタッカー|主力|火力役)|(全員|4人|四人|パーティ|編成|味方).*装備.*(選|決|考|まとめ)|探(す|し(?!てる|ている)|せ|索)|(装備|啓示|モーティヴ|最適|最強|一番).*組み合わせ|組み合わせ.*(装備|啓示|モーティヴ|最適|最強|一番)/, a: () => { const s = window.SPFIND, y = s && s.shown && s.shown.id === A.last.c.id && s.shown.all.best, c = E.shortName(A.last.c); return `**「最適装備」のページで、キャラを選ぶだけです。**\nモーティヴ・装備・啓示・追記・触媒の組み合わせを調べて、ダメージがいちばん大きくなる一式を出します。${y ? `\n${c}の答え：${y.mot ? `${E.MM.get(y.mot).n}、` : ''}${y.suit ? E.SM.get(y.suit).n : '部位ごとに別のセット'}、${E.RM.get(String(y.rev)).n}` : ''}\n- 使う技は、最初はローテーション例の1周分です。「自分で決める」で回数を変えられます。\n- ローテーションを決めて厳密に比べたいときは、「この順番で計算する」か「技の順番も決める」をオンにすると、順番も見て計算します。大まかに装備を知りたいときは、オフのままにしてください。\n- 持っていない物は、枠ごとの「持っていないとき」から、持っている物を押します。残りを選び直します。\n火力役と制圧役は、本人のダメージ（共振も入ります）で選びます。支援役と回復役は、味方に火力役か制圧役がいれば、その人たちのダメージの合計で選びます。味方の装備は、ページに出ている物で固定します。「全員の装備を調べる」を押すと、火力役と制圧役のダメージの合計で、全員の装備をまとめて選びます。支援役や回復役に火力を出させるときは、「くわしい条件」の「強くしたいキャラ」でオンにします。敵の設定と、ブレイク中かどうかも、「くわしい条件」で変えられます。効果が切れる時間と、回復量は見ません。\n[[gear]] [[?おすすめの装備は？]]`; } },
    { k: 'reso', t: '共振は何回起きる？', ex: ['共振の回数はどう決まる？', '共振ゲージはどのくらい溜まる？', '共振が起きるのは何回目？'], re: /共振.*(何回|回数|頻度|溜|貯)|ゲージ/, a: q => /どこ|設定|変え|入力|装備|啓示|モーティヴ|触媒|伸び/.test(q) ? '' : resoTimes() },
    { k: 'base', t: '基本攻撃と通常攻撃の違いは？', ex: ['基本攻撃って何？', 'パリィ反撃は通常攻撃に入る？'], re: /基本攻撃|通常攻撃/, a: q => !/レベル|lv/.test(q) && (/基本攻撃.*通常攻撃|通常攻撃.*基本攻撃/.test(q) && /違|差|同じ|関係/.test(q) || /(基本|通常)攻撃(とは|って(何|どういう|どんな)|は何|に(入|含)|の(意味|種類|中身))/.test(q) || /(パリィ|反撃|追撃|致命攻撃|チャージ攻撃)(は|も|って)(基本|通常)攻撃/.test(q)) ? '**基本攻撃は、通常攻撃・チャージ攻撃・パリィ・パリィ反撃・回避反撃・追撃・致命攻撃をまとめた、ゲーム内の分類です。**\n通常攻撃は、その中の、段数の決まった連続攻撃（「通常攻撃1段目」など）です。シンデレラの焼入れ状態の連続攻撃も、通常攻撃です。\n基本攻撃に入る技は、どれも「基本攻撃」のレベルで伸びます。\n[[sk]]' : '' },
    { k: 'best', t: 'どの技が一番強い？', ex: ['一番ダメージが出る技は？', '火力が高い攻撃はどれ？', '主力の技は？'], re: /技(?!種)|攻撃(?!力)|スキル(?!レベル)/, a: (q, f) => f || PICK.test(q) && /(どの|どれ|一番|最|何).*(技|攻撃(?!力)|スキル)|(技|攻撃(?!力)|スキル)(は|って|で)?.*(どれ|一番|最強|何)/.test(q) && !/装備|モーティヴ|啓示|触媒|味方|追記|誰|上げる|上げれ|上げた|優先|育|強化|レベル|から|(必殺技|スキル|通常攻撃|奇襲)(の)?(火力|ダメージ|を)/.test(q) ? best(q) : '' },
    { k: 'tier', t: 'どのキャラが一番強い？', ex: ['最強キャラは？', 'キャラランキング', '誰が一番強い？'], re: /(どのキャラ|誰).*(強|火力|最)|強いキャラ|キャラの強さ|最強の?キャラ|キャラ.*(最強|ランキング|ランク|一番|順位)|一番.*キャラ/, a: (q, f) => !f && /入れ|組|合う|味方|相性|加え|装備|啓示|モーティヴ/.test(q) ? '' : '**キャラどうしの強さは比べられません。**\n出せるのは技1回ごとのダメージで、技を使える頻度、動作の長さ、味方の強化や回復の価値は計算に入っていないためです。\nいまのキャラと組んだときの伸びなら、順位を出せます。\n[[?味方は誰を入れると伸びる？]] [[?どの技が一番強い？]] [[team]]' },
    { k: 'pick', t: '何を変えると伸びる？', ex: ['火力を上げたい', 'もっと強くしたい', '火力が最も伸びる装備は？', '装備は何がいい？', 'どの啓示が合う？', '武器はどれが正解？', '誰と組ませる？', '触媒は何を入れる？', '追記は何を狙う？', '何を育てればいい？', '装備の候補を出して'], re: /./, a: (q, f) => { const w = wants(q, f); return w ? pick(w) : ''; } },
    { k: 'miss', t: 'ゲームで出るダメージと合わない', ex: ['ゲームと数値が違う', '実機より低い', '計算が間違ってる気がする', 'なんか数字が変', 'ゲーム内の表記と食い違う'], re: /合わない|合ってない|合いません|一致し(ない|ません)|ずれ|ズレ|おかし(い|く)|違和感|再現でき|(ゲーム|実機|実際|本当).*(違|異な|低|高)|(違|異な).*(ゲーム|実機|実際)|\d{3,}[^、。]*(出た|出る|出ました|表示)/, a: q => { const m = q.replace(/(\d)万(\d*)/g, (_, a, b) => +a * 1e4 + +(b || 0)).match(/\d{3,}/); return `**ゲームで出た数値から、設定の違いを探します。**\nまず、上の大きな値は会心をならした平均なので、ゲームの表示とは一致しません。比べるのは非会心か会心の値です。\n下に入れると、効果の有無や敵の設定を変えて計算し、同じ値になる設定を探します。\n[[form:${m ? m[0] : ''}:${/非会心|会心(で|じゃ)?な/.test(q) ? 'n' : /会心/.test(q) ? 'c' : ''}]]`; } },
    { k: 'reset', t: '設定をおすすめや初期状態に戻すには？', ex: ['設定を元に戻したい', '最初からやり直したい', '全部消したい', 'デフォルトに戻す'], re: /やり直|戻す|戻し|リセット|初期化|初期状態|データを?消/, a: () => `**「すべての設定をリセット」で、最初の状態に戻せます。**\n「最適装備」では条件のいちばん下、計算機では設定欄のいちばん下にあります。選んでいるキャラと味方は、そのままです。\n計算機では、一部だけも戻せます。\n- このキャラだけ：「このキャラをおすすめ構成に戻す」\n- 全キャラの装備だけ：「全キャラの装備をおすすめに戻す」\nどれも確認の画面が出て、直後なら「元に戻す」で取り消せます。\n[[z]] [[gear]]` },
    { k: 'rec', t: 'おすすめの装備は？', ex: ['おすすめ構成を教えて', 'テンプレ装備は？', 'みんな何を使ってる？', '推奨構成は？'], re: /おすすめ|テンプレ|最適|最強|何を装備|装備すれば|(何|どれ)が(いい|合う)|どの(装備|啓示|モーティ|セット)/, a: q => { const c = named(q).find(x => x[0] === 'char'), odd = terms(q).some(w => !/おすすめ|構成|設定|初心者|向|装備|啓示|モーティ|ヴ|追記|テンプレ|ゲームエイト|最|推奨|方法|味方|組/.test(w)); if (!c && odd) return ''; const id = c ? c[1] : A.last.c.id; return rec(id) + (id === A.last.c.id ? '\n計算上の伸びとは別です。伸びの順位は、下の質問で出せます。\n[[gear]] [[g]] [[sources]] [[?火力が最も伸びる装備は？]] [[?何を変えると伸びる？]]' : `\n伸びの順位は計算中のキャラでしか出せません。${E.shortName(E.CM.get(id))}に切り替えてから聞いてください。\n[[team]] [[sources]]`); } },
    { k: 'if', t: '敵の防御が1300なら？', re: /./, a: whatIf },
    { k: 'unmet', t: '効果が計算に入らないのはなぜ？', ex: ['効果が反映されない', '条件未達と出る', 'セット効果が乗らない', '発動してない'], re: /反映|無効|未達|発動し(ない|ません|てない)|(乗|の)(ら|って(い)?)ない|効(い|か)(て)?(い)?(ない|ません)|計算に入(ら|って)|入って(い)?ない/, a: unmet },
    { k: 'real', t: '実戦に近い数値にするには？', ex: ['現実的な値にしたい', '理想条件じゃない値', 'バフが切れたときの値', 'どの効果が一番効いてる？'], re: /実戦|実際の(戦|バトル|火力)|戦闘だと|現実|理想|盛りすぎ|発動中の効果|バフ|効果.*(一番|影響|大き|効いて)|(一番|影響|どれが).*効果|効いてる/, a: real },
    { k: 'rot', t: 'ローテーション例はどこ？', ex: ['ローテーションのダメージ', '1周の手順を知りたい', '技を出す順番', 'どう回せばいい？'], re: /ローテ|(1周|戦闘|技|攻撃|コンボ).*手順|立ち回り|回し方|(技|攻撃|スキル).*順番|順番.*(技|攻撃|スキル)|1周/, a: rotation },
    { k: 'start', t: '最初に何を設定すればいい？', ex: ['使い方を教えて', '何から始めればいい？', '何ができるの？', '使い方がわからない', '何を質問できる？'], re: /最初|何から|何(が|を)(聞|質問)|はじめ|やり方がわから|初めて|(?<!コンボの?)使い方|どうやって使う|使うの|始め方|手順|何をすれば|何ができ|できること|ヘルプ/, a: () => `**装備を知りたいだけなら、「最適装備」でキャラを選びます。**\n自分の育成でのダメージを出すときは、「計算機」で上から順に合わせます。\n- いちばん上の枠で、計算するキャラと味方を選ぶ（おすすめ装備が自動で入る）\n- 「キャラクター」「スキルレベル」で育成状況を合わせる\n- 「モーティヴ」「装備」「啓示」を、付けているものに変える\n- 「敵」で相手を選ぶ\n- 「発動中の効果」で、実戦で切れるものを外す\n変えるとすぐ計算され、この端末に自動で保存されます。技名を押すと、上の大きな値と内訳がその技に変わります。\n[[gear]] [[team]] [[b]] [[help]]` },
    { k: 'exp', t: '期待値・会心・非会心の違いは？', ex: ['平均ダメージってこと？', '期待値の意味', '大きい数字は会心？'], re: /期待値|非会心|大き[いな](数字|値)/, a: () => { const id = cur(), x = find(A.last, id); return `**期待値は、会心の出方をならした平均です。**\nゲームに出るのは会心か非会心の値で、期待値そのものは出ません。何度も当てたときの1回あたりの平均として、設定の比較に使います。\n${nameOf(A.last, id)}では、非会心 ${fmt(x.non)}、会心 ${fmt(x.crit)}、期待値 ${fmt(x.exp)}${id === '@res' ? '' : `（会心率 ${pc(Math.min(1, A.last.S.critRate))}）`}。\n[[moves]] [[rules-crit]]`; } },
    { k: 'combo', t: 'コンボの合計を出すには？', ex: ['複数の技を足したい', '技をつなげた合計'], re: /コンボ|合計|(複数|いくつか)の?技|技を(複数|つな|足)/, a: () => '**「技ごとのダメージ」の右端の＋で、技をコンボに足します。**\n上の大きな値と画面下の帯が、コンボの合計に変わります。回数は「内訳・増減」でも変えられます。1周分をまとめて入れるなら「ローテーション例」が早いです。技名を押すと、その技だけの値に戻ります。\n**共振は、溜まる量から平均の回数を自動で出して足します。**\n「回数を自分で決める」を押すと、手で入れた回数に変えられます。ゲージの大きさは「敵」で選びます。1人でゲージを溜めた場合の値なので、味方と溜めた実戦の値とはずれます。\n[[moves]] [[e]] [[rules-res]]' },
    { k: 'diff', t: '変更の前と後を比べるには？', ex: ['2つの構成を見比べたい', '変更前との差を見たい'], re: /変え(る)?前|記録|比較|比べ|前後|前と後/, a: () => '**大きな値の下の「この値を記録して比較」を押してから、設定を変えます。**\n記録した値から何%変わったかが出ます。装備や啓示をまとめて比べるなら「何を変えると伸びるか」が早いです。\n[[hero]] [[cmp]]' },
    { k: 'save', t: '設定は保存される？', ex: ['閉じても残る？', 'データは消える？', 'ほかの端末でも使える？'], re: /保存|消え|残(る|って)|引き継|(別|他|ほか)の(端末|スマホ|pc|パソコン)|閉じ/, a: () => '**設定は、この端末のブラウザに自動で保存されます。**\nキャラごとに別々に残ります。別の端末には引き継がれず、ブラウザのデータを消すと一緒に消えます。\n[[z]]' },
    { k: 'chara', t: '計算するキャラや味方を変えるには？', ex: ['別のキャラで計算したい', 'キャラの選択方法', '味方を外したい', '味方をまとめて変えたい'], re: /味方.{0,3}(まとめて|一括|一気に|全員|全部|3人(とも|を)).{0,4}(変|選|入|外|消|替|削除)|(まとめて|一括で?|一気に)味方|キャラ(クター)?(や味方)?[をの]?(変|選|切)|(別|他|ほか|違う)のキャラ|味方[をの](変|選|入|外|追加)/, a: () => '**いちばん上の枠を押すと、一覧が開きます。**\n属性と役割で絞り込めます。\n- 計算するキャラ：押すとすぐに替わります。味方にいるキャラを選ぶと、入れ替わります\n- 味方：3人まで続けて押し、「決定」で入れます。もう一度押すと外れます。「全員外す」で、まとめて空にできます\n**外した味方は、「味方を戻す」で装備ごと戻せます。**\n押せるのは、次の味方を選ぶまでと、ページを閉じるまでです。\n[[team]] [[t]]' },
    { k: 'trust', t: 'この計算は信用できる？', ex: ['どのくらい正確？', 'データはどこから？', '誰が作ったの？'], re: /公式|信用|信頼|正しい|正確|実機で|確かめた|確認済|出典|根拠|検証|本当|情報(を|は|源)|データは?どこ/, a: () => '**公式の式は公開されておらず、有志の検証と解析データに基づく計算です。**\n公開されている検算例と、探偵の致命攻撃の実測値には合っていますが、実機で確かめたのは一部だけです。先に、攻撃力や会心率がゲームの画面と合うかを確認してください。\n[[sources]] [[?ゲームで出るダメージと合わない]]' },
    { k: 'dps', t: 'DPSや回復量は出せる？', ex: ['1分間の総ダメージは？', '秒間火力を出したい', 'ヒール量を知りたい'], re: /dps|秒間|秒あたり|分間|時間あたり|ヒール|回復量|シールド量|回転率/, a: () => '**DPS、回復量、シールド量、必殺技の回転率は対象外です。**\n出せるのは、技1回ごとのダメージ、共振1回のダメージ、コンボの合計です。\n「ダメージが伸びる味方を探す」の順位も、「ローテーション例」1周分の合計ダメージの順で、DPSの順ではありません。\n[[moves]] [[mates]]' },
    { k: 'item', t: '', re: /./, a: mark },
    { k: 'item', t: '', re: /./, a: q => { const h = named(q); return h.length ? h.slice(0, 3).map(x => item(...x)).join('\n') : ''; } },
    { k: 'stat', t: '攻撃力はどう決まっている？', re: /./, a: q => { const l = statsIn(q), s = l[0]; if (l.length > 1 && /違|差|どっち|どちら/.test(q)) return `**${l.map(x => x[1]).join('と')}の違い**\n${l.map(x => `- ${x[1]}（いま ${/^(atk|hp|def)$/.test(x[0]) ? fmt(A.last.S[x[0]]) : E.FLAT.has(x[0]) ? E.num(A.last.S[x[0]] || 0, 1) : pc(A.last.S[x[0]] || 0)}）：${gloss(x[0]) || '「最終ステータス」に出どころが出ます。'}`).join('\n')}\n[[stats]] [[rules-${RULE[s[0]] || 'bonus'}]]`; return s && !/レベル/.test(q) && !(s[0] === 'def' && /敵|係数|無視/.test(q)) && !(s[0] === 'atk' && !q.includes('攻撃力')) ? stat(s) : ''; } },
    { k: 'calc', t: '必殺技の計算は？', re: /./, a: q => {
      if (/レベル|どこ|設定/.test(q)) return '';
      const R = A.last, m = R.moves.filter(x => says(q, norm(x.m.n))).sort((a, b) => b.m.n.length - a.m.n.length)[0]; if (m) return explain(m.m.id);
      if (/共振(?!効率|耐性|会心)/.test(q)) return explain('@res') + ' [[rules-res]]';
      const t = typeIn(q), l = t && R.moves.filter(x => t(x.m)).sort((a, b) => b.exp - a.exp);
      return l && l.length ? explain(l[0].m.id) : ''; } },
    { k: 'set', t: '敵はどこで設定する？', re: /どこ|設定|変え|入力|入れ|やり方|方法|選|どうやって|ブレイク(中|状態)?に(する|した)/, a: q => { const k = field(q); return k ? setting(k) : ''; } },
    { k: 'now', t: 'いま表示中のダメージはどう計算された？', ex: ['計算式を見せて', 'この数字はどこから来た？', 'ダメージの求め方', 'なぜこの値になる？'], re: /計算式|計算の流れ|どこから(来|き)た|表示中|いまの|今の|この(数値|値|数字|ダメージ|計算)|なぜ|なんで|どう(して|計算)|内訳|理由|(ダメージ|数値|値)が?(高|低|大き|小さ)|計算過程/, a: q => !/表示中|内訳|この|いま|今/.test(q) && rule(q, 4) ? '' : explain() },
    { k: 'rule', t: '防御係数とは？', re: /./, a: q => rule(q, 4) },
    { near: 1 }, /* ここまでで決まらなければ、例文に近い型で答える */
    { k: 'item', t: '', re: /./, a: partial },
    { k: 'set', t: '', re: /./, a: q => { const k = field(q); return k ? setting(k) : ''; } },
    { k: 'rule', t: '', re: /./, a: q => rule(q) },
    { k: 'item', t: '', re: /./, a: inData }];
  const START = ['最初に何を設定すればいい？', 'いま表示中のダメージはどう計算された？', '何を変えると伸びる？', '火力が最も伸びる装備は？', 'ゲームで出るダメージと合わない', '実戦に近い数値にするには？'];
  /* 言葉の近さ（2文字ずつの一致率）。答えられなかったときの候補選びに使う */
  const pairs = s => { const n = norm(s), o = new Set(); for (let i = 0; i < n.length - 1; i++) o.add(n.slice(i, i + 2)); return o; };
  const near = (a, b) => { const x = pairs(a), y = pairs(b); let n = 0; x.forEach(p => { n += y.has(p); }); return 2 * n / (x.size + y.size || 1); };
  const LIKE = TOPICS.filter(T => T.t).flatMap(T => [T.t, ...T.ex || []].map(t => [T, plain(t)]));
  const closest = q => LIKE.map(([T, t]) => [T, near(q, t)]).sort((a, b) => b[1] - a[1]);
  function route(raw) {
    const q = plain(raw), tidy = r => r.replace(/\n{2,}/g, '\n').trim();
    for (const T of TOPICS) {
      if (T.near) { const [G, n] = closest(q)[0], r = n >= .5 && G.a(q, true); if (r) return [G, tidy(r)]; continue; }
      if (T.re.test(q)) { const r = T.a(q); if (r) return [T, tidy(r)]; }
    }
  }
  function reply(raw) {
    const hit = route(raw); if (hit) {
      if (!/pick/.test(hit[0].k)) last = null;
      /* ほかのキャラの名前が入っているのに、いまのキャラの値で答えるときは、そう断る */
      const o = /^(if|pick|best|calc|now|stat|exp|unmet)$/.test(hit[0].k) && owner(plain(raw)), n = o && E.shortName(o[0]);
      return o && o[0] !== A.last.c && !hit[1].includes(n) ? `**いま計算しているのは${E.shortName(A.last.c)}なので、${E.shortName(A.last.c)}の値で答えます。**\n${n}の値を見るには、いちばん上の枠で${n}を選びます。\n${hit[1]}\n[[team]]` : hit[1];
    }
    const c = [...new Set(closest(plain(raw)).map(([T]) => T.t))].slice(0, 3);
    return `**その質問には答えられませんでした。**\n決まった型の質問に答える仕組みです。技、ステータス、装備、設定欄の名前を入れると見つかりやすくなります。\n近い質問：\n${c.map(t => `[[?${t}]]`).join(' ')}`;
  }

  /* ---- ゲームの数値から設定の違いを探す ---- */
  let before = null; /* 直前の検索（別の技でも同じ設定が合うかを見る） */
  /* 1つの計算結果から、ゲームに出うる値を並べる */
  function seen(R, id, crit, unit) {
    const x = find(R, id), o = [], add = (t, v, w = 1) => o.push([t, v, w]);
    if (id === '@res') { const top = Math.max(...E.ampOutcomes(R.S.ampRate, R.S.ampMult).filter(y => y[1] > 0).map(y => y[0])); for (let k = 1; k <= top; k++) if (k === 1 ? crit !== 'c' : crit !== 'n') add(k === 1 ? '共振会心なし' : `共振会心${k}倍`, x.non * k, x.hits * k); return o; }
    const f = (t, r) => { if (crit !== 'c') add('非会心' + t, r.non); if (crit !== 'n') add('会心' + t, r.crit); };
    if (unit !== 'h' || x.hits === 1) f(x.hits > 1 ? `（${x.hits}ヒットの合計）` : '', x);
    if (unit !== 's' && x.hits > 1) x.rows.forEach(r => f(`（倍率${pc(r.sc)}の1ヒット）`, r));
    return o;
  }
  async function search({ val, id, crit, unit, atk }, tick = () => {}) {
    const R = A.last, off = allOff(R), atoms = [], put = (g, t, set, k) => atoms.push({ g, t, set, k });
    for (const f of R.fxs) if (!f.fixed && !f.mis) { const now = count(f); for (let n = 0; n <= f.m; n++) put('fx.' + f.id, `「発動中の効果」の ${A.vText(f)}（${f.from}）を${f.m > 1 ? n ? `${n}個` : '0個' : n ? 'オン' : 'オフ'}`, { ['fx.' + f.id]: n }, n === now ? 1 : 0); }
    const env = inputOf('en.env').checked, stun = inputOf('en.stun').checked, ex = id !== '@res' && find(R, id).m.t === 'exec';
    put('env', `「敵」の「攻撃力+30%」を${env ? 'オフ' : 'オン'}`, { 'en.env': !env });
    if (!ex) { put('stun', `「敵」の「ブレイク中」を${stun ? 'オフ' : 'オン'}`, { 'en.stun': !stun }); put('stun', '「敵」の「ブレイク中」をオン、被ダメージ増を20%', { 'en.stun': true, 'en.st': 20 }); }
    else for (let l = 105; l <= 150; l += 5) put('stun', `「敵」の「防御損耗」を${l}%`, { 'en.loss': l });
    for (const d of [950, 1000, 1200, 1300]) if (String(d) !== inputOf('en.def').value) put('def', `「敵」の「防御力」を${fmt(d)}`, { 'en.def': d });
    const rp = 'en.res.' + R.c.el; for (const r of [0, -20, 10]) if (String(r) !== inputOf(rp).value) put('res', `「敵」の「${label(inputOf(rp))}」を${r}`, { [rp]: r });
    let base = {}, gap = 0;
    if (atk) { gap = atk - Math.floor(run({ ...off, 'en.env': false }).S.atk); if (gap) base = { 'man.flatAtk': (+inputOf('man.flatAtk').value || 0) + gap }; }
    const hits = []; let n = 0, t = performance.now(), best = null;
    const test = async (list, all) => {
      const set = Object.assign({}, base, all ? off : {}, ...list.map(x => x.set)), Q = run(set); n++;
      for (const [w, v, tol] of seen(Q, id, crit, unit)) { const d = Math.abs(v - val), h = { w, v, d, all, list, cost: list.length + (all ? 1 : 0), key: JSON.stringify(Object.entries({ ...off, ...now, ...set }).sort()) }; if (!best || d < best.d || d === best.d && h.cost < best.cost) best = h; if (d <= tol) hits.push(h); }
      if (performance.now() - t > 40) { tick(n); await new Promise(r => setTimeout(r)); t = performance.now(); }
    };
    const now = Object.fromEntries(R.fxs.filter(f => !f.fixed && !f.mis).map(f => ['fx.' + f.id, count(f)]));
    /* 変更なし→1か所→2か所の順に、いまの設定と「すべて解除」の両方から試す。合うものが出た段階で止める */
    const pool = { false: atoms.filter(a => !a.k), true: atoms.filter(a => !(a.g.startsWith('fx.') && Object.values(a.set)[0] === 0)) }, bases = Object.values(now).some(Boolean) ? [false, true] : [false];
    for (const size of [0, 1, 2]) {
      for (const all of bases) { const P = pool[all]; if (!size) await test([], all); else if (size === 1) for (const a of P) await test([a], all); else for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (P[i].g !== P[j].g) await test([P[i], P[j]], all); }
      if (hits.length) break;
    }
    /* 値に関係しない変更だけが違う候補をまとめる */
    const uniq = [], seenKey = new Set(); hits.sort((a, b) => a.cost - b.cost || a.d - b.d).forEach(h => { const k = h.w + '|' + (h.all ? 'x' : '') + h.list.map(a => a.t).sort(); if (!seenKey.has(k)) { seenKey.add(k); uniq.push(h); } });
    return { hits: uniq, best, n, gap };
  }
  async function solve(o, tick) {
    const r = await search(o, tick), R = A.last, n = nameOf(R, o.id), sig = JSON.stringify([R.c.id, [...$('inp').querySelectorAll('[data-p],[data-fx]')].map(value)]);
    const line = h => `- ${[h.all ? '「発動中の効果」を「すべて解除」' : '', ...h.list.map(a => a.t)].filter(Boolean).join('、さらに')}にする → ${h.w} ${fmt(h.v)}`;
    const both = before && before.sig === sig && before.id !== o.id ? r.hits.filter(h => before.keys.has(h.key)) : [];
    before = { sig, id: o.id, keys: new Set(r.hits.map(h => h.key)) };
    const g = r.gap ? `\n攻撃力は、効果なしの状態でゲームが ${fmt(o.atk)}、サイトが ${fmt(o.atk - r.gap)} と、${fmt(Math.abs(r.gap))} ${r.gap > 0 ? '低く' : '高く'}なっています。レベル、装備、追記に違いがないかを先に確認してください。以下は、この差を「手動補正」の攻撃力（実数）に ${r.gap > 0 ? '+' : '−'}${Math.abs(r.gap)} と入れた場合の結果です。` : o.atk ? '\n効果なしの攻撃力は、ゲームと一致しています。' : '';
    const z = r.hits.find(h => !h.cost), end = '[[fx]] [[e]]' + (r.gap ? ' [[x]]' : '');
    if (z) return `**${r.gap ? '攻撃力の差を直せば' : 'いまの設定で'}、${n}の「${z.w}」と一致します（${fmt(z.v)}）。**${g}\n上の大きな値は期待値なので、違って見えます。比べるのは「非会心」と「会心」の欄です。\n[[moves]]${r.gap ? ' [[x]]' : ''} [[?期待値・会心・非会心の違いは？]]`;
    if (both.length) return `**前回の技と今回の${n}の両方に合う設定が見つかりました。**${g}\n${both.slice(0, 3).map(line).join('\n')}\n2つの数値に合うので、この違いが原因の可能性が高いです。\n${end}`;
    if (r.hits.length) return `**${fmt(o.val)} と一致する設定が${r.hits.length}通り見つかりました。**${g}\n${r.hits.slice(0, 4).map(line).join('\n')}${r.hits.length > 4 ? `\nほか${r.hits.length - 4}通り。` : ''}\n${r.hits[0].cost > 1 || r.hits.length > 1 ? '偶然の一致も混ざります。' : ''}同じ状況で出た別の技の数値でも試すと、両方に合う設定に絞れます。\n${end} [[form::${o.crit}]]`;
    const b = r.best;
    return `**${fmt(r.n)}通り試しましたが、${fmt(o.val)} と一致する設定はありませんでした。**${g}\nいちばん近いのは ${fmt(b.v)}（${dif(b.v / o.val - 1)}、${b.w}）${b.cost ? `：\n${line(b)}` : '：いまの設定のまま'}\n次を確認してください。\n- レベル、スキルレベル、装備の研究段階、追記の段階がゲームと同じか\n- 選んだ技、会心の有無、1ヒットか合計かが合っているか\n${o.atk ? '' : '- ステータス画面の攻撃力も入れて、もう一度調べる\n'}どれも合っているなら、効果が3つ以上違うか、このサイトのデータや式が実機と違う可能性があります。\n[[b]] [[r]] [[e]]`;
  }
  function form(el, val, crit) {
    const f = document.createElement('form'), R = A.last, opt = (l, v) => l.map(([k, t]) => { const o = document.createElement('option'); o.value = k; o.textContent = t; o.selected = k === v; return o; }); f.className = 'mis';
    const mk = (t, c) => { const l = add(f, 'label', 'f', t); l.append(c); return c; }, sel = (t, l, v) => { const s = document.createElement('select'); s.append(...opt(l, v)); return mk(t, s); }, num = (t, v) => { const i = document.createElement('input'); i.type = 'number'; i.inputMode = 'numeric'; i.min = 1; i.value = v; return mk(t, i); };
    const v = num('ゲームで出たダメージ', val), m = sel('技', [...R.moves.map(x => [x.m.id, `${TYPE[x.m.t]}：${x.m.n}`]), ['@res', nameOf(R, '@res')]], cur()), c = sel('会心', [['', 'わからない'], ['c', '会心'], ['n', '会心でない']], crit), u = sel('数値の種類', [['', 'わからない'], ['h', '1ヒットの表示'], ['s', '全ヒットの合計']], ''), a = num('ステータス画面の攻撃力（任意・戦闘外）', '');
    v.required = true; const b = add(f, 'button', 'btn on', '調べる');
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (busy || !(+v.value > 0)) return; if (m.value !== '@res' && !find(A.last, m.value)) { say('設定を確かめ直す', '**計算するキャラが変わっています。**\nもう一度、質問からやり直してください。\n[[?ゲームで出るダメージと合わない]]'); return; }
      busy = b.disabled = true; $('chn').disabled = true; const o = { val: +v.value, id: m.value, crit: c.value, unit: u.value, atk: +a.value || 0 }, q = `${m.selectedOptions[0].textContent}で ${fmt(o.val)}${c.value ? `（${c.selectedOptions[0].textContent}）` : ''}と出た`;
      let r; try { r = await solve(o, n => { b.textContent = `${fmt(n)}通りを計算中…`; }); } finally { busy = b.disabled = false; $('chn').disabled = false; b.textContent = '調べる'; }
      say(q, r);
    });
    el.append(f);
  }

  /* ---- 表示 ---- */
  let turns = [], busy = false;
  try { const s = JSON.parse(sessionStorage.getItem(KEY)); if (s && Array.isArray(s.turns)) { turns = s.turns.filter(t => t && typeof t.q === 'string' && typeof t.a === 'string'); inp.value = s.draft || ''; } } catch (e) { /* 保存なし */ }
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ turns: turns.slice(-30), draft: inp.value })); } catch (e) { /* 保存不可 */ } };
  function add(p, tag, cls, t) { const e = document.createElement(tag); if (cls) e.className = cls; if (t) e.textContent = t; p.append(e); return e; }
  const rich = (el, s) => s.split(/\*\*(.+?)\*\*/).forEach((t, i) => { if (t) i % 2 ? add(el, 'b', '', t) : el.append(t); });
  const button = (p, t, k, v) => { const b = add(p, 'button', 'btn', t); b.type = 'button'; b.dataset[k] = v; };
  /* 答えの文の印：[[fx]]＝場所を開くボタン、[[?質問]]＝次の質問、[[form:数値:会心]]＝原因探しの入力欄 */
  function answer(el, s) {
    let ul = null; const marks = [...s.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1]);
    for (const raw of s.replace(/\[\[[^\]]+\]\]/g, '').split('\n')) { const t = raw.trim(); if (t.startsWith('- ')) rich(add(ul ||= add(el, 'ul'), 'li'), t.slice(2)); else if (t) { ul = null; rich(add(el, 'p'), t); } }
    const f = marks.find(k => k.startsWith('form:')); if (f) form(el, ...f.split(':').slice(1));
    const go = [...new Set(marks)].filter(k => k === 'hero' || place(k)); if (go.length) { const g = add(el, 'div', 'go'); go.slice(0, 4).forEach(k => button(g, k === 'hero' ? '結果の欄' : place(k), 'go', k)); }
    const nx = marks.filter(k => k[0] === '?'); if (nx.length) { const g = add(el, 'div', 'nx'); nx.forEach(k => button(g, k.slice(1), 'q', k.slice(1))); }
  }
  function draw() {
    log.textContent = ''; $('chn').hidden = !turns.length;
    if (!turns.length) { add(log, 'p', '', '計算の内訳や、設定の仕方を質問できます。いま計算機に入っている設定と結果から答えます。'); START.forEach(t => button($('chs') || Object.assign(add(log, 'div', 'nx'), { id: 'chs' }), t, 'q', t)); }
    for (const t of turns) { add(log, 'p', 'q', t.q); answer(add(log, 'div', 'a'), t.a); }
    const q = [...log.querySelectorAll('.q')].pop(); log.scrollTop = q ? q.offsetTop - log.offsetTop - 12 : 0; /* 答えの先頭から読めるようにする */
  }
  function say(q, a) { turns.push({ q, a }); keep(); draw(); }
  function send(q) { q = q.trim(); if (!q || busy) return; inp.value = ''; size(); let a; try { a = reply(q); } catch (e) { console.error(e); a = '**答えを作れませんでした。**\n聞き方を変えるか、下の質問から選んでください。\n' + START.map(t => `[[?${t}]]`).join(' '); } say(q, a); }

  /* ---- 操作 ---- */
  function size() { inp.style.height = '46px'; if (inp.scrollHeight > 48) inp.style.height = Math.min(140, inp.scrollHeight + 2) + 'px'; }
  function fit() { const v = window.visualViewport; if (v && box.open) { box.style.setProperty('--vh', v.height + 'px'); box.style.setProperty('--vt', v.offsetTop + 'px'); } } /* スマホのキーボードに入力欄を隠されないようにする */
  if (window.visualViewport) ['resize', 'scroll'].forEach(t => visualViewport.addEventListener(t, fit));
  /* PCでは計算機を見ながら使えるように、ほかの操作を止めない */
  function open() { if (box.open) return; if (wide.matches) { box.show(); inp.focus(); } else { box.showModal(); log.focus(); } fit(); size(); draw(); }
  const close = () => { if (box.open) box.close(); };
  /* 答えのボタンから、設定欄や説明の場所を開く */
  function go(k) {
    const mates = k === 'mates', gear = mates || k === 'gear', calcPage = !gear && !/^(help|rules|data|sources)/.test(k), h = '#' + (calcPage ? 'calc' : gear ? 'gear' : k); /* mates＝「最適装備」の中の「ダメージが伸びる味方を探す」 */
    if (!wide.matches) close();
    if (SPP.go(k, gear || calcPage ? 'gear' : k.split('-')[0], box.open)) return;
    const at = () => {
      if (mates) return window.SPFIND.peek(); if (gear) return $('g-in').scrollIntoView(); window.SPITEM.seek(k); const d = calcPage && secOf(k), n = d || $(k); if (!n) return; if (d) d.open = true;
      const t = calcPage && !d ? n.closest('.sheet') || n : n; t.scrollIntoView(); if (d) d.querySelector('summary').focus({ preventScroll: true });
      if (calcPage) { t.classList.remove('lit'); void t.offsetWidth; t.classList.add('lit'); }
    };
    if (gear || calcPage ? $(gear ? 'gear' : 'calc').classList.contains('on') : location.hash === h) at(); else { addEventListener('hashchange', at, { once: true }); location.hash = h; }
  }
  ask.addEventListener('click', open); $('chx').addEventListener('click', close);
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing && box.open && !box.matches(':modal')) close(); });
  $('chn').addEventListener('click', () => { if (busy) return; turns = []; before = last = null; keep(); draw(); });
  log.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.q) send(b.dataset.q); else if (b.dataset.go) go(b.dataset.go); });
  /* 「使い方」ページのボタン：data-go＝場所を開く、data-q＝質問を開いて聞く、data-ask＝質問を開く */
  $('help').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.go) go(b.dataset.go); else { open(); if (b.dataset.q) send(b.dataset.q); } });
  $('chf').addEventListener('submit', e => { e.preventDefault(); send(inp.value); });
  inp.addEventListener('input', () => { size(); keep(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(inp.value); } }); /* 変換の確定では送らない */
  draw();
  window.SPQ = { go, open, kind: () => !last ? '' : last.w.vs ? 'vs' : last.w.kinds.length === 1 ? last.w.kinds[0] : 'all', reply, route, run, chain, search, solve, place, TOPICS, START, NAMES, plain, norm }; /* テスト用 */
})();
