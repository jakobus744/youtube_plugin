# ytx

Userscript und Android-App für YouTube und YouTube Music. **Dieses Repo ist öffentlich**: keine privaten Adressen, Gerätenamen oder Kontodaten committen. Zuerst `CONTEXT.md` lesen, für den Aufbau `docs/ARCHITEKTUR.md`.

## Prüfen

- `npm run build` und `npm test`.
- Handy per adb: `npm run check:phone`, nur am Laptop.
- Node fehlt am Laptop oft im PATH, es liegt unter `%LOCALAPPDATA%\nvm`.
- YouTube oder YouTube Music am Laptop nur nach Rückfrage öffnen: die Wiedergabe startet von selbst, und `video.muted` reicht bei Music nicht.

## Veröffentlichen

Nutzer installieren `dist/ytx.user.js` direkt aus `main`. Neue Version: `version` in `package.json` erhöhen und `dist` mit committen. Ein reiner Build ändert den Versionsstempel in `dist`: nicht versehentlich mit committen.

Agenten dürfen hier selbst committen und nach `main` pushen, wenn Tests und Build grün sind (Jakob, 27.12.2026). Nur eigene Dateien stagen, nie force-pushen.

## Stolperfallen

- Neue Features sind in bestehenden Profilen aus. Dafür eine Migration in `store.js` anlegen.
- YouTube überschreibt Inline-Styles nach kurzer Zeit. Attribut plus CSS verwenden.
- Im versteckten Testfenster spielt der Player nicht wirklich ab.
