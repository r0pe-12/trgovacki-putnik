// Lažno platno za testove modula za crtanje: prihvata svaku metodu iz ugovora H
// i bilježi pozive. Ništa ne crta.
export function createFakeStage({ compact = false, width = 848, height = 540 } = {}) {
  const calls = [];
  const fixed = {
    compact,
    width,
    height,
    group: "local",
    calls,
    toScreen: (x, y) => [Number(x) * 100, Number(y) * 100],
    toWorld: (px, py) => [Number(px) / 100, Number(py) / 100],
    hitCity: () => -1,
  };
  return new Proxy(fixed, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => {
        calls.push([key, ...args]);
      };
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
}
