# SeeFahndung – Schweizer Spielfeld-Editor v2.0.0
Autor: Reto Speerli

## Auf GitHub Pages veröffentlichen
ZIP entpacken, alle Inhalte inklusive Ordner `data/` (unverändert) ins Root des bestehenden Repositories hochladen. `index.html` befindet sich direkt im Root. GitHub Pages: Settings → Pages → Deploy from a branch → main / (root).
Keine Python-Skripte, npm, Bibliotheken, API-Schlüssel oder eigener Server notwendig. Die App ist eine statische Website; sie muss über HTTP(S) geöffnet werden, nicht direkt über file://. Für lokale Tests im entpackten Ordner z. B. `python -m http.server 8000` starten und localhost:8000 öffnen. Alte vollständig automatisch generierte Projektdateien der Version 1 werden nicht übernommen. Version 2 startet absichtlich leer. Aktuelle Browser verwenden (SVG, Fetch, DecompressionStream).

## Bedienung
1. Ort, Format A0–A4 oder freie Abmessungen und Druckmassstab wählen. Karte verschieben, dann **Ausschnitt fixieren**.
2. Mausrad/Zoom und Handwerkzeug ändern jetzt nur den Arbeitsausschnitt, nicht die Druckgeografie.
3. Nächstes Spielfeld: beliebige Verkehrsmittel auswählen, Punktwerkzeug aktivieren, Kartenposition anklicken. Punkte werden ausschliesslich auf ausdrücklichen Klick erzeugt. Mindestabstand 15.5 mm wird geprüft. Weisser Stationskern Ø 12 mm, farbiger Rand 1.5 mm (aussen Ø 15 mm). Mehrmodale Stationen zählen nur einmal.
4. Haltestellenvorschläge rechts sind freiwillig. Wenn Schiff aktiv: ausschliesslich registrierte Schiffshaltestellen. Bei Black Ticket ohne Schiff: zusätzlich online OSM-Bootshäfen und Stege (lokal in der Nähe, wenn erreichbar). Bestehenden nahegelegenen Punkt verwenden oder beim Setzen Abstand einhalten. Vorschläge zeigen weitere Verkehrsmittel in der Umgebung, nicht zwingend exakt an der gleichen Adresse.
5. Punkt auswählen: farbigen Griff wie Tentakel auf einen zweiten Punkt ziehen oder Griff anklicken, dann Ziel anklicken. Beide Endpunkte benötigen diesen Modus. 
6. Route an beliebiger Stelle auf anderen gewünschten Strassen-, Bahn- oder Schiffsverlauf ziehen. Das setzt eine verschiebbare Wegmarke (keinen neuen Spielpunkt) und berechnet die Route über das reale Netz neu. Wegmarke ziehen oder entfernen. Punkt verschieben: alle anliegenden Routen neu berechnen.
7. Der Spiel-Assistent schlägt Richtwerte für Punktzahlen und Verkehrsmittel vor (anpassbare Zielzahl), findet unterversorgte Modi, isolierte Punkte, unverbundene Komponenten und Velo-Sackgassen. Keine automatische Punktsetzung oder Garantie der Spielbalance.
8. Projekt speichern und laden (.seefahndung.json); lokale automatische Sicherung. Export: SVG oder echtes Vektor-PDF, im Druckdialog 100 % / tatsächliche Grösse wählen. Die Legende ist verschiebbar in vier Ecken und abschaltbar.

## Geodaten und Einschränkungen
- Kartenvektoren: © swisstopo, swissTLMRegio 2026; 54 komprimierte Regionalkacheln, landesweite Übersicht, Schienen- und Schifffahrtsachsen. https://www.swisstopo.admin.ch/de/landschaftsmodell-swisstlmregio
- Haltestellen: BAV, ÖV-Haltestellen (20.12.2026), https://data.geo.admin.ch/ch.bav.haltestellen-oev/haltestellen-oev/haltestellen-oev_2056_de.csv.zip
- Bearbeitungsunterlage: offizielle swisstopo Landeskarte via WMS. Generalisierte Vektorkarte offline aus den eingebetteten Daten (nach Laden der Website).
- Strasse/Velo: Routing über OSM / Valhalla (https://valhalla1.openstreetmap.de), mit separatem Profil und kürzester Route als Kostenoption. Wenn online nicht verfügbar, kürzester Pfad im generalisierten amtlichen Strassennetz. Das Regio-Netz enthält nicht jeden Quartierweg/Radweg.
- Grün nutzt ein Strassenprofil, NICHT einen fahrplanbasierten Buslinienroutenplaner. Reale Buslinien können über Wegmarken nachgezeichnet werden. Bahn/Schiff nutzen die tatsächlichen verzeichneten Streckengeometrien, keine Prüfung von Fahrplänen/Kursfolgen.
- Black Ticket: Strecken im gleichen Gewässer; bei Bedarf um Land herum, auf offenem Wasser ist eine direkte Verbindung möglich. OSM-Bootshäfen/Stege: © OpenStreetMap-Mitwirkende, https://www.openstreetmap.org/copyright, Live-API auf kleine lokale Ausschnitte beschränkt.
- Kein erfundener Luftlinienersatz. Bei fehlender Route wird ein Fehler angezeigt. Kurze gestrichelte Zubringer zum gesnappten Verkehrsnetz erlauben einen gemeinsamen Bahnhof-/Bus-/Schiff-Spielpunkt. Routing geht über das Schweizer Datennetz; Verbindungen im Ausland sind nicht vollständig.
- Spielkarte: generalisierte Vektorflächen und Ortsbeschriftungen, kein Raster im PDF/SVG. Strassen, Gleise usw. sind generalisiert und keine Navigationsgrundlage.

## Versionswechsel
2.0.0: vollständiger Wechsel vom Auto-Graphgenerator zu einem schweizweiten manuellen Karten- und Routen-Editor.
