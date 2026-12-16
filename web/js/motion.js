// Pokret. U ovom obliku: trenutno ili CSS prelaz i requestAnimationFrame.
// Zadatak 13 dodaje GSAP bez izmjene potpisa (createMotion već prima `gsap`).

const EASE = {
  linear: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
};

export function createMotion({
  gsap = null,
  reduced = false,
  raf = (cb) => requestAnimationFrame(cb),
  cancelRaf = (id) => cancelAnimationFrame(id),
  now = () => performance.now(),
} = {}) {
  const rolls = new WeakMap(); // el → { value, anim }

  const motion = {
    gsap,
    reduced,

    // t ide od 0 do 1; uz reduced ili trajanje 0 odmah 1.
    tween(durationMs, onUpdate, { ease = "out" } = {}) {
      if (motion.reduced || !(durationMs > 0)) {
        onUpdate(1);
        return { cancel() {} };
      }
      const curve = EASE[ease] ?? EASE.out;
      const start = now();
      let id = 0;
      let live = true;
      const frame = () => {
        if (!live) return;
        const t = Math.min(1, (now() - start) / durationMs);
        onUpdate(t >= 1 ? 1 : curve(t));
        if (t < 1) id = raf(frame);
        else live = false;
      };
      id = raf(frame);
      return {
        cancel() {
          if (!live) return;
          live = false;
          cancelRaf(id);
        },
      };
    },

    // Broj se odvrti od prethodne do nove vrijednosti.
    roll(el, value, { format = String, duration = 300 } = {}) {
      const prev = rolls.get(el);
      prev?.anim?.cancel();
      const from = prev?.value;
      if (motion.reduced || typeof from !== "number" || !Number.isFinite(value) || from === value) {
        el.textContent = format(value);
        rolls.set(el, { value, anim: null });
        return;
      }
      const whole = Number.isInteger(from) && Number.isInteger(value);
      const state = { value, anim: null };
      rolls.set(el, state);
      state.anim = motion.tween(duration, (t) => {
        const x = from + (value - from) * t;
        el.textContent = format(t >= 1 ? value : whole ? Math.round(x) : x);
      });
    },

    // Ulazak bloka kad prvi put uđe u prikaz (CSS klase .reveal i .is-in).
    reveal(el, { delay = 0 } = {}) {
      if (motion.reduced || typeof IntersectionObserver === "undefined") return;
      el.classList.add("reveal");
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer.disconnect();
          el.style.transitionDelay = delay ? `${delay}ms` : "";
          el.classList.add("is-in");
        },
        { threshold: 0.08 },
      );
      observer.observe(el);
    },

    stagger(els, { each = 80 } = {}) {
      [...els].forEach((el, i) => motion.reveal(el, { delay: i * each }));
    },
  };
  return motion;
}

function browserMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return createMotion({ reduced: true });
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const m = createMotion({ gsap: window.gsap ?? null, reduced: query.matches });
  query.addEventListener?.("change", (e) => {
    m.reduced = e.matches;
  });
  return m;
}

export const motion = browserMotion();
