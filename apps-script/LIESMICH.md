# Feedback und EF-Bestenliste freischalten

Zwei getrennte Google-Tabellen mit je einem Skript. Die vorhandene Web-App der Stadtakten-Bestenliste (Q2) bleibt unberührt.

| Skript | Adresse kommt nach |
|---|---|
| `Feedback_Stadtakten.gs` | `index.html`, im Block `"feedback"` das Feld `"url": ""` |
| `Bestenliste_EF.gs` | `zonen/index.html`, `const SCORE_URL="";` (Zeile 103) |

## Bereitstellen (für jedes Skript einmal)

1. Neue Google-Tabelle anlegen, dann **Erweiterungen > Apps Script** öffnen.
2. Den vorhandenen Code löschen, den Inhalt der `.gs`-Datei einfügen und speichern.
3. Oben die Funktion `einrichten` wählen, **Ausführen** klicken und den Zugriff erlauben. Google warnt dabei vor einer nicht überprüften App. Das ist dein eigenes Skript.
4. Nur beim Feedback: Im Ausführungsprotokoll stehen der **Schlüssel** für die Lehrkraftansicht und der **Kurscode** für den Kurs. Beide notieren. Sie stehen auch unter **Projekteinstellungen > Skripteigenschaften** und lassen sich dort ändern. Nie ins Repository schreiben, es ist öffentlich.
5. **Bereitstellen > Neue Bereitstellung**, Typ **Web-App** (auch „Webanwendung“). Ausführen als: **Ich**. Zugriff: **Jeder**, nicht „Jeder mit Google-Konto“. Fehlt „Jeder“, sperrt das Schulkonto die Freigabe; dann ein privates Google-Konto nehmen.
6. Die Adresse, die auf `/exec` endet, in einem privaten Browserfenster öffnen. Es muss ohne Anmeldung eine Zeile mit `"ok":true` erscheinen.
7. Die Adresse an der Stelle aus der Tabelle oben zwischen die Anführungszeichen setzen.

Nach einer Änderung am Skript: **Bereitstellen > Bereitstellungen verwalten > Bearbeiten > Neue Version**. So bleibt die Adresse gleich.

## Feedback

- **Zeitfenster** an zwei Stellen gleich eintragen: `von`, `bis` und `rueckkanal` in `index.html`, `fenster` in `Feedback_Stadtakten.gs`.
- **Auswertung:** `https://bernd-d-brot.github.io/stadtakten/#lehrkraft`, Schlüssel eingeben. Sie öffnet ab 5 Rückmeldungen.
- **Anonym:** Gespeichert werden der Tag ohne Uhrzeit, die Antworten und die Reihe, kein Name, kein Gerät, kein Kurscode. Die Auswertung mischt die Texte. Der Versionsverlauf der Tabelle kann Uhrzeiten zeigen; die Tabelle deshalb nicht teilen und nach der Besprechung löschen.
- **Höchstens 15 Rückmeldungen** (Kursgröße, `max`). Das Skript erkennt nicht, ob jemand von zwei Geräten sendet, denn dafür müsste es Personen unterscheiden.

## Bestenliste

- Blatt `Spieler` (Name, Kurs, PIN-Prüfwert) und Blatt `Bestwerte` (je Kategorie der beste Lauf).
- PIN vergessen oder Name unpassend: die Zeile in `Spieler` löschen, bei unpassendem Namen auch die Zeilen in `Bestwerte`.
- Rekorde, die vor dem Freischalten gespielt wurden, liegen nur auf den Handys und werden nicht nachgetragen.

## Test

`npm i --no-save playwright && npx playwright install chromium && node apps-script/test/test.js` klickt beide Apps gegen eine lokale Attrappe durch. Es wird nichts an Google gesendet.

## Was übertragen wird

**Feedback**, alles per POST (Text mit JSON):

- Senden: `{reihe, code, z:{Ziel:1–4}, a:{Achse:1–4}, st:Stunde, o:[Text, Text]}`. Antwort `{ok:true}` oder `{ok:false, grund}` mit `Zeitfenster`, `voll`, `Code` oder `Werte`.
- Auswerten: `{aktion:"auswerten", reihe, key}`. Antwort `{ok, n, z:{Ziel:{n,m,v}}, m, v, st, o, vor?}`.

**Bestenliste:**

- POST `{a:"reg", name, kurs, pin}` und `{a:"score", name, kurs, pin, cat, lvl, pts, sec, r, n}`. Antwort `{ok:true}` oder `{ok:false, err}`. `pin` ist ein Prüfwert, nie die PIN selbst.
- GET `?a=board`. Antwort `{ok:true, rows:[[name, kurs, cat, best, sec], …]}`.
