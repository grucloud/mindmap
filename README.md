# plantuml-mindmap-svg

Render [PlantUML mindmap](https://plantuml.com/mindmap-diagram) diagrams to SVG in plain JavaScript. It needs no Java, no PlantUML server and no dependencies.

## Usage

```js
import { render } from 'plantuml-mindmap-svg';

const svg = render(`
@startmindmap
* Root
** Child
left side
** Other child
@endmindmap
`);
```

The CLI reads from a file or from stdin:

```sh
npx mindmap-svg examples/basic.puml -o basic.svg
cat diagram.puml | npx mindmap-svg > diagram.svg
```

## Architecture

```
source ──▶ parser.js ──▶ tree ──▶ layout.js ──▶ boxes + edges ──▶ svg.js ──▶ SVG string
                                     ▲
                               measure.js (text metrics)
```

| Module          | Role                                                          |
|-----------------|---------------------------------------------------------------|
| `src/parser.js` | PlantUML text → node tree                                     |
| `src/measure.js`| Text width estimate (replaceable through `options.measureText`) |
| `src/layout.js` | Two-sided horizontal tree layout                              |
| `src/svg.js`    | Boxes and edges → SVG                                         |
| `src/theme.js`  | Default styling (can be overridden through `options.theme`)   |

## Supported syntax

- [x] `*` OrgMode bullets
- [x] `+` / `-` arithmetic notation
- [x] `left side` / `right side`
- [x] `[#color]` inline colors
- [x] `_` boxless nodes
- [x] `'` comments
- [x] `title`
- [x] `skinparam monochrome` (other skinparams are parsed and ignored)
- [ ] Multiline nodes `:text;`
- [ ] `<style>` blocks
- [ ] `caption`, `header`, `footer`, `legend`
- [ ] Creole markup (bold, italic, lists) and `<&icons>`
- [ ] `top to bottom direction`

## Development

```sh
npm test             # node --test
npm run test:update  # regenerate fixture snapshots
npm run example  # writes examples/basic.svg
```

### Snapshot fixtures

`test/fixtures.test.js` renders every `test/fixtures/*.puml` and compares the output byte for byte with the `.svg` stored next to it. It also checks that no node boxes overlap.

To add a case, drop a `.puml` file into `test/fixtures/` and run:

```sh
npm run test:update   # writes missing .svg snapshots and refreshes changed ones
```

Look at the new or changed `.svg` files before committing them: the snapshot is the expected output.
