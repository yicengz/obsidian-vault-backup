// 隔离环境：字幕拼句、翻译调度、双语渲染、悬停暂停、查词浮层、收词小窗。
(() => {
  'use strict';
  if (window.top !== window) return;

  const DEFAULTS = { enabled: true, order: 'en-top', pauseOnHover: true, vault: 'yiceng', folder: 'raw/english', saved: [] };
  const BATCH = 20;
  let cfg = { ...DEFAULTS };
  let track = null;   // { videoId, sl, units: [{startMs,endMs,en,zh}], batches: Map, zhAsked, zhFallback }
  let ui = null;
  let curIdx = -2;    // 当前渲染的 unit 下标
  let curZh = null;
  let dialogOpen = false;

  // ---------- 小工具 ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function send(msg) {
    return new Promise((res) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? null : r));
      } catch { res(null); }
    });
  }
  function videoId() {
    const v = new URLSearchParams(location.search).get('v');
    if (v) return v;
    const m = location.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);
    return m ? m[1] : null;
  }
  const getVideo = () => ui && ui.player.querySelector('video');

  // ---------- 配置 ----------
  chrome.storage.local.get(DEFAULTS, (v) => { cfg = v; curIdx = -2; });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    for (const k in ch) cfg[k] = ch[k].newValue;
    curIdx = -2;
  });

  // ---------- 字幕数据 ----------
  const END_RE = /[.?!。？！…]["'”’)\]]*$/;

  function toCues(events) {
    const cues = [];
    for (const ev of events) {
      const text = ev.s.replace(/\s+/g, ' ').trim();
      if (text) cues.push({ s: ev.t, e: ev.t + (ev.d || 0), text });
    }
    cues.sort((a, b) => a.s - b.s);
    for (let i = 0; i < cues.length; i++) {
      const next = cues[i + 1];
      if (next && cues[i].e > next.s) cues[i].e = next.s; // 自动字幕的滚动窗口会重叠
      if (cues[i].e <= cues[i].s) cues[i].e = next ? next.s : cues[i].s + 3000;
    }
    return cues.filter((c) => c.e > c.s);
  }

  // 把 YouTube 切碎的残句按标点拼合成整句
  function toUnits(cues) {
    const punctuated = cues.filter((c) => END_RE.test(c.text)).length >= cues.length * 0.1;
    const maxLen = punctuated ? 160 : 90;
    const maxGap = punctuated ? 1500 : 1000;
    const units = [];
    let acc = null;
    const flush = () => { if (acc) units.push(acc); acc = null; };
    for (const c of cues) {
      if (acc && (c.s - acc.endMs > maxGap || acc.en.length + c.text.length + 1 > maxLen)) flush();
      if (!acc) acc = { startMs: c.s, endMs: c.e, en: c.text, zh: null };
      else { acc.en += ' ' + c.text; acc.endMs = c.e; }
      if (punctuated ? END_RE.test(acc.en) : acc.en.length >= 60) flush();
    }
    flush();
    return units;
  }

  function onTrack(msg) {
    if (!msg.videoId || !msg.events || !msg.events.length) return;
    const units = toUnits(toCues(msg.events));
    if (!units.length) return;
    track = {
      videoId: msg.videoId,
      sl: /^en/i.test(msg.lang) ? 'en' : 'auto',
      units, batches: new Map(), zhAsked: false, zhFallback: false,
    };
    curIdx = -2;
    hideTip();
  }

  // 路线 B：YouTube 自带翻译轨，按时间归到各 unit
  function onZhTrack(msg) {
    if (!track || msg.videoId !== track.videoId || !msg.events || !msg.events.length) return;
    const cues = toCues(msg.events);
    let j = 0;
    let filled = 0;
    track.units.forEach((u, i) => {
      const next = track.units[i + 1];
      const until = next ? next.startMs : Infinity;
      const parts = [];
      while (j < cues.length && cues[j].s < until) {
        if (cues[j].s >= u.startMs - 200) parts.push(cues[j].text);
        j++;
      }
      if (u.zh == null && parts.length) { u.zh = parts.join(''); filled++; }
    });
    if (filled) track.zhFallback = true;
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'ytx-inject') return;
    if (e.data.type === 'track') onTrack(e.data);
    else if (e.data.type === 'zh') onZhTrack(e.data);
  });
  window.postMessage({ source: 'ytx-content', type: 'replay' }, location.origin);

  // ---------- 翻译调度（路线 A：gtx 分批预加载） ----------
  function ensureBatch(b) {
    const t = track;
    if (!t || t.zhFallback || b < 0 || b * BATCH >= t.units.length) return;
    const st = t.batches.get(b);
    if (st === 'pending' || st === 'done') return;
    if (typeof st === 'number' && Date.now() - st < 15000) return; // 失败后冷却
    t.batches.set(b, 'pending');
    const slice = t.units.slice(b * BATCH, (b + 1) * BATCH);
    send({ type: 'translate', sl: t.sl, lines: slice.map((u) => u.en) }).then((r) => {
      if (r && r.ok && r.lines && r.lines.length === slice.length) {
        slice.forEach((u, i) => { u.zh = r.lines[i]; });
        t.batches.set(b, 'done');
      } else {
        t.batches.set(b, Date.now());
        if (!t.zhAsked) {
          t.zhAsked = true;
          window.postMessage({ source: 'ytx-content', type: 'zh' }, location.origin);
        }
      }
    });
  }

  function findUnit(ms) {
    const u = track.units;
    let lo = 0, hi = u.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (u[mid].startMs <= ms) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  // ---------- 悬停暂停 ----------
  const hold = { on: false, wasPlaying: false, zones: new Set(), timer: 0 };

  function enterZone(z) {
    hold.zones.add(z);
    clearTimeout(hold.timer);
    if (hold.on) return;
    hold.on = true;
    const v = getVideo();
    hold.wasPlaying = !!(cfg.pauseOnHover && v && !v.paused);
    if (hold.wasPlaying) v.pause();
  }
  function leaveZone(z) {
    hold.zones.delete(z);
    scheduleRelease();
  }
  function scheduleRelease() {
    clearTimeout(hold.timer);
    hold.timer = setTimeout(() => {
      if (hold.zones.size || dialogOpen) return;
      hold.on = false;
      hideTip();
      if (hold.wasPlaying) {
        const v = getVideo();
        if (v && v.paused) v.play().catch(() => {});
      }
      hold.wasPlaying = false;
    }, 220);
  }

  // ---------- UI 挂载 ----------
  function mount(player) {
    if (ui && ui.player === player && ui.overlay.isConnected) return;
    if (!ui) {
      const overlay = el('div', 'ytx-overlay');
      const box = el('div', 'ytx-box');
      const en = el('div', 'ytx-line ytx-en');
      const zh = el('div', 'ytx-line ytx-zh');
      box.append(en, zh);
      overlay.append(box);
      const tip = el('div', 'ytx-tip');
      tip.hidden = true;
      const dialog = el('div', 'ytx-dialog');
      dialog.hidden = true;
      const toast = el('div', 'ytx-toast');
      toast.hidden = true;
      ui = { player, overlay, box, en, zh, tip, dialog, toast, ro: null };

      for (const node of [box, tip, dialog]) {
        for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu', 'keydown', 'keyup', 'keypress']) {
          node.addEventListener(type, (e) => e.stopPropagation());
        }
      }
      for (const zone of [box, tip]) {
        zone.addEventListener('mouseenter', () => enterZone(zone));
        zone.addEventListener('mouseleave', () => leaveZone(zone));
      }
      bindBox(box);
      dialog.addEventListener('mousedown', (e) => { if (e.target === dialog && ui.closeDialog) ui.closeDialog(); });
    }
    ui.player = player;
    player.append(ui.overlay, ui.tip, ui.dialog, ui.toast);
    if (ui.ro) ui.ro.disconnect();
    ui.ro = new ResizeObserver(() => {
      const fs = Math.max(14, Math.min(40, player.clientWidth / 42));
      player.style.setProperty('--ytx-fs', fs.toFixed(1) + 'px');
    });
    ui.ro.observe(player);
  }

  // ---------- 渲染 ----------
  function renderEn(text) {
    const frag = document.createDocumentFragment();
    const re = /[A-Za-z0-9][A-Za-z0-9'’-]*|[^A-Za-z0-9]+/g;
    let m;
    while ((m = re.exec(text))) {
      if (/^[A-Za-z0-9]/.test(m[0])) frag.append(el('span', 'ytx-word', m[0]));
      else frag.append(document.createTextNode(m[0]));
    }
    ui.en.replaceChildren(frag);
  }

  function tick() {
    const player = document.getElementById('movie_player');
    const active = !!(cfg.enabled && track && player && track.videoId === videoId());
    document.documentElement.classList.toggle('ytx-on', active);
    if (!active) {
      if (ui) { ui.overlay.hidden = true; if (!dialogOpen) hideTip(); }
      curIdx = -2;
      return;
    }
    mount(player);
    const video = getVideo();
    const cc = player.querySelector('.ytp-subtitles-button');
    const ccOff = cc && cc.getAttribute('aria-pressed') === 'false';
    if (!video || ccOff || player.classList.contains('ad-showing')) {
      ui.overlay.hidden = true;
      curIdx = -2;
      return;
    }
    ui.overlay.hidden = false;
    ui.box.classList.toggle('ytx-zh-top', cfg.order === 'zh-top');

    const ms = video.currentTime * 1000;
    const near = findUnit(ms);
    const b = Math.floor(Math.max(near, 0) / BATCH);
    ensureBatch(b);
    if ((Math.max(near, 0) % BATCH) >= BATCH / 2) ensureBatch(b + 1);

    const idx = near >= 0 && ms < track.units[near].endMs ? near : -1;
    if (idx !== curIdx) {
      if (hold.on && idx === -1 && curIdx >= 0) return; // 悬停期间不让字幕消失
      curIdx = idx;
      curZh = null;
      hideTip();
      if (idx === -1) { ui.box.hidden = true; return; }
      ui.box.hidden = false;
      renderEn(track.units[idx].en);
      ui.zh.textContent = '';
      ui.zh.hidden = true;
    }
    if (idx >= 0) {
      const zh = track.units[idx].zh;
      if (zh !== curZh) {
        curZh = zh;
        ui.zh.textContent = zh || '';
        ui.zh.hidden = !zh;
      }
    }
  }
  setInterval(tick, 120);

  // ---------- 查词 ----------
  let hoverTimer = 0;
  let lookupSeq = 0;
  const lookupCache = new Map();

  function hasSelection() {
    const sel = window.getSelection();
    return !!(sel && !sel.isCollapsed && ui && ui.en.contains(sel.anchorNode));
  }

  function normalizeTerm(text, atStart) {
    // 句首大写的词还原成小写，专有名词由用户在小窗里自行调整
    return atStart && /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
  }

  function lookupWord(span) {
    if (!track || curIdx < 0 || !span.isConnected) return;
    const nodes = [...ui.en.childNodes];
    const i = nodes.indexOf(span);
    const before = nodes.slice(0, i).map((n) => n.textContent).join('');
    const sentence = nodes.map((n) => (n === span ? `**${n.textContent}**` : n.textContent)).join('');
    for (const w of ui.en.querySelectorAll('.ytx-active')) w.classList.remove('ytx-active');
    span.classList.add('ytx-active');
    showLookup({
      term: normalizeTerm(span.textContent, !before.trim() || END_RE.test(before.trim())),
      sentence,
      zh: track.units[curIdx].zh || '',
      startMs: track.units[curIdx].startMs,
    }, span.getBoundingClientRect());
  }

  function lookupSelection() {
    const sel = window.getSelection();
    if (!track || curIdx < 0 || !sel || sel.isCollapsed || !sel.rangeCount) return;
    if (!ui.en.contains(sel.anchorNode) || !ui.en.contains(sel.focusNode)) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim().replace(/^[^\w]+|[^\w]+$/g, '');
    if (!text || text.length > 80) return;
    const en = track.units[curIdx].en;
    const i = en.indexOf(text);
    const sentence = i >= 0 ? `${en.slice(0, i)}**${text}**${en.slice(i + text.length)}` : en;
    showLookup({
      term: normalizeTerm(text, i === 0),
      sentence,
      zh: track.units[curIdx].zh || '',
      startMs: track.units[curIdx].startMs,
    }, sel.getRangeAt(0).getBoundingClientRect());
  }

  function bindBox(box) {
    box.addEventListener('mouseover', (e) => {
      const w = e.target instanceof Element && e.target.closest('.ytx-word');
      if (!w) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => { if (!hasSelection() && !dialogOpen) lookupWord(w); }, 220);
    });
    box.addEventListener('mouseout', (e) => {
      if (e.target instanceof Element && e.target.classList.contains('ytx-word')) clearTimeout(hoverTimer);
    });
    box.addEventListener('click', (e) => {
      const w = e.target instanceof Element && e.target.closest('.ytx-word');
      if (w && !hasSelection()) { clearTimeout(hoverTimer); lookupWord(w); }
    });
    box.addEventListener('mouseup', () => setTimeout(() => {
      if (hasSelection()) { clearTimeout(hoverTimer); lookupSelection(); }
    }, 0));
  }

  async function showLookup(ctx, rect) {
    const seq = ++lookupSeq;
    const key = ctx.term.toLowerCase();
    let res = lookupCache.get(key);
    if (!res) {
      renderTip(ctx, null);
      placeTip(rect);
      res = await send({ type: 'lookup', text: ctx.term });
      if (res && res.ok) lookupCache.set(key, res);
    }
    if (seq !== lookupSeq) return;
    renderTip(ctx, res || { ok: false });
    placeTip(rect);
  }

  function renderTip(ctx, res) {
    const tip = ui.tip;
    const head = el('div', 'ytx-tip-head');
    head.append(el('strong', '', ctx.term));
    if (res && res.phonetic) head.append(el('span', 'ytx-phon', `/${res.phonetic}/`));
    const nodes = [head];
    if (!res) {
      nodes.push(el('div', 'ytx-muted', '查询中…'));
    } else if (!res.ok) {
      nodes.push(el('div', 'ytx-muted', '查询失败'));
    } else {
      if (res.translation) nodes.push(el('div', 'ytx-trans', res.translation));
      for (const d of res.dict.slice(0, 5)) {
        const row = el('div', 'ytx-dict');
        if (d.pos) row.append(el('span', 'ytx-pos', d.pos));
        row.append(el('span', '', d.text));
        nodes.push(row);
      }
      if (res.lemma && res.lemma.toLowerCase() !== ctx.term.toLowerCase()) {
        nodes.push(el('div', 'ytx-muted', `原形：${res.lemma}`));
      }
    }
    if (res) {
      const btn = el('button', 'ytx-btn', '收录');
      btn.type = 'button';
      btn.addEventListener('click', () => openDialog(ctx, res));
      nodes.push(btn);
    }
    tip.replaceChildren(...nodes);
  }

  function placeTip(rect) {
    const tip = ui.tip;
    tip.hidden = false;
    const pr = ui.player.getBoundingClientRect();
    const w = tip.offsetWidth;
    let left = rect.left + rect.width / 2 - pr.left - w / 2;
    left = Math.max(8, Math.min(left, pr.width - w - 8));
    tip.style.left = left + 'px';
    tip.style.bottom = (pr.bottom - rect.top + 4) + 'px';
  }

  function hideTip() {
    lookupSeq++;
    clearTimeout(hoverTimer);
    if (!ui) return;
    ui.tip.hidden = true;
    for (const w of ui.en.querySelectorAll('.ytx-active')) w.classList.remove('ytx-active');
  }

  // ---------- 收词小窗 ----------
  const pad = (n) => String(n).padStart(2, '0');
  function clock(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    return (h ? h + ':' : '') + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  }
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function yamlStr(s) {
    s = s.replace(/\s+/g, ' ').trim();
    return /^[\s\-?:,[\]{}#&*!|>'"%@`]|:\s|\s#|:$/.test(s) ? JSON.stringify(s) : s;
  }
  const cleanName = (s) => s.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();

  function defaultDesc(res) {
    if (!res || !res.ok) return '';
    if (res.dict.length) {
      const multi = res.dict.length > 1;
      return res.dict.slice(0, 3)
        .map((d) => (multi && d.pos ? d.pos + ' ' : '') + d.text.split(/[；;]/).slice(0, 3).join('；'))
        .join('；');
    }
    return res.translation || '';
  }

  function field(label, node) {
    const wrap = el('label', 'ytx-field');
    wrap.append(el('span', '', label), node);
    return wrap;
  }

  function openDialog(ctx, res) {
    const v = getVideo();
    const id = track ? track.videoId : videoId();
    const sec = Math.floor(ctx.startMs / 1000);
    const title = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '')
      .replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const source = `[YouTube · ${title} (${clock(ctx.startMs)})](https://www.youtube.com/watch?v=${id}&t=${sec}s)`;

    const name = el('input'); name.value = ctx.term; name.spellcheck = false;
    const desc = el('input'); desc.value = defaultDesc(res);
    const en = el('textarea'); en.value = ctx.sentence; en.rows = 3; en.spellcheck = false;
    const zh = el('textarea'); zh.value = ctx.zh; zh.rows = 2;
    const append = el('input'); append.type = 'checkbox';
    let appendTouched = false;
    const syncAppend = () => {
      if (!appendTouched) append.checked = (cfg.saved || []).includes(cleanName(name.value).toLowerCase());
    };
    append.addEventListener('change', () => { appendTouched = true; });
    name.addEventListener('input', syncAppend);
    syncAppend();

    const nameWrap = field('词条', name);
    if (res && res.lemma && res.lemma.toLowerCase() !== ctx.term.toLowerCase()) {
      const chip = el('button', 'ytx-chip', `原形 ${res.lemma}`);
      chip.type = 'button';
      chip.addEventListener('click', () => { name.value = res.lemma; syncAppend(); });
      nameWrap.append(chip);
    }
    const appendWrap = el('label', 'ytx-check');
    appendWrap.append(append, el('span', '', '词条已存在，只追加语境'));

    const cancel = el('button', 'ytx-btn ytx-ghost', '取消'); cancel.type = 'button';
    const ok = el('button', 'ytx-btn', '保存到 Obsidian'); ok.type = 'button';
    const actions = el('div', 'ytx-actions');
    actions.append(appendWrap, cancel, ok);

    const card = el('div', 'ytx-card');
    card.append(
      nameWrap, field('释义', desc), field('原句', en), field('译句', zh),
      el('div', 'ytx-muted ytx-src', `来源：${title} (${clock(ctx.startMs)})`), actions,
    );

    const close = () => {
      dialogOpen = false;
      ui.dialog.hidden = true;
      ui.dialog.replaceChildren();
      scheduleRelease();
    };
    const save = () => {
      const file = cleanName(name.value);
      if (!file) { name.focus(); return; }
      const zhText = zh.value.trim();
      const context = en.value.trim() + '\n\n' +
        (zhText ? '> ' + zhText.replace(/\n/g, '\n> ') + '\n\n' : '') +
        `来源：${source}\n`;
      const content = append.checked
        ? '\n' + context
        : `---\ndescription: ${yamlStr(desc.value)}\nlanguage:\n  - 英语\ncreated: ${today()}\nis_yiceng_request: true\n---\n\n## 语境\n\n${context}`;
      const uri = 'obsidian://new?vault=' + encodeURIComponent(cfg.vault) +
        '&file=' + encodeURIComponent(`${cfg.folder}/${file}`) +
        '&content=' + encodeURIComponent(content) +
        '&silent=true' + (append.checked ? '&append=true' : '');
      const a = el('a');
      a.href = uri;
      a.style.display = 'none';
      document.body.append(a);
      a.click();
      a.remove();

      const saved = new Set(cfg.saved || []);
      saved.add(file.toLowerCase());
      cfg.saved = [...saved];
      try { chrome.storage.local.set({ saved: cfg.saved }); } catch { /* ignore */ }
      hold.wasPlaying = false; // Obsidian 会被唤到前台，不在后台自动续播
      close();
      toast(`已发送：${file}`);
    };

    cancel.addEventListener('click', close);
    ok.addEventListener('click', save);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
    });
    ui.closeDialog = close;

    dialogOpen = true;
    hideTip();
    if (v && !v.paused) { hold.on = true; hold.wasPlaying = true; v.pause(); }
    ui.dialog.replaceChildren(card);
    ui.dialog.hidden = false;
    name.focus();
  }

  let toastTimer = 0;
  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 2500);
  }
})();
