import fs from "node:fs";
import path from "node:path";
import { eleventyImageTransformPlugin } from "@11ty/eleventy-img";

const TYPES = ["perspectives", "words", "sound", "books"];
const LANG = { en: "English", hi: "Hindi", ur: "Urdu", sa: "Sanskrit" };
const PREVIEW = process.env.PREVIEW === "1"; // private preview: adds /samples

const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || "").slice(0, 10));
const typeOf = (p) => TYPES.find((t) => p.replace(/^\.\//, "").match(new RegExp(`^(content|samples)/${t}/`)));
const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const plain = (s) => String(s || "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();
const firstSentence = (s) => (plain(s).match(/^.*?[.!?](?=\s|$)/) || [plain(s)])[0];

/* Public only when marked published and its date (India time) has arrived. */
function isLive(data) {
  if (data.status !== "published") return false;
  if (data.publishAt) {
    const t = String(data.publishAt instanceof Date ? data.publishAt.toISOString().slice(0, 16) : data.publishAt);
    return Date.now() >= Date.parse(`${t.slice(0, 16).replace(" ", "T")}:00+05:30`);
  }
  return !data.date || iso(data.date) <= todayIST();
}

/* Stops the build, so the live site stays as it was, when an entry is wrong. */
function check(data, file, type) {
  const bad = (m) => { throw new Error(`${file}: ${m}`); };
  const url = (u, what) => { if (u && !/^(https:\/\/|\/assets\/)/.test(u)) bad(`${what} must start with https:// or /assets/`); };
  const oneOf = (k, list) => { if (data[k] && !list.includes(data[k])) bad(`${k} must be one of: ${list.join(", ")}`); };
  if (!["draft", "published", "archived"].includes(data.status)) bad("status must be draft, published or archived");
  if (!data.title && data.format !== "Note") bad("title is missing");
  if (type !== "books" && !data.date) bad("date is missing");
  oneOf("language", Object.keys(LANG));
  if (type === "perspectives") oneOf("format", ["Essay", "Note"]);
  if (type === "books") oneOf("availability", ["Published", "Announced", "Forthcoming"]);
  for (const [img, alt] of [["image", "imageAlt"], ["cover", "coverAlt"], ["artwork", "artworkAlt"]]) {
    if (!data[img]) continue;
    if (!data[alt]) bad(`${alt} is missing: describe the picture in a few words`);
    if (!fs.existsSync("." + data[img])) bad(`${img} file not found: ${data[img]}`);
  }
  for (const e of data.editions || []) { if (!e.retailer || !e.url) bad("each edition needs a retailer and a url"); url(e.url, "edition url"); }
  for (const l of data.links || []) { if (!l.label || !l.url) bad("each link needs a label and a url"); url(l.url, "link url"); }
  url(data.audio, "audio"); url(data.source, "source");
  if (data.youtube && !/^[\w-]{11}$/.test(data.youtube)) bad("youtube must be the 11-character video id only");
}

export default function (cfg) {
  // the first version of the site left .html files at the top level; never build those
  for (const f of ["./*.html", "README.md", "HOW-TO-PUBLISH.md", "node_modules"]) cfg.ignores.add(f);
  cfg.addPassthroughCopy("assets");
  cfg.addPassthroughCopy("CNAME");
  cfg.addPassthroughCopy({ "assets/favicon.svg": "favicon.svg" });
  if (PREVIEW) cfg.addPassthroughCopy({ "samples/sample-drone.mp3": "assets/audio/sample-drone.mp3" });
  else cfg.ignores.add("samples/**");
  cfg.amendLibrary("md", (md) => md.set({ html: false, typographer: false }));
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
      if (t === "books") return items.sort((a, b) =>
        Number(b.data.featured || 0) - Number(a.data.featured || 0) ||
        String(a.data.series || "~").localeCompare(String(b.data.series || "~")) ||
        (a.data.seriesOrder || 99) - (b.data.seriesOrder || 99));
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
  cfg.addFilter("heading", (i) => i.data.title || firstSentence(i.rawInput));
  cfg.addFilter("teaser", (i, n = 190) => {
    if (i.data.excerpt) return i.data.excerpt;
    let t = plain(i.rawInput);
    if (!i.data.title) t = t.slice(firstSentence(t).length).trim();
    return t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)) + "…";
  });
  cfg.addFilter("firstLines", (v, n = 2) => String(v || "").split(/\n\s*\n/)[0].split("\n").slice(0, n));
  cfg.addFilter("related", (items, page, topics) =>
    items.filter((i) => i.url !== page.url && (i.data.topics || []).some((t) => (topics || []).includes(t))).slice(0, 3));
  cfg.addFilter("searchIndex", (c) => TYPES.flatMap((t) => c[t].map((i) => ({
    type: { perspectives: "Perspectives", words: "Words", sound: "Sound", books: "Books" }[t],
    url: i.url, title: i.data.title || firstSentence(i.rawInput), lang: i.data.language || "en",
    meta: [i.data.subtitle, i.data.series, i.data.format, i.data.genre, i.data.kind, i.data.artist, LANG[i.data.language], i.data.category, ...(i.data.topics || [])].filter(Boolean).join(" "),
    text: plain([i.data.verse, i.data.excerpt, i.rawInput].filter(Boolean).join(" ")),
  }))));

  return {
    dir: { input: ".", includes: "includes", layouts: "includes/layouts", data: "data", output: "_site" },
    markdownTemplateEngine: false, htmlTemplateEngine: "njk",
  };
}
