const storageKey = 'commonplay-rendering-v1';
const explanations = {
  clarity: '优先保留画面细节，性能不足时先降低特效，再有限降低分辨率。',
  performance: '优先保持流畅，允许降低分辨率并放大显示，细节会减少。',
  native: '始终按游戏输出尺寸绘制，不额外缩小场景，帧率取决于设备性能。'
};

export function bindRenderSettings(container, film) {
  try { film.setRenderPriority(localStorage.getItem(storageKey)); } catch {}
  container.innerHTML = `<fieldset><legend>画面清晰度</legend>
    <label for="render-priority">画面偏好</label>
    <select id="render-priority">
      <option value="clarity">清晰优先（推荐）</option>
      <option value="performance">流畅优先</option>
      <option value="native">原生分辨率</option>
    </select><p data-render-description></p></fieldset>`;
  const input = container.querySelector('select');
  const description = container.querySelector('[data-render-description]');
  function sync() {
    input.value = film.renderPriority;
    description.textContent = explanations[film.renderPriority];
  }
  function apply(value) {
    film.setRenderPriority(value);
    try { localStorage.setItem(storageKey, film.renderPriority); } catch {}
    sync();
  }
  input.onchange = () => apply(input.value);
  sync();
  return () => apply('clarity');
}
