# Aktueller Stand

Stand: 25.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (25.12.2026, noch nicht committet)

- Panel: Startseite mit Symbolen statt Reiterleiste, Erklärungen hinter einem i, lange Seiten als Klapp-Abschnitte, Funktionen als eine Zeile.
- Prototyp `android/probe` (App-ID `io.github.jakobus744.ytx.probe`): ytx auf Android WebView. Bauen mit `gradlew :probe:assembleRelease`. Werte liegen dort nur im localStorage, kein Mini-Player, kein uBlock, keine Mediensteuerung, Debug-Anschluss offen. Nicht verteilen.
- Gemessen (Wischen, Bilder/s): Suchergebnisse YouTube WebView 87 bis 89, Gecko 77 bis 82. Startseite Music WebView 73 bis 86 (abgemeldet), Gecko 45 bis 65 (angemeldet).
- Kopfhörer (Bluetooth): 0 Aussetzer zwischen App und Android in beiden Engines, auch beim Scrollen (Gecko) und bei gesperrtem Bildschirm (WebView).

## Davor (24.12.2026, committet 9222ba3)

- Oberfläche überarbeitet: Wochenrückblick, Menüs und Einstellungen als Blatt von unten (`src/features/sheet.js`), SVG-Symbole (`src/core/icons.js`), Medienzeit aufgeräumt.
- Music: Die Warteschlange entsteht erst, wenn der Player aufgeht (`musicQueue.js`). Vorher lastete der Aufbau die Seite im Hintergrund sekundenlang aus.
- WLAN-Sperre beim Abspielen nur noch unter Android 14.
- Ausgehende Links aus YouTube öffnen direkt im Browser, der Mini-Player kehrt nicht mehr zur Verlassen-Seite zurück. Am Handy noch nicht geprüft.
- Gemessen (Wischen, 90-Hz-Handy): Original-Apps etwa 90 Bilder/s, Webseite in Chrome etwa 85, ytx-App etwa 50 bis 70, ohne ytx nicht schneller. Grenze ist die Gecko-Engine.

## Offen

- Knistern mit Kopfhörern in Music: Ursache offen, kein Pufferproblem messbar. Jakob vergleicht nach Gehör ytx und Prototyp mit demselben Song.
- Prototyp WebView: Google-Anmeldung durch Jakob prüfen (die Seite erscheint, Google kann nach der E-Mail ablehnen, die Kennung wird nicht verfälscht). Klappt sie: angemeldet nachmessen, dann Umstieg planen. Klappt sie nicht: verwerfen, `android/probe` löschen.
- Entscheidung: welche selten genutzten Funktionen wegfallen.
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
