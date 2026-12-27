# Aktueller Stand

Stand: 27.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (27.12.2026)

- Medienzeit neu gestaltet: eine gemeinsame Ansicht für Alles, YouTube und Music (`src/features/stats/`).
- Auswahlfelder öffnen ein eigenes Blatt von unten (`menuSelect` in `src/features/ui.js`) statt des grauen Android-Menüs.
- Equalizer entfernt. Tageslimit und Pausen-Erinnerung sind aus und müssen bewusst eingeschaltet werden.
- Behoben: Display aus im Vollbild stoppte Video und Ton (`MainActivity.FullBox`). Im Emulator nachgestellt und behoben, am Handy noch nicht geprüft.
- Das Display selbst ging laut Android-Protokoll zweimal durch die Ein/Aus-Taste aus, ältere Fälle sind nicht mehr belegbar. Solange ein Video läuft, hält die App das Display an.

## Am 26.12.2026

- Die Android-App nutzt nur noch die Chrome-Engine von Android. Firefox-Fassung, uBlock, Werbe-Countdown und die Einstellung zum Ton anderer Apps sind entfernt. Letzter Stand mit beiden Fassungen: `ab57230`.
- App-ID bleibt `io.github.jakobus744.ytx.probe`, damit Anmeldung und Daten erhalten bleiben. Name jetzt „ytx“ und „ytx Music“.
- Behoben: Medienzeit ließ sich seitlich verschieben, Balken in der YouTuber-Liste fehlten, Music fragte beim Zurück „Seite verlassen?“ und lud neu.
- Behoben: Startet Music über einen Link, klappt Zurück den Player wieder zu. „Videos gleich mit Ton starten“ ist jetzt auch in bestehenden Profilen an.
- Sicherheit: Skripte der YouTube-Seite kommen in der App nicht mehr an gespeicherte Werte oder Anfragen.
- Nextcloud-Abgleich im Emulator gegen einen Testserver geprüft: Hochladen, Herunterladen, falsches Passwort und fremder Server abgewiesen.
- `npm run check:phone` ohne Fehler, Videolinks mit Ton, Drehen ins Vollbild.
- Am Handy geprüft: Music mit Link, Zurück, Hintergrund, gesperrtem Bildschirm, Pause- und Play-Taste.

## Am 25.12.2026 (committet ab57230)

- Chrome-Fassung gebaut, Einstellungen und Verlauf übernommen. Gemessen (Wischen, Bilder/s): YouTube 90 statt 61 bis 76, Music 78 bis 88 statt 42 bis 63.
- Panel: sechs bis sieben Einträge statt elf, fertige Designs (`src/registry/designs.js`), eigene Farben bleiben als „Eigenes“ erhalten.
- Behoben: Zurück-Taste schließt das Panel statt der App. Textfarbe blieb manchmal weiß.

## Davor (24.12.2026, committet 9222ba3)

- Oberfläche überarbeitet: Wochenrückblick, Menüs und Einstellungen als Blatt von unten (`src/features/sheet.js`), SVG-Symbole (`src/core/icons.js`), Medienzeit aufgeräumt.
- Music: Die Warteschlange entsteht erst, wenn der Player aufgeht (`musicQueue.js`). Vorher lastete der Aufbau die Seite im Hintergrund sekundenlang aus.
- WLAN-Sperre beim Abspielen nur noch unter Android 14.
- Ausgehende Links aus YouTube öffnen direkt im Browser, der Mini-Player kehrt nicht mehr zur Verlassen-Seite zurück. Am Handy noch nicht geprüft.
- Gemessen (Wischen, 90-Hz-Handy): Original-Apps etwa 90 Bilder/s, Webseite in Chrome etwa 85, ytx-App etwa 50 bis 70, ohne ytx nicht schneller. Grenze ist die Gecko-Engine.

## Offen

- Knistern mit Kopfhörern in Music: Jakob prüft nach Gehör, ob es mit der Chrome-Engine weg ist.
- Noch ungeprüft in der App: Nextcloud-Abgleich mit dem echten Server (27.12. am Handy: 401, gespeichert sind 60 statt 29 Zeichen, die Sperre 429 ist vorbei. Jakob muss das App-Passwort im neuen Feld eintragen), Dateiauswahl, lange gedrückte Vorschau, neue Google-Anmeldung.
- Die iOS-App (`ios/`, ungetestet) legt die GM-Funktionen noch offen auf `window`, vor einer Nutzung wie in `shim.js` der Android-App schließen.
- Display aus im echten Vollbild (Vollbild-Knopf) am Handy prüfen. Gedreht (Ersatz-Vollbild) lief das Video am 27.12. bei ausgeschaltetem Display 20 s weiter.
- `check:phone` misst den YouTube-Player zu früh und meldet dann Fehler, obwohl das Video läuft (27.12.).
- Entscheidung: welche selten genutzten Funktionen wegfallen.
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
