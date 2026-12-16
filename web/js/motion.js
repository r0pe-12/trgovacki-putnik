// Pokret. Sve animacije stranice idu kroz ovaj objekat, a on kroz GSAP (window.gsap).
// Bez GSAP-a i uz prefers-reduced-motion sve je trenutno; koraci algoritama ne idu ovuda.

// Naša imena krivih → GSAP.
const EASE = { linear: "none", out: "power3.out", inOut: "power3.inOut" };

export function createMotion({ gsap = null, reduced = false } = {}) {
  const rolls = new WeakMap(); // el → { value, anim }

  const motion = {
    gsap,
    reduced,

    // t ide od 0 do 1; uz reduced, bez GSAP-a ili uz trajanje 0 odmah 1.
    // onDone se zove jednom, na kraju (ne poslije cancel).
    tween(durationMs, onUpdate, { ease = "out", delay = 0, onDone = null } = {}) {
      if (motion.reduced || !motion.gsap || !(durationMs > 0)) {
        onUpdate(1);
        onDone?.();
        return { cancel() {} };
      }
      let live = true;
      const target = { t: 0 };
      const anim = motion.gsap.to(target, {
        t: 1,
        duration: durationMs / 1000,
        delay: delay / 1000,
        ease: EASE[ease] ?? EASE.out,
        onUpdate() {
          if (live) onUpdate(Math.min(1, target.t));
        },
        onComplete() {
          if (!live) return;
          live = false;
          onDone?.();
        },
      });
      return {
        cancel() {
          if (!live) return;
          live = false;
          anim.kill();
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
