# Waferscape

> Status: early prototype (roadmap phases 1 to 4 in place). The demo runs on synthetic data; a local project folder can be analysed (PHP, JS/TS, Python, C# and Razor, Dart, Shell, PowerShell, Batch, SQL, Prisma, HTML, Twig, EJS, CSS) and explored in the viewer.

Waferscape turns a codebase into a 3D city etched on a silicon wafer:

- **the interface sits at the core**, a ringed rotunda;
- **front-end, server, data access and database** spread outward in concentric rings;
- **each module of the project owns an angular sector** crossing every ring, so its JS, its server code and its tables stay aligned;
- **buildings are generated procedurally from the code itself**: each kind of element has several building shapes, one of which is drawn from the file path and stays the same from one run to the next; footprint and height follow size, the amount of modules (vents, panels, pipes, antennas) follows complexity, and some modules flag a real trait (SQL queries, routes, external calls, tests);
- **each building carries the equipment its code calls for, with or without a 3D model**: a file with SQL queries has tanks in its yard, a page that calls the network has a dish standing beside it, routes and foreign keys have terminals, tests have beacons, a stylesheet has lighted signs, an intricate file has air conditioners. The more often the code does it, the more of them. A building with a yard stands on a raised base, higher for a more complex file;
- **colour lives in the lights**: ceramic and gunmetal components on a dark motherboard, with a coloured glow per kind of element;
- **light pulses travel along the buses**, their pace following how many references the analyzer found between the two files (calls, imports, requests, table mentions). It is read from the code, not measured at run time; the colour gives the typical operation for that kind of link (read, write, delete, call, render), not the actual one.

![Overview](docs/captures/prototype-1-ensemble.png)
![Close-up](docs/captures/prototype-1-proche.png)

*These screenshots show the demo project as the npm package draws it: every building is generated procedurally, with no 3D model to install.*

The viewer follows your browser language and the CLI follows your system locale. Both use French for French locales and English otherwise.

## Try the demo

```bash
npm install
npm run demo
```

## Map your own project

From a clone of this repository:

```bash
npm install
node bin/waferscape.js path/to/your-project
```

The folder is analysed, the terminal says what will be drawn and what was left out, and the viewer opens on that project:

```text
Waferscape : http://127.0.0.1:4173/
Projet « waferscape » : 26 fichiers, 0 table, 43 liens (51 ms).
```

- **Read:** PHP, JS/TS/JSX/Vue/Svelte, Python, C# and Razor (`.razor`, `.cshtml`), Dart, Shell, PowerShell, Batch, SQL, Prisma (`schema.prisma`), HTML, Twig, EJS, CSS. Third-party and generated folders (`node_modules`, `vendor`, `dist`…), minified files and files over 2 MB are skipped. In a git repository, so is whatever its `.gitignore` excludes. Code in other languages (Go, Java, Rust…) is not drawn, but Waferscape says how many files that leaves out.
- **Templates:** Twig and EJS files appear as pages. Waferscape follows literal view names from Symfony controllers to `templates/` and from Express handlers to `views/`, as well as includes between templates.
- **Database:** the central disk shows tables and foreign keys from SQL, Laravel `Schema::create` migrations, Django `models.Model` classes and Prisma models. Waferscape reads declarations without running the project or tracing calls to ORM models.
- **Placed by inference**, from folder names and file contents: a layer (`interface`, `front`, `server`, `data`, `database`), a kind, and a module (the first folder that says something about the project; when more than 40% of the files have none, folders that sort by type, such as `server`, `screens` or `tests`, name the modules).
- **Linked** by what the code does: `include`, `import`, `http` (a page calling a route), `call`, `sql`, `fk`. At most 2 000 links are drawn (counted between buildings once a large project is grouped); the terminal says so when more were found, and each building’s panel still lists them all.
- **Copied libraries** such as CKEditor and PHPMailer are skipped only when both the folder name and a signature file match. The summary names them. Set `"includeLibraries": true` in `.waferscape.json` to show them again. Other filters still apply.
- **Adjusted by you** with a `.waferscape.json` at the root of the analysed project: `name`, `exclude`, `maxLinks`, `gitignore` (`false` to show ignored files too), `includeLibraries`, `rules` ([docs/analyseur.md](docs/analyseur.md), in French).
- The analysis is cached in `.waferscape-cache/` inside the analysed project. The folder carries its own `.gitignore`, so git never sees it; `--no-cache` skips it entirely.
- The folder is analysed again at each page load, reading only the files that changed.

The package is on the npm registry, so no clone is needed:

```bash
npx waferscape path/to/your-project
```

The package ships the analyzer, the viewer and its textures, not the [local GLB models](docs/modeles.md): an installed copy always draws procedural buildings.

### Share a city

```bash
npx waferscape path/to/your-project --export my-city
```

This writes an interactive copy of the city to `my-city`, a new or empty folder (about 7 MB, plus your [local GLB models](docs/modeles.md) if you have any), then exits. Put the folder on any static web host, under any path: whoever opens it needs neither your code nor Waferscape.

- **What it reveals:** the names and paths of your files, modules, tables and routes, with their figures (size, complexity, commits) and links. Never their code, nor where the project sits on your machine. Check that this may be public before publishing.
- **What it leaves out:** « Ouvrir dans VS Code » (**Open in VS Code**), « Fonctions et classes » (**Functions and classes**) and « Le code a changé · Actualiser » (**The code has changed · Refresh**), which all need the local server. The city stays as it was at the time of the export.
- **A double-click on `index.html` does not work:** browsers refuse to load JavaScript modules from a local file. To look at it on your own machine, serve the folder, for instance with `python -m http.server --directory my-city`.
- **Exporting inside the project** (`docs/city`, say)? Add that folder to `exclude` in `.waferscape.json`, or the next analysis will draw it too.

### Options

**Command line** (`node bin/waferscape.js …`):

| Option | Effect |
|---|---|
| `<folder>` | Analyses this project instead of serving the demo. |
| `--demo` | Serves the demo city, also the default when no folder is given. |
| `--port <n>` | Listening port, `4173` by default. Use it when the port is taken by another program. |
| `--seed <n>` | Seed of the synthetic city (integer, `7` by default): another seed, another city. |
| `--export <dir>` | Writes the city to this new or empty folder, ready for any static web host, then exits. See [Share a city](#share-a-city). |
| `--no-open` | Does not open the browser. |
| `--no-cache` | Analyses without the project's `.waferscape-cache/`: neither read nor written. |
| `--arret-seul` | Stops the server by itself about 90 s after the last open tab closes. Used by the Windows launcher. |
| `-h`, `--help` | Shows the options and exits. |
| `-v`, `--version` | Shows the version and exits. |

If another Waferscape already listens on the port, nothing is started twice: its page is reopened, provided it serves the same project.
If it serves another project (or the demo), nothing is reopened: the terminal says so and gives the port to relaunch with.

**Address parameters** (`http://127.0.0.1:4173/?…`, combinable):

| Parameter | Effect |
|---|---|
| `q=low` | Lighter render: no ambient occlusion, harder shadows. For modest machines. |
| `ombres=0` | No shadows. |
| `bloom=0` | No glow around the lights. |
| `modeles=0` | Procedural buildings only, no [local GLB models](docs/modeles.md). |
| `env=<n>` | Reflection light intensity, `0.42` by default. |
| `vue=proche` | Starts the camera close to the most built-up district, core in the background, instead of the whole wafer. |

**Windows, without a terminal:** double-click `scripts/demo-windows.vbs` (Node.js must be installed).
The server runs hidden on port 4173 and the browser opens once Waferscape answers.
Closing the tab stops the server about 90 s later; launching again reopens the page.
The port is written at the top of that file.

### In the viewer

- **Click a kind in the legend** (bottom left) to isolate it: only its buildings and the links that touch them stay lit, with the core as a landmark, and roads, ramparts and small parts are dimmed, whichever filter is on. The legend lists the kinds present in the project, with their count. Click again, or press **Escape** with no card open, to light the city up again.
- **« Du cœur vers le bord »** (**From core to edge**), at the top of the legend: the layers of the city in the order of its rings (interface, front end, server, data, database), those the project has, with their file count. Point at one, or reach it with the keyboard, and its ring lights up in the city; click it to isolate the layer, with the links that touch it, and click again to light the city up. The core always stays lit; when it holds a mere entry file rather than a page, its line says « Point d'entrée » (**Entry point**). The part starts folded when the screen is too small to show the whole legend.
- **Click the eye** at the end of a kind's line in the legend to hide that kind, the tests for instance, and read the rest of the city as usual: its buildings go dark, their small parts go away, and so do the links that touch them. No building moves. Hide as many kinds as you like, on top of any filter. Click the eye again to bring a kind back; **« Tout réafficher »** (**Show all**) at the top of the legend, or **Escape** with no card open, brings everything back. Isolating something hidden shows it again. The core never goes dark this way.
- **« Modifiés »** (**Modified**), at the end of the legend: lights up the files modified or added since the last commit, according to git, with their count, and turns the rest off: what am I touching, and where? It dates from the last load of the page, like the rest of the city. A deleted file has no building, so it is not counted. In a large project a grouped building lights up if it holds at least one such file, and its card marks which. The line is absent when nothing has changed, outside a git repository, or without git.
- **« En boucle »** (**In a loop**), at the end of the legend: lights up the files that depend on one another in a loop (a imports b, which imports a), with their count, and only the links inside those loops. The card of such a file says how many files its loop has and lists the others; click one to open it. A loop is something to look at, not an error: an import made only when needed (`import()`, a `require` inside a function) or of types alone (`import type`) still counts, but often makes the loop harmless. For JavaScript, TypeScript, Python and C#, the card says when a loop goes away or shrinks once those imports are left out. C# files have no load order and classes that mention each other are common, so there only inheritance (a base class or an interface) and the pieces of a `partial` class count as firm links, and any other use of a type counts as an import of types alone. In other languages every import counts as made at load time. In a large project loops are found between files, not between grouped buildings, and the card of a grouped building marks which of its files are in one. The line is absent when there is no loop.
- **« Sans test »** (**No test**), at the end of the legend: lights up the code files that no test imports, even through other files, with their count. A file counts as reached as soon as a chain of links starting from a test leads to it: imports (those made only when needed included), calls, or a script run by its path. It is read from the code, not a coverage measure: a file that is reached may still be poorly tested, and a test that goes through the network, a browser or a dynamic load leaves no link. Stylesheets, the interface layer, SQL files and tables are left out. The card of such a file says so, and the card of a grouped building marks which of its files are concerned. The line is absent when tests reach everything, when the project has no test, or when no link from its tests to its code was found.
- **« Sans lien détecté »** (**No link detected**), last of these lines: lights up the files and tables with no detected link to another one, with their count. Links left undrawn by `maxLinks` still count as links. It does not mean dead code: a script run by hand, an entry page or a dynamic load leaves no link. In a large project a grouped building lights up if it holds at least one such file, and its card marks which. The line is absent when everything is linked.
- **« Langues »** (**Languages**), folded under the legend: the languages of the project, read from the file extensions, with their file count, most frequent first. Click one to light up its files and turn the rest off; click again to light the city up. Colors keep telling the kind, never the language. In a large project files are counted one by one, and a grouped building lights up if it holds at least one in that language. The card of a file names its language, and the card of a grouped building all of its own. The part is absent when the project has a single language.
- **Hover a module name** (or reach it with **Tab**) to light up its sector. When many names compete for room, a thin line ties each displaced name to its sector; a name that fits nowhere is left out, the selected building's module and those linked to it being named first.
- **Click a module name** at the edge of the wafer (or reach it with **Tab** and press **Enter**) to isolate that module and frame its sector: its buildings and the core stay lit, with the links that touch it. Click again or press **Escape** to light the city up again. The module written in a building's card does the same.
- **« Isoler ses liens »** (**Isolate its links**), in a building's card: only that building, the ones directly linked to it and the links between them stay lit, to see what a change could affect. If some of them are off screen or behind the card, the view moves to show them together. The button is absent when the building has no links.
- **« Ce qui en dépend »** (**What depends on this**) lights up the selected file and all its direct and indirect dependants. Direct dependants shine brighter. The counts exclude the selected file and list tests separately. In a grouped building, open a file under **Contents** to trace that file alone. The button appears when at least one other file depends on it. It follows detected imports, includes, calls, file paths and HTTP requests to project files. Other files may still be affected.
- **« Vue d'ensemble »** (**Overview** in English, under the title) or the **Home** key goes back to the starting view.
- **« Enregistrer l'image »** (**Save image**), next to it: downloads the current view as a PNG named after the project and the date, ready for a README or a message. It is drawn at twice the screen's resolution, up to about 8 million pixels (4K) and what the graphics card accepts, with the filter, the selection and the names of modules and buildings, but without the panels. The project's name is written in the corner.
- **Hover** a building, or any item standing in its yard or on its roof: a tooltip names it.
- **Left-click** a building or one of its items: an amber frame is drawn on the ground around it, it and its items take a light amber tint that leaves their details readable (plain amber when seen from far away), and its card opens, top right. The card says its layer, kind, module, size, complexity and traits, then what it uses and what uses it. What each item means is in the [models documentation](docs/modeles.md).
- **« Copier le chemin »** (**Copy path**) and **« Ouvrir dans VS Code »** (**Open in VS Code**), under the file's path in its card: copy the path, relative to the project folder, or open the file straight in the editor. In a grouped building, open one of its files first. Neither shows for a database table or in the demo, whose files do not exist. The project's folder is only given to the page by the local server, which answers this machine alone.
- **« Fonctions et classes »** (**Functions and classes**) lists named functions, methods and types in source order. Click a name to open its line in VS Code. Lists with more than ten names start collapsed. The local server reads just that file when you open its card. If the file is unavailable, the server is offline or the analyzer cannot locate names (for example in Razor), the card keeps its usual counts.
- **« Il utilise »** and **« Utilisé par »** (**Uses**, **Used by**), at the top of the card, give both totals and lead to each list. Beyond 12 links, a list is sorted into groups by module, the largest first, or by folder when a single module holds most of them: click a group, or press **Enter** on it, to unfold it.
- **Click a link** in the card: the other end is selected, and framed if it was off screen. The browser's **Back** button returns to the card as you left it.
- **« Voir sur le wafer »** frames the selected building, keeping the direction of the view. If its neighbours hide it, the view turns or rises just enough to show it. Any part of the amber frame still behind something is drawn through it.
- **Escape** or a click on empty ground closes the card and clears the selection. Dragging and right-click only move the camera.
- **On a touch screen**: one finger turns the view, two fingers move it, a pinch zooms. Tap a building to open its card, tap a module name to isolate it. On a phone the card opens at the bottom of the screen.
- **Search** (field at the top, or **Ctrl+K** / **/**): type part of a file or table name, or of its path, or a route: `/api/orders` finds the file that serves it, and shows the route. Case and accents are ignored; names that start with what you typed come first, then the path matches, then the routes; a search that starts with `/` puts routes first; the first 20 are listed with the total. **Up/Down** to move, **Enter** or a click selects it and frames its building. **Escape** clears the field, then leaves it. In a large project a file inside a grouped building opens its own card, and the city shows the building that holds it.
- **« Par où commencer »** (**Where to start**), under the search field while it is empty: the five files used by the most others, the five modified by the most commits over the last 12 months (absent without a git history), the five most complex and the five longest, each with its figure, the same as in its card. Tests and tables are left out, but a test that uses a file counts among its users. Nothing is picked in advance: **Up/Down** then **Enter**, or a click, opens the file as a search result does.
- **Left alone**, the city slows down to about 20 frames per second after 10 seconds, to spare the machine, and returns to full speed at the first move. If your system asks to **reduce motion**, pulses and the core light stand still and the city is only redrawn when something changes.
- **« Le code a changé · Actualiser »** (**The code has changed · Refresh**), next to « Vue d'ensemble »: appears when you come back to the page after the project has changed on disk (a file edited, added or deleted, a commit). The city never changes by itself: click to analyse the project again, with the same building, filter and view. The check runs only when you come back, never in the background, and files ignored by git do not count.
- **Share or reload**: the address follows the open building, the filter, the hidden kinds and the camera (`#fichier=src/app.js&module=…`). Reload the page or copy the address to find the same view again. Files are named by their path, so the link survives a new analysis; anything the project no longer has is ignored. The browser's **Back** and **Forward** buttons go from one opened building to the previous or next one, with its view. The tab is named after the open building and the project.

**Many tiny modules** (more than 16 in a project of up to 400 elements): the smallest ones, 5 elements at most, share the « autres modules » (**other modules**) sector. Every file keeps its own building, and its card gives its original module.

**Large projects** (over 400 elements) are drawn with grouped buildings: neighbouring files of the same module, layer and kind share one building, taller as it holds more files, so that at most 300 buildings and 30 sectors are drawn (the smallest modules share « autres modules »). The title says how many elements were grouped; the card of a grouped building lists its files under « Contenu ». Click one to see that file alone: its path, its size and its own links, file to file, including those that stay inside the building. The button at the top of the card leads back to the whole building, and « Isoler ses liens » follows what the card shows. Measured on kanboard (1 857 elements): ready in about 7 s instead of 43 s, no overlapping sector name.

The card is drawn over the wafer: it can hide the module label of the top-right sector while it is open.

### If the demo does not start

The loading screen names the cause instead of staying frozen on « WAFERSCAPE »:

- **« ses fichiers (three.js) »**, **« /api/model ne répond pas »** or **« n’a pas donné de modèle »**: the page was opened as a file, or not by its server. Run `npm run demo` (or `node bin/waferscape.js <folder>`) and use the address it prints, not `viewer/index.html`.
- **« ne propose pas WebGL 2 »**: the browser has no hardware acceleration (remote desktop, old machine, acceleration turned off). Try another browser or turn acceleration on, then try `?q=low`.
- **« Le port 4173 est occupé par un autre programme »** (in the terminal): close that program or relaunch with `--port 4174`.
- **« est tenu par un Waferscape qui sert un autre projet »** (in the terminal): a Waferscape opened on another folder already uses that port. Relaunch with the `--port` it proposes.
- **« n'est pas un dossier »**, **« .waferscape.json »** (in the terminal, before anything starts): the analysed folder or its settings are at fault. The message names the file, its line and its column.
- **« n’a pas pu être analysé »** (on the loading screen): the project changed while the server was running (folder moved, `.waferscape.json` broken). The sentence names the fault; repair it, then reload the page — the project is analysed again at each page load.

### Checks

```bash
npm run check   # syntax of every script, then the tests
npm test        # tests only
```

## Roadmap

1. Visual prototype on synthetic data ← done (PBR maps, studio HDRI and [optional local GLB models](docs/modeles.md))
2. Generic analyzer (PHP, JS/TS, Python, C# and Razor, Dart, Shell, PowerShell, Batch, SQL schemas) and model format ← done: [map your own project](#map-your-own-project)
3. Full viewer: selection and details, grouped buildings for large projects, search by name and central database disk ← done ([in the viewer](#in-the-viewer))
4. Packaging: `npx waferscape <folder>` ← done ([published on npm](https://www.npmjs.com/package/waferscape))
5. Integrations

## License

MIT for the code. Bundled textures and HDRI are CC0, see [docs/CREDITS.md](docs/CREDITS.md).
