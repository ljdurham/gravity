'use strict';
// Screenshot the prototype after it has really been running, using headless Edge (no packages needed).
//   node tools/screenshot.js [seconds=20] [out.png]
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');

const seconds = +process.argv[2] || 20;
const out = path.resolve(process.argv[3] || path.join(os.tmpdir(), 'gravity.png'));
const edge = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const page = pathToFileURL(path.join(__dirname, '..', 'prototype.html')).href;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gravity-edge-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const proc = spawn(edge, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1400,800', 'about:blank']);
  try {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {}
    }
    if (!port) throw new Error('browser did not start');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    let id = 0;
    const pending = new Map(), errors = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      pending.get(m.id)?.(m.result);
    };
    const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: page });
    await sleep(seconds * 1000);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log(out);
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    await send('Browser.close');
  } finally {
    proc.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
