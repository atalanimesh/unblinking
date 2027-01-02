const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const PER_PAGE = 12;
const setUrl = (p) => { try { history.replaceState(null, "", p.toString() ? "?" + p : location.pathname); } catch {} };

/* Menu: the browser's own dialog handles focus and Escape */
const dlg = $("#menu"), open = $(".menu");
if (dlg?.showModal) {
  open.setAttribute("role", "button");
  open.addEventListener("click", (e) => { e.preventDefault(); dlg.showModal(); });
  open.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); dlg.showModal(); } });
  $(".close", dlg).addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
}

/* Page numbers shared by lists and search */
function pager(nav, pages, now, go) {
  nav.hidden = pages < 2; nav.replaceChildren();
  for (let n = 1; n <= pages; n++) {
    const a = document.createElement("a"), p = new URLSearchParams(location.search);
    n > 1 ? p.set("page", n) : p.delete("page");
    a.href = "?" + p; a.textContent = n; a.setAttribute("aria-label", "Page " + n);
    if (n === now) a.setAttribute("aria-current", "page");
    a.addEventListener("click", (e) => { e.preventDefault(); go(n); });
    nav.append(a);
  }
}

/* Lists: filter and page through what is already on the page */
const list = $("[data-list]");
if (list) {
  const form = $(".filters"), items = $$("[data-item]", list), count = $(".count"), none = $(".none"), nav = $(".pages");
  const q = new URLSearchParams(location.search), fields = $$("select", form);
  let page = Math.max(1, +q.get("page") || 1);
  fields.forEach((f) => { if ([...f.options].some((o) => o.value === q.get(f.name))) f.value = q.get(f.name); });
  form.hidden = !fields.length;
  const show = (focus) => {
    const hit = items.filter((i) => fields.every((f) => !f.value || (i.dataset[f.name] || "").split("|").includes(f.value)));
    const pages = Math.ceil(hit.length / PER_PAGE); page = Math.min(page, pages || 1);
    items.forEach((i) => (i.hidden = true));
    hit.slice((page - 1) * PER_PAGE, page * PER_PAGE).forEach((i) => (i.hidden = false));
    const on = fields.some((f) => f.value), p = new URLSearchParams();
    fields.forEach((f) => f.value && p.set(f.name, f.value)); if (page > 1) p.set("page", page);
    setUrl(p); $("[type=reset]", form).hidden = !on; none.hidden = hit.length > 0;
    count.textContent = `${hit.length} ${hit.length === 1 ? "entry" : "entries"}${pages > 1 ? `, page ${page} of ${pages}` : ""}`;
    pager(nav, pages, page, (n) => { page = n; show(true); });
    if (focus) { $("#main").focus({ preventScroll: true }); scrollTo(0, 0); }
  };
  form.addEventListener("change", () => { page = 1; show(); });
  const clear = () => { fields.forEach((f) => (f.value = "")); page = 1; show(); fields[0]?.focus(); };
  form.addEventListener("reset", (e) => { e.preventDefault(); clear(); });
  $("[data-clear]").addEventListener("click", clear);
  show();
}

/* Search, entirely in the browser */
const out = $("#results");
if (out) {
  const box = $("#q"), kind = $("#type"), count = $(".count"), nav = $(".pages"), q0 = new URLSearchParams(location.search);
  const norm = (s) => s.normalize("NFC").toLowerCase().replace(/[\u064B-\u065F\u0670]/g, "").replace(/[’‘]/g, "'");
  let index, page = Math.max(1, +q0.get("page") || 1);
  const marked = (el, text, words) => {
    const re = new RegExp("(" + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
    text.split(re).forEach((t, i) => { if (!t) return; if (i % 2) { const m = document.createElement("mark"); m.textContent = t; el.append(m); } else el.append(t); });
  };
  const run = async () => {
    const q = box.value.trim(), words = norm(q).split(/\s+/).filter(Boolean);
    out.replaceChildren(); nav.hidden = true;
    const p = new URLSearchParams(); if (q) p.set("q", q); if (kind.value) p.set("type", kind.value); if (page > 1) p.set("page", page); setUrl(p);
    if (!words.length) { count.textContent = ""; return; }
    try { index ||= await (await fetch(out.dataset.index)).json(); } catch { count.textContent = "Search could not load. Check your connection and try again."; return; }
    const hits = index.filter((e) => !kind.value || e.type === kind.value).map((e) => {
      const t = norm(e.title), all = norm([e.title, e.meta, e.text, e.type].join(" "));
      return words.every((w) => all.includes(w)) ? { e, s: words.filter((w) => t.includes(w)).length } : null;
    }).filter(Boolean).sort((a, b) => b.s - a.s);
    count.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? "result" : "results"} for “${q}”` : `Nothing found for “${q}”. Try fewer or different words.`;
    for (const { e } of hits.slice((page - 1) * PER_PAGE, page * PER_PAGE)) {
      const row = document.createElement("article"), h = document.createElement("h2"), a = document.createElement("a"), x = document.createElement("p"), m = document.createElement("p");
      const at = Math.max(0, norm(e.text).indexOf(words[0]) - 60), from = at ? e.text.indexOf(" ", at) + 1 : 0;
      row.className = "row"; a.href = e.url; marked(a, e.title, words); h.append(a);
      marked(x, (from ? "…" : "") + e.text.slice(from, from + 180), words); m.className = "meta"; m.textContent = e.type;
      for (const el of [a, x]) { el.lang = e.lang; el.dir = e.lang === "ur" ? "rtl" : "ltr"; }
      row.append(h, x, m); out.append(row);
    }
    pager(nav, Math.ceil(hits.length / PER_PAGE), page, (n) => { page = n; run(); scrollTo(0, 0); });
  };
  box.value = q0.get("q") || ""; kind.value = q0.get("type") || ""; if (kind.selectedIndex < 0) kind.value = "";
  kind.addEventListener("change", () => { page = 1; run(); });
  box.form.addEventListener("submit", (e) => { e.preventDefault(); page = 1; run(); });
  run();
}

/* Copy link and share */
const share = $(".share");
if (share) {
  share.hidden = false;
  const say = (t) => ($("[role=status]", share).textContent = t), url = $("link[rel=canonical]")?.href || location.href;
  $("[data-copy]").addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); say("Link copied"); } catch { say("Copy the address from your browser’s address bar"); } });
  const s = $("[data-share]"); if (navigator.share) { s.hidden = false; s.addEventListener("click", () => navigator.share({ title: document.title, url }).catch(() => {})); }
}

/* One recording at a time; YouTube loads only when asked */
document.addEventListener("play", (e) => $$("audio,video").forEach((a) => a !== e.target && a.pause()), true);
$$("audio,video").forEach((a) => a.addEventListener("error", () => {
  const p = document.createElement("p"); p.setAttribute("role", "alert"); p.textContent = "This recording could not be loaded. Please try again later."; a.after(p);
}));
$$(".embed").forEach((b) => $("button", b).addEventListener("click", () => {
  $$("audio,video").forEach((a) => a.pause());
  const f = document.createElement("iframe"); f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.youtube}?autoplay=1`;
  f.title = b.dataset.title; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true; $("button", b).replaceWith(f); f.focus();
}));
