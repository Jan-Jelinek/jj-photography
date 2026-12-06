// The guestbook is a fixed book: PAGES pages of LINES_PER_PAGE lines. A message starts on any free
// line: up to MAX_NOTE_LINES lines of note, then one line with the signature ("— Mia") and the
// date. It needs that many free lines in a row. Lines are split by character count (not by the
// browser), so a message takes the same lines on every screen. Later the server uses the same functions
// to check that a message fits where it was signed.

export const PAGES = 8;
export const LINES_PER_PAGE = 24;
export const CHARS_PER_LINE = 44;
export const MAX_NOTE_LINES = 3;
/** Note lines plus the signature line. */
export const MAX_LINES = MAX_NOTE_LINES + 1;
/** Characters the signature may use; the rest of its line holds the date. */
export const SIGNATURE_CHARS = 32;
/** Longest name and note. The database checks the same limits (migrations/0001_create_guestbook.sql). */
export const MAX_NAME_CHARS = 30; // "— " + 30 fills SIGNATURE_CHARS exactly
export const MAX_NOTE_CHARS = 132;

/** The signature line's text, shortened with "…" if it doesn't fit. */
export function signatureOf(name: string): string {
  const sig = `— ${name.trim()}`;
  return sig.length > SIGNATURE_CHARS ? `${sig.slice(0, SIGNATURE_CHARS - 1).trimEnd()}…` : sig;
}

/** The pen colors a visitor can write with ("black" is white-ish on the dark theme). The database
 * checks the same list (migrations/0001_create_guestbook.sql). */
export const INKS = ["black", "blue", "red", "green"] as const;
export type Ink = (typeof INKS)[number];
export const isInk = (value: unknown): value is Ink => INKS.includes(value as Ink);

/** An entry as GET /api/guestbook returns it. A pending entry only says how long its lines are (for the
 * scribbles): its text isn't public until it's approved. `signedAt` is when it was signed, in UTC
 * ("2026-11-21T18:04:12Z"); the page shows it as a date in the visitor's own time zone. */
export type GuestbookEntry =
  | { status: "approved"; page: number; line: number; ink: Ink; name: string; note: string; signedAt: string }
  | { status: "pending"; page: number; line: number; ink: Ink; lengths: number[] };
export type GuestbookResponse = { entries: GuestbookEntry[] };

/** The Cloudflare Turnstile widget that checks a signer isn't a bot. The sitekey is public; its secret
 * is the Worker's TURNSTILE_SECRET. The Worker only takes tokens made for this action. */
export const TURNSTILE_SITEKEY = "0x4AAAAAAGY3BkRK35AxzOLH";
export const TURNSTILE_ACTION = "guestbook";
/** Cloudflare's test sitekey: passes everyone, on any hostname. `astro dev` uses it, because the real
 * widget only runs on the live site's hostname; .dev.vars has the test secret that goes with it. */
export const TURNSTILE_TEST_SITEKEY = "1x00000000000000000000AA";

/** What the page sends to POST /api/guestbook (`turnstileToken` is the widget's answer, good for one
 * request). The answer is 201 GuestbookSignResponse, or { error } with 403 (the bot check didn't
 * pass), 400 (not a valid message), 409 (those lines were just taken) or 500. */
export type GuestbookSignRequest = { page: number; line: number; ink: Ink; name: string; note: string; turnstileToken: string };
/** `status`: in the book straight away ("approved"), or waiting for review ("pending"). */
export type GuestbookSignResponse = { id: number; status: "approved" | "pending" };

/** The lines a message takes in the book: the note (at most MAX_NOTE_LINES lines), then the signature. */
export function messageLines(note: string, name: string): string[] {
  return [...wrap(note).slice(0, MAX_NOTE_LINES), signatureOf(name)];
}

/** Splits a note into lines of at most `width` characters. Words move to the next line whole; a word
 * longer than a line is cut. */
export function wrap(note: string, width = CHARS_PER_LINE): string[] {
  const words = note.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    for (let i = 0; i < word.length; i += width) {
      const piece = word.slice(i, i + width);
      if (line && line.length + 1 + piece.length > width) {
        lines.push(line);
        line = piece;
      } else {
        line = line ? `${line} ${piece}` : piece;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** The date stamp beside a signature: "21 NOV 2026", in the time zone of whoever's looking. */
export function stampOf(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** How many lines from `line` on are free (stops at a taken line, the page end, or MAX_LINES). */
export function roomAt(taken: boolean[], line: number): number {
  let room = 0;
  while (room < MAX_LINES && line + room < taken.length && !taken[line + room]) room++;
  return room;
}

/**
 * An illegible scribble standing in for a message that isn't approved yet: a wavy pen line about as
 * long as the text would be. An SVG path for a viewBox of CHARS_PER_LINE * 9 by 26.
 */
export function scribble(chars: number, seed: number): string {
  let s = (seed % 2147483646) + 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const width = Math.min(chars, CHARS_PER_LINE) * 8.6;
  let d = `M0 ${(12 + rnd() * 4).toFixed(1)}`;
  for (let x = 0; x < width; ) {
    const step = 5 + rnd() * 6;
    d += ` Q${(x + step / 2).toFixed(1)} ${(2 + rnd() * 22).toFixed(1)} ${(x + step).toFixed(1)} ${(8 + rnd() * 10).toFixed(1)}`;
    x += step;
  }
  return d;
}
