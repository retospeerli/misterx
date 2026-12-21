# SeeFahndung – Zürichsee · Version 1.1.0

Eigenständiger Spielfeldgenerator von Reto Speerli, abgeleitet aus dem Schweizer Kartengenerator 3.17 (LV95, Papierformate und Kartenexport) und SeeFahndung 1.0.0. Eigenständiges Brettspiel mit realen geografischen Orten und Verkehrsmitteln.

## GitHub Pages
1. Neues Repository (z.B. `seefahndung`) erstellen oder bestehendes SeeFahndung-Repository aktualisieren.
2. ZIP entpacken und alle darin enthaltenen Dateien und Ordner direkt in den Repository-Hauptordner hochladen. Alte Rasterkarten aus Version 1.0.0 (`data/maps`, `mapservice.mjs`) werden nicht mehr verwendet und können gelöscht werden.
3. Settings → Pages → Deploy from a branch → main → / (root).
4. Pages-Adresse öffnen. Kein Server, API-Key, CDN, npm-Build oder Karten-Download zur Laufzeit nötig. Alle Daten werden als relative JSON-Dateien geladen.

Lokal: `python -m http.server 8000` im Projektordner, Browser auf http://localhost:8000. Wegen Browserregeln für Module funktioniert `file://` nicht.

## 1. Datenpipeline und Graph-Validierung

- `scripts/extract-geography.py` extrahiert die amtlichen swissTLMRegio-2026-FileGDB-Layer aus dem Projektionssystem LV95 (EPSG:2056), schneidet sie auf den festen Kartenausschnitt zu und vereinfacht sie mit GEOS/OGR `SimplifyPreserveTopology` (Douglas-Peucker, topologieerhaltend). Toleranz in Metern: Wald/Siedlung 8, See/Schiene 4, Fliessgewässer/Strassen 5, Grenzen 12. Keine frei erfundenen Polygonflächen; Polygonlöcher bleiben erhalten. Hydrologische Achsen innerhalb von Seeflächen werden entfernt. Kulturland ist die helle Restfläche.
- Die Klassifikationscodes sind Original-Subtypes der amtlichen GDB: Wald 0, Siedlung 5/6, Strassenklassen 201–311. Im Hintergrund keine Gebäude, Wanderpfade oder Raster-Schummerung, sondern flächige Generalisierung in der vorgegebenen Palette. Die Daten stammen aus einem bereits regional generalisierten Produkt, nicht aus einer vermessungstechnisch exakten TLM3D-Detailkarte.
- `data/geography.json` enthält 55 Wald-, 39 Siedlungs- und 10 Wasserpolygone, 36 Fliessgewässer-Linienteile, 414 Strassen-, 85 Schienen- und 54 Grenzgeometrien. Quellen, Toleranzen und Kartenausschnitt sind mitgespeichert. 249 aus tatsächlichen Strassen- und Bahngeometrien ermittelte Wegführungs-Hinweise für alle Dichtevarianten. Der Algorithmus bildet ein lokales Liniennetz, snappt Knoten an reale Linien, sucht einen kurzen Pfad (Dijkstra) und verwirft überlange oder zu weit entfernte Pfade.
- `data/network-source.json` enthält die Standortdaten, originalen Ortsnamen und ÖV-Kanten. 38 Orts- und Flurnamen aus swissTLMRegio NamedLocation bzw. den bereits geokodierten Stationen, mit Quellen in geography.json. Biberbrugg liegt ausserhalb des festen Ausschnitts; es wird nicht künstlich eingezeichnet.
- `graph.mjs` erstellt den ungerichteten Multigraph und prüft streng Anzahl, eindeutige IDs, Pflichtfelder, LV95-Koordinaten, Datenquellen, mode-Ableitung, parallele Slots, Mindestgrad, Komponenten, Seequerungen und Abstände. Vor dem Rendern wird das validierte Graph-JSON serialisiert und erneut eingelesen.
- Das verlangte JSON-Schema wird genau eingehalten: **meta, color_palette, map_labels, nodes, edges**. Flächen- und Routengeometrien liegen getrennt in geography.json, da das Graph-Schema dafür kein Feld enthält. Beide Dateien sind separat exportierbar. Graph A0/A1/A2 und Prüfberichte sind unter data/ vorhanden.

## 2. Vektor-Rendering

`render.mjs` und `pdf.mjs` verwenden dasselbe Vektor-Szenenmodell (geometrische Pfade, Füllungen, Text). Flächen, Grenzen, Flüsse, Strassen, Spielnetz und Stationsringe bleiben nativ als Vektoren erhalten. PDF enthält keine Bild-XObjects, SVG keine Rasterbilder. Keine dpi-Abhängigkeit oder Raster-Druckqualitätseinstellung; PDF-Druck 100 % / tatsächliche Grösse. Die einfache Legende mit 24er-Rundenleiste links oben liegt bewusst neben der Spielfläche, damit sie keine Seequerung oder Station verdeckt.

- Parallelversatz: Slots -1/+1 bei zwei, -2/0/+2 bei drei Modi usw. Pro Slot 1,52 mm bei DIN A0. Linienbreite 1,75 mm; weiss konturiert mit 0,42 mm Casing je Seite. Berücksichtigt eine gemeinsame Leitlinie für alle Kanten eines Stationspaares. Kreuzungen verschiedener Paare sind keine Umsteigepunkte.
- Lange Verbindungen orientieren sich an den gespeicherten realen Strassen/Schienenpfaden, mit schematischer Annäherung an die Originalkoordinaten und Kollisionskorrektur. Kurven werden als genuine kubische Béziers in SVG und PDF ausgegeben. Nicht jeder eindeutige Stationspaar-Pfad lässt sich im generalisierten Regio-Netz plausibel abbilden; ungeeignete oder zu kurze Geometrien fallen auf eine kollisionsbewusste schematische Linienführung zurück. Daher **keine Navigationskarte**.
- Stationen: A0 quer 1189 × 841 mm bei Ø 13 mm, A1 quer 841 × 594 mm bei Ø 11,2 mm, A2 quer 594 × 420 mm bei Ø 9,3 mm. Abstände in Millimetern pro Format. Für A2 kleinere Spielfiguren verwenden.
- Labels: Schriftgrösse und Kollisionsboxen pro Format; Gemeinde-/Dorfnamen dunkelgrau, Flurnamen kleiner kursiv. Standortanker bleiben original, Text darf optisch verschoben werden. Stationen und andere Labels sind harte Ausschlussflächen; Spielkanten werden bei der Platzierung nach Möglichkeit freigehalten. Alle 38 Labels finden in den neun getesteten Kombinationen Platz. Der Renderer blendet nötigenfalls Labels aus statt sie unter Stationen zu platzieren.
- Seetaxi schwarz gestrichelt, hinter den öffentlichen Linien. Optional in der Anzeige/Export ausblendbar; Graph und Spezialregel bleiben unverändert.

## Verkehrsnetz und Spielbalance

- 120 echte geografische Haltestellen/Orte; Stand 20.12.2026.
- Velo: OSRM Fahrrad-Routingdistanzmatrix auf OSM, beidrichtungsweise geprüft. Spannbaum je Ufer, Mindestgrad, Brückenentfernung und Alternativen. Kein Nachweis eines PubliBike-Angebots an jedem Knoten; «Velo» ist ein Spielmodus.
- Bus: gespeicherte Fahrplan-Haltestellenfolgen (transport.opendata.ch), Kante zwischen ausgewählten Spielstationen, ggf. Zwischenhalt übersprungen. Belege: data/transit-evidence.json. Kein vollständiges Fahrplanangebot.
- Bahn: reale Nachbarstationen; Wädenswil–Burghalden–Grüenfeld–Samstagern–Schindellegi (kein direkter Zug Richterswil–Samstagern).
- Schiff: fünf öffentliche Seequerungen, darunter die Autofähre Horgen–Meilen. Saisonale ZSG-Fahrten sind Spielabstraktion.
- Seetaxi: alle markierten Uferstationen mit allen gegenüberliegenden markierten Uferstationen verbunden (7 × 6 = 42), nicht entlang desselben Ufers.
- «Samstagern Blatt» war nicht eindeutig verifizierbar; eingesetzt wird Blatt (Wollerau), Station 54. Die Ortsnamen beruhen auf den recherchierten Quellen.
- Der Graph ist mathematisch validiert, nicht empirisch auf die Gewinnchance abgestimmt. Die Anzahl der Tickets, Startbedingungen und Gewinnverteilung müssen mit Testpartien erprobt werden. Regeln: 1 Kante pro Zug, Ermittler offen, flüchtende Person verdeckt. Auftauchen in Runden 3, 8, 13, 18, 24. Seetaxi ausschliesslich für die flüchtende Person.

## Quellen
- © swisstopo, swissTLMRegio 2026, LV95 FileGDB Produkt und Boundaries: https://data.geo.admin.ch/ch.swisstopo.swisstlmregio/swisstlmregio_2026/swisstlmregio_2026_2056.gdb.zip
- Swisstopo SearchServer (SwissNames / Haltestellen): https://docs.geo.admin.ch/access-data/search.html
- ÖV-Haltestellen und Fahrplanfolgen: https://transport.opendata.ch/ und https://opentransportdata.swiss/
- Velo-Routingdistanzmatrix: https://routing.openstreetmap.de/ (routed-bike), © OpenStreetMap-Mitwirkende; Open Database License: https://www.openstreetmap.org/copyright
- ZSG Fahrplan 2027: https://www.zsg.ch/wp-content/uploads/2027_Fahrplan_Web.pdf
- Datengrundlagen liegen vorberechnet im Repository; keine Live-Routenanforderungen im Browser.

## Entwickler
Node 20+; keine npm-Laufzeitabhängigkeiten:
```
npm test
npm run build:graph -- DIN_A0 3
npm run build:graph -- DIN_A1 3
npm run build:graph -- DIN_A2 3
```
Für neue Geodaten optional Python/GDAL (GEOS-Unterstützung):
```
python3 scripts/extract-geography.py /pfad/swissTLMRegio_Product.gdb /pfad/swissTLMRegio_BOUNDARIES_LV95.gdb
```
Danach Graphdateien erneut generieren. `data/route-pairs.json` ist die Vereinigung aller Mobilitätsknotenpaare der drei Dichten (für neue Stationsdaten neu berechnen). `scripts/export-samples.mjs` liefert die nativen SVG-/PDF-Musterdateien. Alle Daten liegen lokal vor.
