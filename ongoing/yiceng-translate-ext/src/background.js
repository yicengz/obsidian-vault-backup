// Service Worker：跨域请求 Google 翻译（gtx）与有道词典。
const GTX = 'https://translate.googleapis.com/translate_a/single?client=gtx&tl=zh-CN';
const YD = 'https://dict.youdao.com/jsonapi?dicts=' +
  encodeURIComponent('{"count":1,"dicts":[["ec"]]}') + '&q=';

async function gtx(q, sl, dts) {
  const url = `${GTX}&sl=${encodeURIComponent(sl || 'en')}` + dts.map((d) => '&dt=' + d).join('');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: 'q=' + encodeURIComponent(q),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json(); // 被限流时返回 HTML，这里会抛错
}

const joinT = (d) => ((d && d[0]) || []).map((s) => (s && s[0]) || '').join('');

async function translateLines(lines, sl) {
  let out = joinT(await gtx(lines.join('\n'), sl, ['t'])).split('\n').map((s) => s.trim());
  if (out.length !== lines.length) {
    out = [];
    for (const l of lines) out.push(joinT(await gtx(l, sl, ['t'])).trim());
  }
  return out;
}

// 串行排队，避免并发触发 429
let chain = Promise.resolve();
function enqueue(fn) {
  const p = chain.then(fn);
  chain = p.catch(() => {});
  return p;
}

const POS = {
  noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', preposition: 'prep.',
  conjunction: 'conj.', pronoun: 'pron.', interjection: 'int.', abbreviation: 'abbr.',
  phrase: 'phr.', article: 'art.', prefix: 'pref.', suffix: 'suff.',
};

async function googleLookup(text) {
  const d = await gtx(text, 'en', ['t', 'bd']);
  return {
    translation: joinT(d).trim(),
    dict: (d[1] || []).map((e) => ({
      pos: POS[e[0]] || (e[0] ? e[0] + '.' : ''),
      text: (e[1] || []).slice(0, 4).join('；'),
    })).filter((x) => x.text),
  };
}

async function youdaoLookup(text) {
  const r = await fetch(YD + encodeURIComponent(text), { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const w = ((await r.json()).ec || {}).word;
  const e = w && w[0];
  if (!e) return null;
  const dict = [];
  for (const t of e.trs || []) {
    const line = t && t.tr && t.tr[0] && t.tr[0].l && t.tr[0].l.i && t.tr[0].l.i[0];
    if (typeof line !== 'string' || line.startsWith('【')) continue;
    const m = line.match(/^([a-z]+\.)\s*(.+)$/i);
    dict.push(m ? { pos: m[1], text: m[2] } : { pos: '', text: line });
  }
  return { phonetic: e.usphone || e.ukphone || '', lemma: e.prototype || '', dict };
}

async function lookup(text) {
  const [g, y] = await Promise.allSettled([googleLookup(text), youdaoLookup(text)]);
  const G = g.status === 'fulfilled' ? g.value : null;
  const Y = y.status === 'fulfilled' ? y.value : null;
  if (!G && !Y) return { ok: false };
  const dict = (G && G.dict.length ? G.dict : Y ? Y.dict : []) || [];
  return {
    ok: true,
    translation: (G && G.translation) || '',
    dict,
    phonetic: (Y && Y.phonetic) || '',
    lemma: (Y && Y.lemma) || '',
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'translate') {
    enqueue(() => translateLines(msg.lines, msg.sl))
      .then((lines) => sendResponse({ ok: true, lines }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg.type === 'lookup') {
    lookup(msg.text).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
});
