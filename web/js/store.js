// Zajedničko stanje stranice: gradovi koje laboratorija piše, a trka čita.

export function createStore() {
  let state = { points: [], labels: [], view: null, metric: "euclid", preset: null };
  const subscribers = new Set();
  return {
    get: () => state,
    // Spaja izmjenu u stanje i jednom obavještava svakog pretplatnika.
    set(patch) {
      state = { ...state, ...patch };
      for (const cb of [...subscribers]) {
        try {
          cb(state, patch);
        } catch (error) {
          console.error("pretplatnik na stanje je bacio grešku", error);
        }
      }
    },
    // Vraća funkciju za odjavu.
    subscribe(cb) {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
  };
}
