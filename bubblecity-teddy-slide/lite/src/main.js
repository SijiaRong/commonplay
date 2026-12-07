import * as T from 'three';
import {GLTFLoader} from './model-loader.js';
import {createSlideFilm} from '../../dist/slide/film/scene.js';
import {createRider} from '../../dist/slide/rider.js';
import {loadDaylight, createContactShadow} from '../../dist/slide/daylight.js';
import {getMaterials} from '../../dist/solo/js/render/materials.js';
import {applyRoom} from '../../dist/slide/preferences.js';
import {startSolo} from '../../dist/solo/play.js';
import {installSettings, settingsOpen} from './settings.js';
import {startLocal} from './local-play.js';

async function main() {
  const progress = window.gameLoading;
  progress.set('engine', 1);
  // Give Safari a chance to paint the completed download before GPU/GLB work.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  const canvas = document.createElement('canvas');
  document.querySelector('#world').append(canvas);
  const {film, quality, lite} = createSlideFilm(canvas);
  const {renderer, camera, scene} = film;
  const [gltf] = await Promise.all([
    new GLTFLoader().loadAsync('teddy'),
    loadDaylight(film),
    getMaterials(quality, renderer, {lite}).ready
  ]);
  progress.set('character', 1);
  progress.set('background', 1);
  progress.set('materials', 1);
  applyRoom(scene, film.sun);
  installSettings(film);
  if (new URLSearchParams(location.search).get('mode') === 'local') {
    await startLocal({film, gltf, quality, lite, loading: progress, blocked: settingsOpen});
    return ready();
  }
  const local = document.querySelector('#local-mode');
  local.hidden = false;
  local.onclick = () => {
    const query = new URLSearchParams(location.search);
    query.set('mode', 'local');
    location.assign('?' + query);
  };
  const rider = createRider(gltf, {scale: 3.1, material: 'teddy-plush'});
  rider.reset();
  const player = new T.Group();
  player.add(rider.model);
  scene.add(player);
  const contact = createContactShadow(rider.shadowRadius);
  scene.add(contact);
  await startSolo({
    film, player, quality, lite, held: new Set(), loading: progress,
    framePicker() {},
    rider: () => rider, contact: () => contact,
    blocked: settingsOpen, setMode() {}
  });
  return ready();
}

async function ready() {
  const progress = window.gameLoading;
  await new Promise(requestAnimationFrame);
  progress.finish();
  await new Promise(requestAnimationFrame);
  document.querySelector('#game-loading').remove();
}

// The tiny bootstrap owns errors and invokes this only after local assets load.
globalThis.bubbleportStart = main;
