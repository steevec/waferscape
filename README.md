# Waferscape

> Status: early prototype (phase 1, visual direction). Not published yet.

Waferscape turns a codebase into a 3D city etched on a silicon wafer:

- **the interface sits at the core**, a ringed rotunda;
- **front-end, server, data access and database** spread outward in concentric rings;
- **each module of the project owns an angular sector** crossing every ring, so its JS, its server code and its tables stay aligned;
- **buildings are generated procedurally from the code itself**: footprint and height follow size, the amount of modules (vents, panels, pipes, antennas) follows complexity, and some modules flag a real trait (SQL queries, routes, external calls, tests);
- **colour lives in the lights**: white ceramic buildings, with a coloured glow per kind of element.

![Overview](docs/captures/prototype-1-ensemble.png)
![Close-up](docs/captures/prototype-1-proche.png)

## Try the demo

```bash
npm install
npm run demo
```

`npx waferscape <folder>` (analysis of your own project) arrives with the analyzer (phase 2).

## Roadmap

1. Visual prototype on synthetic data ← *here*
2. Generic analyzer (PHP, JS/TS, Python, SQL schemas) and model format
3. Full viewer: selection, details, search, database quarter, live flows, level of detail for large projects
4. Packaging: `npx waferscape`, per-project `.waferscape.json` overrides
5. Integrations

## License

MIT
