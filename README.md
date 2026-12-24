# Duskvale — The Sunken Bell

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/wzm0913/duskvale-open-world/rank.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/wzm0913/duskvale-open-world/reward.svg)](https://make.fun/bounties/best-open-world-game-20261224-0000)

An original open-world browser game in vanilla JavaScript and canvas 2D —
no engine, no assets, no network requests. Every tree, house, flame and
chime is drawn or synthesised in code.

The dusk over Duskvale has grown too deep, and the vale is forgetting the
sun. You are the little lantern-bearer: ride out of Embergrass Village,
row across Mirror Lake, wake the three braziers in the Sunken Ruins to
melt the Frostgate seal, then climb the snowfield and ring the Sunken
Bell above Frostspire so the light comes home.

## The world

- **Embergrass Village & Meadow** — timber houses with lit windows, a
  turning windmill, a stable with Bramble the horse, the Ember Arch.
- **Mirror Lake** — cold blue water under a dusk reflection; the only way
  north is Old Tobin's rowboat from the south dock. Duskfall Lighthouse
  sweeps its beam from the west shore, Glimmer Falls pours in from the east.
- **The Sunken Ruins** — cracked stone plaza, broken pillars, and three
  rune-carved braziers. Light all three to open the way north.
- **Frostspire Snowfield** — through the Frostgate, past snow pines, to
  the shrine and the bell. A snow-mountain horizon watches over it all.

Along the way: a five-stage quest chain with a route dashed across the
world, minimap and full map; 12 hidden ember shards; wolves and slimes
that chase your lantern light; five villagers to talk to; fireflies,
birds, drifting leaves and snow, and a procedural WebAudio soundscape of
wind and chimes.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move (with weight — acceleration and friction) |
| Shift | Sprint / gallop / row hard (uses stamina) |
| E | Talk, board or leave the boat, mount or dismount, light a brazier, ring the bell |
| Mouse click / Space | Lantern swing — fends off wolves and slimes |
| M | Full map of Duskvale (zones, landmarks, your route) |
| Mouse wheel | Zoom |
| N | Mute |
| R | Play again after the ending |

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

- `game/src/main.js` — boot, state, movement, interactions, quest chain
- `game/src/world.js` — vale layout, landmarks, pre-rendered terrain
- `game/src/render.js` — y-sorted props, dusk lighting, horizon, particles
- `game/src/entities.js` — cloaked figures, horse, rowboat, wolves, slimes
- `game/src/quests.js` — quest chain, dialogue, zones
- `game/src/hud.js` — hearts, quest tracker, minimap, full map, title
- `game/src/audio.js` — procedural wind, chimes and sound effects
- `game/src/input.js` — keyboard and mouse

Screenshot poses are deterministic: `game/index.html?shot=cover`,
`?shot=lake`, `?shot=ruins`, `?shot=map` (see `shots.json`).

## License

MIT — see `LICENSE`.
