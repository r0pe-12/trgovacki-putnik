import assert from "node:assert/strict";
import { test } from "node:test";

// Platno čita boje preko getComputedStyle; ovdje je boja ime promjenljive.
globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => `<${name}>` });
globalThis.window = { devicePixelRatio: 1 };

const { createStage } = await import("../js/render/stage.js");

// Lažni kontekst: pamti prozirnost i boju u trenutku svakog poteza.
function fakeCanvas() {
  const strokes = [];
  const g = new Proxy(
    { globalAlpha: 1, strokeStyle: "", lineWidth: 0 },
    {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "stroke") return () => strokes.push({ alpha: target.globalAlpha, color: target.strokeStyle, width: target.lineWidth });
        return () => {};
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    },
  );
  const canvas = { width: 0, height: 0, getContext: () => g, getBoundingClientRect: () => ({ width: 400, height: 300 }) };
  return { canvas, g, strokes };
}

function ready() {
  const fake = fakeCanvas();
  const stage = createStage(fake.canvas);
  stage.group = "local";
  stage.setPoints([[0, 0], [1, 0], [1, 1]], ["0", "1", "2"]);
  stage.resize();
  stage.clear();
  return { stage, ...fake };
}

test("with_alpha_applies_and_restores_opacity", () => {
  const { stage, g, strokes } = ready();
  stage.withAlpha(0.4, () => stage.route([0, 1, 2], "route"));
  stage.route([0, 1, 2], "route");
  assert.deepEqual(strokes.map((s) => s.alpha), [0.4, 1]);
  assert.equal(g.globalAlpha, 1);
});

test("with_alpha_clamps_and_skips_invisible_drawing", () => {
  const { stage, g, strokes } = ready();
  let called = 0;
  stage.withAlpha(0, () => called++);
  stage.withAlpha(-1, () => called++);
  assert.equal(called, 0);
  stage.withAlpha(7, () => stage.route([0, 1, 2], "route"));
  stage.withAlpha(Number.NaN, () => stage.route([0, 1, 2], "route"));
  assert.deepEqual(strokes.map((s) => s.alpha), [1, 1]);
  assert.equal(g.globalAlpha, 1);
});

test("with_alpha_restores_opacity_when_drawing_throws", () => {
  const { stage, g } = ready();
  assert.throws(() => stage.withAlpha(0.5, () => {
    throw new Error("x");
  }));
  assert.equal(g.globalAlpha, 1);
});

test("group_option_overrides_accent_for_one_line_only", () => {
  const { stage, strokes } = ready();
  stage.polyline([[0, 0], [1, 0], [1, 1]], "route-final", { closed: true, group: "exact" });
  stage.polyline([[0, 0], [1, 0], [1, 1]], "route-final", { closed: true });
  stage.route([0, 1, 2], "route", { group: "exact" });
  assert.deepEqual(strokes.map((s) => s.color), ["<--g-exact>", "<--g-local>", "<--text-2>"]);
});

test("final_grow_thickens_only_the_final_route", () => {
  const { stage, strokes } = ready();
  assert.equal(stage.finalGrow, 1);
  for (const grow of [0, 0.5, 1, 7, Number.NaN]) {
    stage.finalGrow = grow;
    stage.route([0, 1, 2], "route-final");
  }
  stage.finalGrow = 0;
  stage.route([0, 1, 2], "route");
  stage.route([0, 1, 2], "accent-thick");
  // Od debljine obične rute (1,5) do završne (2,5); ostali stilovi se ne mijenjaju.
  assert.deepEqual(strokes.map((s) => s.width), [1.5, 2, 2.5, 2.5, 2.5, 1.5, 4]);
});
