# ytx Android-App: Aufbau, Entscheidungen, Betrieb

Stand: 2026-12-25, Version 0.4.2. Die Kurzanleitung zum Installieren steht in der [README](../README.md), hier steht, wie es gebaut ist und warum.

## 1. Aufbau

Dieser Abschnitt beschreibt die Firefox-Fassung (`gecko`), die Chrome-Fassung steht in 1a.

- **Engine**: GeckoView (Firefox). Zwei Einträge in der App-Übersicht: `MainActivity` (YouTube) und `MusicActivity` (erbt von `MainActivity`, andere Start-Adresse, eigene Einstellungen). Beide nutzen dieselbe `GeckoRuntime` und damit denselben Speicher.
- **ytx selbst** läuft als eingebaute Erweiterung (`android/app/src/gecko/assets/ytx/`). `background.js` liefert Code und gespeicherte Werte, holt Updates von GitHub und leitet Anfragen weiter. `content.js` stellt die GM-Funktionen bereit (Speicher, `GM_xmlhttpRequest`, Zwischenablage) und eine Brücke zur App (`__ytxNative`, `__ytxAppLog`). Auf YouTube wird die Content-Security-Policy entfernt, sonst käme ytx nicht in die Seite.
- **Seiten-Brücke**: Die Seite sendet kurze Texte (`minimize`, `expand`, `close`, `openyt:<ID>`) über die Erweiterung an `YtxRuntime`, das ruft `MainActivity.onApp`. Der Text ist auf 20 Zeichen begrenzt, deshalb steckt in `openyt:` nur die Video-ID.
- **Werbeblocker**: `YtxRuntime.ensureAdblock` installiert beim ersten Start uBlock Origin (von Mozilla signiert, geladen von `addons.mozilla.org`) als zweite Erweiterung und fragt bei jedem Start nach einem Update. Nur diese eine Erweiterungs-ID wird zugelassen. uBlock wirkt nur auf Seiten, die nach seinem Start geladen wurden. Deshalb lädt `MainActivity.onCreate` die erste Seite erst über `YtxRuntime.whenAdblockReady` (Erweiterung bereit plus 0,5 s, höchstens 4 s Wartezeit). Beim allerersten Start nach der Installation kann deshalb noch Werbung kommen, ab dem zweiten Start nicht mehr. Einen Ausschalter gibt es nicht.
- **Wartezeit nach geblockter Werbung** (`src/behaviors/adWait.js`): Ohne Premium schickt YouTube eine Wartezeit (`backoffTimeMs`) mit. Der SABR-Lader in `base.js` speichert sie als `this.D = jetzt + backoffTimeMs` und fragt vorher kein Video an. Der Server liefert auch auf frühere Anfragen keine Daten (am 14.11.2026 gemessen: erste Anfrage nach 1,2 s, Daten nach 16,8 s). Kürzen geht deshalb nicht. `adWait` liest die Frist mit (Accessor für `D` auf `Object.prototype`, nur der Lader wird an `loader`, `policy`, `Ka`, `Mb` erkannt, der Wert bleibt unverändert) und zeigt im Player „Werbung geblockt“ mit Countdown. Ab 1,5 s Wartezeit, sonst keine Anzeige. Bricht, wenn YouTube die Feldnamen ändert, dann fehlt nur die Anzeige.
- **Chrome-Kennung** (`MainActivity.CHROME_UA`, gilt auch für Music): YouTube verhängt die Wartezeit nur bei Firefox-Kennung. Am 15.11.2026 abgemeldet gemessen: mit der normalen GeckoView-Kennung warteten Shape of You 14 s und Despacito 10 s trotz aktueller uBlock-Listen. Mit Chrome-Kennung starteten Shape of You, See You Again und Despacito sofort, Brave am Handy ebenso. Der Countdown bleibt als Rückfall, falls YouTube das ändert. Die Chrome-Version in der Kennung ist fest eingetragen und sollte gelegentlich angehoben werden.

## 1a. Zwei Fassungen: Firefox und Chrome

| | `gecko` | `chrome` |
|---|---|---|
| Bauen | `npm run apk` | `npm run apk:chrome` |
| Größe | 98 MB | 1,8 MB |
| App-ID | Haupt-ID | Haupt-ID plus `.probe`, beide nebeneinander installierbar |
| Werbeblocker | uBlock Origin | keiner |
| Scrollen (90-Hz-Handy) | 42 bis 76 Bilder/s | 78 bis 90 Bilder/s |

- **Gemeinsam** (`android/app/src/main/`): Wiedergabe-Dienst, Updates, Verknüpfungen, `MusicActivity`. Je Fassung eigen: `MainActivity` und die Einbindung von ytx.
- **ytx in Chrome**: `Script.java` setzt `shim.js` (GM-Funktionen, Medientasten, Teilen) und den ytx-Code als Startskript vor jede Seite. `Page.java` ist eine Ansicht samt Brücke, `Store.java` speichert die Werte. Die Brücke verlangt ein Geheimnis, das nur das Startskript kennt. Anfragen gehen nur an die Hosts aus `@connect`.
- **Übernahme der Daten**: `ExportProvider` in der Firefox-Fassung gibt Werte und Verlauf nur lesend an Apps mit demselben Signaturschlüssel. Die Chrome-Fassung holt sie beim ersten Start. Geprüft: ein fremder Zugriff per adb wird abgewiesen.
- **Links**: Von Webseiten kommende `intent:`-Links verlieren festes Ziel, Zusatzdaten und Rechte. Die eigene App ist als Ziel gesperrt (`openOutside`). Das gilt in beiden Fassungen. Von anderen Apps nimmt ytx nur https-Adressen der drei YouTube-Seiten an.
- **Ton anderer Apps**: Das regelt die Chrome-Engine selbst. Die Einstellung „Wenn eine andere App Ton abspielt“ gibt es deshalb nur in der Firefox-Fassung.
- **Messen**: `gradlew -Pinspect=true assembleChromeRelease` öffnet den Entwickler-Zugang. Nur zum Messen, nicht verteilen.
- **Zurück-Taste im Panel**: Das Panel meldet `panel:1` oder `panel:0`, die App schickt dann Escape an die Seite.

## 2. Funktionen im Android-Teil

| Funktion | Wo | Hinweise |
|---|---|---|
| Mini-Player | `MainActivity` (`minimize`, `expand`, `closeMini`) | Das Video bleibt in seiner Sitzung, eine zweite Sitzung lädt die vorherige Seite. Ein neues Video schließt das alte Fenster. Eine vorgewärmte Reserve-Sitzung (`takeSession`) verhindert Ruckeln. Jede Sitzung merkt sich ihre Adresse (`urls`), sonst ging das Verkleinern nach dem Vergrößern nicht mehr. |
| Mini-Oberfläche | `src/sites/miniMode.js` | Erkennt das kleine Fenster an der Fenstergröße (höchstens 480x300) auf einer Videoseite, blendet alles außer dem Video aus und zeigt Pause, Weiter, Schließen. |
| Hintergrund-Wiedergabe | `PlaybackService` | Dienst im Vordergrund (Typ `mediaPlayback`), solange eine Sitzung spielt. Benachrichtigung im Medien-Stil mit Titel, Künstler, Vorschaubild und Zurück, Pause, Weiter. Eine Android-`MediaSession` bedient Sperrbildschirm und Kopfhörer-Tasten. Der Zustand kommt aus dem GeckoView-`MediaSession.Delegate`. Solange etwas spielt, hält der Dienst eine Wach-Sperre und unter Android 14 auch eine WLAN-Sperre (`syncLocks`, Recht `WAKE_LOCK`), sonst schläft das Handy bei ausgeschaltetem Bildschirm ein. |
| Bild-in-Bild | `MainActivity.onUserLeaveHint` | Nur auf YouTube (nicht in Music) und nur, wenn Medien laufen und eine Videoseite offen ist. Mit Mini-Player wird dessen Sitzung auf volle Größe gezogen. |
| Zurück-Taste | `handleBack` | Vollbild verlassen, Verlauf zurück, zur Startseite, dann App in den Hintergrund. |
| Farbwähler, Dateiauswahl | `ColorPicker`, `onFilePrompt` | GeckoView hat dafür keine eigene Oberfläche. |
| App-Updates | `AppUpdater`, `InstallReceiver` | Prüft alle 12 Stunden die GitHub-Releases und fragt „Installieren?“. Der Empfänger ist nicht exportiert (Sicherheitsbefund: sonst konnte eine fremde App die Installation lenken). |
| Fehlerseite | `onLoadError` | Eigene HTML-Seite mit Hinweis. Code 37 (Namen nicht auflösbar) verweist auf VPN/DNS. Alle Texte werden maskiert (Sicherheitsbefund: XSS). |

## 3. Funktionen im Userscript für die App

- **Mobil-Seite** (`src/sites/mobile.js`): ytx-Leiste unter dem Video, standardmäßig eingeklappt (Chip „ytx“). Dort Transkript, Playlist-Werkzeuge und der Knopf „Herunterladen (YouTube-App)“. Seiten-Daten kommen über `registry/mobile/paths.js`, ausgewählt per `SITE_ID` in `sitePaths.js`.
- **Wischgesten** (`src/behaviors/mobile.js`, `swipeDownBack`): nach unten verkleinert, nach oben Vollbild. Gilt im ganzen Player außer an der Zeitleiste. Die Maße sind in CSS-Pixeln (55 CSS-Pixel entsprechen etwa 1,4 cm).
- **Music** (`src/behaviors/music.js`, `src/features/music/sleepTimer.js`): Wischen auf Cover oder Leiste wechselt den Titel. Der Sleep-Timer (Mond-Knopf) steht neben dem Stern. Karten der Reihe „Für dich“ öffnen den Song über die Adresse, wenn der interne Weg nichts tut. Das Neu-Mischen gibt nach 25 s auf.
- **Vorschau und Zeitleiste** (`src/behaviors/mobile.js`, `longPressPreview`, `tapSeek`): Die Vorschau legt ein Overlay mit dem offiziellen Einbett-Player (`youtube.com/embed`, stumm, `enablejsapi`) über das Thumbnail und steuert ihn per `postMessage`, 1,7-fach vergrößert, damit Titelzeile und Logo außerhalb liegen. Das lange Drücken löst in Gecko nach etwa 0,5 Sekunden das Kontextmenü aus und stoppt danach die Touch-Bewegungen. Deshalb setzt `YtxRuntime.java` die Einstellung `ui.click_hold_context_menus.delay` hoch. `tapSeek` springt bei einem kurzen Tipp (unter 0,6 s, unter 24 px Bewegung) mit `seekTo` an die Stelle.
- **Kleines Fenster ohne Premium** (`src/behaviors/mobile.js`, `pipKeepPlaying`): Der YouTube-Player vergleicht bei jeder Größenänderung `outerWidth × outerHeight` mit der Bildschirmfläche. Unter einem Drittel hält er das für Bild-in-Bild und pausiert, wenn das Video nicht als hintergrundfähig markiert ist (nur mit Premium). In der App melden `outerWidth` und `outerHeight` deshalb immer die Bildschirmgröße.
- **Bildschirm aus ohne Premium** (gleiche Stelle): Bei ausgeschaltetem Bildschirm meldet Gecko die Seite als unsichtbar (`visibilitychange`), auch wenn die Sitzung aktiv bleibt. Ohne Premium entlädt YouTube daraufhin das Video (Ereignis `emptied`, kein Aufruf von `pause()`). Solange ein Video spielt, hält `pipKeepPlaying` das Ereignis am Fenster an und meldet `hidden` und `visibilityState` als sichtbar. Spielt nichts, bleibt alles echt, damit das Speichern beim Verlassen weiter greift.
- **Graph der meistgesehenen Stellen** (`src/behaviors/heatmap.js`): Ohne Anmeldung zeigt die mobile Seite den Graph beim Ziehen selbst (`yt-progress-bar-heatseeker`). Fehlt er, zeichnet ytx ihn aus den `heatMarkers` der Seitendaten oder aus einer Markerliste vom Typ `MARKER_TYPE_HEATMAP` (`ytInitialData` und mitgelesene Antworten über `src/core/ytResponses.js`) über die Zeitleiste. Eingehängt wird er am positionierten Vorfahren der Leiste, im Player selbst läge er unter der Bedienebene. Der Graph erscheint schon beim Berühren, nicht erst beim Ziehen (YouTubes eigener ist bis dahin 0 Pixel hoch). Die Werte werden auf ihren eigenen Bereich gestreckt, sonst wirkt ein gleichmäßig gesehenes Video wie ein flacher Streifen.
- **Player-Zeichen in der Vorschau** (`assets/ytx/embed.js`, im Manifest als zweites Content-Script für `youtube.com/embed/*`, `all_frames`): Das Skript läuft im Rahmen des Einbett-Players und blendet Bedienfeld, Pause, Teilen, Uhr, Logo und Kacheln per CSS aus. Im Rahmen nutzt YouTube die mobile Oberfläche (`ytm-…`, `player-controls-…`), nicht die `ytp-…`-Namen des Desktop-Players. Auslesen der Elementnamen ging nur mit einer Textanzeige im Rahmen, ein Konsolenprotokoll kommt nicht an.
- **Vollbild per Knopf** (`MainActivity.watchOrientation`): Die Seite sperrt dabei die Ausrichtung auf quer. Ein `OrientationEventListener` hebt die Sperre auf, sobald das Handy einmal quer und dann wieder hochkant gehalten wurde.
- **Vollbild ohne Berührung** (`appFullscreen`): Gecko erlaubt `requestFullscreen` nur kurz nach einer Berührung. Kippt man ohne frische Berührung, setzt `data-ytx-faux` den Player per CSS auf die ganze Seite (`src/sites/mobile.js`). **Bild füllen**: Knopf `#ytx-fill-btn` steht in `.player-controls-bottom-right` neben dem Vollbild Knopf von YouTube, übernimmt dessen Sichtbarkeit und skaliert das Video per `scale` auf Bildschirmgröße. Ohne Berührung zeigt der Player zuerst nur das Bild, die erste Berührung holt das echte Vollbild mit Leiste. Die Player Leiste im Vollbild nutzt `--ytx-accent` (Akzent des Looks, sonst Textfarbe) aus den erkannten Hash Variablen.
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
- Erlaubte Server stehen an drei Stellen und müssen zusammenpassen: `@connect` in `build.mjs`, `XHR_HOSTS` in `background.js`, Host-Rechte in `manifest.json`.
- Nachweis, dass der Upload ankommt: Die Datei liegt auf dem Pi unter `/mnt/nextcloud/Nextcloud/Jakob/files/ytx/profiles.json`. Der Ordner `ytx` liegt im Hauptverzeichnis der Nextcloud, nicht unter `Entwicklung`.

## 5. Download-Liste und was bewusst fehlt

- Der Knopf „Herunterladen (YouTube-App)“ pausiert das Video, merkt Titel und ID im Bucket `downloads` und öffnet das Video in der offiziellen YouTube-App. Der Panel-Tab „Downloads“ listet sie, „Öffnen“ springt wieder in die App.
- **Nicht gebaut**: Videos selbst herunterladen oder die Streams der Webseite herauslösen (verstößt gegen die Nutzungsbedingungen und umgeht YouTubes Schutz). Ebenso nicht gebaut: den Download in der Original-App über eine Bedienungshilfe auslösen (fragil, sehr weitgehende Berechtigung, Fertigmeldung nicht erkennbar, wahrscheinlich gegen die Nutzungsbedingungen). Die Original-App hat keine Schnittstelle für „lade Video X“.
- **Offen für Music**: Mini-Player wegwischen (die Webseite kennt kein „Player schließen“), Liedtext-Ansicht an einem Titel mit Text prüfen.

## 6. Test auf dem Handy

- adb liegt unter `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`. USB-Debugging am Handy an. Vor dem Tippen immer einen Screenshot machen (`exec-out screencap -p`), nie blind tippen. Koordinaten im Screenshot sind 1,2-mal kleiner als die echten Pixel.
- Seitenprotokoll: `adb logcat -s ytx-page` zeigt Aufrufe von `window.__ytxAppLog(...)`. Für die Fehlersuche kurz einbauen und danach wieder entfernen.
- Vor dem Test die Lautstärke prüfen. Die Medientaste `KEYCODE_MEDIA_PAUSE` pausiert, wenn etwas unerwartet läuft.
- Mit VPN/Pi-hole-DNS als einzigem Nameserver lädt nichts (Fehler 37). VPN ausschalten oder Tailscale verwenden.
- **Prüfskript** `npm run check:phone` (`tools/phone-check.mjs`): Öffnet per adb die Startseite und ein Video in YouTube sowie einen Titel in Music, drückt zurück und prüft dabei Player, laufendes Video, Graph-Daten, Music-Zustand, Leiste und Navigation. Die Seite meldet ihren Zustand über den Prüfmodus `appCheck` (`src/behaviors/appCheck.js`), aktiv nur bei Adressen mit `#ytxcheck`, als Zeile `YTXCHECK {json}` im Log. Bericht mit Screenshots unter `check-out/<zeit>/report.md` (nicht im Git). Beendet die App einmal und spielt kurz ab, am Ende wird pausiert. Handy muss frei und entsperrt sein. Neue Fälle als weiteres `scenario` im Skript ergänzen. Der nächtliche Lauf ohne Handy steht in `docs/NIGHTLY.md`.

## 7. Versionen und Veröffentlichen

- **Userscript**: `version` in `package.json` erhöhen, `npm run build`, `dist/` committen und pushen. Die App holt es alle 6 Stunden.
- **App**: Wenn der Android-Teil geändert wurde, `npm run apk`, dann ein GitHub-Release `v<version>` mit `ytx-<version>.apk`. Die Version muss höher sein als die installierte, sonst erkennt das Handy kein Update. Immer auf demselben Rechner bauen (Signaturschlüssel).
- **Node** kommt über nvm und ist im Terminal oft nicht im Pfad, siehe README.
