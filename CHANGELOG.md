# Changelog

## 0.2.0 (unreleased)

### City

- Many more building shapes, drawn from motherboard parts: processors with gold pins, heatsinks, aluminium capacitors, blue memory banks; dedicated architectures for six code structures.
- Nine more shapes are available in the npm package, including twin chips for classes, heat pipes for functions and probes for tests. The ten new optional GLB models are local only.
- A stepped core with lit windows, four white bridges and a glass crystal; lighter ramparts and roads, a restrained blue and amber palette.
- Denser districts, more relief in the overview, closed rings on small projects, and more readable large projects.
- Shop tables in the demo have distinct names across modules and count foreign keys from outgoing links.

### Analysis

- HTTP links now follow NestJS controller routes, Express `router.route()` chains, and literal Koa `prefix` and Hono `basePath` values.
- The analyzer reads Symfony routes with class prefixes and Doctrine tables, columns and foreign keys from PHP 8 attributes.
- Laravel routes now include paths without a leading slash, resource collections and items, and literal prefixes from nested groups and explicit `base_path` mounts. Slim groups also contribute their path prefixes.
- Laravel, Django and Flask code now links to the templates it renders. Blade, Django and Jinja templates also link to the layouts and partials they use.
- Twig and EJS files appear as pages, with links from Symfony and Express code and between templates that include one another.

- The analyzer skips copied library folders when both their name and a signature file match. The summary lists the libraries and counts skipped folders. Set `"includeLibraries": true` in `.waferscape.json` to include them again.
- The analyzer now reads UTF-16 LE and BE files with a byte order mark, including Windows PowerShell scripts and SQL schemas.
- PHP and HTML forms and JavaScript requests such as `fetch('save.php')` now link to PHP files relative to the page, including calls in scripts loaded by that page. Ambiguous targets are skipped.
- HTTP links, search and file details now use literal FastAPI, Flask and Express router prefixes, including multiple mounts of the same router.
- Pages now link to Next.js App Router, Pages API and SvelteKit `+server` endpoints inferred from file paths and exports. For example, `fetch('/api/users')` leads to `app/api/users/route.ts`.
- C# is read: classes, tests, routes, data and screens are placed, and files are linked by the types they use. A type that could come from two files draws no link. The pieces of a `partial` class are linked to the file named after it (`Card.Render.cs` to `Card.cs`).
- Razor screens are read with C# (`.razor`, `.cshtml`): pages and components are placed, and linked to the types, components, partial views, layouts, scripts and stylesheets they use. `_Imports.razor` and `_ViewImports.cshtml` apply to their folder.
- Dart and Flutter are read: widgets, screens, tests and data are placed, and files are linked by `import`, `export` and `part`, including `package:` addresses of the project's own packages. Tool-generated files (`*.g.dart`, `*.freezed.dart`…) are counted, not drawn.
- Shell scripts are read (`.sh`, `.bash`, `.zsh`, `.bats`), and linked to the files they source or run, in any language Waferscape reads: `./x.sh`, `python x.py`, `node x.js`… A path that depends on a variable draws no link, unless it starts from the script's own folder.
- PowerShell scripts and modules are read (`.ps1`, `.psm1`), and linked to the files they dot-source, import or run, in any language Waferscape reads: `. "$PSScriptRoot\x.ps1"`, `Import-Module .\x.psm1`, `Start-Process python -ArgumentList x.py`… Pester tests are placed with the tests. The other way round, a JS/TS, Python or Shell file that names a `.ps1` by its path is now linked to it.
- Batch scripts are read (`.bat`, `.cmd`), and linked to the files they run, in any language Waferscape reads: `call x.bat`, `"%~dp0x.cmd"`, `python "%~dp0x.py"`, `powershell -File x.ps1`, `start "" x.bat`… A script of another language that names a `.bat` or runs `cmd /c x.bat` is linked to it too.
- Code in a language Waferscape does not read (Go, Java, Rust…) is counted and named in the terminal and in “What the city does not show”; when it outweighs the code that is read, the page says so up front.
- Scoped npm packages (`@angular/core`, `@nestjs/common`, `@mui/material`…) now tell whether a JS/TS file belongs to the browser or the server.
- A page is linked to the scripts and stylesheets it loads from a custom served folder (`/ui/x.js` served from `src/server/ui/`), instead of leaving them as “no detected link”. Several equally close files draw no link.
- An allow-list `.gitignore` (`*`, then `!src/`) is now respected at the root of a repository, instead of being skipped entirely.
- Routes declared verb first (`router.add('GET', '/x', …)`, whatever the method is called), Fastify's `.route({ method, url })` and hand-written servers (`pathname === '/x'` next to `createServer`) are recognized, so the pages that call them are linked to them. `fetch('/status')` and `fetch('./api/x')` now find their route too.
- An outgoing Node call (`http.get({ host, path: '/x' })`) is no longer taken for a route, and a page is no longer linked to a test that mocks its server.
- A JS/TS file is linked to the file it names by a path written from the project root: `['node', 'src/jobs/run.js']`, `path.join(ROOT, 'src', 'x.js')`. Tests and `*.config.js` files are left out. `importScripts('x.js')` in a worker is read as an import.
- A Python file is linked to the file it names by its path: `os.path.join(HERE, "x.sh")`, `Path(__file__).parent / "x.html"`, `.with_name("x.py")`, or an absolute path inside the project. A test that runs its script this way is no longer left as “no detected link”.
- A JS/TS or PHP file with more functions than classes and methods combined is now drawn as “Functions”, as in Python: one small error class no longer turns it into a “Class”.
- A `<script>` commented out in a `.vue` or `.svelte` file is no longer read as live code.
- SQL: reads writes that follow `WITH` and the sources of `UPDATE … FROM`, and no longer draws `WITH` aliases as tables.
- Django foreign keys are resolved when `to` comes after `on_delete`; Laravel polymorphic relations count both columns.
- HTML and PHP links come only from real attributes and declared stylesheets.
- Parameterised JS/TS tests are told apart from examples in strings.
- Modules whose names differ only by case are merged.

### Viewer

- **What depends on this** follows incoming links across files, highlights direct and indirect dependants and counts tests separately, even in grouped buildings. Shared links keep the selected file and filter while the viewer starts up.
- File cards now list the functions, methods and types the local analyzer can name. Select a name to open its line in VS Code. Lists longer than ten entries start collapsed.
- On a phone or any upright screen, the city opens from a higher angle and fills much more of the height. Nothing changes on a wide screen.
- The city opens centered in the space beside the legend, instead of partly hidden under it. Folding the legend recenters it, unless you have already moved the view.
- Back on the page after the project has changed, a “The code has changed · Refresh” button appears; nothing moves until you click it.
- “In a loop” in the legend lights up the files that import one another in a loop, with the links of those loops; the card of a file lists the others, and says whether the loop still holds without the imports made only when needed or of types alone (JavaScript, TypeScript, Python, and C#, where only inheritance and `partial` pieces are firm links).
- “No test” in the legend lights up the code files that no test imports, even through other files; the card of a file says so too. The line is absent when the project has no test.
- “Languages” in the legend lists the languages of a mixed project with their file count, and lights up the files of the one you click; the card of a file names its language.
- Two files that import each other now say so on both cards, and each counts as a user of the other under the empty search.
- Search finds a file by a route it serves: type `/api/orders`, and the file comes with the matching route. The card of a file lists its routes.
- “Modified” in the legend lights up the files changed since the last commit, according to git; the card of a file says so too.
- “Where to start” also lists the files most often modified over the last 12 months, according to the git history, and the card of a file says how many times. No author is read.
- The card of a file with many links says both totals at the top and sorts its links into foldable groups, by module or by folder.
- The browser's Back and Forward buttons go through the buildings you opened, each with its view.
- The tab is named after the project, and after the open building.
- Left alone, the city is redrawn less often, and returns to full speed at the first move.
- The system's “reduce motion” setting is respected: nothing moves by itself, and the city is only redrawn when something changes.
- Import links are blue instead of turquoise, no longer mistaken for tests, and they dim when they make up most of a project: the busiest ones and the ones you isolate stay bright.
- Only lights glow: pale roofs in full sun keep their details up close instead of burning out to white.
- The city is built about twice as fast on large projects, with the same image.
- Resizing the window adjusts the automatic legend and framing. On narrow screens the title stays inside its frame and the card lines up with search.
- The selected building keeps its materials and details: an amber frame on the ground marks it.
- Up close, the nearest buildings show their name, without overlap and without getting in the way of clicks.
- Click a kind in the legend, a module name, or "Isolate its links" in a card to keep only that part lit. Isolating a kind or a module no longer keeps every page lit: only the core stays as a landmark.
- The address keeps the open building, the filter and the camera: reload or share it to find the same view.
- Touch controls and a layout for small screens.
- Links are capped after grouping, and each card lists all of them.
- Every grouped building has a distinct name.

### Command line

- Invalid seeds and numeric options without a value are refused.
- A running demo is reopened only for the same seed.

## 0.1.0 (2026-12-23)

First version on npm.
