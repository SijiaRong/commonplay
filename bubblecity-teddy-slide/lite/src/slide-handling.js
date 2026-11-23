import {downhillDegrees, SLOPE_RULES} from '../../dist/slide/ground-motion.mjs';
import {TICK_DT, testCollider, lastHit} from '../../dist/solo/shared/physics.js';
import {BTN_JUMP} from '../../dist/solo/shared/control.js';
import {plantFeet} from '../../dist/solo/runner-handling.js';

// A marked chute includes gentle, banked sections. Evaluate its longitudinal
// slope, rather than the side bank or a momentary sideways velocity.
const CHUTE_RULES = {...SLOPE_RULES, enterDegrees:4, enterSeconds:.05};
export const slidePieces = stage => stage.pieces
  .filter(piece => ['shortSlide', 'curvedSlide', 'saturnSlide'].includes(piece.name))
  .map(piece => ({...piece, surfaces:stage.colliders.slice(piece.c0, piece.c1)
    .filter(col => !col.motion && !col.sensor)}));

// Follow the actual collision surface across a descending crest. The small
// probe only extends an existing contact; jumping and real falls stay airborne.
function followSurface(body, piece) {
  if (body.groundT > .08 || body.vx*body.gnx + body.vy*body.gny + body.vz*body.gnz > 2) return;
  const reach = .25;
  let support = null;
  for (const col of piece.surfaces) {
    if (!col.enabled || !testCollider(col, body.x, body.y, body.z, body.r + reach) || lastHit.ny < .55) continue;
    const gap = reach - lastHit.depth;
    const drop = gap / lastHit.ny;
    if (gap < -.01 || drop > reach || drop < 0) continue;
    if (!support || drop < support.drop) support = {drop, nx:lastHit.nx, ny:lastHit.ny, nz:lastHit.nz};
  }
  if (!support) return;
  const {drop, nx, ny, nz} = support;
  body.y -= drop;
  const separating = body.vx*nx + body.vy*ny + body.vz*nz;
  if (separating > 0) {
    body.vx -= nx*separating;
    body.vy -= ny*separating;
    body.vz -= nz*separating;
  }
  body.grounded = true;
  body.groundT = 0;
  body.gnx = nx; body.gny = ny; body.gnz = nz;
}

export function applySlideBoost(player, mode) {
  if (mode.sliding && mode.flatTime === 0 && player.body.grounded) {
    player.mods.speed *= 1.75;
    player.mods.accel *= 2.4;
  }
}

export function slideInput(player, mode, pieces, path) {
  const {body, input, sampleIdx} = player;
  const piece = pieces.find(p => player.s >= p.s0 - body.r && player.s < p.s1);
  const jumped = !!(input.btn & BTN_JUMP) && !(player.ctl.prevBtn & BTN_JUMP);
  if (piece && !jumped) followSurface(body, piece);
  const speed = Math.hypot(body.vx, body.vz);
  const tx = path.tx[sampleIdx], tz = path.tz[sampleIdx];
  const forward = body.vx*tx + body.vz*tz;
  const reverse = piece && input.mx*tx + input.mz*tz < -.2;
  const rules = mode.rules;
  mode.rules = piece ? CHUTE_RULES : SLOPE_RULES;
  const sliding = mode.update(TICK_DT, {
    grounded:body.groundT < .08, speed:piece ? Math.max(0, forward) : speed,
    slideAllowed:!jumped && !reverse && body.groundT <= .16 && (!piece || forward >= -.1),
    lockSlide:!!piece || body.gny < 0,
    downhill:downhillDegrees(body.gnx, body.gny, body.gnz, piece ? tx : body.vx, piece ? tz : body.vz)
  });
  mode.rules = rules;
  if (!sliding) plantFeet(player);
  if (!sliding || !body.grounded) return input;
  if (mode.flatTime > 0) {
    const runSpeed = player.st.topSpeed * Math.min(1, Math.hypot(input.mx, input.mz));
    if (speed > runSpeed) {
      const scale = Math.max(runSpeed, speed - 100*TICK_DT) / speed;
      body.vx *= scale; body.vz *= scale;
    }
    return input;
  }
  const direction = piece ? 1 : body.gnx*tx + body.gnz*tz < -.02 ? -1 : 1;
  const fx = direction*tx, fz = direction*tz;
  const side = input.mx*fz - input.mz*fx;
  const drive = 1 - .55*Math.max(0, -input.mx*fx - input.mz*fz);
  return {mx:fx*drive + fz*side*.75, mz:fz*drive - fx*side*.75, btn:input.btn};
}
