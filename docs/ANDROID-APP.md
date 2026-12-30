# ytx Android-App: Aufbau, Entscheidungen, Betrieb

Stand: 2026-12-26, Version 0.4.2. Die Kurzanleitung zum Installieren steht in der [README](../README.md), hier steht, wie es gebaut ist und warum.

## 1. Aufbau

- **Engine**: Android WebView, also die Chrome-Engine, die auf dem Handy schon installiert ist und sich über den Play Store aktualisiert. Die APK ist deshalb nur 1,8 MB groß. Zwei Einträge in der App-Übersicht: `MainActivity` (YouTube) und `MusicActivity` (erbt davon, andere Start-Adresse, eigene Einstellungen). Beide laufen in einem Prozess und teilen Anmeldung und Speicher.
- **App-ID**: `io.github.jakobus744.ytx.probe`. Die Endung stammt aus der Testzeit und bleibt: Eine andere ID wäre für Android eine neue App ohne Anmeldung und Daten.
- **ytx selbst**: `Script.java` setzt `shim.js` (GM-Funktionen, Medientasten, Teilen) und den ytx-Code als ein gemeinsames Startskript vor jede Seite, holt Updates von GitHub und führt Anfragen aus. `Page.java` ist eine Ansicht samt Brücke, `Store.java` speichert die Werte.
- **Schutz der Brücke**: Die GM-Funktionen sind nur im Startskript sichtbar, nicht auf `window`. `ytxNative` wird sofort von `window` entfernt, und jede Nachricht braucht ein Geheimnis, das nur das Startskript kennt. Es steht vor dem JSON und nie in einem Objekt, sonst könnte die Seite es über ein eigenes `toJSON` mitlesen. Nachrichten haben keinen Prototyp, damit sie auf diesem Weg auch nicht ausgetauscht werden. Skripte der Seite kommen so weder an gespeicherte Werte (Nextcloud-Passwort) noch an Anfragen. Anfragen gehen nur an die Hosts aus `@connect`. Eine vollständige Trennung ist das nicht: ytx läuft in derselben Umgebung wie die Seite und nutzt an anderen Stellen deren Funktionen. Offen für die Seite bleiben `__ytxNative` (Befehle wie Verkleinern) und `__ytxAppLog`.
- **Kein Werbeblocker**: Ohne Premium kommt Werbung.
- **Links**: Von Webseiten kommende `intent:`-Links verlieren festes Ziel, Zusatzdaten und Rechte. Die eigene App ist als Ziel gesperrt (`openOutside`). Von anderen Apps nimmt ytx nur https-Adressen der drei YouTube-Seiten an.
- **Ton anderer Apps**: Das regelt die Engine selbst.
- **Zurück-Taste im Panel**: Das Panel meldet `panel:1` oder `panel:0`, die App schickt dann Escape an die Seite.
- **Seite verlassen**: Die Rückfrage von Chrome („Navigation bestätigen“) beantwortet `onJsBeforeUnload` selbst. Öffnet ein Link einen Titel in der laufenden Music-App, beginnt der Verlauf neu (`freshUrl`), sonst lädt Zurück die alte Seite und die Musik ist weg.
- **Zurück**: `goBack` und `canGoBack` überspringen Einträge, die eine Seite ohne Fingertipp angelegt hat, zum Beispiel die Startseite unter dem Music-Player. Deshalb fragt die App `copyBackForwardList` und lässt die Seite `history.back()` ausführen. Beim Testen über die Entwickler-Schnittstelle `userGesture: false` setzen, sonst fällt der Fehler nicht auf.
- **Ton bei Links**: YouTube startet direkt geöffnete Videos stumm, `appSound` schaltet den Ton ein. Im Prüfmodus (`#ytxcheck`) bleibt es stumm.
- **Messen**: `gradlew -Pinspect=true assembleRelease` öffnet den Entwickler-Zugang. Nur zum Messen, nicht verteilen.

### Warum nicht mehr Firefox

Bis 25.12.2026 steckte GeckoView (Firefox) in der App, letzter Stand mit beiden Fassungen: Commit `ab57230`.

| Wischen, 90-Hz-Handy | Firefox | Chrome |
|---|---|---|
| YouTube Startseite | 61 bis 76 Bilder/s | 90 Bilder/s |
| Music Startseite | 42 bis 63 Bilder/s | 78 bis 88 Bilder/s |
| Größe der APK | 98 MB | 1,8 MB |

- Belegt: Ohne ytx war Firefox nicht schneller, die Grenze lag in der Engine.
- Wahrscheinlich, nicht einzeln gemessen: YouTube ist auf Chrome abgestimmt, und Android gibt seiner eigenen WebView einen direkteren Weg zum Bildschirm als einer mitgebrachten Engine.
- Aufgegeben: uBlock Origin, der Countdown nach geblockter Werbung und die Einstellung „Wenn eine andere App Ton abspielt“.

## 2. Funktionen im Android-Teil

| Funktion | Wo | Hinweise |
|---|---|---|
| Mini-Player | `MainActivity` (`minimize`, `expand`, `closeMini`) | Das Video bleibt in seiner Sitzung, eine zweite Sitzung lädt die vorherige Seite. Ein neues Video schließt das alte Fenster. Die Ansicht wechselt nur Größe und Platz und wird nie umgehängt, sonst stockt das Video. |
| Mini-Oberfläche | `src/sites/miniMode.js` | Erkennt das kleine Fenster an der Fenstergröße (höchstens 480x300) auf einer Videoseite, blendet alles außer dem Video aus und zeigt Pause, Weiter, Schließen. |
| Hintergrund-Wiedergabe | `PlaybackService` | Dienst im Vordergrund (Typ `mediaPlayback`), solange eine Sitzung spielt. Benachrichtigung im Medien-Stil mit Titel, Künstler, Vorschaubild und Zurück, Pause, Weiter. Eine Android-`MediaSession` bedient Sperrbildschirm und Kopfhörer-Tasten. WebView hat keine Media Session, deshalb meldet `shim.js` Zustand und Titel. Solange etwas spielt, hält der Dienst eine Wach-Sperre und unter Android 14 auch eine WLAN-Sperre (`syncLocks`, Recht `WAKE_LOCK`), sonst schläft das Handy bei ausgeschaltetem Bildschirm ein. |
| Bild-in-Bild | `MainActivity.onUserLeaveHint` | Nur auf YouTube (nicht in Music) und nur, wenn Medien laufen und eine Videoseite offen ist. Mit Mini-Player wird dessen Sitzung auf volle Größe gezogen. |
| Zurück-Taste | `handleBack` | Vollbild verlassen, Verlauf zurück, zur Startseite, dann App in den Hintergrund. |
| Dateiauswahl | `onShowFileChooser` | Den Farbwähler bringt WebView selbst mit. |
| App-Updates | `AppUpdater`, `InstallReceiver` | Prüft alle 12 Stunden die GitHub-Releases und fragt „Installieren?“. Der Empfänger ist nicht exportiert (Sicherheitsbefund: sonst konnte eine fremde App die Installation lenken). |
| Fehlerseite | `onReceivedError` | Eigene HTML-Seite mit Hinweis. Ein nicht auflösbarer Name verweist auf VPN/DNS. Alle Texte werden maskiert (Sicherheitsbefund: XSS). |

## 3. Funktionen im Userscript für die App

- **Mobil-Seite** (`src/sites/mobile.js`): ytx-Leiste unter dem Video, standardmäßig eingeklappt (Chip „ytx“). Dort Transkript, Playlist-Werkzeuge und der Knopf „Herunterladen (YouTube-App)“. Seiten-Daten kommen über `registry/mobile/paths.js`, ausgewählt per `SITE_ID` in `sitePaths.js`.
- **Wischgesten** (`src/behaviors/mobile.js`, `swipeDownBack`): nach unten verkleinert, nach oben Vollbild. Gilt im ganzen Player außer an der Zeitleiste. Die Maße sind in CSS-Pixeln (55 CSS-Pixel entsprechen etwa 1,4 cm).
- **Music** (`src/behaviors/music.js`, `src/features/music/sleepTimer.js`): Wischen auf Cover oder Leiste wechselt den Titel. Der Sleep-Timer (Mond-Knopf) steht neben dem Stern. Karten der Reihe „Für dich“ öffnen den Song über die Adresse, wenn der interne Weg nichts tut. Das Neu-Mischen gibt nach 25 s auf.
- **Vorschau und Zeitleiste** (`src/behaviors/mobile.js`, `longPressPreview`, `tapSeek`): Die Vorschau legt ein Overlay mit dem offiziellen Einbett-Player (`youtube.com/embed`, stumm, `enablejsapi`) über das Thumbnail und steuert ihn per `postMessage`, 1,7-fach vergrößert, damit Titelzeile und Logo außerhalb liegen. `tapSeek` springt bei einem kurzen Tipp (unter 0,6 s, unter 24 px Bewegung) mit `seekTo` an die Stelle.
- **Kleines Fenster ohne Premium** (`src/behaviors/mobile.js`, `pipKeepPlaying`): Der YouTube-Player vergleicht bei jeder Größenänderung `outerWidth × outerHeight` mit der Bildschirmfläche. Unter einem Drittel hält er das für Bild-in-Bild und pausiert, wenn das Video nicht als hintergrundfähig markiert ist (nur mit Premium). In der App melden `outerWidth` und `outerHeight` deshalb immer die Bildschirmgröße.
- **Bildschirm aus ohne Premium** (gleiche Stelle): Bei ausgeschaltetem Bildschirm meldet die Engine die Seite als unsichtbar (`visibilitychange`), auch wenn die Sitzung aktiv bleibt. Ohne Premium entlädt YouTube daraufhin das Video (Ereignis `emptied`, kein Aufruf von `pause()`). Solange ein Video spielt, hält `pipKeepPlaying` das Ereignis am Fenster an und meldet `hidden` und `visibilityState` als sichtbar. Das gilt auch für ein pausiertes Video mit Ton, sonst findet Play in der Benachrichtigung nichts mehr zum Abspielen. Ohne angefangenes Video bleibt alles echt, damit das Speichern beim Verlassen weiter greift.
- **Play aus dem Hintergrund** (`Page.Web.wake`): Eine pausierte Seite darf für die Engine unsichtbar sein, das spart Akku. Vor Play meldet die App sie bis zu 10 Sekunden als sichtbar, sonst kann die Engine das Video gleich wieder anhalten.
- **Bildschirm aus im Vollbild** (`MainActivity.FullBox`): Im Vollbild zeigt die Engine das Video in einer eigenen Ansicht, an `Page.Web` vorbei. Ohne Schutz wird die Seite dort unsichtbar, die Engine hält das Video an (`timeupdate` mit `paused`), und YouTubes Hintergrundprüfung entlädt es. `FullBox` meldet die Ansicht als sichtbar, solange etwas spielt.
- **Graph der meistgesehenen Stellen** (`src/behaviors/heatmap.js`): Ohne Anmeldung zeigt die mobile Seite den Graph beim Ziehen selbst (`yt-progress-bar-heatseeker`). Fehlt er, zeichnet ytx ihn aus den `heatMarkers` der Seitendaten oder aus einer Markerliste vom Typ `MARKER_TYPE_HEATMAP` (`ytInitialData` und mitgelesene Antworten über `src/core/ytResponses.js`) über die Zeitleiste. Eingehängt wird er am positionierten Vorfahren der Leiste, im Player selbst läge er unter der Bedienebene. Der Graph erscheint schon beim Berühren, nicht erst beim Ziehen (YouTubes eigener ist bis dahin 0 Pixel hoch). Die Werte werden auf ihren eigenen Bereich gestreckt, sonst wirkt ein gleichmäßig gesehenes Video wie ein flacher Streifen.
- **Player-Zeichen in der Vorschau** (`assets/ytx/embed.js`, zweites Startskript für `www.youtube.com`): Das Skript läuft im Rahmen des Einbett-Players und blendet Bedienfeld, Pause, Teilen, Uhr, Logo und Kacheln per CSS aus. Im Rahmen nutzt YouTube die mobile Oberfläche (`ytm-…`, `player-controls-…`), nicht die `ytp-…`-Namen des Desktop-Players. Auslesen der Elementnamen ging nur mit einer Textanzeige im Rahmen, ein Konsolenprotokoll kommt nicht an.
- **Vollbild per Knopf** (`MainActivity.watchOrientation`): Die Seite sperrt dabei die Ausrichtung auf quer. Ein `OrientationEventListener` hebt die Sperre auf, sobald das Handy einmal quer und dann wieder hochkant gehalten wurde.
- **Vollbild ohne Berührung** (`appFullscreen`): Der Browser erlaubt `requestFullscreen` nur kurz nach einer Berührung. Kippt man ohne frische Berührung, setzt `data-ytx-faux` den Player per CSS auf die ganze Seite (`src/sites/mobile.js`). **Bild füllen**: Knopf `#ytx-fill-btn` steht in `.player-controls-bottom-right` neben dem Vollbild Knopf von YouTube, übernimmt dessen Sichtbarkeit und skaliert das Video per `scale` auf Bildschirmgröße. Ohne Berührung zeigt der Player zuerst nur das Bild, die erste Berührung holt das echte Vollbild mit Leiste. Die Player Leiste im Vollbild nutzt `--ytx-accent` (Akzent des Looks, sonst Textfarbe) aus den erkannten Hash Variablen.
- **Music unten** (`src/behaviors/music.js`, `m.bottomNav`): Eigene Leiste, hängt an `documentElement` (beim Start gibt es noch kein `body`). Sie klickt die Einträge der Seitenleiste (`tap` und `click`), Suchen öffnet die Suchleiste. Die Playerleiste und ihr Titelbild werden um 56 Pixel nach oben geschoben, ab geöffnetem Player ist die Leiste weg.
- **Music zurück** (`src/behaviors/musicBack.js`): Öffnet Music den Player selbst, legt Music einen Verlaufseintrag `/watch` an, zurück klappt ihn dann zu. Startet die App aber direkt im Player (zuletzt gespielter Titel, geteilter Link), fehlte darunter jeder Eintrag. Zurück öffnete dann von der Startseite aus den Player wieder oder blieb nach der Künstlerseite wirkungslos. `musicBack` ersetzt deshalb beim Start den ersten Eintrag durch die Startseite (`ytxHome`) und legt den Player-Eintrag darüber. Ablauf jetzt: Player, zurück zur Startseite, zurück in den Hintergrund.
- **Music-Aussehen auf dem Handy**
 (`src/features/music/ui.js`): Der Farbverlauf der Seite wiederholte sich auf Höhe des Titelbildes und erzeugte eine harte Kante. Er läuft jetzt in einem Stück, das Titelbild hinter der Kopfzeile ist aus. Die Playerleiste nimmt den Farbton der Seite an (`--ytx-tint`, alle 1,5 s aus dem Verlauf gelesen).
- **Look koppeln**: Theme und Farben gelten für YouTube, Music und Mobil gemeinsam (Standard seit der Migration `link-look-default-on`, abschaltbar unter „Design“).

## 4. Nextcloud-Abgleich der Profile

- Modul `src/core/cloudSync.js`, Bedienung unter „Einstellungen“ › „Profile“. WebDAV: `MKCOL` auf `<Server>/remote.php/dav/files/<Benutzer>/ytx`, dann `PUT` und `GET` auf `profiles.json`. Anmeldung mit Nextcloud-App-Passwort per Basic-Auth.
- Standard-Adresse `http://pi.tail5f332e.ts.net:8181` (Tailscale). Auf dem Handy muss Tailscale an sein.
- Das Passwort liegt nur in den lokalen Einstellungen und wird aus Export und Datei herausgehalten (`exportJson`).
- Der Abgleich ist bewusst manuell: „Herunterladen“ überschreibt gleichnamige Profile, es gibt kein Zusammenführen. Nicht dabei: Verlauf, Abo-Gruppen, Downloads-Liste.
- Erlaubte Server stehen nur in `@connect` in `build.mjs`.
- Nachweis, dass der Upload ankommt: Die Datei liegt auf dem Pi unter `/mnt/nextcloud/Nextcloud/Jakob/files/ytx/profiles.json`. Der Ordner `ytx` liegt im Hauptverzeichnis der Nextcloud, nicht unter `Entwicklung`.

## 5. Download-Liste und was bewusst fehlt

- Der Knopf „Herunterladen (YouTube-App)“ pausiert das Video, merkt Titel und ID im Bucket `downloads` und öffnet das Video in der offiziellen YouTube-App. Der Panel-Tab „Downloads“ listet sie, „Öffnen“ springt wieder in die App.
- **Nicht gebaut**: Videos selbst herunterladen oder die Streams der Webseite herauslösen (verstößt gegen die Nutzungsbedingungen und umgeht YouTubes Schutz). Ebenso nicht gebaut: den Download in der Original-App über eine Bedienungshilfe auslösen (fragil, sehr weitgehende Berechtigung, Fertigmeldung nicht erkennbar, wahrscheinlich gegen die Nutzungsbedingungen). Die Original-App hat keine Schnittstelle für „lade Video X“.
- **Offen für Music**: Mini-Player wegwischen (die Webseite kennt kein „Player schließen“), Liedtext-Ansicht an einem Titel mit Text prüfen.

## 6. Test auf dem Handy

- adb liegt unter `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`. USB-Debugging am Handy an. Vor dem Tippen immer einen Screenshot machen (`exec-out screencap -p`), nie blind tippen. Koordinaten im Screenshot sind 1,2-mal kleiner als die echten Pixel.
- Seitenprotokoll: `adb logcat -s ytx-page` zeigt Aufrufe von `window.__ytxAppLog(...)`. Für die Fehlersuche kurz einbauen und danach wieder entfernen.
- Vor dem Test die Lautstärke prüfen. Die Medientaste `KEYCODE_MEDIA_PAUSE` pausiert, wenn etwas unerwartet läuft.
- Mit VPN/Pi-hole-DNS als einzigem Nameserver lädt nichts. VPN ausschalten oder Tailscale verwenden.
- **Prüfskript** `npm run check:phone` (`tools/phone-check.mjs`): Öffnet per adb die Startseite und ein Video in YouTube sowie einen Titel in Music, drückt zurück und prüft dabei Player, laufendes Video, Graph-Daten, Music-Zustand, Leiste und Navigation. Die Seite meldet ihren Zustand über den Prüfmodus `appCheck` (`src/behaviors/appCheck.js`), aktiv nur bei Adressen mit `#ytxcheck`, als Zeile `YTXCHECK {json}` im Log. Bericht mit Screenshots unter `check-out/<zeit>/report.md` (nicht im Git). Beendet die App einmal und spielt kurz ab, am Ende wird pausiert. Handy muss frei und entsperrt sein. Neue Fälle als weiteres `scenario` im Skript ergänzen. Der nächtliche Lauf ohne Handy steht in `docs/NIGHTLY.md`.

## 7. Versionen und Veröffentlichen

- **Userscript**: `version` in `package.json` erhöhen, `npm run build`, `dist/` committen und pushen. Die App schaut beim Öffnen und Zurückkommen nach, frühestens fünf Minuten nach der letzten Prüfung (APK 0.4.6 bis 0.4.8: 20 Minuten, bis APK 0.4.5: 6 Stunden).
- **App**: Wenn der Android-Teil geändert wurde, `npm run apk`, dann ein GitHub-Release `v<version>` mit `ytx-<version>.apk`. Die Version muss höher sein als die installierte, sonst erkennt das Handy kein Update. Immer auf demselben Rechner bauen (Signaturschlüssel).
- **Node** kommt über nvm und ist im Terminal oft nicht im Pfad, siehe README.
