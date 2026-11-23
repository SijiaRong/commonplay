import {bindRenderSettings} from '../../dist/slide/render-settings.js';
import {bindLensSettings} from '../../dist/slide/lens-settings.js';

export const settingsOpen = () => !!document.querySelector('#appearance')?.hasAttribute('open');

export function installSettings(film) {
  const dialog = document.querySelector('#appearance');
  const pause = () => window.dispatchEvent(new Event('scene-settings-change'));
  document.querySelector('#open-settings').onclick = () => {
    if (document.pointerLockElement) document.exitPointerLock();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    pause();
  };
  dialog.querySelector('[data-close]').onclick = () => {
    if (typeof dialog.close === 'function') dialog.close();
    else { dialog.removeAttribute('open'); pause(); }
  };
  dialog.onclose = pause;
  const resetRendering = bindRenderSettings(dialog.querySelector('[data-rendering]'), film);
  const resetLens = bindLensSettings(dialog.querySelector('[data-lens]'), film);
  dialog.querySelector('[data-reset]').onclick = () => { resetRendering(); resetLens(); };
}
