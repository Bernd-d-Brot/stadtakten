// Aufruf: npm i --no-save playwright && node apps-script/test/test.js
// Klickt beide Apps im Browser gegen die Attrappe durch. Alles außerhalb von 127.0.0.1 ist gesperrt.
const assert = require('assert'), fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const { skript, webApp } = require('./attrappe.js');
const WURZEL = path.join(__dirname, '../..'), GS = path.join(__dirname, '..');
const ok = (t) => console.log('ok  ' + t);

(async () => {
  const uhr = { heute: '' };
  const F = skript(GS + '/Feedback_Stadtakten.gs', uhr), B = skript(GS + '/Bestenliste_EF.gs', uhr);
  const fWeb = await webApp(F), bWeb = await webApp(B);
  let mitAdresse = true;
  const app = http.createServer((q, r) => {
    const zonen = q.url.startsWith('/zonen');
    let h = fs.readFileSync(path.join(WURZEL, zonen ? 'zonen/index.html' : 'index.html'), 'utf8');
    if (mitAdresse) {
      const [a, b] = zonen ? [/const SCORE_URL="[^"]*"/, `const SCORE_URL="${bWeb.url}"`] : [/("rueckkanal": "[^"]*", "url": )"[^"]*"/, `$1"${fWeb.url}"`];
      assert(a.test(h), 'Stelle für die Adresse nicht gefunden'); h = h.replace(a, b);
    }
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(h);
  });
  await new Promise((f) => app.listen(0, '127.0.0.1', f));
  const basis = 'http://127.0.0.1:' + app.address().port;
  const RA = JSON.parse(/"feedback": (\{.*?"kurscode": true\})/.exec(fs.readFileSync(WURZEL + '/index.html', 'utf8'))[1]);
  const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const gesperrt = [], fehler = [];
  const seite = async (pfad, tag) => {
    uhr.heute = tag;
    const c = await br.newContext({ viewport: { width: 390, height: 800 } });
    await c.route((u) => u.hostname !== '127.0.0.1', (r) => { gesperrt.push(r.request().url()); return r.abort(); });
    const p = await c.newPage();
    p.on('pageerror', (e) => fehler.push(e.message));
    await p.clock.setFixedTime(new Date(tag + 'T12:00:00Z'));
    await p.goto(basis + pfad);
    return p;
  };

  // ---- Feedback ----
  const KC = F.props['KURSCODE_q2lk-stadt-2026'], KEY = F.props.LEHRKRAFT_KEY;
  assert(KC.length === 6 && KEY.length === 20);
  assert.match(await (await seite('/#kompass', plus(RA.von, -1))).textContent('#app'), /Ab \d\d\.\d\d\. kannst du hier anonym/);
  assert.equal(await (await seite('/#kompass', plus(RA.bis, 1))).locator('text=Rückmeldung geben').count(), 0);
  mitAdresse = false;
  assert.equal(await (await seite('/#kompass', RA.von)).locator('text=Rückmeldung geben').count(), 0);
  mitAdresse = true;
  ok('Feedback: Karte nur im Zeitfenster und nur mit Adresse');

  const p = await seite('/#kompass', RA.von);
  await p.click('text=Rückmeldung geben');
  await p.evaluate(() => { document.querySelectorAll('.seg').forEach((s) => s.querySelector('[data-v="3"]').click()); document.querySelector('[data-st="I3"]').click(); });
  await p.fill('#fo0', '=1+1 behalten'); await p.fill('#fo1', 'Mehr Zeit');
  await p.fill('#fbcode', 'falsch'); await p.click('text=Absenden');
  await p.waitForSelector('text=Der Kurscode stimmt nicht.');
  await p.fill('#fbcode', ' ' + KC.toUpperCase() + ' '); await p.click('text=Absenden');
  await p.waitForSelector('text=Danke für deine Rückmeldung');
  const blatt = F.blaetter.Rueckmeldungen.d;
  assert.equal(blatt.length, 2);
  assert.deepEqual([blatt[1].length, blatt[1][0], blatt[1][4], JSON.parse(blatt[1][5])], [6, RA.von, 'I3', ['=1+1 behalten', 'Mehr Zeit']]);
  assert(!JSON.stringify(blatt).toLowerCase().includes(KC));
  ok('Feedback: gesendet, falscher Kurscode abgelehnt, gespeichert nur Tag und Antworten');

  const id = 'q2lk-stadt-2026', a = Object.fromEntries(RA.achsen.map((x) => [x.id, 2]));
  const gut = { reihe: id, code: KC, z: { I1: 1 }, a, st: 'I1', o: ['A', 'B'] };
  assert.equal(F.post({ ...gut, a: { ...a, tem: 5 } }).grund, 'Werte');
  assert.equal(F.post({ ...gut, a: { ver: 1 } }).grund, 'Werte');
  assert.equal(F.post({ ...gut, z: { Name: 1 } }).grund, 'Werte');
  assert.equal(F.post({ ...gut, reihe: 'constructor' }).grund, 'Reihe');
  assert.equal(JSON.parse(F.postText('kein json')).grund, 'Format');
  uhr.heute = plus(RA.bis, 1); assert.equal(F.post(gut).grund, 'Zeitfenster');
  uhr.heute = RA.bis; assert.equal(F.post(gut).ok, true); // Fenster in App und Skript gleich
  assert.equal(F.post({ aktion: 'auswerten', reihe: id, key: 'x' }).grund, 'Schluessel');
  assert.match(F.post({ aktion: 'auswerten', reihe: id, key: KEY }).grund, /erst ab 5/);
  for (let i = 0; i < 13; i++) assert.equal(F.post(gut).ok, true);
  assert.equal(F.post(gut).grund, 'voll');
  ok('Feedback: Werte, Zeitfenster, Mindestzahl und Kursgröße geprüft');

  const l = await seite('/#lehrkraft', RA.rueckkanal);
  await l.fill('#tkey', KEY); await l.click('text=Laden');
  await l.waitForSelector('text=Klassenspinne: Wie war der Unterricht?');
  const t = await l.textContent('#app');
  assert(t.includes('15 von 15') && t.includes('=1+1 behalten') && t.includes('Zielbilanz'));
  assert(t.includes('2.1')); // (3 + 14 × 2) / 15
  ok('Feedback: Lehrkraftansicht zeigt die Auswertung');

  // ---- Bestenliste ----
  const anmelden = async (q, name, pin) => { await q.fill('#lgn', name); await q.selectOption('#lgk', 'Kurs B'); await q.fill('#lgp', pin); await q.click('.sheet >> text=Weiter'); };
  const spielen = async (q) => {
    await q.click('text=Los geht’s');
    for (let i = 0; i < 8; i++) {
      await q.evaluate(() => { cur.items[cur.i].typ === 'multi' ? cur.ord.forEach((o, k) => o[0][1] && tapOpt(k)) : tapOpt(cur.ord.findIndex((o) => o[0][1])); });
      if (!(await q.evaluate(() => cur.checked))) await q.click('#chk');
      await q.click('#chk');
    }
  };
  const s1 = await seite('/zonen/', '2027-01-12');
  await s1.evaluate(() => startRun('zc', true));
  await anmelden(s1, '007', '1234');
  await spielen(s1);
  await s1.waitForSelector('text=✓ In der Bestenliste eingetragen.');
  assert.deepEqual(B.blaetter.Bestwerte.d.slice(1), [['007', 'Kurs B', 'zc', 1200, 0]]);
  await s1.click('text=🏆 Bestenliste');
  await s1.waitForSelector('tr.me >> text=007');
  ok('Bestenliste: anmelden, Challenge spielen, eingetragen, eigene Zeile markiert');

  const s2 = await seite('/zonen/', '2027-01-12');
  await s2.evaluate(() => startRun('zc', true));
  await anmelden(s2, '007', '9999');
  await s2.waitForSelector('text=Name schon vergeben oder PIN falsch');
  await s2.evaluate(() => { closeSheet(); go('hs'); });
  await s2.waitForSelector('td >> text=007');
  assert.equal(await s2.locator('text=noch nicht freigeschaltet').count(), 0);
  ok('Bestenliste: falsche PIN abgelehnt, Liste auf zweitem Gerät sichtbar');

  const pin = 'a'.repeat(64), lauf = { a: 'score', name: 'Fuchs', kurs: 'Kurs A', pin, cat: 's1', lvl: 'E', pts: 1000, sec: 200, r: 5, n: 7 };
  assert.equal(B.post(lauf).ok, true); // ohne vorheriges "reg"
  assert.equal(B.post({ ...lauf, pts: 900 }).ok, true);
  assert.equal(B.post({ ...lauf, sec: 150 }).ok, true);
  assert.deepEqual(B.blaetter.Bestwerte.d[2], ['Fuchs', 'Kurs A', 's1', 1000, 150]);
  for (const x of [{ pts: 99999 }, { pts: 1.5 }, { n: 50 }, { cat: 'toString' }, { cat: 'xx' }, { sec: 9999 }, { kurs: 'Kurs Z' }, { name: '=A1' }, { pin: 'b'.repeat(64) }]) assert.equal(B.post({ ...lauf, ...x }).ok, false, JSON.stringify(x));
  assert(!B.get({ a: 'board' }).includes(pin));
  ok('Bestenliste: bester Lauf zählt, Unplausibles abgelehnt, keine PIN-Werte in der Antwort');

  assert.deepEqual(fehler, []);
  assert.deepEqual(gesperrt, []); // vor allem: kein Aufruf an script.google.com
  ok('Keine Skriptfehler, kein Aufruf außerhalb der Attrappe');
  await br.close(); app.close(); fWeb.zu(); bWeb.zu();
})().catch((e) => { console.error(e); process.exit(1); });
