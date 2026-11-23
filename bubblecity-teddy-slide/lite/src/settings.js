import {bindRenderSettings} from '../../dist/slide/render-settings.js';
import {bindLensSettings} from '../../dist/slide/lens-settings.js';

export const settingsOpen = () => !!document.querySelector('#appearance')?.open;

export function installSettings(film) {
  const dialog = document.querySelector('#appearance');
  const pause = () => window.dispatchEvent(new Event('scene-settings-change'));
  document.querySelector('#open-settings').onclick = () => {
    if (document.pointerLockElement) document.exitPointerLock();
    dialog.showModal();
    pause();
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclose = pause;
  const resetRendering = bindRenderSettings(dialog.querySelector('[data-rendering]'), film);
  const resetLens = bindLensSettings(dialog.querySelector('[data-lens]'), film);
  dialog.querySelector('[data-reset]').onclick = () => { resetRendering(); resetLens(); };
}
