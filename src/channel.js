// Live link between the game window and the crowd screen on the second monitor.
// BroadcastChannel works between windows of the same browser with no network at
// all; the localStorage "storage" event is the fallback for older browsers.

export function createChannel(name = 'updraft') {
  const handlers = new Set();
  const key = `${name}.message`;
  let bc = null;

  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel(name);
    bc.onmessage = (e) => handlers.forEach((h) => h(e.data));
  } else if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== key || !e.newValue) return;
      try {
        const { msg } = JSON.parse(e.newValue);
        handlers.forEach((h) => h(msg));
      } catch {
        /* ignore malformed messages */
      }
    });
  }

  return {
    post(msg) {
      if (bc) {
        bc.postMessage(msg);
        return;
      }
      try {
        localStorage.setItem(key, JSON.stringify({ t: Date.now(), msg }));
      } catch {
        /* nothing else to try */
      }
    },
    on(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}
