import * as T from 'three';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {createRider} from '../../dist/slide/rider.js';
import {createContactShadow} from '../../dist/slide/daylight.js';
import {focusRider} from '../../dist/slide/film/scene.js';
import {GroundMotion} from '../../dist/slide/ground-motion.mjs';
import {CourseView} from '../../dist/solo/js/render/courseView.js';
import {updateAcrylicBackdrop} from '../../dist/solo/js/render/acrylic.js';
import {stageNames, pieceNames, courseSeed} from '../../dist/solo/course-labels.js';
import {GLTFLoader} from './model-loader.js';
import {LocalSession, MAX_LOCAL} from './local-party.js';
import {installSplit} from './split-view.js';

// Local split screen: up to four people with one gamepad each on one screen.
const COLORS = ['#ff8a5b', '#4fb3ff', '#5fcf8f', '#f4bf3a'];
const TINTS = [[1, 1, 1], [.86, .94, 1.22], [.86, 1.12, .9], [1.14, 1.04, .78]];
const A = 0, B = 1, START = 9, BACK = 8;
const clamp = T.MathUtils.clamp, lerp = T.MathUtils.lerp;
const damping = (k, dt) => 1 - Math.exp(-k * dt);
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const canMove = phase => ['intro', 'countdown', 'race'].includes(phase);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

function stick(axes, index) {
  const x = axes[index] || 0, y = axes[index + 1] || 0, length = Math.hypot(x, y);
  if (length <= .16) return [0, 0];
  const scale = (Math.min(1, length) - .16) / (.84 * length);
  return [x * scale, y * scale];
}

function readPads() {
  try { return [...(navigator.getGamepads?.() || [])].filter(p => p?.connected); } catch { return []; }
}

// Cells of the canvas, as fractions from its top left.
export function splitLayout(count, wide) {
  if (count <= 1) return {cells: [{x: 0, y: 0, w: 1, h: 1}], empty: []};
  if (count === 2) return wide ? {cells: [{x: 0, y: 0, w: .5, h: 1}, {x: .5, y: 0, w: .5, h: 1}], empty: []} :
    {cells: [{x: 0, y: 0, w: 1, h: .5}, {x: 0, y: .5, w: 1, h: .5}], empty: []};
  const quad = [{x: 0, y: 0}, {x: .5, y: 0}, {x: 0, y: .5}, {x: .5, y: .5}].map(c => ({...c, w: .5, h: .5}));
  return {cells: quad.slice(0, count), empty: quad.slice(count)};
}

function badge(index) {
  const canvas = el('canvas', {width: 128, height: 64}), g = canvas.getContext('2d');
  g.fillStyle = COLORS[index];
  g.beginPath(); g.roundRect ? g.roundRect(8, 6, 112, 52, 26) : g.rect(8, 6, 112, 52); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('P' + (index + 1), 64, 34);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({map: texture, transparent: true, depthWrite: false}));
  sprite.scale.set(1.3, .65, 1);
  sprite.layers.set(index + 1);
  return sprite;
}

export async function startLocal(host) {
  const {film, gltf, quality, loading} = host, {scene} = film;
  const seed = courseSeed(new URLSearchParams(location.search));
  const split = installSplit(film);
  film.shadowEveryOverride = 1;
  document.body.classList.add('local-mode');
  const runway = await new GLTFLoader().loadAsync('runway').then(m => m.scene).catch(() => null);
  runway?.traverse(mesh => { if (mesh.isMesh) { mesh.castShadow = mesh.receiveShadow = true; } });
  loading?.set('runway', 1);
  const parkModels = new Map();

  // ---------------------------------------------------------------- riders
  const runners = [];
  function runner(i) {
    if (runners[i]) return runners[i];
    const rider = createRider({scene: cloneSkinned(gltf.scene), animations: gltf.animations}, {scale: 3.1, material: 'teddy-plush'});
    rider.model.traverse(o => { if (o.isMesh && o.material?.color) o.material.color.setRGB(...TINTS[i]); });
    rider.reset();
    const group = new T.Group(), tag = badge(i);
    group.add(rider.model, tag);
    tag.position.y = rider.seatedHeight + .55;
    const contact = createContactShadow(rider.shadowRadius);
    const ring = new T.Mesh(new T.RingGeometry(rider.shadowRadius * .72, rider.shadowRadius * .9, 40).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({color: COLORS[i], transparent: true, opacity: .85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3}));
    ring.position.y = .005;
    contact.add(ring);
    group.visible = contact.visible = false;
    scene.add(group, contact);
    return runners[i] = {
      i, rider, group, contact, motion: new GroundMotion(name => rider.duration(name)),
      camera: split.camera(i), action: 'Idle', actionTime: 0, sit: 0, side: 0, facing: 0, yaw: 0,
      viewYaw: 0, viewPitch: 0, steer: 0, snap: true, celebrating: false,
      world: new T.Vector3(), eye: new T.Vector3(), look: new T.Vector3(), lens: null
    };
  }
  function setAction(r, name, force = false) {
    if (!force && r.action === name) return;
    r.rider.pose(name, force); r.action = name; r.actionTime = 0;
  }

  // ---------------------------------------------------------------- DOM
  const lobby = el('section', {id: 'local-lobby', className: 'glass'});
  const slotList = el('ol', {className: 'local-slots'});
  const lobbyHint = el('p', {className: 'local-hint'});
  const goButton = el('button', {type: 'button', className: 'mint-action', textContent: '开始比赛'});
  const soloButton = el('button', {type: 'button', textContent: '返回单人'});
  lobby.append(el('h2', {textContent: '本地同屏 · 手柄'}), el('p', {textContent: '每人一个手柄，最多 4 人。按 Ⓐ 加入，Ⓑ 退出，任一玩家按 Start 开始。'}),
    slotList, lobbyHint, el('div', {className: 'local-actions'}, goButton, soloButton));
  const frames = el('div', {id: 'local-frames'});
  const center = el('div', {id: 'local-center'});
  const board = el('section', {id: 'local-board', className: 'glass', hidden: true});
  const paused = el('div', {id: 'local-paused', className: 'glass', hidden: true, textContent: '已暂停 · 按 Start 继续'});
  document.body.append(frames, center, board, paused, lobby);
  soloButton.onclick = () => location.assign('?' + (new URLSearchParams(location.search).has('seed') ? 'seed=' + seed : ''));
  goButton.onclick = () => begin();
  document.querySelector('#reset').onclick = () => { if (!host.blocked()) toLobby(); };

  // ---------------------------------------------------------------- pads
  const seats = []; // seat -> {index, id, prev}
  const prev = new Map(); // pad index -> previous buttons
  function edges(pad) {
    const now = pad.buttons.map(b => !!b?.pressed), before = prev.get(pad.index) || [];
    prev.set(pad.index, now);
    return i => now[i] && !before[i];
  }
  let mode = 'lobby', session = null, pausedByPad = false;

  function pollLobby(pads) {
    let go = false;
    for (const pad of pads) {
      const pressed = edges(pad), seat = seats.findIndex(s => s.index === pad.index);
      if (seat < 0 && pressed(A) && seats.length < MAX_LOCAL) seats.push({index: pad.index, id: pad.id});
      else if (seat >= 0 && pressed(B)) seats.splice(seat, 1);
      else if (seat >= 0 && pressed(START)) go = true;
    }
    if (go) begin();
  }

  function renderLobby(pads) {
    const items = [0, 1, 2, 3].map(i => {
      const s = seats[i], connected = s && pads.some(p => p.index === s.index);
      const item = el('li', {className: s ? 'joined' : ''});
      item.style.setProperty('--player', COLORS[i]);
      item.append(el('strong', {textContent: 'P' + (i + 1)}),
        el('span', {textContent: s ? (connected ? '已加入' : '手柄已断开') : '按 Ⓐ 加入'}));
      return item;
    });
    const key = items.map(n => n.className + n.textContent).join('|') + pads.length;
    if (slotList.dataset.key !== key) { slotList.dataset.key = key; slotList.replaceChildren(...items); }
    const text = !pads.length ? '未检测到手柄。连接手柄后按任意键唤醒。' :
      seats.length ? seats.length + ' 人已加入 · 按 Start 或点击“开始比赛”' : '检测到 ' + pads.length + ' 个手柄 · 按 Ⓐ 加入';
    if (lobbyHint.textContent !== text) lobbyHint.textContent = text;
    goButton.disabled = !seats.length;
  }

  // ---------------------------------------------------------------- course
  let course = null, courseStage = -1, courseSession = null, state = null, previous = null, balance = 0;
  function showCourse(stage) {
    if (course) { scene.remove(course.group); course.dispose(); }
    course = new CourseView(stage, quality, runway, () => false, parkModels);
    scene.add(course.group);
    for (const r of runners) if (r) { r.snap = true; r.motion.reset(); r.viewYaw = r.viewPitch = 0; }
  }
  function syncCourse() {
    if (courseSession === session && courseStage === state.stage) return;
    courseSession = session; courseStage = state.stage;
    showCourse(session.show.stages[state.stage]);
  }

  // A preview grid behind the lobby: the course and whoever has joined.
  let preview = new LocalSession(seed, MAX_LOCAL);
  function toLobby() {
    mode = 'lobby'; session = preview; state = previous = preview.snapshot(); balance = 0; pausedByPad = false;
    lobby.hidden = false; board.hidden = paused.hidden = true; center.replaceChildren();
    for (const r of runners) if (r) { r.snap = true; setAction(r, 'Idle', true); }
    layout(1);
  }

  function begin() {
    if (mode !== 'lobby' || !seats.length || host.blocked()) return;
    session = new LocalSession(seed, seats.length);
    session.start();
    state = previous = session.snapshot(); balance = 0;
    for (let i = 0; i < seats.length; i++) { const r = runner(i); r.snap = true; r.motion.reset(); r.viewYaw = r.viewPitch = 0; r.rider.reset(); setAction(r, 'Idle', true); }
    for (let i = seats.length; i < MAX_LOCAL; i++) if (runners[i]) runners[i].group.visible = runners[i].contact.visible = false;
    if (seats.length > 1 && film.quality === 'high') { film.maxQuality = 'medium'; film.setQuality('medium'); }
    mode = 'race'; lobby.hidden = true;
    layout(seats.length);
  }

  // ---------------------------------------------------------------- layout & HUD
  let cells = [], empty = [], huds = [];
  function layout(count) {
    const wide = innerWidth >= innerHeight;
    ({cells, empty} = splitLayout(count, wide));
    split.layout({w: cells[0].w, h: cells[0].h});
    frames.replaceChildren();
    huds = cells.map((c, i) => {
      const frame = el('div', {className: 'local-frame'});
      Object.assign(frame.style, {left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%'});
      frame.style.setProperty('--player', COLORS[i]);
      const hud = {frame, name: el('strong', {textContent: 'P' + (i + 1)}), place: el('span'), section: el('span'),
        percent: el('output'), score: el('span'), note: el('em')};
      frame.append(el('div', {className: 'local-hud'}, hud.name, hud.place, hud.section, hud.percent, hud.score), hud.note);
      frames.append(frame);
      return hud;
    });
    for (const c of empty) {
      const frame = el('div', {className: 'local-frame local-standings'});
      Object.assign(frame.style, {left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%'});
      frames.append(frame);
    }
    frames.hidden = mode === 'lobby';
  }
  addEventListener('resize', () => { if (mode !== 'lobby' && session) layout(session.show.players.length); });

  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function updateHud(pads) {
    if (mode === 'lobby') return;
    const ph = state.phase, path = course.stage.path, n = state.players.length;
    state.players.forEach((p, i) => {
      const hud = huds[i]; if (!hud) return;
      const piece = course.stage.pieces.find(x => p.s >= x.s0 && p.s < x.s1);
      set(hud.place, p.placed ? '第 ' + (p.order + 1) + ' 个到达' : n > 1 ? '第 ' + (p.rank + 1) + ' 名' : '');
      set(hud.section, (state.stage + 1) + '/5 · ' + (ph === 'race' && !p.active ? '检查点复位' : (ph === 'race' && pieceNames[piece?.name]) || stageNames[state.stage]));
      set(hud.percent, (p.placed ? 100 : clamp(Math.floor(p.s / path.finishS * 100), 0, 99)) + '%');
      set(hud.score, n > 1 ? '积分 ' + p.score : '');
      const seat = seats[i], connected = seat && pads.some(q => q.index === seat.index);
      set(hud.note, connected ? '' : '手柄已断开，重新连接后按任意键');
    });
    const standings = frames.querySelector('.local-standings');
    if (standings) {
      const text = state.standings.map((id, k) => (k + 1) + '. P' + (id + 1) + '  ' + state.players[id].score + ' 分').join('\n');
      set(standings, '积分榜\n' + text);
    }
    const count = state.gateSeconds != null ? String(state.gateSeconds) : state.graceLeft != null && ph === 'race' ? '剩余 ' + state.graceLeft + ' 秒' : '';
    center.className = state.gateSeconds != null ? 'count' : 'grace';
    set(center, count);
    const scoring = ['cut', 'podium', 'over'].includes(ph) && n > 1 || ph === 'over';
    board.hidden = !scoring;
    if (scoring) {
      const final = ph !== 'cut';
      const rows = state.standings.map((id, k) => {
        const p = state.players[id], row = el('li');
        row.style.setProperty('--player', COLORS[id]);
        row.append(el('strong', {textContent: (final ? ['🥇', '🥈', '🥉'][k] || k + 1 + '.' : k + 1 + '.') + ' P' + (id + 1)}),
          el('span', {textContent: final ? '' : p.gained ? '+' + p.gained : '未完成'}), el('b', {textContent: p.score + ' 分'}));
        return row;
      });
      const title = final ? '总排名' : '第 ' + (state.stage + 1) + ' 关 · ' + stageNames[state.stage] + (state.stage === 4 ? '（双倍积分）' : '') + ' 结算';
      const foot = ph === 'over' ? '按 Ⓐ 再来一局 · Ⓑ 返回加入' : ph === 'cut' ? '下一关即将开始' : '';
      const key = title + rows.map(r => r.textContent).join() + foot;
      if (board.dataset.key !== key) {
        board.dataset.key = key;
        board.replaceChildren(el('h2', {textContent: title}), el('ol', {}, ...rows), el('p', {textContent: foot}));
      }
    }
  }

  // ---------------------------------------------------------------- input
  function pollRace(pads, dt) {
    const ph = state.phase;
    for (const pad of pads) {
      const pressed = edges(pad), seat = seats.findIndex(s => s?.index === pad.index);
      if (seat < 0) continue;
      if (ph === 'over') { if (pressed(A)) { mode = 'lobby'; begin(); return; } if (pressed(B)) { toLobby(); return; } }
      if (pressed(START) && canMove(ph)) pausedByPad = !pausedByPad;
      if (pressed(BACK) && pausedByPad) { toLobby(); return; }
    }
    seats.forEach((seat, i) => {
      const r = runners[i], pad = pads.find(p => p.index === seat.index);
      if (!pad || !canMove(ph) || pausedByPad || host.blocked()) { session.controls(i, 0, 0, 0); r.steer = 0; return; }
      const [x, y] = stick(pad.axes, 0), [rx, ry] = stick(pad.axes, 2);
      r.viewYaw = (r.viewYaw - rx * 2.8 * dt) % (2 * Math.PI);
      r.viewPitch = clamp(r.viewPitch + ry * 1.7 * dt, -.36, .85);
      const f = -y, side = x, heading = r.yaw + r.viewYaw;
      session.controls(i, f * Math.sin(heading) - side * Math.cos(heading), f * Math.cos(heading) + side * Math.sin(heading), pad.buttons[A]?.pressed ? 1 : 0);
      r.steer = side;
    });
  }

  // ---------------------------------------------------------------- simulation
  function simulate(dt) {
    if (mode === 'lobby' || pausedByPad || host.blocked() || document.hidden) { balance = 0; return; }
    balance += Math.min(.15, dt);
    while (balance >= 1 / 60) {
      previous = state;
      session.step();
      state = session.snapshot();
      balance -= 1 / 60;
    }
  }

  // ---------------------------------------------------------------- drawing
  const up = new T.Vector3(0, 1, 0), normal = new T.Vector3(), focus = new T.Vector3();
  function animate(r, a, b, dt, t) {
    const ph = state.phase, rider = r.rider;
    if (b.tp !== a.tp) { r.snap = true; r.motion.reset(); }
    r.world.set(lerp(b.x, a.x, t), lerp(b.y, a.y, t), lerp(b.z, a.z, t));
    const path = course.stage.path, idx = clamp(a.sample, 0, path.n - 1), trackYaw = Math.atan2(path.tx[idx], path.tz[idx]);
    r.yaw += angle(r.yaw, trackYaw) * (r.snap ? 1 : damping(6, dt));
    const speed = Math.hypot(a.vx, a.vz), lobbyView = mode === 'lobby';
    const finished = a.placed || ph === 'over' || ph === 'podium';
    const desired = lobbyView ? r.yaw - 2.55 : finished ? r.yaw + Math.PI : speed > .8 ? Math.atan2(a.vx, a.vz) : r.yaw;
    r.facing += angle(r.facing, desired) * (r.snap ? 1 : damping(12, dt));
    r.actionTime += dt;
    if (finished && !lobbyView) {
      if (!a.grounded) setAction(r, 'Jump');
      else if (!r.celebrating) setAction(r, r.sit > .2 ? 'StandUp' : 'FinishWave');
      else if (r.action === 'StandUp' && r.actionTime >= rider.duration('StandUp')) setAction(r, 'FinishWave');
      else if (r.action === 'FinishWave' && r.actionTime >= rider.duration('FinishWave')) setAction(r, 'Idle');
    } else if (lobbyView || !canMove(ph) || !a.active) { r.motion.reset(); setAction(r, 'Idle'); }
    else {
      r.motion.update(dt, {grounded: a.grounded, normalY: a.ny, speed, sliding: ph === 'race' && a.sliding, jump: !a.grounded && a.vy > 1.5, lockSlide: a.grounded && a.ny < 0});
      setAction(r, r.motion.action);
    }
    r.celebrating = finished && a.grounded;
    r.side = lerp(r.side, r.steer, damping(8, dt));
    r.sit = finished ? lerp(r.sit, r.action === 'StandUp' ? 1 - clamp(r.actionTime / rider.duration(r.action), 0, 1) : 0, damping(12, dt)) : r.motion.seat;
    const g = r.group;
    g.visible = a.active || finished;
    g.position.copy(r.world); g.position.y -= a.r;
    g.rotation.y = r.facing;
    const model = rider.model;
    model.position.y = r.sit * rider.seatedOffset;
    model.rotation.z = r.side * r.sit * .08;
    model.rotation.x = lerp(model.rotation.x, a.grounded ? clamp(Math.atan2(a.nx * Math.sin(r.facing) + a.nz * Math.cos(r.facing), a.ny), -.5, .5) : 0, damping(8, dt));
    rider.animate(dt, r.side, speed);
    r.contact.visible = g.visible && a.grounded;
    r.contact.position.copy(g.position); r.contact.position.y += .03;
    normal.set(a.nx, a.ny, a.nz).normalize();
    r.contact.quaternion.setFromUnitVectors(up, normal);
  }

  function chase(r, a, dt) {
    const ph = state.phase, waiting = ph === 'intro' || ph === 'countdown';
    const camYaw = r.yaw + r.viewYaw, back = waiting ? 8.5 : 6.6, baseHeight = waiting ? 6 : 3.05;
    const pitch = clamp(r.viewPitch, -.36, .85);
    const distance = back * Math.cos(pitch) - baseHeight * Math.sin(pitch), height = baseHeight * Math.cos(pitch) + back * Math.sin(pitch);
    const eye = new T.Vector3(r.world.x - Math.sin(camYaw) * distance, r.world.y + height, r.world.z - Math.cos(camYaw) * distance);
    const look = new T.Vector3(r.world.x + Math.sin(camYaw) * 1.5, r.group.position.y + r.rider.seatedHeight * .56, r.world.z + Math.cos(camYaw) * 1.5);
    if (r.snap) { r.eye.copy(eye); r.look.copy(look); } else { r.eye.lerp(eye, damping(10, dt)); r.look.lerp(look, damping(18, dt)); }
    r.camera.position.copy(r.eye);
    r.camera.lookAt(r.look);
  }

  const lobbyCamera = split.camera(-1);
  let lobbyLens = null;
  function draw(dt, now) {
    const pads = readPads();
    if (mode === 'lobby') { pollLobby(pads); renderLobby(pads); } else pollRace(pads, dt);
    simulate(dt);
    syncCourse();
    const t = clamp(balance * 60, 0, 1), players = state.players, ph = state.phase;
    const count = mode === 'lobby' ? seats.length : players.length;
    for (let i = 0; i < MAX_LOCAL; i++) {
      if (i >= count) { if (runners[i]) runners[i].group.visible = runners[i].contact.visible = false; continue; }
      animate(runner(i), players[i], previous?.players[i] || players[i], dt, t);
    }
    course.update(state.clock + (ph === 'race' ? balance : 0), dt, ['race', 'cut', 'podium', 'over'].includes(ph));
    updateHud(pads);
    paused.hidden = !pausedByPad;
    film.setFrameBudget(1 / 60, !host.blocked());
    if (mode === 'lobby') {
      // Wide shot of the start grid, as on the single-player start screen.
      const g = preview.show.slots(course.stage), path = course.stage.path;
      const mid = new T.Vector3((g[0][0] + g[1][0]) / 2, g[0][1] + 1.4, (g[0][2] + g[1][2]) / 2);
      const yaw = Math.atan2(path.tx[0], path.tz[0]) + 1.12;
      lobbyCamera.position.set(mid.x - Math.sin(yaw) * 10.5, mid.y + 3.4, mid.z - Math.cos(yaw) * 10.5);
      lobbyCamera.lookAt(mid);
      const view = {camera: lobbyCamera, rect: cells[0], lens: lobbyLens, prepare() {
        course.illuminate(mid);
        focusRider(film, mid, 1.6, 'ready', !lobbyLens);
        updateAcrylicBackdrop(course.mats.acrylic, film);
      }};
      split.render(dt, [view]);
      lobbyLens = view.lens;
    } else {
      const views = players.map((a, i) => {
        const r = runners[i];
        chase(r, a, dt);
        return {camera: r.camera, rect: cells[i], lens: r.lens, prepare() {
          course.illuminate(r.world);
          focus.set(r.world.x, r.group.position.y + r.rider.seatedHeight * .56, r.world.z);
          focusRider(film, focus, r.rider.seatedHeight * .5, a.placed ? 'finish' : 'riding', r.snap);
          updateAcrylicBackdrop(course.mats.acrylic, film);
        }};
      });
      split.render(dt, views, empty);
      views.forEach((v, i) => { runners[i].lens = v.lens; runners[i].snap = false; });
    }
    for (const r of runners) if (r && mode === 'lobby') r.snap = false;
  }

  toLobby();
  addEventListener('blur', () => { if (session && mode !== 'lobby') session.show.players.forEach((_, i) => session.controls(i, 0, 0, 0)); });
  let last = performance.now(), firstFrame;
  const first = new Promise(resolve => { firstFrame = resolve; });
  film.renderer.setAnimationLoop(now => {
    const dt = Math.min(.08, (now - last) / 1000); last = now;
    draw(dt, now);
    if (firstFrame) { loading?.set('course', 1); firstFrame(); firstFrame = null; }
  });
  await first;
  // Test hook: the same rules state the screen shows.
  if (new URLSearchParams(location.search).has('audit')) window.__localAudit = () => ({mode, seats: seats.map(s => s.index), state});
}
