// Lažni DOM za testove prikaza koji prave čvorove: pamti stablo i broji
// napravljene čvorove i upise (tekst, klase, stil, atributi). Ništa ne crta.
export function createFakeDom() {
  const counts = { created: 0, writes: 0 };

  function element(tag) {
    counts.created += 1;
    const classes = new Set();
    let text = "";
    let hidden = false;
    let title = "";
    const node = {
      tagName: String(tag).toUpperCase(),
      children: [],
      parent: null,
      style: {
        values: {},
        setProperty(name, value) {
          counts.writes += 1;
          this.values[name] = value;
        },
      },
      classList: {
        add(...names) {
          for (const name of names) {
            if (!classes.has(name)) counts.writes += 1;
            classes.add(name);
          }
        },
        remove(...names) {
          for (const name of names) if (classes.delete(name)) counts.writes += 1;
        },
        toggle(name, force) {
          const on = force ?? !classes.has(name);
          if (on) node.classList.add(name);
          else node.classList.remove(name);
          return on;
        },
        contains: (name) => classes.has(name),
      },
      get className() {
        return [...classes].join(" ");
      },
      set className(value) {
        counts.writes += 1;
        classes.clear();
        for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name);
      },
      get textContent() {
        return node.children.length ? node.children.map((child) => child.textContent).join("") : text;
      },
      set textContent(value) {
        counts.writes += 1;
        node.children = [];
        text = String(value);
      },
      get hidden() {
        return hidden;
      },
      set hidden(value) {
        counts.writes += 1;
        hidden = Boolean(value);
      },
      get title() {
        return title;
      },
      set title(value) {
        counts.writes += 1;
        title = String(value);
      },
      append(...nodes) {
        for (const child of nodes) {
          child.parent = node;
          node.children.push(child);
        }
      },
      replaceChildren(...nodes) {
        node.children = [];
        text = "";
        node.append(...nodes);
      },
      // Svi potomci sa datom klasom, redom kojim stoje u stablu.
      byClass(name) {
        const out = [];
        const walk = (item) => {
          for (const child of item.children) {
            if (child.classList.contains(name)) out.push(child);
            walk(child);
          }
        };
        walk(node);
        return out;
      },
      byTag(name) {
        const out = [];
        const walk = (item) => {
          for (const child of item.children) {
            if (child.tagName === name.toUpperCase()) out.push(child);
            walk(child);
          }
        };
        walk(node);
        return out;
      },
    };
    return node;
  }

  return { counts, document: { createElement: element }, element };
}
