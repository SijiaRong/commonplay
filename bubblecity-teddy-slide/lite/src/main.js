import * as T from 'three';
import {GLTFLoader} from './model-loader.js';
import {createSlideFilm} from '../../dist/slide/film/scene.js';
import {createRider} from '../../dist/slide/rider.js';
import {loadDaylight, createContactShadow} from '../../dist/slide/daylight.js';
import {getMaterials} from '../../dist/solo/js/render/materials.js';
import {applyRoom} from '../../dist/slide/preferences.js';
import {startSolo} from '../../dist/solo/play.js';
import {installSettings, settingsOpen} from './settings.js';

async function main() {
  const progress = window.gameLoading;
  progress.set('engine', 1);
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
  const rider = createRider(gltf, {scale: 3.1, material: 'teddy-plush'});
  rider.reset();
  const player = new T.Group();
  player.add(rider.model);
  scene.add(player);
  const contact = createContactShadow(rider.shadowRadius);
  scene.add(contact);
  applyRoom(scene, film.sun);
  installSettings(film);
  await startSolo({
    film, player, quality, lite, held: new Set(), loading: progress,
    framePicker() {},
    rider: () => rider, contact: () => contact,
    blocked: settingsOpen, setMode() {}
  });
  await new Promise(requestAnimationFrame);
  progress.finish();
  await new Promise(requestAnimationFrame);
  document.querySelector('#game-loading').remove();
}

document.querySelector('[data-reload]').onclick = () => location.reload();
main().catch(error => {
  console.error(error);
  const loading = document.querySelector('#game-loading');
  loading.querySelector('p').textContent = '游戏加载失败，请重新加载。';
  loading.querySelector('[data-reload]').hidden = false;
});
