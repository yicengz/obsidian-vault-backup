// 一层檐下 · 小红书图文渲染器
// 用法：XHS_WORKDIR=<文章目录> node render.js [content.json]   → 输出到 <文章目录>/out/
//      不设 XHS_WORKDIR 时，工作目录就是本包目录。字体读本包 fonts/，照片读 <文章目录>/photos/。
//      Chrome：默认用 YOUMIND_CHROME_BIN，可用 XHS_CHROME 指到任意 Chrome/Chromium。
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const SCRIPTS = __dirname;
const WORK = process.env.XHS_WORKDIR ? path.resolve(process.env.XHS_WORKDIR) : SCRIPTS;
const cfg = JSON.parse(fs.readFileSync(path.resolve(WORK, process.argv[2] || 'content.json'), 'utf8'));
const W = 1080, H = 1440, SCALE = 1.6; // 输出 1728×2304，与封面同尺寸
const { pathToFileURL } = require('url');
const fontUrl = p => pathToFileURL(path.join(SCRIPTS, p)).href;
const assetUrl = p => pathToFileURL(path.join(WORK, p)).href;

const INK = '#2B2724', RED = '#A8352B', BG = '#E6D9C6', PAPER = '#F6F1E7';

// 撕边：生成锯齿多边形
function torn(seed, edges = 'lr') {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts = [];
  const N = 40;
  // top
  for (let i = 0; i <= N; i++) pts.push([i / N * 100, edges.includes('t') ? rnd() * 1.2 : 0]);
  // right
  for (let i = 1; i <= N; i++) pts.push([edges.includes('r') ? 100 - rnd() * 1.4 : 100, i / N * 100]);
  // bottom
  for (let i = N - 1; i >= 0; i--) pts.push([i / N * 100, edges.includes('b') ? 100 - rnd() * 1.2 : 100]);
  // left
  for (let i = N - 1; i >= 1; i--) pts.push([edges.includes('l') ? rnd() * 1.8 : 0, i / N * 100]);
  return 'polygon(' + pts.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',') + ')';
}

const NOISE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .35  0 0 0 0 .28  0 0 0 0 .2  0 0 0 .09 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;
const FIBER = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'><filter id='f'><feTurbulence type='fractalNoise' baseFrequency='.012 .3' numOctaves='2'/><feColorMatrix values='0 0 0 0 .4  0 0 0 0 .33  0 0 0 0 .25  0 0 0 .05 0'/></filter><rect width='100%' height='100%' filter='url(%23f)'/></svg>")`;

const baseCSS = `
@font-face{font-family:WK;src:url(${fontUrl('fonts/LXGWWenKai-Regular.ttf')});font-weight:400}
@font-face{font-family:WK;src:url(${fontUrl('fonts/LXGWWenKai-Medium.ttf')});font-weight:600}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:${BG};background-image:${NOISE},${FIBER};font-family:WK,'Kaiti SC',serif;color:${INK};position:relative;-webkit-font-smoothing:antialiased}
.seal{position:absolute;width:96px;height:96px;background:${RED};color:#F3E6DA;font-size:38px;line-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:400}
.sign{position:absolute;font-size:34px;letter-spacing:2px;color:#3a332e}
.paper{position:absolute;background:${PAPER};background-image:${NOISE};}
.shadow{filter:drop-shadow(0 10px 14px rgba(60,40,20,.18)) drop-shadow(0 2px 3px rgba(60,40,20,.12))}
em{font-style:normal;color:${RED}}
`;

// ---------- 段落封面 ----------
function chapterCover(ch, idx, total) {
  const landscape = ch.photoLandscape;
  const pw = landscape ? 470 : 420, ph = landscape ? Math.round(470 * 809 / 1080) : 560;
  const titleSize = Math.max(...ch.titleCols.map(c => [...c].length)) >= 6 ? 74 : 84;
  const drops = ch.titleDrop || [];
  const pitch = titleSize + 14;
  const cols = ch.titleCols.map((c, i) => `<div class="col"${drops[i] ? ` style="margin-top:${Math.round(drops[i] * pitch)}px"` : ''}>${c.replace(/([A-Za-z0-9]+)/g, '<span class="up">$1</span>')}</div>`).join('');
  return `<style>${baseCSS}
  .line{position:absolute;left:612px;top:250px;width:1.5px;height:980px;background:rgba(80,70,60,.45)}
  .tag{position:absolute;left:96px;top:110px;display:flex;align-items:center;gap:18px;font-size:30px;color:${RED};letter-spacing:6px}
  .tag i{display:block;width:60px;height:1.5px;background:${RED}}
  .tag b{font-weight:400;color:#7d7268;letter-spacing:3px;font-size:26px}
  .ghost{position:absolute;right:40px;bottom:30px;font-size:430px;line-height:1;color:${INK};opacity:.055;font-weight:600}
  .title-wrap{position:absolute;left:612px;right:0;top:300px;display:flex;justify-content:center;align-items:flex-start}
  .title{position:relative;display:flex;flex-direction:row-reverse;gap:34px}
  .col{writing-mode:vertical-rl;font-size:${titleSize}px;font-weight:600;letter-spacing:14px;line-height:1}
  .up{text-orientation:upright;letter-spacing:0}
  .dot{position:absolute;right:-4px;top:-45px;width:12px;height:12px;border-radius:50%;background:${RED}}
  .print{position:absolute;left:110px;top:${landscape ? 330 : 270}px;width:${pw + 32}px;padding:16px 16px 98px;background:#FBF8F2;transform:rotate(-2.2deg)}
  .print img{display:block;width:${pw}px;height:${ph}px;object-fit:cover;filter:saturate(.82) contrast(.96) sepia(.08)}
  .print .cap{position:absolute;left:18px;right:18px;bottom:52px;font-size:21px;color:#857a70;letter-spacing:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .print .cr{position:absolute;left:18px;right:18px;bottom:20px;font-size:17px;color:#a89d92;letter-spacing:1.5px;white-space:nowrap}
  .tape{position:absolute;left:${110 + pw / 2 - 50}px;top:${(landscape ? 330 : 270) - 22}px;width:130px;height:42px;background:rgba(232,222,200,.75);transform:rotate(3deg);box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .note{left:260px;top:${landscape ? 330 + ph + 132 : 270 + ph + 92}px;width:450px;padding:34px 30px 34px 44px;font-size:30px;line-height:1.75;transform:rotate(1.8deg);clip-path:${torn(idx * 37 + 11, 'lr')}}
  </style>
  <div class="tag">第${ch.num}篇<i></i><b>${String(idx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</b></div>
  <div class="ghost">${ch.num}</div>
  <div class="line"></div>
  <div class="title-wrap"><div class="title">${cols}<div class="dot"></div></div></div>
  <div class="print shadow"><img src="${assetUrl(ch.photo)}"><div class="cap">${ch.caption}</div>${ch.credit ? `<div class="cr">Unsplash · ${ch.credit}</div>` : ''}</div>
  <div class="tape"></div>
  <div class="shadow" style="position:absolute;inset:0"><div class="paper note">${ch.pull}</div></div>
  <div class="seal" style="left:96px;bottom:110px">一<br>层</div>
  <div class="sign" style="left:222px;bottom:138px">${cfg.sign}</div>`;
}

// ---------- 正文页 ----------
function block(b) {
  switch (b.t) {
    case 'quote': return `<div class="quote"><div>${b.text}</div>${b.src ? `<div class="src">—— ${b.src}</div>` : ''}</div>`;
    case 'li': return `<div class="li"><span class="k">${b.k}</span><div>${b.head ? `<b>${b.head}</b>` : ''}${b.text}</div></div>`;
    case 'big': return `<div class="big">${b.text}</div>`;
    case 'note': return `<div class="nt">${b.text}</div>`;
    default: return `<p>${b.text}</p>`;
  }
}
function textPage(ch, pi, pages) {
  return `<style>${baseCSS}
  .head{position:absolute;left:90px;right:90px;top:92px;display:flex;align-items:center;gap:20px;font-size:30px;color:#5d544c;letter-spacing:3px}
  .head .n{color:${RED};font-size:34px;font-weight:600}
  .head i{flex:1;height:1.5px;background:rgba(80,70,60,.35)}
  .head .pg{font-size:24px;color:#8a7f75;letter-spacing:2px}
  .sheet{left:72px;top:176px;width:936px;height:1140px;padding:80px 72px 84px 82px;transform:rotate(-.35deg);clip-path:${torn(pi * 13 + ch.num.charCodeAt(0), 'tlb')}}
  .body{height:100%;overflow:hidden;display:flex;flex-direction:column;font-size:var(--fs);line-height:1.86;letter-spacing:.6px;text-align:justify}
  .body>*+*{margin-top:.95em}
  .quote{border-left:3px solid ${RED};padding:.15em 0 .15em .9em;color:#5a514a;font-size:.9em;line-height:1.8}
  .quote .src{margin-top:.5em;font-size:.82em;color:#8b8077;text-align:right}
  .li{display:flex;gap:.6em}
  .li .k{color:${RED};flex:none;font-weight:600}
  .li b{display:block;font-weight:600;margin-bottom:.15em}
  .big{margin:auto 0!important;text-align:center;font-size:1.55em;line-height:1.55;font-weight:600;letter-spacing:4px;position:relative;padding:.5em 0}
  .big:before,.big:after{content:'';position:absolute;left:38%;right:38%;height:1.5px;background:${RED}}
  .big:before{top:0}.big:after{bottom:0}
  .nt{font-size:.8em;color:#8b8077;text-align:right;margin-top:1.6em!important}
  .mini{position:absolute;right:110px;bottom:62px;width:58px;height:58px;background:${RED};color:#F3E6DA;font-size:22px;line-height:25px;display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(-4deg);opacity:.92}
  .sg{position:absolute;right:186px;bottom:74px;font-size:26px;color:#5d544c;letter-spacing:2px}
  </style>
  <div class="head"><span class="n">${ch.num}</span><span>${ch.titleFlat}</span><i></i>${pages > 1 ? `<span class="pg">${pi + 1} / ${pages}</span>` : ''}</div>
  <div class="shadow" style="position:absolute;inset:0"><div class="paper sheet"><div class="body" id="body">${ch.pages[pi].map(block).join('')}</div></div></div>
  <div class="sg">${cfg.sign}</div><div class="mini">一<br>层</div>`;
}

(async () => {
  const outDir = path.join(WORK, 'out');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir);
  const browser = await puppeteer.launch({
    executablePath: process.env.XHS_CHROME || process.env.YOUMIND_CHROME_BIN,
    headless: true, protocolTimeout: 180000, timeout: 180000,
    args: ['--allow-file-access-from-files', '--no-sandbox', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: SCALE });
    let n = 2; // 第 1 张是首页封面
    const report = [];
    const shot = async (html, name, fit) => {
      const tmp = path.join(WORK, '.tmp.html');
      fs.writeFileSync(tmp, `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`);
      await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
      await page.evaluate(async () => { await document.fonts.load('400 36px WK','中文Aa'); await document.fonts.load('600 36px WK','中文Aa'); await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
      let info = '';
      if (fit) {
        info = await page.evaluate(() => {
          const b = document.getElementById('body');
          for (let fs = 37; fs >= 34; fs--) {
            b.style.setProperty('--fs', fs + 'px');
            if (b.scrollHeight <= b.clientHeight) return "fs=" + fs + " h=" + b.scrollHeight + "/" + b.clientHeight + " last=" + Math.round(b.lastElementChild.getBoundingClientRect().bottom);
          }
          return 'OVERFLOW';
        });
      }
      const file = `${String(n++).padStart(2, '0')}_${name}.png`;
      await page.screenshot({ path: path.join(outDir, file) });
      report.push(`${file} ${info}`);
    };
    const total = cfg.chapters.length;
    for (let i = 0; i < total; i++) {
      const ch = cfg.chapters[i];
      await shot(chapterCover(ch, i, total), `${ch.num}_段落封面_${ch.titleFlat.replace(/[\s：:，,]/g, '')}`);
      for (let p = 0; p < ch.pages.length; p++)
        await shot(textPage(ch, p, ch.pages.length), `${ch.num}_正文${p + 1}`, true);
    }
    fs.rmSync(path.join(WORK, '.tmp.html'), { force: true });
    console.log(report.join('\n'));
  } finally {
    await browser.close();
  }
})();
