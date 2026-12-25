# Turtle Shell

A mobile-first 3D simulator for ComputerCraft-style mining turtles. Write Lua, run it, and watch the turtle dig through an endless blocky world.

```
npm install
npm run dev     # http://localhost:5173
npm test        # headless tests: Lua VM, turtle rules, every sample program
npm run build   # static site in dist/
```

`dist/` is a plain static site with relative paths, so it runs on any web server.

For Cloudflare Pages, connect this repo and use:

- Build command: `npm run build`
- Build output directory: `dist`

## How it fits together

| File | What it does |
| --- | --- |
| `src/world.js`, `mesher.js`, `textures.js` | Seeded terrain, geometry, painted textures |
| `src/sim.js` | Turtles, inventory, chests, falling gravel, simulated time |
| `src/computer.js`, `src/lua/bios.lua` | One Lua VM per turtle (Fengari), CraftOS-style API and shell |
| `src/lua/programs`, `src/lua/samples` | Built-in commands and starter programs |
| `src/view.js` | Three.js renderer and camera |
| `src/main.js`, `editor.js`, `style.css` | Interface, saving, goals |

`build.mjs` patches Fengari so numbers behave as in Lua 5.1 and endless loops can be interrupted.

## Differences from the mod

- Turtles have no crafting, http or window API. Upgrades are fixed: a pickaxe and a wireless modem.
- `gps.locate()` always works, and rednet has no range limit.
- Water and lava do not flow.
- You can type Lua straight at the shell prompt.
