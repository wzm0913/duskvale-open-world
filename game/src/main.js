// Duskvale — The Sunken Bell. Boot, game state, movement and collision,
// interactions, enemy AI, the quest chain and deterministic screenshot
// poses (?shot=cover|lake|ruins|map). Rendering lives in render.js.
import {
  WORLD, LAKE, SPAWN, BRAZIERS, NPCS, SHARDS, ENEMY_SPAWNS,
  buildTerrain, blocked, inLake,
} from './world.js';
import { QUESTS, DIALOGUE, zoneAt } from './quests.js';
import { initInput, keys, pressed, mouse, moveAxis, sprintHeld, takeWheel } from './input.js';
import { initAudio, updateAudio, sfx, toggleMute, isMuted } from './audio.js';
import { render, VIEW } from './render.js';

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const s = {
  t: 0,
  started: false,
  shot: !!shot,
  terrain: buildTerrain(),
  cam: { x: 1800, y: 1980, zoom: 0.72 },
  player: {
    x: SPAWN.x, y: SPAWN.y, vx: 0, vy: 0, dir: 1, walkAmt: 0,
    hearts: 5, maxHearts: 5, stamina: 1, shards: 0, iframes: 0,
  },
  horse: { x: 2085, y: 2165, dir: -1, riding: false },
  boat: { x: 1800, y: 1725, riding: false },
  enemies: ENEMY_SPAWNS.map((e, i) => ({
    ...e, homeX: e.x, homeY: e.y, vx: 0, vy: 0, dir: 1, walkAmt: 0,
    hp: e.kind === 'wolf' ? 3 : 2, flash: 0, dead: 0, seed: i * 1.37, wanderT: i,
  })),
  quest: 0,
  gateOpen: false,
  dialogue: null,
  prompt: null,
  mapOpen: false,
  muted: false,
  zone: 'Embergrass Village',
  bannerText: '',
  bannerAlpha: 0,
  bannerUntil: 0,
  toast: null,
  particles: [],
  swing: 0,
  swingCd: 0,
  hurtFlash: 0,
  ending: false,
  endingT: 0,
  exhausted: false,
  stamina: 1,
};

initInput(canvas, () => initAudio());

function toast(text, secs = 3.2) {
  s.toast = { text, until: s.t + secs };
}

function burst(x, y, color, n, speed = 130, size = 4, life = 0.8, grav = 60) {
  for (let i = 0; i < n && s.particles.length < 460; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    s.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: life * (0.5 + Math.random() * 0.8), max: life,
      color, size: size * (0.6 + Math.random() * 0.8), grav,
    });
  }
}

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const onDock = (x, y) =>
  Math.abs(x - 1800) < 42 && ((y > 1680 && y < 1830) || (y > 860 && y < 1010));

// Can the player occupy (x,y) in their current travel mode?
function canStand(x, y) {
  const r = s.horse.riding ? 21 : 15;
  if (s.boat.riding) {
    if (blocked(x, y, 12, s.gateOpen) && !onDock(x, y)) return false;
    return inLake(x, y, -26) || onDock(x, y);
  }
  if (inLake(x, y, -8) && !onDock(x, y)) return false;
  return !blocked(x, y, r, s.gateOpen);
}

function movePlayer(dt) {
  const p = s.player;
  const axis = moveAxis();
  const len = Math.hypot(axis.x, axis.y) || 1;
  const wantSprint = sprintHeld() && (axis.x || axis.y) && !s.exhausted;
  let base = 238, sprint = 368;
  if (s.horse.riding) { base = 392; sprint = 575; }
  if (s.boat.riding) { base = 252; sprint = 338; }
  const speed = wantSprint ? sprint : base;

  if (wantSprint && s.stamina > 0) {
    s.stamina = Math.max(0, s.stamina - dt * (s.horse.riding ? 0.16 : 0.3));
    if (s.stamina <= 0) s.exhausted = true;
  } else {
    s.stamina = Math.min(1, s.stamina + dt * 0.24);
    if (s.exhausted && s.stamina > 0.32) s.exhausted = false;
  }
  p.stamina = s.stamina;

  const accel = s.boat.riding ? 2.2 : 7.5; // boat drifts, feet grip
  const tx = (axis.x / len) * speed * (axis.x || axis.y ? 1 : 0);
  const ty = (axis.y / len) * speed * (axis.x || axis.y ? 1 : 0);
  p.vx += (tx - p.vx) * Math.min(1, accel * dt);
  p.vy += (ty - p.vy) * Math.min(1, accel * dt);
  if (Math.abs(p.vx) > 14) p.dir = p.vx > 0 ? 1 : -1;

  const nx = p.x + p.vx * dt;
  if (canStand(nx, p.y)) p.x = nx; else p.vx *= 0.25;
  const ny = p.y + p.vy * dt;
  if (canStand(p.x, ny)) p.y = ny; else p.vy *= 0.25;

  const spd = Math.hypot(p.vx, p.vy);
  p.walkAmt += ((spd > 24 ? Math.min(1, spd / 330) : 0) - p.walkAmt) * Math.min(1, dt * 9);
  if (s.horse.riding) { s.horse.x = p.x; s.horse.y = p.y; s.horse.dir = p.dir; }
  if (s.boat.riding) { s.boat.x = p.x; s.boat.y = p.y; }

  // Travel ambience: hoof dust, boat wake.
  if (s.horse.riding && spd > 260 && Math.random() < dt * 22) {
    burst(p.x - p.dir * 30, p.y + 2, 'rgba(216,190,150,0.8)', 1, 34, 5, 0.7, -14);
  }
  if (s.boat.riding && spd > 60 && Math.random() < dt * 16) {
    burst(p.x - p.vx * 0.16, p.y + 12, 'rgba(230,246,255,0.9)', 1, 26, 3.4, 0.9, 0);
  }
}

function advanceQuest(to, message) {
  if (s.quest >= to) return;
  s.quest = to;
  sfx.quest();
  if (message) toast(message, 4);
}

function openDialogue(id) {
  const lines = DIALOGUE[id];
  s.dialogue = { id, idx: 0, name: lines[0][0], text: lines[0][1], more: lines.length > 1 };
}

function stepDialogue() {
  const d = s.dialogue;
  const lines = DIALOGUE[d.id];
  d.idx++;
  if (d.idx >= lines.length) {
    s.dialogue = null;
    if (d.id === 'elder') {
      advanceQuest(1, 'Quest updated: board the rowboat at the south dock');
    }
  } else {
    d.name = lines[d.idx][0];
    d.text = lines[d.idx][1];
    d.more = d.idx < lines.length - 1;
  }
}

// What E would do right now, or null. Also drives the prompt pill.
function currentInteraction() {
  const p = s.player;
  if (s.dialogue) return { label: 'E — continue', run: stepDialogue };
  if (s.boat.riding) {
    return {
      label: 'E — step ashore',
      run() {
        const spots = [[1800, 1845], [1800, 905]];
        let best = null, bestD = 1e9;
        for (const [x, y] of spots) {
          const d = dist(p.x, p.y, x, y);
          if (d < bestD) { bestD = d; best = [x, y]; }
        }
        if (bestD > 320) { // beach anywhere: find the nearest dry ring point
          outer: for (let rad = 60; rad < 340; rad += 26) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 10) {
              const x = p.x + Math.cos(a) * rad, y = p.y + Math.sin(a) * rad;
              if (!inLake(x, y, 6) && !blocked(x, y, 15, s.gateOpen)) { best = [x, y]; break outer; }
            }
          }
        }
        if (!best) { toast('Too far from shore — row closer to land'); return; }
        s.boat.riding = false;
        p.x = best[0]; p.y = best[1]; p.vx = p.vy = 0;
        sfx.splash();
        burst(p.x, p.y, 'rgba(200,235,250,0.95)', 12, 90, 3.4, 0.6, 160);
      },
    };
  }
  if (s.horse.riding) {
    return {
      label: 'E — dismount Bramble',
      run() {
        s.horse.riding = false;
        s.horse.x = p.x - p.dir * 8;
        s.horse.y = p.y + 6;
        p.x += p.dir * 44;
        if (!canStand(p.x, p.y)) p.x -= p.dir * 88;
        sfx.neigh();
      },
    };
  }
  for (const n of NPCS) {
    if (dist(p.x, p.y, n.x, n.y) < 78) {
      return { label: `E — talk to ${n.name}`, run: () => openDialogue(n.id) };
    }
  }
  for (const b of BRAZIERS) {
    if (!b.lit && dist(p.x, p.y, b.x, b.y) < 92) {
      return {
        label: 'E — light the brazier',
        run() {
          b.lit = true;
          sfx.brazier();
          burst(b.x, b.y - 60, '#ffb86a', 34, 150, 4.4, 1.1, -70);
          const lit = BRAZIERS.filter(v => v.lit).length;
          if (lit >= 3) {
            s.gateOpen = true;
            sfx.gate();
            burst(1800, 520, '#bfe0f4', 60, 220, 5, 1.6, 40);
            advanceQuest(3, 'The Frostgate seal melts open!');
          } else {
            toast(`Brazier lit — ${lit} of 3`);
            if (s.quest < 2) s.quest = 2;
          }
        },
      };
    }
  }
  if (dist(p.x, p.y, 1800, 262) < 130 && !s.ending) {
    return {
      label: 'E — ring the Sunken Bell',
      run() {
        s.ending = true;
        s.endingT = 0;
        s.quest = 5;
        sfx.bell();
        burst(1800, 170, '#ffd98a', 90, 260, 5, 2.2, -30);
        toast('The Sunken Bell rings over Duskvale!', 5);
      },
    };
  }
  if (dist(p.x, p.y, s.boat.x, s.boat.y) < 105) {
    return {
      label: 'E — board the rowboat',
      run() {
        s.boat.riding = true;
        p.x = s.boat.x; p.y = s.boat.y; p.vx = p.vy = 0;
        sfx.splash();
        advanceQuest(2, 'Row north across Mirror Lake to the ruins');
      },
    };
  }
  if (dist(p.x, p.y, s.horse.x, s.horse.y) < 95) {
    return {
      label: 'E — ride Bramble',
      run() {
        s.horse.riding = true;
        p.x = s.horse.x; p.y = s.horse.y;
        sfx.neigh();
        toast('Bramble! Shift to gallop, E to dismount');
      },
    };
  }
  return null;
}

function swing() {
  if (s.swingCd > 0 || s.dialogue || s.boat.riding) return;
  s.swing = 0.32;
  s.swingCd = 0.4;
  sfx.swing();
  const p = s.player;
  for (const e of s.enemies) {
    if (e.dead > 0) continue;
    const d = dist(p.x, p.y - 20, e.x, e.y - 18);
    const facing = (e.x - p.x) * p.dir > -26;
    if (d < 104 && facing) {
      e.hp--;
      e.flash = 0.22;
      const kb = 330 / Math.max(30, d);
      e.vx += (e.x - p.x) * kb;
      e.vy += (e.y - p.y) * kb - 60;
      sfx.hit();
      burst(e.x, e.y - 24, '#ffd98a', 14, 170, 4, 0.6, 120);
      if (e.hp <= 0) {
        e.dead = 14;
        burst(e.x, e.y - 20, e.kind === 'wolf' ? '#9a94b4' : '#a8e08a', 30, 190, 5, 1, 90);
        toast(e.kind === 'wolf' ? 'The wolf flees into the dusk' : 'The slime pops into sparkles');
      }
    }
  }
}

function hurtPlayer(fromX, fromY) {
  const p = s.player;
  if (p.iframes > 0) return;
  p.hearts--;
  p.iframes = 1.25;
  s.hurtFlash = 0.7;
  sfx.hurt();
  const d = Math.max(24, dist(p.x, p.y, fromX, fromY));
  p.vx += (p.x - fromX) / d * 330;
  p.vy += (p.y - fromY) / d * 330;
  burst(p.x, p.y - 30, '#ff8a7a', 16, 150, 4, 0.7, 100);
  if (p.hearts <= 0) {
    p.hearts = p.maxHearts;
    p.x = SPAWN.x; p.y = SPAWN.y; p.vx = p.vy = 0;
    s.horse.riding = false;
    s.boat.riding = false;
    toast('You wake by the village green, lantern still lit', 4.5);
  }
}

function updateEnemies(dt) {
  const p = s.player;
  for (const e of s.enemies) {
    if (e.flash > 0) e.flash -= dt;
    if (e.dead > 0) {
      e.dead -= dt;
      if (e.dead <= 0) {
        e.x = e.homeX; e.y = e.homeY;
        e.hp = e.kind === 'wolf' ? 3 : 2;
      }
      continue;
    }
    const d = dist(e.x, e.y, p.x, p.y);
    const aggro = s.started && d < 345 && !s.boat.riding;
    let tx = 0, ty = 0;
    if (aggro) {
      const speed = e.kind === 'wolf' ? 158 : 102;
      tx = (p.x - e.x) / d * speed;
      ty = (p.y - e.y) / d * speed;
    } else {
      e.wanderT -= dt;
      if (e.wanderT <= 0) {
        e.wanderT = 2 + Math.random() * 2.6;
        e.wanderA = Math.random() * Math.PI * 2;
      }
      const home = dist(e.x, e.y, e.homeX, e.homeY);
      const a = home > 190 ? Math.atan2(e.homeY - e.y, e.homeX - e.x) : (e.wanderA || 0);
      tx = Math.cos(a) * 42;
      ty = Math.sin(a) * 42;
    }
    e.vx += (tx - e.vx) * Math.min(1, dt * 3.4);
    e.vy += (ty - e.vy) * Math.min(1, dt * 3.4);
    const nx = e.x + e.vx * dt;
    if (!inLake(nx, e.y, -6) && !blocked(nx, e.y, 16, s.gateOpen)) e.x = nx;
    const ny = e.y + e.vy * dt;
    if (!inLake(e.x, ny, -6) && !blocked(e.x, ny, 16, s.gateOpen)) e.y = ny;
    if (Math.abs(e.vx) > 12) e.dir = e.vx > 0 ? 1 : -1;
    e.walkAmt += ((Math.hypot(e.vx, e.vy) > 26 ? 1 : 0) - e.walkAmt) * Math.min(1, dt * 7);
    if (aggro && d < 40) hurtPlayer(e.x, e.y);
  }
}

function updateAmbient(dt) {
  // Embers rising from lit braziers, drifting leaves, snow sparkle.
  for (const b of BRAZIERS) {
    if (b.lit && Math.random() < dt * 9) {
      s.particles.push({
        x: b.x + (Math.random() - 0.5) * 22, y: b.y - 70,
        vx: (Math.random() - 0.5) * 22, vy: -52 - Math.random() * 40,
        life: 1.5, max: 1.5, color: '#ffc478', size: 3.2, grav: -16,
      });
    }
  }
  if (Math.random() < dt * 5) {
    const inSnow = s.player.y < 560;
    s.particles.push({
      x: s.cam.x + (Math.random() - 0.5) * 1500,
      y: s.cam.y - 460,
      vx: inSnow ? -26 : -44, vy: inSnow ? 52 : 30,
      life: 7, max: 7,
      color: inSnow ? 'rgba(255,255,255,0.95)' : 'rgba(232,150,80,0.85)',
      size: inSnow ? 3 : 4.2, grav: 0,
    });
  }
  for (let i = s.particles.length - 1; i >= 0; i--) {
    const p = s.particles[i];
    p.life -= dt;
    if (p.life <= 0) { s.particles.splice(i, 1); continue; }
    p.vy += p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function resetGame() {
  const p = s.player;
  p.x = SPAWN.x; p.y = SPAWN.y; p.vx = p.vy = 0;
  p.hearts = p.maxHearts; p.shards = 0;
  s.stamina = 1;
  s.quest = 0;
  s.gateOpen = false;
  s.ending = false;
  s.horse = { x: 2085, y: 2165, dir: -1, riding: false };
  s.boat = { x: 1800, y: 1725, riding: false };
  for (const b of BRAZIERS) b.lit = false;
  for (const sh of SHARDS) sh.taken = false;
  for (const e of s.enemies) {
    e.x = e.homeX; e.y = e.homeY; e.dead = 0;
    e.hp = e.kind === 'wolf' ? 3 : 2;
  }
  toast('A new dusk falls over Duskvale');
}

// ------------------------------------------------------- screenshot poses
function setupShot(name) {
  s.started = true;
  s.t = 8.0;
  const p = s.player;
  const place = (x, y, camX, camY, zoom, quest, shards, banner) => {
    p.x = x; p.y = y;
    s.cam.x = camX; s.cam.y = camY; s.cam.zoom = zoom;
    s.quest = quest;
    p.shards = shards;
    for (let i = 0; i < shards; i++) SHARDS[i].taken = true;
    s.bannerText = banner;
    s.bannerAlpha = banner ? 1 : 0;
    s.bannerUntil = 1e9;
    s.zone = zoneAt(x, y);
  };
  if (name === 'cover') {
    place(1696, 2006, 1800, 1610, 0.62, 1, 3, 'Embergrass Village');
    p.dir = 1;
    s.horse.x = 1830; s.horse.y = 2044; s.horse.dir = 1;
  } else if (name === 'lake') {
    place(1746, 1326, 1800, 1196, 0.95, 2, 5, 'Mirror Lake');
    s.boat.riding = true;
    s.boat.x = p.x; s.boat.y = p.y;
    p.dir = 1; p.walkAmt = 0.8;
    for (let i = 0; i < 26; i++) {
      s.particles.push({
        x: p.x - 34 - i * 6.5, y: p.y + 15 + Math.sin(i * 1.4) * 6 + (i % 3) * 2.4,
        vx: -14, vy: 0, life: 2.4, max: 2.4,
        color: 'rgba(230,246,255,0.8)', size: 2.7, grav: 0,
      });
    }
  } else if (name === 'ruins') {
    place(1800, 892, 1800, 820, 0.88, 2, 7, 'The Sunken Ruins');
    BRAZIERS[0].lit = true;
    BRAZIERS[1].lit = true;
    p.dir = 1;
    s.boat.x = 1800; s.boat.y = 985;
    toast('Brazier lit — 2 of 3', 60);
  } else if (name === 'map') {
    place(1800, 1420, 1800, 1330, 0.72, 2, 5, '');
    s.boat.riding = true;
    s.boat.x = p.x; s.boat.y = p.y;
    s.mapOpen = true;
  }
}
if (shot) setupShot(shot);

// ------------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (s.shot) dt *= 0.22; // near-frozen, composed scenes for screenshots
  s.t += dt;
  if (s.ending) s.endingT += dt;
  if (s.swing > 0) s.swing -= dt;
  if (s.swingCd > 0) s.swingCd -= dt;
  if (s.hurtFlash > 0) s.hurtFlash -= dt;
  if (s.player.iframes > 0) s.player.iframes -= dt;
  updateAudio(s.t);

  // One-shot keys.
  if (!s.started && (pressed.has('enter') || mouse.clicked)) {
    s.started = true;
    initAudio();
    s.bannerText = 'Embergrass Village';
    s.bannerAlpha = 0;
    s.bannerUntil = s.t + 3.4;
    toast('Talk to Elder Maren by the village green', 4.5);
  } else if (s.started && !s.shot) {
    if (pressed.has('m')) s.mapOpen = !s.mapOpen;
    if (pressed.has('escape')) s.mapOpen = false;
    if (pressed.has('n')) { s.muted = toggleMute(); toast(s.muted ? 'Sound off' : 'Sound on', 1.6); }
    if (pressed.has('r') && s.ending) resetGame();
    const inter = currentInteraction();
    s.prompt = inter && !s.mapOpen ? inter.label : null;
    if (pressed.has('e') && inter && !s.mapOpen) inter.run();
    if ((pressed.has(' ') || mouse.clicked) && !s.mapOpen) {
      if (mouse.clicked) {
        const wx = s.cam.x + (mouse.x - VIEW.w / 2) / s.cam.zoom;
        s.player.dir = wx >= s.player.x ? 1 : -1;
      }
      swing();
    }
  }
  pressed.clear();
  mouse.clicked = false;

  const wheel = takeWheel();
  if (wheel && s.started && !s.shot) {
    s.cam.zoom = Math.max(0.55, Math.min(1.25, s.cam.zoom - wheel * 0.07));
  }

  if (s.started && !s.dialogue && !s.mapOpen && !s.shot) {
    movePlayer(dt);
    updateEnemies(dt);
    // Ember shard pickups.
    for (const sh of SHARDS) {
      if (!sh.taken && dist(s.player.x, s.player.y - 18, sh.x, sh.y) < 42) {
        sh.taken = true;
        s.player.shards++;
        sfx.shard();
        burst(sh.x, sh.y, '#ffb84e', 22, 140, 4, 0.9, -40);
        toast(`Ember shard found — ${s.player.shards} of 12`);
      }
    }
    // Quest stage gates that trigger by position.
    if (s.quest === 3 && s.player.y < 500) {
      advanceQuest(4, 'The shrine is above — ring the Sunken Bell!');
    }
    // Zone banner.
    const zone = zoneAt(s.player.x, s.player.y);
    if (zone !== s.zone) {
      s.zone = zone;
      s.bannerText = zone;
      s.bannerUntil = s.t + 3.2;
    }
  }
  if (!s.shot) {
    s.bannerAlpha += (((s.t < s.bannerUntil) ? 1 : 0) - s.bannerAlpha) * Math.min(1, dt * 3.2);
  }
  updateAmbient(dt);

  // Camera: gentle follow with lookahead, or a slow title pan.
  if (!s.started) {
    s.cam.x = 1800 + Math.sin(s.t * 0.11) * 190;
    s.cam.y = 1930 + Math.cos(s.t * 0.09) * 90;
    s.cam.zoom = 0.72;
  } else if (!s.shot) {
    const tx = s.player.x + s.player.vx * 0.32;
    const ty = s.player.y + s.player.vy * 0.32 - 26;
    s.cam.x += (tx - s.cam.x) * Math.min(1, dt * 4.2);
    s.cam.y += (ty - s.cam.y) * Math.min(1, dt * 4.2);
  }
  const vw = VIEW.w / s.cam.zoom, vh = VIEW.h / s.cam.zoom;
  s.cam.x = Math.max(vw / 2 - 130, Math.min(WORLD.w - vw / 2 + 130, s.cam.x));
  s.cam.y = Math.max(vh / 2 - 190, Math.min(WORLD.h - vh / 2 + 90, s.cam.y));
  if (s.shot) { // keep the composed framing exact
    const poses = {
      cover: [1800, 1610], lake: [1800, 1196], ruins: [1800, 820], map: [1800, 1330],
    };
    const pose = poses[shot];
    if (pose) { s.cam.x = pose[0]; s.cam.y = pose[1]; }
  }

  render(g, s);
}
requestAnimationFrame(frame);
