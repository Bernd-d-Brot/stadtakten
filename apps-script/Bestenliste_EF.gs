/**
 * Gemeinsame Bestenliste der EF-Kurse (zonen/), Google Apps Script.
 * Gegenstück zu post() und loadBoard() in zonen/index.html. Anleitung: LIESMICH.md
 *
 * Gespeichert werden Spielername, Kurs, Prüfwert der PIN sowie je Kategorie der beste
 * Lauf (Punkte, Zeit). Die Liste gibt die Prüfwerte nie heraus.
 */

// Muss zu KURSE, CATS, MULT, LIMIT und RUN/MIXRUN/PTRUN/ZCRUN in zonen/index.html passen.
const KURSE = ['Kurs A', 'Kurs B', 'Kurs C', 'Kurs D'];
const AUFGABEN = { s1: 7, s2: 7, s3: 7, s4: 7, s5: 7, zc: 8, pt: 8, mix: 10 };
const SEKUNDEN = { N: 60, E: 75 };
const MAX_JE_KURS = 60; // Schutz vor massenhaft erfundenen Namen

/** Einmal im Editor ausführen: legt die beiden Blätter an. */
function einrichten() {
  PropertiesService.getScriptProperties().setProperty('TABELLE', SpreadsheetApp.getActiveSpreadsheet().getId());
  spieler_(); bestwerte_();
  console.log('Fertig. Jetzt als Web-App bereitstellen.');
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.a !== 'board') return json_({ ok: true, dienst: 'bestenliste-ef' });
  return json_({ ok: true, rows: daten_(bestwerte_(), 5) }); // [name, kurs, cat, best, sec]
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return fehler_('Ungültige Anfrage'); }
  if (!d || (d.a !== 'reg' && d.a !== 'score')) return fehler_('Ungültige Anfrage');
  if (typeof d.name !== 'string' || !/^[A-Za-zÄÖÜäöüß0-9 ._-]{3,16}$/.test(d.name) || d.name !== d.name.trim()) return fehler_('Name nicht erlaubt');
  if (KURSE.indexOf(d.kurs) < 0) return fehler_('Kurs unbekannt');
  if (typeof d.pin !== 'string' || !/^([0-9a-f]{64}|x[0-9a-f]{1,8})$/.test(d.pin)) return fehler_('PIN ungültig');
  if (d.a === 'score' && !laufGueltig_(d)) return fehler_('Ergebnis nicht plausibel');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return fehler_('Gerade viel los, versuch es gleich nochmal');
  try {
    // Auch "score" meldet an: Wer sich vor dem Freischalten angemeldet hat, ist hier noch unbekannt.
    const s = anmelden_(d);
    if (s.err) return fehler_(s.err);
    if (d.a === 'score' && d.pts > 0) eintragen_(s.name, d);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return json_({ ok: true });
}

function anmelden_(d) {
  const sh = spieler_();
  const imKurs = daten_(sh, 3).filter(function (r) { return r[1] === d.kurs; });
  const da = imKurs.filter(function (r) { return r[0].toLowerCase() === d.name.toLowerCase(); })[0];
  if (da) return da[2] === d.pin ? { name: da[0] } : { err: 'Name schon vergeben oder PIN falsch' };
  if (imKurs.length >= MAX_JE_KURS) return { err: 'In diesem Kurs sind keine Plätze mehr frei' };
  sh.appendRow([text_(d.name), d.kurs, text_(d.pin)]);
  return { name: d.name };
}

function eintragen_(name, d) {
  const sh = bestwerte_();
  const L = daten_(sh, 5);
  for (let i = 0; i < L.length; i++) {
    if (L[i][0] === name && L[i][1] === d.kurs && L[i][2] === d.cat) {
      if (d.pts > L[i][3] || (d.pts === L[i][3] && d.sec < L[i][4])) sh.getRange(i + 2, 4, 1, 2).setValues([[d.pts, d.sec]]);
      return;
    }
  }
  sh.appendRow([text_(name), d.kurs, d.cat, d.pts, d.sec]);
}

/** Passt das Ergebnis zu den Regeln der App (100 Punkte + höchstens 50 Zeitbonus, Experte ×1,5)? */
function laufGueltig_(d) {
  if (!Object.prototype.hasOwnProperty.call(AUFGABEN, d.cat) || !Object.prototype.hasOwnProperty.call(SEKUNDEN, d.lvl)) return false;
  if (![d.pts, d.sec, d.r, d.n].every(function (x) { return Number.isInteger(x) && x >= 0; })) return false;
  const mal = d.lvl === 'E' && d.cat !== 'zc' && d.cat !== 'pt' ? 1.5 : 1;
  return d.n >= 1 && d.n <= AUFGABEN[d.cat] && d.r <= d.n && d.sec <= d.n * SEKUNDEN[d.lvl] + 1 &&
    d.pts >= d.r * 100 * mal && d.pts <= d.r * 150 * mal;
}

function spieler_() { return blatt_('Spieler', ['Name', 'Kurs', 'PIN-Prüfwert']); }
function bestwerte_() { return blatt_('Bestwerte', ['Name', 'Kurs', 'Kategorie', 'Punkte', 'Sekunden']); }

function blatt_(titel, kopf) {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('TABELLE'));
  let sh = ss.getSheetByName(titel);
  if (!sh) { sh = ss.insertSheet(titel); sh.appendRow(kopf); }
  return sh;
}

function daten_(sh, spalten) {
  const n = sh.getLastRow() - 1;
  return n < 1 ? [] : sh.getRange(2, 1, n, spalten).getValues();
}

/** Ein Apostroph davor: Google wertet die Eingabe dann nie als Formel, Zahl oder Datum. */
function text_(s) { return "'" + s; }

function fehler_(err) { return json_({ ok: false, err: err }); }

function json_(x) {
  return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
}
