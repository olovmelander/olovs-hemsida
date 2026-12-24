# kust-heights

A one-off job that measures building heights and roof shapes in Örnsköldsvik kommun for the game KUST 891.
It shares no history with `main`, touches nothing on the website and can be deleted when the game has its heights.

- `kust/heights.py` reads the parts of Lantmäteriet's laser files that lie next to buildings and writes a few numbers a building.
- `kust/outlines.npz` holds the building outlines, `kust/files.json` the public file index.
- Changing `kust/RUN` starts it: `test` measures Själevad and the town centre, `all` the whole kommun.

Laser points and the login never leave the run; only heights do.

Sources: Laserdata Nedladdning, skog, © Lantmäteriet, processed, CC BY 4.0. Outlines © OpenStreetMap contributors, ODbL, via Overture Maps.
