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

- **Geld:** Haushaltsbuch mit vier Bereichen.
  - *Monat:* Einnahmen, Ausgaben und was übrig bleibt, nach Bereichen und mit Budgets. Feste Beträge zählen automatisch mit und lassen sich für einen einzelnen Monat ändern.
  - *Fixkosten:* regelmäßige Einnahmen und Kosten (monatlich bis jährlich) und Budgets.
  - *Sparplan:* Sparstand, Sparrate, Ziele und Extras mit Vorschau.
  - *Haus:* Restschuld, Vermieten und Umziehen, sinkendes Einkommen zum Durchrechnen.
  - Wer das Familien-Passwort kennt, sieht auch die Geld-Daten. Startzahlen lassen sich aus einer Datei einspielen, **solche Dateien nie ins Repository legen**.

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

## Benachrichtigungen (Push)
Die GitHub-Action `Benachrichtigungen` läuft alle 5 Minuten, liest die verschlüsselten Daten (Secret `FARGO_PW`) und schickt Push-Meldungen an die Geräte, die in Fargo unter Einstellungen → Benachrichtigungen eingeschaltet wurden:
- 🔔 Erinnerungen an Termine (Feld „Erinnerung“ im Termin)
- ✅ morgens um 7 die fälligen To-dos
- 📅 neue Termine und To-dos, die die anderen eintragen (Ruhezeit 22–7 Uhr einstellbar)
- 🌙 auf Wunsch abends um 19 Uhr eine Vorschau auf morgen

Der Schlüssel für die Meldungen wird aus `FARGO_PW` abgeleitet, nur sein öffentlicher Teil steht in `push-public.txt`. Die Geräte-Anmeldungen liegen verschlüsselt in `daten.enc.json`, der Stand der Action verschlüsselt im Actions-Cache. GitHub startet geplante Abläufe oft einige Minuten verspätet.
iPad/iPhone: nur wenn Fargo über „Zum Home-Bildschirm“ installiert ist und von dort geöffnet wird.
