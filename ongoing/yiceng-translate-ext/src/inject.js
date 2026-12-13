// 运行在页面主环境：拦截播放器自己发出的 /api/timedtext 请求，把字幕转给 content.js。
(() => {
  'use strict';
  const origFetch = window.fetch;
  let last = null; // 最近一次原文字幕请求的 URL（已去掉 tlang）

  const isTimedText = (u) => typeof u === 'string' && u.includes('/api/timedtext');

  function slim(data) {
    const out = [];
    for (const ev of (data && data.events) || []) {
      if (!ev.segs) continue;
      const s = ev.segs.map((x) => x.utf8 || '').join('');
      if (s.trim()) out.push({ t: ev.tStartMs || 0, d: ev.dDurationMs || 0, s });
    }
    return out;
  }

  function emit(type, u, data) {
    const p = u.searchParams;
    window.postMessage({
      source: 'ytx-inject',
      type,
      videoId: p.get('v'),
      lang: p.get('lang') || '',
      asr: p.get('kind') === 'asr',
      events: slim(data),
    }, location.origin);
  }

  function refetch(u, type) {
    origFetch.call(window, u.toString(), { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => emit(type, u, d))
      .catch(() => { if (type === 'zh') emit('zh', u, null); });
  }

  function handle(url, text) {
    try {
      const u = new URL(url, location.origin);
      const p = u.searchParams;
      let data = null;
      let again = false;
      // 用户选了自动翻译轨时，退回原文轨
      if (p.get('tlang')) { p.delete('tlang'); again = true; }
      if (!again) { try { data = JSON.parse(text); } catch { again = true; } }
      p.set('fmt', 'json3');
      last = u;
      if (again) refetch(u, 'track'); else emit('track', u, data);
    } catch { /* ignore */ }
  }

  window.fetch = function (input, init) {
    const p = origFetch.apply(this, arguments);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url;
      if (isTimedText(url)) p.then((r) => r.clone().text()).then((t) => handle(url, t)).catch(() => {});
    } catch { /* ignore */ }
    return p;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      const s = typeof url === 'string' ? url : url && url.href;
      if (isTimedText(s)) {
        this.addEventListener('load', () => {
          try {
            const t = this.responseType === '' || this.responseType === 'text'
              ? this.responseText
              : this.responseType === 'json' ? JSON.stringify(this.response) : '';
            handle(s, t);
          } catch { /* ignore */ }
        });
      }
    } catch { /* ignore */ }
    return origOpen.apply(this, arguments);
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'ytx-content') return;
    if (!last) return;
    if (e.data.type === 'replay') {
      refetch(last, 'track');
    } else if (e.data.type === 'zh') {
      // 路线 B：复用 YouTube 自带的翻译轨
      const u = new URL(last.toString());
      u.searchParams.set('tlang', 'zh-Hans');
      refetch(u, 'zh');
    }
  });
})();
