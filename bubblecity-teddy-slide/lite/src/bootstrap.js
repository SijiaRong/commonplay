(() => {
  // This file must run before any engine or model code, including parse errors.
  const panel = document.querySelector('#game-loading');
  const message = panel.querySelector('p');
  let detail = document.querySelector('#loading-detail');
  // Older cached markup has no status line. It must still accept this loader.
  if (!detail) {
    detail = document.createElement('small'); detail.id = 'loading-detail';
    message.insertAdjacentElement('afterend', detail);
  }
  const bar = document.querySelector('#loading-progress');
  const output = document.querySelector('#loading-percent');
  const retry = panel.querySelector('[data-reload]');
  const weights = {engine: 15, assets: 35, character: 15, background: 8, materials: 10, runway: 7, course: 5, frame: 5};
  const parts = Object.fromEntries(Object.keys(weights).map(k => [k, 0]));
  let resolveReady, last = 0, failed = false;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const loading = window.gameLoading = {
    ready, done: false,
    set(part, value) {
      if (failed || loading.done || !(part in parts) || !Number.isFinite(value)) return;
      parts[part] = Math.max(parts[part], Math.max(0, Math.min(1, value)));
      last = Math.max(last, Math.min(99, Math.floor(Object.keys(weights).reduce((sum,k) => sum + weights[k] * parts[k], 0))));
      bar.value = last; output.value = last + '%';
    },
    finish() {
      if (failed) return;
      loading.done = true; bar.value = 100; output.value = '100%';
      clearTimeout(slow); resolveReady();
    }
  };
  retry.onclick = () => location.reload();
  function fail(error) {
    if (failed || loading.done) return;
    failed = true; clearTimeout(slow);
    message.textContent = '游戏未能启动，请重新加载。';
    const reason = String(error?.message || error || '资源加载失败').slice(0, 180);
    detail.textContent = /WebGL|GPU|context/i.test(reason) ? '当前浏览器未能创建 3D 画面，请在 Safari 或 Chrome 中重试。' : reason;
    retry.hidden = false;
  }
  window.addEventListener('error', event => {
    if (event.error || event.message) fail(event.error || event.message);
  });
  window.addEventListener('unhandledrejection', event => fail(event.reason));
  const slow = setTimeout(() => {
    if (!loading.done && !failed) {
      detail.textContent = '加载还在继续，首次打开或网络较慢时可能需要更久。可以继续等待，也可以重试。';
      retry.hidden = false;
    }
  }, 20000);

  // Compile to ES2020 and supply the few newer built-ins used by Three.js.
  function at(index) {
    const length = this.length >>> 0;
    let i = Math.trunc(Number(index)) || 0;
    if (i < 0) i += length;
    return i < 0 || i >= length ? undefined : this[i];
  }
  for (const proto of [Array.prototype, String.prototype, Object.getPrototypeOf(Uint8Array.prototype)]) {
    if (!proto.at) Object.defineProperty(proto, 'at', {value: at, writable: true, configurable: true});
  }
  if (!Object.hasOwn) Object.defineProperty(Object, 'hasOwn', {value: (object, key) => Object.prototype.hasOwnProperty.call(object, key), writable: true, configurable: true});
  if (!window.queueMicrotask) window.queueMicrotask = job => Promise.resolve().then(job);

  function script(file, label) {
    return new Promise((resolve, reject) => {
      const node = document.createElement('script');
      node.src = file;
      node.onload = resolve;
      node.onerror = () => reject(Error(label + '下载失败，请检查网络后重新加载。'));
      document.head.append(node);
    });
  }
  async function start() {
    message.textContent = '正在载入游戏程序和资源…';
    detail.textContent = '下载完成后会自动进入游戏。';
    loading.set('engine', .1);
    const data = __LITE_DATA_FILES__;
    const total = data.reduce((n, file) => n + file.bytes, 0);
    let complete = 0;
    await Promise.all([
      script(__LITE_APP_URL__, '游戏程序').then(() => {
        if (typeof window.bubbleportStart !== 'function') throw Error('浏览器未能运行游戏程序，请使用较新版本的 Safari 或 Chrome。');
        loading.set('engine', 1);
      }),
      ...data.map(file => script(file.url, file.label).then(() => {
        complete += file.bytes; loading.set('assets', complete / total);
      }))
    ]);
    if (failed) return;
    message.textContent = '正在准备 3D 画面…';
    detail.textContent = '正在处理角色、材质和赛道。';
    await window.bubbleportStart();
  }
  start().catch(fail);
})();
