// node contact.js out.png a.png b.png c.png d.png  → 2x2 预览拼图
const path = require('path'), fs = require('fs');
const puppeteer = require('puppeteer-core');
const [outFile, ...imgs] = process.argv.slice(2);
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.YOUMIND_CHROME_BIN, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  try {
    const p = await b.newPage();
    await p.setViewport({ width: 1080, height: 1440 });
    const html = `<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#333">${imgs.map(i => `<img style="width:537px;height:716px" src="file://${path.resolve(i)}">`).join('')}</body>`;
    fs.writeFileSync('.c.html', html);
    await p.goto('file://' + path.resolve('.c.html'), { waitUntil: 'load' });
    await p.screenshot({ path: outFile, type: 'jpeg', quality: 85 });
  } finally { await b.close(); }
})();
