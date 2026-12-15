# Waferscape

> Status: early prototype (phase 1, visual direction). The demo runs on synthetic data; analysing your own project is not available yet.

Waferscape turns a codebase into a 3D city etched on a silicon wafer:

- **the interface sits at the core**, a ringed rotunda;
- **front-end, server, data access and database** spread outward in concentric rings;
- **each module of the project owns an angular sector** crossing every ring, so its JS, its server code and its tables stay aligned;
- **buildings are generated procedurally from the code itself**: footprint and height follow size, the amount of modules (vents, panels, pipes, antennas) follows complexity, and some modules flag a real trait (SQL queries, routes, external calls, tests);
- **colour lives in the lights**: ceramic and gunmetal components on a dark motherboard, with a coloured glow per kind of element;
- **light pulses travel along the buses**, coloured by operation (read, write, delete, call, render) — simulated for now.

![Overview](docs/captures/prototype-1-ensemble.png)
![Close-up](docs/captures/prototype-1-proche.png)

## Try the demo

```bash
npm install
npm run demo
```

`npx waferscape <folder>` (analysis of your own project) arrives with the analyzer (phase 2).

### Options

**Command line** (`node bin/waferscape.js …`):

| Option | Effect |
|---|---|
| `--demo` | Serves the demo city. Today it only labels the run: the demo is the only model available. |
| `--port <n>` | Listening port, `4173` by default. Use it when the port is taken by another program. |
| `--seed <n>` | Seed of the synthetic city (integer, `7` by default): another seed, another city. |
| `--no-open` | Does not open the browser. |
| `--arret-seul` | Stops the server by itself about 90 s after the last open tab closes. Used by the Windows launcher. |

If another Waferscape already listens on the port, nothing is started twice: its page is reopened.

**Address parameters** (`http://127.0.0.1:4173/?…`, combinable):

| Parameter | Effect |
|---|---|
| `q=low` | Lighter render: no ambient occlusion, harder shadows. For modest machines. |
| `ombres=0` | No shadows. |
| `bloom=0` | No glow around the lights. |
| `modeles=0` | Procedural buildings only, no [local GLB models](docs/modeles.md). |
| `env=<n>` | Reflection light intensity, `0.42` by default. |
| `vue=proche` | Starts the camera close to the city instead of the whole wafer. |

**Windows, without a terminal:** double-click `scripts/demo-windows.vbs` (Node.js must be installed).
The server runs hidden on port 4173 and the browser opens once Waferscape answers.
Closing the tab stops the server about 90 s later; launching again reopens the page.
The port is written at the top of that file.

### If the demo does not start

The loading screen names the cause instead of staying frozen on « WAFERSCAPE »:

- **« ses fichiers (three.js) » or « /api/model ne répond pas »**: the page was opened as a file, or not by its server. Run `npm run demo` and use the address it prints, not `viewer/index.html`.
- **« ne propose pas WebGL 2 »**: the browser has no hardware acceleration (remote desktop, old machine, acceleration turned off). Try another browser or turn acceleration on, then try `?q=low`.
- **« Le port 4173 est occupé par un autre programme »** (in the terminal): close that program or relaunch with `--port 4174`.

### Checks

```bash
npm run check   # syntax of every script, then the tests
npm test        # tests only
```

## Roadmap

1. Visual prototype on synthetic data ← *here* (PBR maps, studio HDRI and [optional local GLB models](docs/modeles.md))
2. Generic analyzer (PHP, JS/TS, Python, SQL schemas) and model format
3. Full viewer: selection, details, search, database quarter, live flows, level of detail for large projects
4. Packaging: `npx waferscape`, per-project `.waferscape.json` overrides
5. Integrations

## License

MIT for the code. Bundled textures and HDRI are CC0, see [docs/CREDITS.md](docs/CREDITS.md).
