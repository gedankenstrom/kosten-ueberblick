# Kostenüberblick

Kosten, Verträge und regelmäßige Ausgaben übersichtlich verwalten. Die App speichert gemeinsame Einträge im Docker-Volume `kosten_ueberblick_data`.

## Portainer-Stack

Das Image wird als `ghcr.io/gedankenstrom/kosten-ueberblick:latest` veröffentlicht. In Portainer unter **Stacks → Add stack → Git Repository** diese Werte eintragen:

- Repository URL: `https://github.com/gedankenstrom/kosten-ueberblick`
- Branch: `master`
- Compose path: `docker-compose.yml`

Setze in den Stack-Variablen:

- `AUTH_USERNAME`: Anmeldename
- `AUTH_PASSWORD`: eigenes Passwort mit mindestens 12 Zeichen
- `SESSION_SECRET`: geheimer Schlüssel mit mindestens 32 Zeichen
- `SESSION_COOKIE_SECURE`: `false` bei direktem HTTP, `true` bei HTTPS

Erzeuge den `SESSION_SECRET` zum Beispiel mit `openssl rand -hex 32`. Zugangsdaten gehören in Portainers Umgebungsvariablen, nicht in das öffentliche GitHub-Repository.

Die App ist auf Port `9302` erreichbar. Nach dem Deploy erscheint die Login-Seite. Das Volume `kosten_ueberblick_data` enthält deine gespeicherten Daten; lösche es nicht, wenn du diese behalten möchtest.

## Anmelden

Melde dich mit den in Portainer gesetzten Werten für `AUTH_USERNAME` und `AUTH_PASSWORD` an. Die Sitzung läuft nach acht Stunden ab. Bei Zugriff über unverschlüsseltes HTTP sollte die App nur im vertrauenswürdigen Heimnetz erreichbar sein.

## Image aktualisieren

GitHub Actions baut und veröffentlicht das Container-Image bei Änderungen am Branch `master`. In Portainer beim Aktualisieren des Stacks **Re-pull image** beziehungsweise **Pull latest image** aktivieren, damit das neue Image geladen wird.

## Lokal starten

Voraussetzung: Node.js 22 oder neuer.

```sh
npm ci
export AUTH_USERNAME=admin
export AUTH_PASSWORD='eigenes-sicheres-passwort'
export SESSION_SECRET="$(openssl rand -hex 32)"
npm run build
npm run serve
```

Die App läuft standardmäßig unter [http://localhost:9302](http://localhost:9302).
