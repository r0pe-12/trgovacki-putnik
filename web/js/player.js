// Plejer: odmjerava kojim ritmom koraci algoritma stižu do crtanja.
// Nema svoj tajmer; sekcija zove tick(dt) iz svoje requestAnimationFrame petlje,
// pa se modul testira bez browsera.

export const STEP_MS = 600; // razmak između ključnih koraka pri brzini 1×
export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 64, 256, 1024];
export const INSTANT_ABOVE = 8; // iznad ove brzine prelazi se ne crtaju, samo stanje
export const MAX_DT_MS = 100; // duži razmak između sličica (tab u pozadini) se skraćuje

const BATCH_STEPS = 500;
const MAX_STEPS_PER_TICK = 5000;
const EPSILON = 1e-9; // šest sličica po 100 ms mora dati tačno jedan korak

export function createPlayer({
  run,
  onSteps,
  onState,
  onError,
  weight = () => 1,
  readAhead = 1500,
}) {
  let state = "paused";
  let speed = 1;
  let index = 0;
  let budget = 0;
  let buffer = [];
  let head = 0; // prvi neisporučeni korak u baferu
  let fetching = false;
  let ended = false; // stigao je posljednji paket
  let destroyed = false;
  let stepPending = false; // stepOnce() pozvan dok je bafer bio prazan

  const buffered = () => buffer.length - head;

  function setState(next) {
    if (state === next) return;
    state = next;
    onState?.(state);
  }

  function fetchMore() {
    if (fetching || ended || destroyed || state === "error") return;
    if (buffered() >= readAhead / 2) return;
    fetching = true;
    run.next(BATCH_STEPS).then(
      (batch) => {
        if (destroyed) return; // paket otkazanog prikaza
        fetching = false;
        if (head > 0) {
          buffer = buffer.slice(head);
          head = 0;
        }
        buffer.push(...batch.steps);
        ended = batch.done;
        if (stepPending) {
          stepPending = false;
          deliver(1);
        } else if (state === "waiting") {
          setState(buffered() > 0 || !ended ? "playing" : "done");
        }
        fetchMore();
      },
      (error) => {
        if (destroyed) return;
        fetching = false;
        setState("error");
        onError?.(error);
      },
    );
  }

  // Isporučuje najviše `limit` koraka koje budžet pokriva (bez budžeta ako je limit 1 iz stepOnce).
  function deliver(limit, useBudget = false) {
    const start = head;
    while (head < buffer.length && head - start < limit) {
      if (useBudget) {
        const cost = weight(buffer[head]);
        if (budget + EPSILON < cost) break;
        budget = Math.max(0, budget - cost);
      }
      head += 1;
    }
    const count = head - start;
    if (count > 0) {
      index += count;
      const steps = buffer.slice(start, head);
      if (ended && buffered() === 0) setState("done");
      onSteps?.(steps, { index, instant: speed > INSTANT_ABOVE });
    }
    fetchMore();
    return count;
  }

  fetchMore();

  return {
    get state() {
      return state;
    },
    get index() {
      return index;
    },
    get speed() {
      return speed;
    },
    play() {
      if (destroyed || state === "done" || state === "error") return;
      stepPending = false;
      setState(buffered() > 0 ? "playing" : "waiting");
      fetchMore();
    },
    pause() {
      if (destroyed) return;
      if (state === "playing" || state === "waiting") setState("paused");
    },
    stepOnce() {
      if (destroyed || state === "done" || state === "error") return;
      setState("paused");
      if (buffered() > 0) deliver(1);
      else {
        stepPending = true;
        fetchMore();
      }
    },
    setSpeed(value) {
      if (Number.isFinite(value) && value > 0) speed = value;
    },
    tick(dtMs) {
      if (destroyed) return;
      if (state === "waiting" && buffered() > 0) setState("playing");
      if (state !== "playing") return;
      const dt = Math.min(Math.max(dtMs, 0), MAX_DT_MS);
      budget += (dt * speed) / STEP_MS;
      const count = deliver(MAX_STEPS_PER_TICK, true);
      if (destroyed || state !== "playing") return;
      if (buffered() === 0) {
        // Čekanje na paket ne smije da gomila budžet.
        budget = 0;
        setState("waiting");
      } else if (count === MAX_STEPS_PER_TICK) {
        budget = 0;
      }
    },
    destroy() {
      destroyed = true;
      buffer = [];
      head = 0;
    },
  };
}
