// Is the server reachable? A small state machine, no DOM and no browser globals, so it can be tested with fake timers.
//
// States: 'online' (nothing to show), 'offline' (stays until the server answers again), and 'reconnected'
// (shown briefly after an offline spell, then back to 'online'). The input is what real requests report,
// because the browser's own online flag can say "online" with no internet behind it.
export const CONNECTION = Object.freeze({ ONLINE: 'online', OFFLINE: 'offline', RECONNECTED: 'reconnected' });

export function createConnectivity({
  reconnectedMs = 2500,
  onChange = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let state = CONNECTION.ONLINE;
  let timer = null;

  const set = next => {
    if (next === state) return;
    state = next;
    onChange(state);
  };
  const stopTimer = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  // ok = true when any answer came back from the server (even an error status), false when the network failed.
  function report(ok) {
    if (!ok) {
      stopTimer();
      set(CONNECTION.OFFLINE);
    } else if (state === CONNECTION.OFFLINE) {
      set(CONNECTION.RECONNECTED);
      timer = setTimer(() => {
        timer = null;
        set(CONNECTION.ONLINE);
      }, reconnectedMs);
    }
  }

  return {
    report,
    state: () => state,
    isOffline: () => state === CONNECTION.OFFLINE,
    stop: stopTimer,
  };
}
