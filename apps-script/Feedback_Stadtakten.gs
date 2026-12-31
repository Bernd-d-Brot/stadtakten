/**
 * Anonymes Unterrichtsfeedback der Stadtakten (Q2), Google Apps Script.
 * Gegenstück zu fbSend() und teacherLoad() in index.html. Anleitung: LIESMICH.md
 *
 * Gespeichert werden nur Datum (ohne Uhrzeit), Antworten und Reihe. Der Kurscode wird
 * geprüft, aber nicht gespeichert. Schlüssel und Kurscode stehen nur in den
 * Skripteigenschaften, nie in dieser Datei: Das Repository ist öffentlich.
 */

// Muss zu RA.feedback, RA.ziele und RA.stunden in index.html passen.
const REIHEN = {
  'q2lk-stadt-2026': {
    fenster: ['2027-01-11', '2027-01-24'], // wie "von" und "bis" in index.html
    max: 15,                               // Kursgröße
    achsen: ['ver', 'mat', 'den', 'tem', 'zus', 'lzt'],
    ziele: ['I1', 'LZ1', 'I2', 'I3', 'LZ2', 'I4', 'LZ3', 'I5'],
    stunden: ['I1', 'LZ1', 'I2', 'I3', 'LZ2', 'I4', 'LZ3', 'I5'],
    texte: 2,
  },
};
const MINDESTENS = 5; // Auswertung erst ab so vielen Rückmeldungen, damit niemand erkennbar ist
const BLATT = 'Rueckmeldungen';
const ZEITZONE = 'Europe/Berlin';

/** Einmal im Editor ausführen: legt Blatt, Schlüssel und Kurscode an und zeigt beide im Protokoll. */
function einrichten() {
  const p = PropertiesService.getScriptProperties();
  p.setProperty('TABELLE', SpreadsheetApp.getActiveSpreadsheet().getId());
  blatt_();
  if (!p.getProperty('LEHRKRAFT_KEY')) p.setProperty('LEHRKRAFT_KEY', zufall_(20));
  console.log('Schlüssel für …/#lehrkraft (geheim halten): ' + p.getProperty('LEHRKRAFT_KEY'));
  Object.keys(REIHEN).forEach(function (id) {
    if (!p.getProperty('KURSCODE_' + id)) p.setProperty('KURSCODE_' + id, zufall_(6));
    console.log('Kurscode für ' + id + ' (dem Kurs nennen): ' + p.getProperty('KURSCODE_' + id));
  });
}

function doGet() {
  return json_({ ok: true, dienst: 'rueckmeldung' });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, grund: 'Format' }); }
  if (!d || typeof d !== 'object') return json_({ ok: false, grund: 'Format' });
  const id = String(d.reihe || '');
  if (!Object.prototype.hasOwnProperty.call(REIHEN, id)) return json_({ ok: false, grund: 'Reihe' });
  return json_(d.aktion === 'auswerten' ? auswerten_(id, d) : speichern_(id, d));
}

function speichern_(id, d) {
  const R = REIHEN[id];
  const p = PropertiesService.getScriptProperties();
  const heute = Utilities.formatDate(new Date(), ZEITZONE, 'yyyy-MM-dd');
  if (heute < R.fenster[0] || heute > R.fenster[1]) return { ok: false, grund: 'Zeitfenster' };
  const code = p.getProperty('KURSCODE_' + id);
  if (!code || String(d.code || '').trim().toLowerCase() !== code.trim().toLowerCase()) return { ok: false, grund: 'Code' };

  const z = werte_(d.z, R.ziele, false);
  const a = werte_(d.a, R.achsen, true);
  const st = String(d.st || '');
  if (!z || !a || (st && R.stunden.indexOf(st) < 0)) return { ok: false, grund: 'Werte' };
  const o = [];
  for (let i = 0; i < R.texte; i++) o.push(String((Array.isArray(d.o) && d.o[i]) || '').trim().slice(0, 500));

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, grund: 'belegt' };
  try {
    const sh = blatt_();
    if (zeilen_(sh, id).length >= R.max) return { ok: false, grund: 'voll' };
    sh.appendRow([heute, id, JSON.stringify(z), JSON.stringify(a), st, text_(JSON.stringify(o))]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true };
}

function auswerten_(id, d) {
  const R = REIHEN[id];
  const p = PropertiesService.getScriptProperties();
  const key = p.getProperty('LEHRKRAFT_KEY');
  if (!key || String(d.key || '') !== key) return { ok: false, grund: 'Schluessel' };
  const L = zeilen_(blatt_(), id);
  if (L.length < MINDESTENS) return { ok: false, grund: 'Auswertung erst ab ' + MINDESTENS + ' Rückmeldungen (bisher ' + L.length + ')' };

  const z = {}, m = {}, v = {}, st = {};
  R.ziele.forEach(function (k) { const s = statistik_(L.map(function (r) { return r.z[k]; })); if (s.n) z[k] = s; });
  R.achsen.forEach(function (k) { const s = statistik_(L.map(function (r) { return r.a[k]; })); m[k] = s.m; v[k] = s.v; });
  L.forEach(function (r) { if (r.st) st[r.st] = (st[r.st] || 0) + 1; });
  // Jede Frage einzeln mischen: Die Texte einer Person stehen dann nicht mehr nebeneinander.
  const spalten = [];
  for (let i = 0; i < R.texte; i++) spalten.push(mischen_(L.map(function (r) { return r.o[i] || ''; })));
  const o = L.map(function (_, k) { return spalten.map(function (s) { return s[k]; }); });

  const antwort = { ok: true, n: L.length, z: z, m: m, v: v, st: st, o: o };
  const vor = p.getProperty('VOR_' + id); // freiwillig: {"titel":"…","m":{"ver":3.1,…}}
  if (vor) { try { antwort.vor = JSON.parse(vor); } catch (x) { console.warn('VOR_' + id + ' ist kein gültiges JSON'); } }
  return antwort;
}

/** Nur bekannte Kennungen mit ganzen Zahlen von 1 bis 4, sonst null. */
function werte_(x, erlaubt, alle) {
  if (!x || typeof x !== 'object') return null;
  const k = Object.keys(x);
  if (alle && k.length !== erlaubt.length) return null;
  const aus = {};
  for (let i = 0; i < k.length; i++) {
    if (erlaubt.indexOf(k[i]) < 0 || [1, 2, 3, 4].indexOf(x[k[i]]) < 0) return null;
    aus[k[i]] = x[k[i]];
  }
  return aus;
}

function statistik_(werte) {
  const v = [0, 0, 0, 0];
  let n = 0, summe = 0;
  werte.forEach(function (w) { if (w) { v[w - 1]++; n++; summe += w; } });
  return { n: n, m: n ? Math.round(summe / n * 100) / 100 : 0, v: v };
}

function zeilen_(sh, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 6).getValues()
    .filter(function (r) { return r[1] === id; })
    .map(function (r) { return { z: JSON.parse(r[2]), a: JSON.parse(r[3]), st: r[4], o: JSON.parse(r[5]) }; });
}

function blatt_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('TABELLE'));
  let sh = ss.getSheetByName(BLATT);
  if (!sh) { sh = ss.insertSheet(BLATT); sh.appendRow(['Datum', 'Reihe', 'Ziele', 'Achsen', 'Stunde', 'Texte']); }
  return sh;
}

function mischen_(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/** Ein Apostroph davor: Google wertet die Eingabe dann nie als Formel oder Zahl. */
function text_(s) { return "'" + s; }

function zufall_(n) {
  const zeichen = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < n) {
    Utilities.getUuid().replace(/-/g, '').match(/../g).forEach(function (h, i) {
      if (i !== 6 && i !== 8 && s.length < n) s += zeichen[parseInt(h, 16) % zeichen.length];
    });
  }
  return s;
}

function json_(x) {
  return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
}
