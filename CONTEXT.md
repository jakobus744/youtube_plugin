# Aktueller Stand

Stand: 30.12.2026.

Version 0.4.x, in Benutzung am PC und Handy.

## Zuletzt (30.12.2026, Version 0.4.9)

- Die Android-App prüft beim Öffnen und Zurückkommen frühestens fünf Minuten nach der letzten Prüfung auf Script-Updates. Das kürzere Intervall braucht einmalig eine neue APK.

## Am 30.12.2026 (Version 0.4.8)

- Im Querformat zeigt Antippen jetzt oben links Titel und Kanal, wie in der YouTube-App (`ensureTitle` in `appFullscreen`). Die Handy-Webseite versteckt ihren eigenen Titel dort. Im Headless-Chrome geprüft, am Handy noch nicht.
- Entfernen aus einer Playlist wurde am Handy abgelehnt („nur eigene Playlists“). Zwei Fehler behoben: Aufrufe gingen immer an das erste Konto statt an das gewählte Konto oder den gewählten Kanal (`accountHeaders`), und `LL` braucht `like/removelike` statt `edit_playlist`. Welcher davon es am Handy war, ist offen. Die Meldung nennt jetzt den Grund.
- Rückgängig nach dem Wegwischen aus einer Playlist: Der Eintrag verschwindet sofort, YouTube erfährt es erst nach 5 Sekunden (oder beim Verlassen der Seite). So bleibt beim Rückgängig der Platz erhalten. Im Headless-Chrome geprüft, mit Konto noch nicht.
- Kurze Meldungen (`toast`) sind im hellen Design wieder lesbar.
- App sucht beim Öffnen und Zurückkommen höchstens alle 20 Minuten nach einem neuen Script statt alle 6 Stunden, unverändert nur per 304 (`Script.java`). Mit Android-Attrappen gegen GitHub geprüft, wirkt erst mit neuer APK.
- In „Videos, die ich mag“ (`LL`) wird Gesehenes nicht mehr ausgegraut, weder durch die Playlist-Markierung noch durch den Filter. Andere Playlists unverändert. Im Headless-Chrome mit eingesetztem Fortschritt geprüft, mit Konto noch nicht.
- Behoben: Auf der mobilen Playlist-Seite ließ sich kein Video mehr nach links wegwischen. YouTube baut die Einträge jetzt aus `yt-lockup-view-model`, ytx suchte nur den alten Baustein. Kommt mit dem Script, keine neue APK nötig.
- Im Headless-Chrome auf der echten Seite mit abgefangenem Aufruf geprüft (Seite und Liste unter dem Video). Mit Konto am Handy noch nicht geprüft.

## Am 28.12.2026 (Version 0.4.3)

- Behoben: Nach Pause im Hintergrund ging Play in der Benachrichtigung nicht mehr. YouTube entlud das pausierte Video, sobald die Seite unsichtbar war, danach beendete die App ihre Steuerung. `pipKeepPlaying` hält jetzt auch pausierte Videos (kommt mit dem Script).
- Zusätzlich in der App: Play weckt die Seite zuerst (`Page.Web.wake`), sonst kann die Engine das Video gleich wieder anhalten. Braucht eine neue APK, die nur am Laptop gebaut werden kann (Signatur).
- Im Emulator nachgestellt und geprüft (Display aus, App verlassen, in Music 12 Minuten Pause). Der Fehler trat dort nur bei YouTube auf, bei Music nicht. Am Handy noch nicht geprüft.

## Am 27.12.2026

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

## Von Jakob am Handy bestätigt (27.12.2026)

- Ton läuft im Vollbild bei ausgeschaltetem Display weiter.
- Abgleich mit der echten Nextcloud klappt.
- Kein Knistern mit Kopfhörern in Music mehr, Vorschau bei langem Drücken geht.

## Offen

- APK 0.4.9 am Laptop mit der bisherigen Signatur bauen, per Kabel installieren. Enthält auch das kürzere Intervall für Script-Updates. Danach Play aus der Benachrichtigung am Handy prüfen, vor allem in Music.
- Noch ungeprüft in der App: Dateiauswahl (Sicherung der Musikdaten importieren).
- Die iOS-App (`ios/`, ungetestet) legt die GM-Funktionen noch offen auf `window`, vor einer Nutzung wie in `shim.js` der Android-App schließen.
- Entscheidung: welche selten genutzten Funktionen wegfallen.
- Genre-Vorschläge in „Für dich“ passen noch nicht ganz (Abnahme mit Einschränkung, 03.12.2026). Idee: Genre-Titel nur von Künstlern, die schon gehört werden oder ähnlich sind.
- Wöchentlicher Selbsttest (`tools/canary.mjs`) meldet seit 12.10.2026 `mb.infoPanel` und `player.watermark`. Vermutlich fehlen die Elemente nur auf den Testseiten. Passende Testseiten suchen oder aus der Vergleichsbasis nehmen.
- Kein lokaler Jahresrückblick für Music (Entscheidung Jakob, 01.12.2026).
- 71 noch nicht eingeordnete YouTube-Bausteine aus `npm run check:phone`.

- Handy: Player scrollt nach Vollbild oder Kinomodus weg. Nicht nachstellbar, Wächter in `src/behaviors/mobile.js` gebaut. Bei neuen Fehlerberichten zuerst die Log-Zeilen lesen.
- Statistik und Einordnung neuer YouTube-Bausteine: Pläne in `docs/STATS.md` und `docs/TRIAGE.md`.
- Wünsche für Music: Wischen auf dem Cover, Mini-Player wegwischen, Ansicht für Liedtext und Warteschlange.
