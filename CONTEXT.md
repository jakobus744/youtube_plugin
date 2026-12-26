# Aktueller Stand

Stand: 25.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (25.12.2026, noch nicht committet)

- Die App gibt es in zwei Fassungen aus demselben Projekt: `gecko` (Firefox, bisherige Haupt-App, 98 MB) und `chrome` (Android WebView, 1,8 MB, App-ID mit `.probe`, Name „ytx Test“). `npm run apk` und `npm run apk:chrome`. Der Prototyp `android/probe` ist gelöscht. Aufbau in `docs/ANDROID-APP.md`, Abschnitt 1a.
- Google-Anmeldung klappt in der Chrome-Fassung. Einstellungen und Verlauf hat sie aus der Firefox-Fassung übernommen.
- Gemessen (angemeldet, Startseite wischen, Bilder/s): YouTube Chrome 90, Firefox 61 bis 76. Music Chrome 78 bis 88, Firefox 42 bis 63. YouTube mit laufender Musik im Hintergrund in Chrome 89 bis 90.
- Panel: sechs bis sieben Einträge statt elf, verwandte Seiten liegen hinter einem Umschalter. Technische Schalter eingeklappt. Keine Funktion entfernt.
- Fertige Designs (`src/registry/designs.js`) mit Vorschau. Eigene Farben bleiben als „Eigenes“ erhalten.
- Behoben: Zurück-Taste schließt das Panel statt der App. Textfarbe blieb manchmal weiß (Farbvariablen wurden zu früh gelesen).

## Davor (24.12.2026, committet 9222ba3)

- Oberfläche überarbeitet: Wochenrückblick, Menüs und Einstellungen als Blatt von unten (`src/features/sheet.js`), SVG-Symbole (`src/core/icons.js`), Medienzeit aufgeräumt.
- Music: Die Warteschlange entsteht erst, wenn der Player aufgeht (`musicQueue.js`). Vorher lastete der Aufbau die Seite im Hintergrund sekundenlang aus.
- WLAN-Sperre beim Abspielen nur noch unter Android 14.
- Ausgehende Links aus YouTube öffnen direkt im Browser, der Mini-Player kehrt nicht mehr zur Verlassen-Seite zurück. Am Handy noch nicht geprüft.
- Gemessen (Wischen, 90-Hz-Handy): Original-Apps etwa 90 Bilder/s, Webseite in Chrome etwa 85, ytx-App etwa 50 bis 70, ohne ytx nicht schneller. Grenze ist die Gecko-Engine.

## Offen

- Knistern mit Kopfhörern in Music: Ursache offen, kein Pufferproblem messbar. Jakob vergleicht nach Gehör ytx Music und ytx Music Test mit demselben Song.
- Chrome-Fassung zur Haupt-App machen: Jakob testet sie zuerst im Alltag. Sie hat keinen Werbeblocker, ohne Premium kommt also Werbung. Nach dem Umstieg ist eine neue Anmeldung nötig.
- Chrome-Fassung noch ungeprüft: Nextcloud-Abgleich, Dateiauswahl, lange gedrückte Vorschau, Drehen ins Vollbild, Wiedergabe bei gesperrtem Bildschirm.
- Entscheidung: welche selten genutzten Funktionen wegfallen.
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
