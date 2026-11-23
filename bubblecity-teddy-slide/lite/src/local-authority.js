import {createAuthority} from '../../dist/solo/authority.js';

// Same 60 Hz simulation and messages as the deployed game, on this page only.
export function openAuthority() {
  let closed = false;
  const port = {
    onmessage: null,
    onerror: null,
    postMessage(message) {
      if (closed) return;
      queueMicrotask(() => {
        if (closed) return;
        try { simulation.receive(message); }
        catch (error) { port.onerror?.({error}); }
      });
    },
    terminate() { closed = true; simulation.close(); }
  };
  const simulation = createAuthority(data => {
    if (!closed) port.onmessage?.({data});
  });
  return port;
}
