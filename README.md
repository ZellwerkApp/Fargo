# Fargo – Familienplaner

Kalender, Arbeitspläne, To-dos, Einkaufsliste und Essensplan für die ganze Familie – als Web-App fürs Handy.

**Link:** `https://zellwerkapp.github.io/Fargo/` (im Browser öffnen → „Zum Home-Bildschirm“)

## Reiter
- **Heute:** wer heute arbeitet, Termine heute & morgen, Essen, fällige To-dos, Geburtstage und ★-Termine der nächsten Wochen.
- **Kalender:** Monatsansicht. Punkte = Termine, farbige Striche = wer an dem Tag arbeitet. Termine können sich wöchentlich, alle 2 Wochen, monatlich oder jährlich wiederholen (Geburtstage zeigen das Alter).
- **Arbeit:** Wochenansicht mit Zeitbalken und Wochenstunden pro Person.
  - *Regelmäßig:* feste Zeiten (Stundenplan, Dienstplan, Kita-Zeiten) einmal anlegen.
  - *Dienst:* einzelner Dienst – ersetzt an diesem Tag den regelmäßigen Plan.
  - *Frei / Urlaub:* Zeitraum, in dem der regelmäßige Plan entfällt (Ferien, Urlaub).
- **Listen:** To-dos (mit Person und Datum) und Einkaufsliste. Mehrere Artikel mit Komma eingeben („Milch, 6 Eier, Brot“) – Fargo sortiert nach Abteilung. Häufig gekaufte Sachen erscheinen als Schnellwahl.
- **Essen:** Wochenplan (Mo–Fr nur Abendessen, Sa/So auch Mittag – in den Einstellungen änderbar). Zutaten eintragen → „Zutaten dieser Woche auf die Einkaufsliste“.

## Sync zwischen den Handys
1. **GitHub → Pages:** Repository-Einstellungen → Pages → Branch `main`, Ordner `/ (root)`.
2. **Schlüssel erstellen:** GitHub → Settings → Developer settings → Fine-grained tokens → nur Repository *Fargo*, Berechtigung *Contents: Read and write*.
3. **Erstes Handy:** Fargo öffnen → „Neu einrichten“ → Namen, Schlüssel und ein Familien-Passwort eingeben.
4. **Zweites Handy:** „Ich bin schon dabei“ → nur das Familien-Passwort.

Alle Daten liegen in `daten.enc.json` – **verschlüsselt** (AES-256-GCM, Schlüssel aus dem Familien-Passwort). Das Repository ist öffentlich, lesbar ist die Datei aber nur mit dem Passwort. Darum ein langes Passwort wählen (z. B. vier zufällige Wörter). Der GitHub-Schlüssel wird verschlüsselt mitgespeichert.

Ändern zwei Personen gleichzeitig etwas, führt Fargo beides zusammen (pro Eintrag gewinnt die neueste Änderung). Die App holt sich alle 30 Sekunden und beim Öffnen den neuesten Stand.

**Passwort vergessen?** Dann sind die Daten im Repository nicht mehr lesbar. Ab und zu über Einstellungen → „Sicherung laden“ eine Kopie speichern.

## Kalender verbinden (Einstellungen → Kalender, oder unten im Reiter Kalender)
**Fargo → Google/Apple/Outlook:** „Abo-Link erstellen“ legt einen geheimen Gist mit `fargo.ics` an, der bei jeder Änderung aktualisiert wird. Termine, wahlweise Arbeitszeiten und Essensplan. Der GitHub-Schlüssel braucht dafür zusätzlich *Gists: Read and write* (Account permissions). Google aktualisiert Abos nur alle paar Stunden.

**Andere Kalender → Fargo:** iCal-Adresse eintragen (Google: Einstellungen → Kalender → „Privatadresse im iCal-Format“). Die GitHub-Action `Kalender-Abos` holt sie stündlich, löst Wiederholungen auf und speichert sie verschlüsselt in `extern.enc.json`. Einmalig nötig: Repository-Secret `FARGO_PW` = Familien-Passwort. Für „Jetzt abrufen“ zusätzlich *Actions: Read and write* im Schlüssel.

**Einmalig:** .ics-Dateien importieren (z. B. Ferienkalender) oder alle Termine als .ics herunterladen.
