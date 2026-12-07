import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
import {HERE, sourcePlugin} from './build.mjs';

// Local split-screen rules: 1–4 runners on the five lite stages, points per
// stage, the final doubled, nobody cut. Each runner steers along the course.
await build({stdin: {contents: `export {LocalSession, stagePoints} from './src/local-party.js';`, resolveDir: HERE},
  plugins: [sourcePlugin()], bundle: true, format: 'esm', platform: 'node',
  outfile: path.join(HERE, '.cache/local-test.mjs'), logLevel: 'warning'});
const {LocalSession, stagePoints} = await import('./.cache/local-test.mjs');

assert.deepEqual([0, 1, 2, 3].map(o => stagePoints(o, 4, false)), [6, 4, 2, 1]);
assert.deepEqual([0, 1, 2, 3, -1].map(o => stagePoints(o, 4, true)), [12, 8, 4, 2, 0]);

function drive(session, lazy = -1) {
  const show = session.show;
  for (const p of show.players) {
    if (p.id === lazy || !show.stage) { session.controls(p.id, 0, 0, 0); continue; }
    const path = show.stage.path, i = Math.min(path.n - 1, (p.sampleIdx ?? 0) + 6);
    const dx = path.x[i] - p.body.x, dz = path.z[i] - p.body.z, d = Math.hypot(dx, dz) || 1;
    session.controls(p.id, dx / d, dz / d, show.tick % 50 < 3 ? 1 : 0);
  }
}

const results = {};
for (const count of [2, 4]) {
  const session = new LocalSession(20261108, count);
  assert.equal(session.show.players.length, count);
  const ready = session.snapshot();
  assert.equal(ready.phase, 'ready');
  assert.equal(ready.players.length, count);
  // Distinct start slots so split views do not overlap at the gate.
  assert.equal(new Set(ready.players.map(p => p.x.toFixed(2) + ',' + p.z.toFixed(2))).size, count);
  session.start();
  const stages = [], phases = [];
  let last = '';
  for (let tick = 0; tick < 60 * 60 * 20 && session.running; tick++) {
    drive(session, count === 4 ? 3 : -1);
    session.step();
    const state = session.snapshot();
    if (state.phase !== last) phases.push(last = state.phase);
    if (!stages.includes(state.stage)) stages.push(state.stage);
  }
  const final = session.snapshot();
  assert.equal(final.phase, 'over', 'show must reach the end: ' + phases.join(','));
  assert.deepEqual(stages, [0, 1, 2, 3, 4]);
  assert(phases.includes('cut') && phases.includes('podium'));
  assert(session.show.players.every(p => p.alive), 'nobody is cut');
  assert(session.show.players.every(p => p.hand.length === 0 && !p.st.active), 'no perks');
  const scores = session.show.players.map(p => p.score);
  assert(Math.max(...scores) > 0, 'finishers score');
  if (count === 4) assert.equal(session.show.players[3].score, 0, 'an idle runner scores nothing');
  assert.deepEqual(final.standings, session.show.standings().map(p => p.id));
  results[count] = {scores, places: session.show.players.map(p => p.place), seconds: Math.round(session.show.tick / 60)};
}
console.log(JSON.stringify({result: 'PASS', results}, null, 2));
