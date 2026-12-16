# Aktueller Stand

Stand: 16.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (16.12.2026, noch nicht committet)

- Handy-App: Zurück vom laufenden Video und Tipp auf die neue Kanalzeile (seit Dezember kein Link mehr) schicken das Video in den Mini-Player. Offene Kommentare schließt Zurück zuerst (App schickt Escape, ytx klickt Schließen).
- GeckoView 157 auf 162.0.20261204170453 gehoben, dafür compileSdk 37.2.
- Scrollen gemessen (Gecko-Profil): ytx etwa 2 % der Arbeit, lange Hänger kommen aus YouTubes eigenem Code beim Nachladen der Karten.

## Offen

- Desktop-Prüfung im Browser steht aus (YouTube am Laptop nur nach Rückfrage öffnen).
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
