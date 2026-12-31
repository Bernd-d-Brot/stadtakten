// Lokale Attrappe: führt die echten .gs-Dateien mit nachgebauten Google-Diensten aus.
// Wie bei Google: Antwort über eine 302-Weiterleitung, andere Herkunft als die App, kein OPTIONS.
const fs = require('fs'), vm = require('vm'), http = require('http'), crypto = require('crypto');

function skript(datei, uhr) {
  const props = {}, blaetter = {}, protokoll = [];
  const zelle = (x) => {
    if (typeof x !== 'string') return x;
    if (x[0] === "'") return x.slice(1);
    if (/^[=+]/.test(x)) return '#FORMEL!';
    return x !== '' && !isNaN(x) ? Number(x) : x;
  };
  const blatt = () => {
    const d = [];
    return {
      d, appendRow: (r) => { d.push(r.map(zelle)); }, getLastRow: () => d.length,
      getRange: (z, s, n, m) => ({
        getValues: () => d.slice(z - 1, z - 1 + n).map((r) => r.slice(s - 1, s - 1 + m)),
        setValues: (w) => w.forEach((r, i) => r.forEach((x, j) => { d[z - 1 + i][s - 1 + j] = zelle(x); })),
      }),
    };
  };
  const ss = { getId: () => 'tabelle', getSheetByName: (t) => blaetter[t] || null, insertSheet: (t) => (blaetter[t] = blatt()) };
  const ctx = {
    console: { log: (x) => protokoll.push(x), warn: (x) => protokoll.push(x) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: (id) => { if (id !== 'tabelle') throw new Error('Tabelle'); return ss; }, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: () => uhr.heute, getUuid: () => crypto.randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(datei, 'utf8'), ctx);
  ctx.einrichten();
  return {
    props, blaetter, protokoll,
    post: (x) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(x) } }).t),
    postText: (t) => ctx.doPost({ postData: { contents: t } }).t,
    get: (parameter) => ctx.doGet({ parameter }).t,
  };
}

function webApp(s) {
  const antworten = {};
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const kopf = { 'Access-Control-Allow-Origin': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(405); return res.end(); }
    if (u.pathname === '/echo') { res.writeHead(200, { ...kopf, 'Content-Type': 'application/json' }); return res.end(antworten[u.searchParams.get('k')]); }
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const k = crypto.randomUUID();
      antworten[k] = req.method === 'POST' ? s.postText(b) : s.get(Object.fromEntries(u.searchParams));
      res.writeHead(302, { ...kopf, Location: '/echo?k=' + k }); res.end();
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + srv.address().port + '/exec', zu: () => srv.close() })));
}
module.exports = { skript, webApp };
