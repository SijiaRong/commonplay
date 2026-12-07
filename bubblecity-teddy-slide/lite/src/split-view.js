import * as T from 'three';

// Split screen on the original post pipeline. Every view is the same size, so
// the scene targets are sized to one cell and the graded image is drawn into
// that cell of the canvas. Each view keeps its own lens (focus and tilt-shift)
// state; the sun's shadow follows whichever view is drawing.
const LENS = ['focusDist', 'focusTarget', 'aperture', 'fgK'];

export function installSplit(film) {
  const {renderer, canvas} = film;
  let cell = {w: 1, h: 1};
  const cssCell = () => ({w: canvas.clientWidth * cell.w, h: canvas.clientHeight * cell.h});
  film.getRenderSize = function () {
    const ratio = Math.min(window.devicePixelRatio || 1, this.presentationCap) * this.resScale, c = cssCell();
    return new T.Vector2(Math.max(1, Math.floor(c.w * ratio)), Math.max(1, Math.floor(c.h * ratio)));
  };
  const resizeUpscaler = film.upscaler.resize.bind(film.upscaler);
  film.upscaler.resize = (w, h) => {
    const c = cssCell(), ratio = renderer.getPixelRatio();
    resizeUpscaler(w, h, w < Math.floor(c.w * ratio) || h < Math.floor(c.h * ratio));
  };
  const main = film.camera;

  function lensState() {
    const state = Object.fromEntries(LENS.map(k => [k, film[k]]));
    state.tilt = {...film.tilt};
    return state;
  }
  function swapLens(state) {
    for (const k of LENS) if (state[k] !== undefined) film[k] = state[k];
    Object.assign(film.tilt, state.tilt);
  }

  return {
    // cells: [{x, y, w, h}] fractions of the canvas from its top left.
    layout(size) {
      cell = size;
      film.resize();
    },
    camera(index) {
      const camera = new T.PerspectiveCamera(49, 1, main.near, main.far);
      camera.layers.enableAll();
      if (index >= 0) camera.layers.disable(index + 1);
      return camera;
    },
    // views: [{camera, rect, lens, prepare()}]; prepare places the camera and lens.
    render(dt, views, empty = []) {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      const adaptive = film.adaptive, time = film.time;
      for (const rect of empty) {
        renderer.setRenderTarget(null);
        renderer.setViewport(rect.x * W, (1 - rect.y - rect.h) * H, rect.w * W, rect.h * H);
        renderer.setScissor(rect.x * W, (1 - rect.y - rect.h) * H, rect.w * W, rect.h * H);
        renderer.setScissorTest(true);
        renderer.setClearColor(0x2b2a33, 1);
        renderer.clear(true, false, false);
        renderer.setScissorTest(false);
      }
      views.forEach((view, i) => {
        view.lens ??= lensState();
        swapLens(view.lens);
        const {camera, rect} = view;
        camera.aspect = rect.w * W / Math.max(1, rect.h * H);
        camera.updateProjectionMatrix();
        film.camera = camera;
        if (film.gtao) film.gtao.camera = camera;
        view.prepare(i === 0);
        // Full-screen passes clear the whole canvas unless scissored to the cell.
        renderer.setViewport(rect.x * W, (1 - rect.y - rect.h) * H, rect.w * W, rect.h * H);
        renderer.setScissor(rect.x * W, (1 - rect.y - rect.h) * H, rect.w * W, rect.h * H);
        renderer.setScissorTest(views.length > 1 || empty.length > 0);
        film.adaptive = i === 0 && adaptive;
        if (i) film.time = time;
        film.render(dt);
        view.lens = lensState();
      });
      renderer.setScissorTest(false);
      film.adaptive = adaptive;
      film.camera = main;
      if (film.gtao) film.gtao.camera = main;
      renderer.setViewport(0, 0, W, H);
    }
  };
}
