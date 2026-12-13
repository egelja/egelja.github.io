// Build-time helpers that turn a pub's BibTeX entry into the fields the site
// renders, plus an IEEE-style plain-text citation.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { initSync, parse, type Name } from "@retorquere/bibtex-parser";

let initialized = false;
function ensureInit() {
  if (initialized) return;
  const require = createRequire(import.meta.url);
  const wasm = require.resolve("@retorquere/bibtex-parser/bibtex_parser_bg.wasm");
  initSync({ module: readFileSync(wasm) });
  initialized = true;
}

export interface ParsedPub {
  type: string;
  key: string;
  title: string;
  /** "First Last", matching the keys in src/data/people.ts. */
  authors: string[];
  /** Raw name parts, used for IEEE initials. */
  names: { first: string; last: string }[];
  year: number;
  month?: number;
  date: Date;
  venue: string;
  fields: Record<string, string>;
  doi?: string;
  arxiv?: string;
}

const MONTHS_IEEE = [
  "Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.",
  "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec.",
];

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "");

function scalar(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (Array.isArray(v)) return v.map(String).join(", ");
  return stripTags(String(v)).trim();
}

function nameParts(n: Name): { first: string; last: string } {
  if (n.name) return { first: "", last: n.name };
  const last = [n.prefix, n.lastName, n.suffix].filter(Boolean).join(" ");
  return { first: n.firstName ?? "", last };
}

export function parsePub(bibtex: string): ParsedPub {
  ensureInit();
  // english: [] turns off the parser's sentence-casing of titles.
  const lib = parse(bibtex, { english: [] });
  if (lib.errors.length > 0) {
    throw new Error(
      `BibTeX parse error: ${lib.errors.map((e) => e.error).join("; ")}`,
    );
  }
  if (lib.entries.length !== 1) {
    throw new Error(
      `Expected exactly one BibTeX entry, found ${lib.entries.length}`,
    );
  }

  const entry = lib.entries[0];
  const f = entry.fields;
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) {
    if (k === "author" || k === "editor") continue;
    const s = scalar(v);
    if (s) fields[k] = s;
  }

  const where = `BibTeX entry "${entry.key}"`;
  if (!fields.title) throw new Error(`${where} is missing a title`);
  if (!f.author?.length) throw new Error(`${where} is missing authors`);
  const year = Number(fields.year);
  if (!Number.isInteger(year)) throw new Error(`${where} has no valid year`);
  const month = fields.month ? Number(fields.month) : undefined;
  if (month !== undefined && !(month >= 1 && month <= 12)) {
    throw new Error(`${where} has an invalid month "${fields.month}"`);
  }

  const names = f.author.map(nameParts);
  const authors = names.map(({ first, last }) =>
    [first, last].filter(Boolean).join(" "),
  );

  const type = entry.type.toLowerCase();
  let venue: string;
  switch (type) {
    case "mastersthesis":
      venue = `M.S. Thesis, ${fields.school ?? ""}`;
      break;
    case "phdthesis":
      venue = `Ph.D. Thesis, ${fields.school ?? ""}`;
      break;
    default:
      venue = fields.booktitle ?? fields.journal ?? fields.howpublished ?? "";
  }

  const arxiv =
    fields.archiveprefix?.toLowerCase() === "arxiv" ? fields.eprint : undefined;

  return {
    type,
    key: entry.key,
    title: fields.title,
    authors,
    names,
    year,
    month,
    date: new Date(Date.UTC(year, (month ?? 1) - 1, 1)),
    venue,
    fields,
    doi: fields.doi,
    arxiv,
  };
}

/** "Mu-Te" -> "M.-T.", "Kaitlin N." -> "K. N." */
function initials(first: string): string {
  return first
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word
        .split("-")
        .map((part) => `${part.replace(/\.$/, "").charAt(0)}.`)
        .join("-"),
    )
    .join(" ");
}

// --- Plain-text citations --------------------------------------------------
// Formatters return HTML (italics only); the page renders it and the Copy
// button copies its textContent, so the copied text is plain.

const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const PUBLISHER_SHORT: Record<string, string> = {
  "Association for Computing Machinery": "ACM",
  "Institute of Electrical and Electronics Engineers": "IEEE",
};

/** Escape text for HTML. */
const t = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const it = (html: string) => `<i>${html}</i>`;
/** End a sentence with a period unless it already ends in punctuation. */
const sentence = (html: string) => (/[.?!]$/.test(html) ? html : `${html}.`);

function joinNames(list: string[]): string {
  if (list.length <= 2) return list.join(" and ");
  return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
}

/** Venue name with its series, e.g. "… Sensing Systems (SenSys ’27)". */
function venueWithSeries(f: Record<string, string>): string {
  const bt = t(f.booktitle ?? "");
  return f.series ? `${bt} (${t(f.series)})` : bt;
}

/** biblatex eventdate "2027-05-17/2027-05-20" -> "May 17–20, 2027". */
function eventDates(eventdate?: string): string | undefined {
  const m = eventdate?.match(/^(\d{4})-(\d{2})-(\d{2})(?:\/(\d{4})-(\d{2})-(\d{2}))?$/);
  if (!m) return undefined;
  const [, y1, m1, d1, y2, m2, d2] = m;
  const start = `${MONTHS_FULL[+m1 - 1]} ${+d1}`;
  if (!y2) return `${start}, ${y1}`;
  if (y1 !== y2) return `${start}, ${y1}\u2013${MONTHS_FULL[+m2 - 1]} ${+d2}, ${y2}`;
  if (m1 !== m2) return `${start}\u2013${MONTHS_FULL[+m2 - 1]} ${+d2}, ${y1}`;
  return `${start}\u2013${+d2}, ${y1}`;
}

/** IEEE style, listing every author (no "et al."). */
export function formatIEEE(p: ParsedPub): string {
  const f = p.fields;
  const authors = joinNames(
    p.names.map(({ first, last }) => [initials(first), last].filter(Boolean).join(" ")),
  );
  // Quotes inside the (already double-quoted) title become single quotes.
  const title = t(p.title.replace(/\u201C/g, "\u2018").replace(/\u201D/g, "\u2019"));
  const tail: string[] = [];

  switch (p.type) {
    case "inproceedings":
    case "conference": {
      const venue = venueWithSeries(f);
      tail.push(`in ${it(venue)}`);
      // Where the conference was held (biblatex `location`); `address` on an
      // inproceedings entry is the publisher's city, so it isn't used here.
      if (f.location) tail.push(t(f.location));
      if (f.pages) tail.push(`pp. ${t(f.pages)}`);
      tail.push(String(p.year));
      break;
    }
    case "article":
      if (f.journal) tail.push(it(t(f.journal)));
      if (f.volume) tail.push(`vol. ${t(f.volume)}`);
      if (f.number) tail.push(`no. ${t(f.number)}`);
      if (f.pages) tail.push(`pp. ${t(f.pages)}`);
      tail.push(p.month ? `${MONTHS_IEEE[p.month - 1]} ${p.year}` : String(p.year));
      break;
    case "mastersthesis":
    case "phdthesis":
      tail.push(p.type === "mastersthesis" ? "M.S. thesis" : "Ph.D. dissertation");
      if (f.school) tail.push(t(f.school));
      if (f.address) tail.push(t(f.address));
      tail.push(String(p.year));
      break;
    default:
      if (f.howpublished) tail.push(t(f.howpublished));
      tail.push(String(p.year));
  }

  let out = `${authors}, \u201C${title},\u201D ${tail.join(", ")}.`;
  if (p.doi) out += ` doi: ${t(p.doi)}.`;
  else if (p.arxiv) out += ` arXiv:${t(p.arxiv)}.`;
  return out;
}

/** ACM Reference Format, as printed on ACM papers. */
export function formatACM(p: ParsedPub): string {
  const f = p.fields;
  const parts = [sentence(joinNames(p.authors.map(t))), `${p.year}.`];

  switch (p.type) {
    case "inproceedings":
    case "conference": {
      parts.push(sentence(t(p.title)));
      const where = [venueWithSeries(f), eventDates(f.eventdate), f.location && t(f.location)];
      parts.push(`In ${it(where.filter(Boolean).join(", "))}.`);
      const pub = [
        f.publisher && t(PUBLISHER_SHORT[f.publisher] ?? f.publisher),
        f.publisher && f.address && t(f.address),
        f.pages ? t(f.pages) : f.numpages && `${t(f.numpages)} pages`,
      ].filter(Boolean);
      if (pub.length) parts.push(`${pub.join(", ")}.`);
      break;
    }
    case "article": {
      parts.push(sentence(t(p.title)));
      let j = it(t(f.journal ?? ""));
      if (f.volume) j += ` ${t(f.volume)}`;
      if (f.number) j += `, ${t(f.number)}`;
      if (p.month) j += ` (${MONTHS_FULL[p.month - 1]} ${p.year})`;
      if (f.pages) j += `, ${t(f.pages)}`;
      parts.push(`${j}.`);
      break;
    }
    case "mastersthesis":
    case "phdthesis":
      parts.push(sentence(it(t(p.title))));
      parts.push(p.type === "mastersthesis" ? t("Master's thesis.") : "Ph.D. Dissertation.");
      parts.push(`${[f.school, f.address].filter(Boolean).map((x) => t(x!)).join(", ")}.`);
      break;
    default:
      parts.push(sentence(t(p.title)));
      if (f.howpublished) parts.push(sentence(t(f.howpublished)));
  }

  if (p.doi) parts.push(`https://doi.org/${t(p.doi)}`);
  else if (p.arxiv) parts.push(`arXiv:${t(p.arxiv)}`);
  return parts.join(" ");
}

/** Normalize the entry for copying: drop trailing whitespace and blank edges. */
export function cleanBibtex(raw: string): string {
  return raw
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}
