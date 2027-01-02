import fs from "node:fs";
import path from "node:path";
import { eleventyImageTransformPlugin } from "@11ty/eleventy-img";

const TYPES = ["perspectives", "words", "sound", "books", "series"];
const redirects = JSON.parse(fs.readFileSync("data/redirects.json", "utf8"));
const LANG = { en: "English", hi: "Hindi", ur: "Urdu", sa: "Sanskrit" };
const PREVIEW = process.env.PREVIEW === "1"; // private preview: adds /samples

const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || "").slice(0, 10));
const typeOf = (p) => TYPES.find((t) => p.replace(/^\.\//, "").match(new RegExp(`^(content|samples)/${t}/`)));
const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const plain = (s) => String(s || "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();
const firstSentence = (s) => (plain(s).match(/^.*?[.!?](?=\s|$)/) || [plain(s)])[0];

const NEWTAB = fs.readFileSync("includes/newtab.njk", "utf8").trim();

/* Public only when marked published and its date (India time) has arrived. */
function isLive(data) {
  if (data.status !== "published") return false;
  if (data.publishAt) {
    const t = String(data.publishAt instanceof Date ? data.publishAt.toISOString().slice(0, 16) : data.publishAt);
    return Date.now() >= Date.parse(`${t.slice(0, 16).replace(" ", "T")}:00+05:30`);
  }
  return !data.date || iso(data.date) <= todayIST();
}

/* Stops the build, so the live site stays as it was, when an entry is wrong.
   Drafts and archived entries may be incomplete; published ones may not. */
function check(data, file, type) {
  const bad = (m) => { throw new Error(`${file}: ${m}`); };
  const url = (u, what) => { if (u && !/^(https:\/\/|\/assets\/)/.test(u)) bad(`${what} must start with https:// or /assets/`); };
  const need = (k, why = "is missing") => { if (data[k] === undefined || data[k] === null || data[k] === "") bad(`${k} ${why}`); };
  const oneOf = (k, list) => { if (data[k] && !list.includes(data[k])) bad(`${k} must be one of: ${list.join(", ")}`); };
  if (!["draft", "published", "archived"].includes(data.status)) bad("status must be draft, published or archived");
  if (!/^[a-z0-9-]+$/.test(data.page.fileSlug)) bad("the file name may use only small English letters, numbers and hyphens");
  if (type === "books" && ["series", "standalone"].includes(data.page.fileSlug)) bad("this file name is reserved");
  if (data.status !== "published") return;

  if (!["books", "series"].includes(type)) need("date");
  if (type === "perspectives") {
    need("title"); need("category");
    oneOf("format", ["Essay", "Reflection"]);
    if (data.origin !== "Original Unblinking") bad('origin must be "Original Unblinking" before this can be published. Work from On Systems stays there');
  }
  if (type === "words") {
    need("language"); need("genre");
    oneOf("language", ["en", "hi", "ur"]);
    oneOf("genre", ["Ghazal", "Poetry", "Satire", "Creative Prose"]);
    if (!data.title && !data.verse) bad("give it a title, or put the text in the poem field so its first line can be used");
  }
  if (type === "sound") {
    need("title"); need("artist"); need("kind");
    oneOf("kind", ["Original Composition", "Mohan Veena Performance", "Recording", "Musical Exploration"]);
    if (!data.audio && !data.video && !data.youtube && !(data.links || []).length) bad("add an audio or video recording");
    if (data.rightsConfirmed !== true) bad("confirm that you hold the rights before publishing");
  }
  if (type === "books") { need("title"); need("availability"); oneOf("availability", ["Published", "Announced", "Forthcoming"]); }
  if (type === "series") { need("title"); need("excerpt"); }
  for (const [img, alt] of [["image", "imageAlt"], ["cover", "coverAlt"], ["artwork", "artworkAlt"], ["art", "artAlt"]]) {
    if (!data[img]) continue;
    need(alt, "is missing: describe the picture in a few words");
    if (!fs.existsSync("." + data[img])) bad(`${img} file not found: ${data[img]}`);
  }
  for (const e of data.editions || []) { if (!e.retailer || !e.url) bad("each edition needs a retailer and a url"); url(e.url, "edition url"); }
  for (const l of data.links || []) { if (!l.label || !l.url) bad("each link needs a label and a url"); url(l.url, "link url"); }
  for (const [k, kinds] of [["audio", /\.(mp3|m4a|wav|ogg)$/i], ["video", /\.(mp4|webm)$/i]]) {
    const f = data[k];
    if (!f) continue;
    url(f, k);
    if (!kinds.test(f)) bad(`${k} must be ${k === "audio" ? "an mp3, m4a, wav or ogg" : "an mp4 or webm"} file`);
    if (f.startsWith("/assets/")) {
      if (!fs.existsSync("." + f) && !data.sample) bad(`${k} file not found: ${f}`);
      else if (fs.existsSync("." + f) && fs.statSync("." + f).size > 25 * 1024 * 1024) bad(`${k} file is larger than 25 MB, which the host does not accept. Make it smaller first`);
    }
  }
  if (data.youtube && !/^[\w-]{11}$/.test(data.youtube)) bad("youtube must be the 11-character video id only");
}

/* Books and series must agree with each other */
function checkSeries(books, series) {
  const seen = new Map();
  for (const b of books) {
    if (!b.data.series) continue;
    const s = series.find((x) => x.fileSlug === b.data.series);
    if (!s) throw new Error(`${b.inputPath}: series "${b.data.series}" does not exist or is not published. Publish the series, or clear the field to make this a standalone book`);
    const n = b.data.seriesOrder;
    if (!Number.isInteger(n) || n < 1) throw new Error(`${b.inputPath}: seriesOrder must be 1 or more`);
    const key = `${b.data.series} ${n}`;
    if (seen.has(key)) throw new Error(`${b.inputPath}: position ${n} in this series is already used by ${seen.get(key)}`);
    seen.set(key, b.inputPath);
  }
  for (const s of series) if (!books.some((b) => b.data.series === s.fileSlug) && !s.data.allowEmpty) throw new Error(`${s.inputPath}: this series has no public books yet. Keep it as a draft`);
}

/* Old addresses: no duplicates, loops or chains, and only to this site or On Systems */
function checkRedirects() {
  const from = new Set();
  for (const r of redirects) {
    const bad = (m) => { throw new Error(`data/redirects.json, ${r.from}: ${m}`); };
    if (!/^\/[\w\-/.]+$/.test(r.from)) bad("the old address must start with / and use plain characters");
    if (from.has(r.from)) bad("listed twice"); from.add(r.from);
    if (!/^(\/[\w\-/.]*|https:\/\/onsystems\.in\/.+)$/.test(r.to)) bad("the new address must be on this site, or an exact page on onsystems.in");
  }
  for (const r of redirects) if (from.has(r.to)) throw new Error(`data/redirects.json, ${r.from}: points to another old address`);
}

export default function (cfg) {
  // the first version of the site left .html files at the top level; never build those
  for (const f of ["./*.html", "README.md", "HOW-TO-PUBLISH.md", "docs", "node_modules"]) cfg.ignores.add(f);
  cfg.addPassthroughCopy("assets");
  cfg.addPassthroughCopy("CNAME");
  cfg.addPassthroughCopy({ "assets/favicon.svg": "favicon.svg" });
  if (PREVIEW) cfg.addPassthroughCopy({ "samples/sample-drone.mp3": "assets/audio/sample-drone.mp3", "samples/sample-video.mp4": "assets/video/sample-video.mp4" });
  else cfg.ignores.add("samples/**"); // never part of the real site
  cfg.on("eleventy.before", checkRedirects);
  cfg.amendLibrary("md", (md) => {
    md.set({ html: false, typographer: false });
    // On Systems opens in a new tab, and says so
    const open = (t, i, o, e, self) => self.renderToken(t, i, o);
    let leaving = false;
    md.renderer.rules.link_open = (t, i, o, e, self) => {
      leaving = /^https:\/\/onsystems\.in/.test(t[i].attrGet("href"));
      if (leaving) { t[i].attrSet("target", "_blank"); t[i].attrSet("rel", "noopener"); }
      return open(t, i, o, e, self);
    };
    md.renderer.rules.link_close = () => (leaving ? NEWTAB : "") + "</a>";
  });
  cfg.addGlobalData("preview", PREVIEW);
  cfg.addGlobalData("year", () => new Date().getFullYear());

  cfg.addPreprocessor("publishing", "md", (data) => {
    const type = typeOf(data.page.inputPath);
    if (!type) return;
    check(data, data.page.inputPath, type);
    if (!isLive(data)) return false;
  });

  cfg.addPlugin(eleventyImageTransformPlugin, {
    formats: ["webp", "jpeg"],
    widths: [320, 660],
    urlPath: "/img/",
    htmlOptions: { imgAttributes: { loading: "lazy", decoding: "async", sizes: "(max-width: 767px) 60vw, 330px" } },
  });

  const newest = (a, b) => b.date - a.date || a.url.localeCompare(b.url);
  for (const t of TYPES) {
    cfg.addCollection(t, (api) => {
      const items = api.getAll().filter((i) => typeOf(i.inputPath) === t);
      if (t === "series") return items.sort((a, b) => (a.data.order || 99) - (b.data.order || 99));
      if (t === "books") {
        checkSeries(items, api.getAll().filter((i) => typeOf(i.inputPath) === "series"));
        return items.sort((a, b) => (a.data.seriesOrder || 99) - (b.data.seriesOrder || 99) || a.data.title.localeCompare(b.data.title));
      }
      return items.sort((a, b) => Number(b.data.pinned || 0) - Number(a.data.pinned || 0) || newest(a, b));
    });
  }

  cfg.addFilter("iso", iso);
  cfg.addFilter("day", (d) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d)));
  cfg.addFilter("langName", (c) => LANG[c] || c);
  cfg.addFilter("dir", (c) => (c === "ur" ? "rtl" : "ltr"));
  cfg.addFilter("stanzas", (v) => String(v || "").replace(/\s+$/, "").split(/\n\s*\n/).map((s) => s.split("\n")));
  cfg.addFilter("slugs", (items, slugs) => (slugs || []).map((s) => items.find((i) => i.fileSlug === s)).filter(Boolean));
  cfg.addFilter("without", (items, list) => items.filter((i) => !list.includes(i)));
  cfg.addFilter("values", (items, key) => [...new Set(items.flatMap((i) => i.data[key] || []))].sort());
  cfg.addFilter("minutes", (s) => { const n = plain(s).split(" ").length; return n < 250 ? 0 : Math.round(n / 220); });
  cfg.addFilter("duration", (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  cfg.addFilter("json", (v) => JSON.stringify(v).replace(/</g, "\\u003c"));
  cfg.addFilter("abs", (u) => new URL(u, "https://unblinking.in").href);
  const name = (d, raw) => d.title || (d.verse ? d.verse.trim().split("\n")[0].trim() : firstSentence(raw));
  cfg.addFilter("heading", (i) => name(i.data, i.rawInput));
  cfg.addFilter("firstLine", (v) => String(v || "").trim().split("\n")[0].trim());
  cfg.addFilter("inSeries", (books, slug) => books.filter((b) => b.data.series === slug));
  cfg.addFilter("beside", (books, url, step) => books[books.findIndex((b) => b.url === url) + step]);
  cfg.addFilter("standalone", (books) => books.filter((b) => !b.data.series));
  cfg.addFilter("bySlug", (items, slug) => items.find((i) => i.fileSlug === slug));
  cfg.addFilter("teaser", (i, n = 190) => {
    if (i.data.excerpt) return i.data.excerpt;
    let t = plain(i.rawInput);
    if (!i.data.title) t = t.slice(firstSentence(t).length).trim();
    return t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)) + "…";
  });
  cfg.addFilter("firstLines", (v, n = 2) => String(v || "").split(/\n\s*\n/)[0].split("\n").slice(0, n));
  // the ones you picked, or else the newest that share a value
  cfg.addFilter("related", (items, page, picked, key, value) => {
    const chosen = (picked || []).map((s) => items.find((i) => i.fileSlug === s)).filter(Boolean);
    return (chosen.length ? chosen : items.filter((i) => value && i.data[key] === value)).filter((i) => i.url !== page.url).slice(0, 3);
  });
  const LABEL = { perspectives: "Perspectives", words: "Words", sound: "Sound", books: "Books", series: "Book series" };
  cfg.addFilter("searchIndex", (c) => TYPES.flatMap((t) => c[t].map((i) => ({
    type: LABEL[t], url: i.url, title: name(i.data, i.rawInput), lang: i.data.language || "en",
    meta: [i.data.subtitle, t === "books" && c.series.find((s) => s.fileSlug === i.data.series)?.data.title, i.data.format, i.data.genre, i.data.kind, i.data.artist, i.data.instrument, LANG[i.data.language], i.data.category, ...(i.data.topics || [])].filter(Boolean).join(" "),
    text: plain([i.data.verse, i.data.excerpt, i.rawInput].filter(Boolean).join(" ")),
  }))));

  return {
    dir: { input: ".", includes: "includes", layouts: "includes/layouts", data: "data", output: "_site" },
    markdownTemplateEngine: false, htmlTemplateEngine: "njk",
  };
}
