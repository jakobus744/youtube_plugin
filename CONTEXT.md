# Aktueller Stand

Stand: 24.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (24.12.2026, noch nicht committet)

- Oberfläche überarbeitet: Wochenrückblick, Menüs und Einstellungen als Blatt von unten (`src/features/sheet.js`), SVG-Symbole (`src/core/icons.js`), Medienzeit aufgeräumt.
- Music: Die Warteschlange entsteht erst, wenn der Player aufgeht (`musicQueue.js`). Vorher lastete der Aufbau die Seite im Hintergrund sekundenlang aus.
- WLAN-Sperre beim Abspielen nur noch unter Android 14.
- Ausgehende Links aus YouTube öffnen direkt im Browser, der Mini-Player kehrt nicht mehr zur Verlassen-Seite zurück. Am Handy noch nicht geprüft.
- Gemessen (Wischen, 90-Hz-Handy): Original-Apps etwa 90 Bilder/s, Webseite in Chrome etwa 85, ytx-App etwa 50 bis 70, ohne ytx nicht schneller. Grenze ist die Gecko-Engine.

## Offen

- Knistern mit Kopfhörern in Music: Ursache offen. Am Lautsprecher 0 Aussetzer. Mit verbundenen Kopfhörern messen, dann `media.cubeb_latency_playback_ms` und `media.cubeb.backend` vergleichen.
- Entscheidung: Prototyp mit Android WebView (Chromium) statt GeckoView. Zuerst Google-Anmeldung, Ton im Hintergrund und Werbung klären.
- Entscheidung: welche selten genutzten Funktionen wegfallen.
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
