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

    // Broj se odvrti od prikazane do nove vrijednosti. `from` zadaje početak kad
    // element još nema broj; trajanje 0 upisuje odmah.
    roll(el, value, { format = String, duration = 300, from = null } = {}) {
      const prev = rolls.get(el);
      prev?.anim?.cancel();
      const start = prev && typeof prev.shown === "number" ? prev.shown : from;
      const state = { shown: Number.isFinite(value) ? value : null, anim: null };
      rolls.set(el, state);
      if (motion.reduced || !motion.gsap || !(duration > 0) || typeof start !== "number" || !Number.isFinite(value) || start === value) {
        el.textContent = format(value);
        return;
      }
      const whole = Number.isInteger(start) && Number.isInteger(value);
      state.shown = start;
      state.anim = motion.tween(duration, (t) => {
        const x = start + (value - start) * t;
        state.shown = t >= 1 ? value : whole ? Math.round(x) : x;
        el.textContent = format(state.shown);
      });
    },

    // Element više ne pokazuje broj (crtica, poruka): sljedeće odvrtanje kreće od `from`.
    unroll(el, text = "") {
      rolls.get(el)?.anim?.cancel();
      rolls.delete(el);
      el.textContent = text;
    },

    // cb se zove jednom, kad element prvi put uđe u prikaz.
    onEnter(el, cb, { threshold = 0.2 } = {}) {
      if (typeof IntersectionObserver === "undefined") return cb();
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer.disconnect();
          cb();
        },
        { threshold },
      );
      observer.observe(el);
      return undefined;
    },

    // Ulazak bloka kad prvi put uđe u prikaz (CSS klase .reveal i .is-in).
    reveal(el, { delay = 0, distance = 12, duration = 400 } = {}) {
      if (motion.reduced || typeof IntersectionObserver === "undefined") return;
      el.classList.add("reveal");
      if (distance !== 12) el.style.setProperty("--reveal-y", `${distance}px`);
      if (duration !== 400) el.style.setProperty("--reveal-ms", `${duration}ms`);
      motion.onEnter(
        el,
        () => {
          el.style.transitionDelay = delay ? `${delay}ms` : "";
          el.classList.add("is-in");
        },
        { threshold: 0.08 },
      );
    },

    stagger(els, { each = 80, ...rest } = {}) {
      [...els].forEach((el, i) => motion.reveal(el, { ...rest, delay: (rest.delay ?? 0) + i * each }));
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
