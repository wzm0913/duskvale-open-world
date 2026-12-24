# Duskvale — The Sunken Bell

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/wzm0913/duskvale-open-world/rank.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/wzm0913/duskvale-open-world/reward.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)

An original **3D open-world** browser game in raw WebGL — no engine, no
assets, no network requests. Every vertex of the vale is generated in
code: a golden dusk grassland, Mirror Lake catching the sunset, a ruined
stone gate, snow peaks on the horizon, a cloaked adventurer and a glowing
clover signpost where the road begins.

Follow the clover road along the lake to the ruined gate, light its three
braziers, then stand beneath the arch and ring the Sunken Bell so the
light comes home. Eight ember shards are hidden across the vale.

## The world

- **Golden Grassland** — 24,000 wind-swayed grass blades, golden round
  trees, dark pines, wildflowers and the clover signpost.
- **Mirror Lake** — cold blue water with a sun-glitter lane and pale
  reflections of the snow peaks.
- **The Ruined Gate** — stacked-stone pillars and arch, broken columns,
  vine-covered slabs, three braziers and the bell beneath the arch.
- **Snow Peaks** — procedural ridged mountains with dusk-lit snowfields
  watching over the whole vale, under a gradient sunset sky with drifting
  cloud bands, early stars and birds over the lake.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Shift | Sprint |
| Space | Jump |
| E | Light a brazier / ring the bell |
| Mouse drag | Orbit camera |
| Mouse wheel | Zoom |
| M | Full map of Duskvale |

## How to run

The game is static files. Either open `game/index.html` in a browser, or
serve the folder:

```sh
python3 -m http.server 8000
# then visit localhost:8000/game/
```

To rebuild the submission output (game + screenshots + dossier):

```sh
node main.ts            # writes to /output, or $MAKEFUN_OUTPUT_DIR
```

## Layout

- `game/src/main.js` — the whole game: WebGL shaders, procedural terrain,
  lake, mountains, vegetation, ruins, adventurer, quests, minimap
- `game/index.html`, `game/style.css` — HUD shell

Screenshot poses are deterministic: `game/index.html?shot=cover`,
`?shot=lake`, `?shot=ruins`, `?shot=map` (see `shots.json`).

## License

MIT — see `LICENSE`.
