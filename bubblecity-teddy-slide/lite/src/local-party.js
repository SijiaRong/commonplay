import {Show, PHASE, DUR} from '../../dist/solo/shared/sim.js';
import {TICK_DT, stepWorld} from '../../dist/solo/shared/physics.js';
import {BTN_JUMP, controlStep} from '../../dist/solo/shared/control.js';
import {plantFeet} from '../../dist/solo/runner-handling.js';
import {SlideMode} from '../../dist/slide/ground-motion.mjs';
import {applySlideBoost, slideInput, slidePieces} from './slide-handling.js';

// Local split-screen party for 1–4 people on one device. It follows the
// deployed party rules (teddy-playground/dist/solo/party.js): everyone runs all
// five stages, nobody is cut, each stage scores by finishing order and the final
// counts double. Perks and abilities stay out, as in the lite single player.
export const MAX_LOCAL = 4;
const STAGE_GRACE = 30; // seconds a stage keeps running after the first finisher
const SETTLE = 2; // seconds after everyone is in
const SCORE_READ = 6; // seconds to read the stage scores

export function stagePoints(order, racers, final) {
  if (order < 0) return 0;
  const base = Math.max(1, racers - order) + (order === 0 ? 2 : order === 1 ? 1 : 0);
  return final ? base * 2 : base;
}

class LocalShow extends Show {
  constructor(options) {
    super(options);
    for (const p of this.players) {
      p.score = 0;
      p.stagePoints = [];
      p.trapZone = null;
      p.finishingRun = false;
    }
  }

  // Draft rounds carry no perks here: between stages go straight to the next one.
  startDraft(round) {
    this.draftRound = round;
    for (const p of this.players) { p.hand = []; p.draft = null; }
    if (round > 0) this.startStage(round);
  }

  // Centre slots of the first row; the start platform faces +Z in stage space.
  slots(st) {
    const row = st.grid.slice(0, Math.min(10, st.grid.length));
    const center = row.reduce((sum, g) => sum + g[0], 0) / row.length;
    return row.map((g, i) => ({g, i})).sort((a, b) => Math.abs(a.g[0] - center) - Math.abs(b.g[0] - center) || a.i - b.i).map(s => s.g);
  }

  startStage(index) {
    super.startStage(index);
    this.chutes = slidePieces(this.stage);
    const slots = this.slots(this.stage);
    this.gridOrder().forEach((player, slot) => {
      player.trapZone = null;
      player.finishingRun = false;
      player.slideMode = new SlideMode();
      const body = player.body, g = slots[slot % slots.length];
      body.x = g[0]; body.y = g[1] + body.r - .5; body.z = g[2];
      player.ctl.headStartT = 0;
    });
  }

  gridOrder() {
    if (!this.lastOrder) return super.gridOrder();
    return this.lastOrder.map(id => this.players[id]);
  }

  quota() { return this.players.length; }

  startRace() {
    super.startRace();
    this.endAt = Infinity;
  }

  checkRaceEnd() {
    const done = this.players.filter(p => p.finishOrder >= 0).length;
    if (done && this.endAt === Infinity && this.players.length > 1) this.endAt = this.tick + STAGE_GRACE / TICK_DT;
    if (done === this.players.length) this.endAt = Math.min(this.endAt, this.tick + SETTLE / TICK_DT);
    if (this.tick >= this.endAt || (this.players.length > 1 && this.tick >= this.phaseEnd)) this.scoreStage();
  }

  scoreStage() {
    this.updateRanking();
    const final = this.stage.final, n = this.players.length;
    for (const p of this.players) {
      const points = stagePoints(p.finishOrder, n, final);
      p.score += points;
      p.stagePoints[this.stageIndex] = points;
    }
    this.lastOrder = this.standings().map(p => p.id);
    if (final) {
      this.standings().forEach((p, i) => (p.place = i + 1));
      this.setPhase(PHASE.PODIUM, DUR.podium);
    } else this.setPhase(PHASE.CUT, n > 1 ? SCORE_READ : DUR.cut);
  }

  standings() {
    const order = p => p.finishOrder >= 0 ? p.finishOrder : 1000 + (p.rank ?? 999);
    return this.players.slice().sort((a, b) => b.score - a.score || order(a) - order(b) || a.id - b.id);
  }

  perkMods(player) {
    player.mods.speed = player.mods.accel = 1;
    applySlideBoost(player, player.slideMode);
  }

  track(player) {
    super.track(player);
    const {path, trapZones} = this.stage;
    if (!trapZones?.length) return;
    const i = player.sampleIdx, body = player.body;
    const zone = player.trapZone ?? trapZones.find(z => i >= z.first && i <= z.last);
    if (!zone) return;
    player.trapZone = zone;
    const anchor = zone.checkpoint;
    const forward = (body.x - path.x[anchor]) * path.tx[anchor] + (body.z - path.z[anchor]) * path.tz[anchor];
    const distance = path.s[anchor] + forward;
    const slope = (path.y[zone.exit] - path.y[anchor]) / (path.s[zone.exit] - path.s[anchor]);
    if (body.y < path.y[anchor] + forward * slope - 1) { this.respawnAfterFall(player); return; }
    const onDeck = body.grounded && body.touchTag !== 'trap' && Math.abs(body.y - body.r - path.y[i]) < .65;
    if (onDeck && (distance >= path.s[zone.exit] + body.r || distance < path.s[zone.first] - body.r)) player.trapZone = null;
  }

  atFinish(player) {
    const {bowl, finish, penHeading, path} = this.stage;
    if (bowl?.finishInDrain) return super.atFinish(player);
    if (bowl && !player.passedDrain) return false;
    const b = player.body, dx = b.x - finish.c[0], dz = b.z - finish.c[2];
    const fx = Math.sin(penHeading), fz = Math.cos(penHeading);
    const forward = dx * fx + dz * fz, side = dx * fz - dz * fx;
    return player.s >= path.finishS - 4 && b.y >= path.y[path.n - 1] - .2 &&
      forward >= 0 && forward <= path.length - path.finishS && Math.abs(side) <= finish.hx;
  }

  qualify(player) {
    const {finish, penHeading, bowl, penCenter, path} = this.stage, b = player.body;
    const fx = Math.sin(penHeading), fz = Math.cos(penHeading);
    if (!bowl?.finishInDrain) {
      // Carry the runner clear of the stripe before it stops to celebrate.
      if ((b.x - finish.c[0]) * fx + (b.z - finish.c[2]) * fz < 3) {
        player.finishingRun = true;
        const speed = Math.max(6, b.vx * fx + b.vz * fz);
        b.vx = fx * speed; b.vz = fz * speed;
        return;
      }
    }
    player.finishingRun = false;
    super.qualify(player);
    b.vx = b.vz = 0;
    if (bowl?.finishInDrain) {
      const k = player.finishOrder, side = ((k + 1) >> 1) * (k % 2 ? 1 : -1) * 1.4;
      b.x = penCenter[0] + fz * side; b.z = penCenter[2] - fx * side;
      b.y = path.y[path.n - 1] + b.r; b.vy = 0;
      player.sampleIdx = path.n - 1;
      b.tp = (b.tp + 1) & 255;
    }
  }

  simulate(frozen) {
    const st = this.stage;
    if (!st) return;
    if (frozen && (this.phase === PHASE.INTRO || this.phase === PHASE.COUNTDOWN)) {
      // Behind the gate runners may walk and hop about the start platform.
      const gate = st.colliders[st.gate], path = st.path;
      for (const p of this.players) {
        const input = {...p.input, btn: p.input.btn & BTN_JUMP};
        plantFeet({...p, input});
        controlStep(p.body, p.ctl, input, p.st, null);
      }
      stepWorld(this.world, this.bodies, this.stageTime() - TICK_DT);
      for (const p of this.players) {
        const b = p.body, half = path.hw[0] - b.r;
        const x = Math.max(gate.c[0] - half, Math.min(gate.c[0] + half, b.x));
        const z = Math.max(path.z[0] + b.r, Math.min(gate.c[2] - gate.hz - b.r, b.z));
        if (x !== b.x) { b.x = x; b.vx = 0; }
        if (z !== b.z) { b.z = z; b.vz = 0; }
      }
      return;
    }
    const held = [];
    if (this.phase === PHASE.RACE) {
      for (const p of this.players) {
        if (!p.body.active || p.finishOrder >= 0) { p.slideMode.reset(); continue; }
        held.push([p, p.input]);
        p.input = slideInput(p, p.slideMode, this.chutes, st.path);
      }
    }
    try { super.simulate(frozen); }
    finally { for (const [p, input] of held) p.input = input; }
  }
}

export class LocalSession {
  constructor(seed, count) {
    const n = Math.max(1, Math.min(MAX_LOCAL, count | 0));
    this.show = new LocalShow({seed, fieldSize: n, entrants: Array.from({length: n}, (_, i) => ({name: 'P' + (i + 1)}))});
    this.running = false;
    this.inputs = this.show.players.map(() => ({x: 0, z: 0, btn: 0}));
    this.edges = this.show.players.map(() => 0);
  }

  start() {
    if (this.running || this.show.phase !== 'starter') return;
    this.show.startStage(0);
    this.running = true;
  }

  controls(id, x, z, btn) {
    if (!this.inputs[id]) return;
    btn &= BTN_JUMP;
    this.edges[id] |= btn & ~this.inputs[id].btn;
    this.inputs[id] = {x, z, btn};
  }

  step() {
    if (!this.running) return;
    const show = this.show;
    for (const p of show.players) {
      if (show.phase === 'race') p.progT = p.stuckT = 0; // a person may stop to look around
      const input = this.inputs[p.id];
      if (p.finishingRun) {
        const heading = show.stage.penHeading;
        show.setInput(p.id, Math.sin(heading), Math.cos(heading), 0);
      } else show.setInput(p.id, input.x, input.z, input.btn | this.edges[p.id]);
      this.edges[p.id] = 0;
    }
    if (show.players.length === 1 && show.phase === 'race') show.phaseEnd = show.tick + 3600;
    show.step();
    if (show.phase === 'over') this.running = false;
  }

  snapshot() {
    const s = this.show, stage = s.stage || s.stages[0], started = !!s.stage;
    const slots = s.slots(stage);
    return {
      phase: this.running || s.phase === 'over' ? s.phase : 'ready', tick: s.tick, stage: stage.index,
      clock: started ? s.stageTime() : 0,
      gateSeconds: s.phase === 'intro' ? Math.ceil((s.phaseEnd - s.tick) / 60) + DUR.countdown :
        s.phase === 'countdown' ? Math.ceil((s.phaseEnd - s.tick) / 60) : null,
      graceLeft: s.phase === 'race' && Number.isFinite(s.endAt) ? Math.max(0, Math.ceil((s.endAt - s.tick) / 60)) : null,
      standings: s.standings().map(p => p.id),
      players: s.players.map((p, i) => {
        const b = p.body, g = slots[i % slots.length];
        return {
          id: p.id, x: started ? b.x : g[0], y: started ? b.y : g[1] + b.r - .5, z: started ? b.z : g[2],
          vx: b.vx, vy: b.vy, vz: b.vz, r: b.r, tp: b.tp, grounded: b.groundT < .1,
          nx: b.gnx, ny: b.gny, nz: b.gnz, active: !started || b.active,
          sliding: !!p.slideMode?.sliding && p.finishOrder < 0 && b.active,
          s: p.s, sample: p.sampleIdx ?? 0, placed: p.finishOrder >= 0, order: p.finishOrder,
          rank: p.rank ?? i, score: p.score, gained: p.stagePoints[stage.index] ?? null
        };
      })
    };
  }
}
