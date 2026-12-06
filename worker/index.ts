import { Hono } from "hono"
import {
	LINES_PER_PAGE,
	MAX_NAME_CHARS,
	MAX_NOTE_CHARS,
	MAX_NOTE_LINES,
	PAGES,
	TURNSTILE_ACTION,
	isInk,
	messageLines,
	wrap,
	type GuestbookEntry,
	type Ink,
	type GuestbookResponse,
	type GuestbookSignResponse,
} from "../src/lib/guestbook"
import { moderate } from "./moderation"
import { sendReviewEmail } from "./email"

export interface Env {
	DB: D1Database
	AI: Ai
	EMAIL: SendEmail
	// Secrets: `npx wrangler secret put <NAME>` for the live site, .dev.vars locally (.dev.vars.example).
	REVIEW_EMAIL_TO: string
	REVIEW_EMAIL_FROM: string
	/** The Turnstile widget's secret key (its sitekey is in src/lib/guestbook.ts). */
	TURNSTILE_SECRET: string
	/** Hostnames the guestbook page is served from, comma-separated. Not a secret: wrangler.jsonc sets
	 * it for the live site, .dev.vars locally. */
	TURNSTILE_HOSTNAMES: string
}

const app = new Hono<{ Bindings: Env }>().basePath("/api")

// Anything that throws ends up here: log it (wrangler dev's terminal, or the dashboard's logs) and
// answer with JSON, like every other response.
app.onError((err, c) => {
	console.error(err)
	return c.json({ error: "server error" }, 500)
})

// The guestbook_entry columns the API reads. D1 gives INTEGER columns as numbers and TEXT as strings;
// `.all<Row>()` only tells TypeScript the shape (it doesn't check it), and the table's CHECKs keep
// status and ink to their lists.
type Row = {
	page: number
	line: number
	ink: Ink
	name: string
	note: string
	status: "approved" | "pending" | "rejected"
	created_at: string // "2026-11-21 18:04:12" (UTC)
}

function toEntry(row: Row): GuestbookEntry | null {
	const { page, line, ink } = row
	if (row.status === "approved") {
		const { name, note } = row
		// "2026-11-21 18:04:12" → "2026-11-21T18:04:12Z", so browsers read it as UTC.
		const signedAt = `${row.created_at.replace(" ", "T")}Z`
		return { status: "approved", page, line, ink, name, note, signedAt }
	}
	if (row.status === "pending") {
		const lengths = messageLines(row.note, row.name).map((text) => text.length)
		return { status: "pending", page, line, ink, lengths }
	}
	return null
}

app.get("/guestbook", async (c) => {
	// Rejected entries are never sent; their lines are free again.
	const { results } = await c.env.DB
		.prepare(
			`SELECT page, line, ink, name, note, status, created_at
			FROM guestbook_entry
			WHERE status != 'rejected'
			ORDER BY page, line`,
		)
		.all<Row>()

	const entries = results.map(toEntry).filter((e) => e !== null)
	return c.json<GuestbookResponse>({ entries })
})

type NewEntry = { page: number; line: number; lineCount: number; ink: Ink; name: string; note: string }

/** Checks a POST body (anything a visitor could send) and tidies it up, or says what's wrong with it. */
function parseNewEntry(body: unknown): NewEntry | string {
	if (typeof body !== "object" || body === null) return "invalid body"
	const { page, line, ink, name, note } = body as Record<string, unknown>

	if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > PAGES) return "invalid page"
	if (typeof line !== "number" || !Number.isInteger(line) || line < 0) return "invalid line"
	if (!isInk(ink)) return "invalid ink"
	if (typeof name !== "string" || typeof note !== "string") return "invalid name or note"

	// Stored the way the book shows it: no spaces at the ends, no runs of spaces or line breaks.
	const tidyName = name.replace(/\s+/g, " ").trim()
	const tidyNote = note.replace(/\s+/g, " ").trim()
	if (!tidyName || tidyName.length > MAX_NAME_CHARS) return "invalid name"
	const noteLines = wrap(tidyNote).length
	if (noteLines < 1 || noteLines > MAX_NOTE_LINES || tidyNote.length > MAX_NOTE_CHARS) return "invalid note"

	const lineCount = noteLines + 1 // and the signature
	if (line + lineCount > LINES_PER_PAGE) return "doesn't fit on the page"
	return { page, line, lineCount, ink, name: tidyName, note: tidyNote }
}

/**
 * The bot check: asks Turnstile whether a token from the page's widget is good. That means unused,
 * made for signing the guestbook, and made on one of this deployment's hostnames. Anything else is
 * a no, including not reaching Turnstile at all.
 */
async function passedTurnstile(env: Env, token: unknown, ip: string | undefined): Promise<boolean> {
	const hostnames = new Set(
		(env.TURNSTILE_HOSTNAMES ?? "")
			.split(",")
			.map((hostname) => hostname.trim())
			.filter(Boolean),
	)
	if (typeof token !== "string" || token.length === 0 || token.length > 2048 || hostnames.size === 0) return false

	try {
		const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token })
		if (ip) body.set("remoteip", ip)
		const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			signal: AbortSignal.timeout(10_000),
			body,
		})
		if (!res.ok) throw new Error(`siteverify ${res.status}`)
		const result = await res.json<{
			success: boolean
			action?: string
			hostname?: string
			"error-codes"?: string[]
			metadata?: { result_with_testing_key?: boolean }
		}>()
		// Cloudflare's test secret (local dev, see .dev.vars.example) answers without an action, as
		// "example.com". The live site doesn't list that hostname, so a test answer never passes there.
		const rightAction = result.action === TURNSTILE_ACTION || result.metadata?.result_with_testing_key === true
		if (result.success && rightAction && hostnames.has(result.hostname ?? "")) return true
		console.warn("turnstile said no", { errors: result["error-codes"], action: result.action, hostname: result.hostname })
	} catch (err) {
		console.error("couldn't check with turnstile", err)
	}
	return false
}

app.post("/guestbook", async (c) => {
	const body: unknown = await c.req.json().catch(() => null)

	// Bots stop here, before anything is read from the message or written to the book.
	const token = typeof body === "object" && body !== null ? (body as Record<string, unknown>).turnstileToken : undefined
	if (!(await passedTurnstile(c.env, token, c.req.header("CF-Connecting-IP")))) {
		return c.json({ error: "bot check failed" }, 403)
	}

	const entry = parseNewEntry(body)
	if (typeof entry === "string") return c.json({ error: entry }, 400)

	// 1. Claim the lines: stored as pending, and only if none of its lines overlap an entry that isn't
	//    rejected. Checking and inserting in one statement means two visitors signing the same spot at
	//    once can't both get it, and a taken spot never costs a moderation run.
	const { meta } = await c.env.DB
		.prepare(
			`INSERT INTO guestbook_entry (page, line, line_count, name, note, ink)
			SELECT ?1, ?2, ?3, ?4, ?5, ?6
			WHERE NOT EXISTS (
				SELECT 1 FROM guestbook_entry
				WHERE page = ?1 AND status != 'rejected'
					AND line < ?2 + ?3 AND line + line_count > ?2
			)`,
		)
		.bind(entry.page, entry.line, entry.lineCount, entry.name, entry.note, entry.ink)
		.run()

	if (meta.changes === 0) return c.json({ error: "those lines are taken" }, 409)
	const id = meta.last_row_id

	// 2. Moderate, then record the scores. pass: approved, in the book straight away. fail or
	//    undetermined (the model couldn't be reached or didn't answer): stays pending for review.
	//    'rejected' is only ever set by hand. If recording fails the entry just stays pending.
	const moderation = await moderate(c.env.AI, entry.name, entry.note)
	let status: GuestbookSignResponse["status"] = moderation.status === "pass" ? "approved" : "pending"
	try {
		await c.env.DB
			.prepare(
				`UPDATE guestbook_entry
				SET status = ?2, moderation_model = ?3, spam_score = ?4, abuse_score = ?5, privacy_score = ?6
				WHERE id = ?1`,
			)
			.bind(id, status, moderation.model, moderation.scores.spam, moderation.scores.abuse, moderation.scores.privacy)
			.run()
	} catch (err) {
		console.error(`couldn't record moderation for entry ${id}`, err)
		status = "pending"
	}

	// 3. Left pending (failed moderation, it couldn't run, or its result couldn't be saved): email Jan
	//    to review it. Sent after the response (waitUntil), so the visitor doesn't wait on it, and a
	//    failed send is only logged.
	if (status === "pending") {
		c.executionCtx.waitUntil(
			sendReviewEmail(c.env.EMAIL, { to: c.env.REVIEW_EMAIL_TO, from: c.env.REVIEW_EMAIL_FROM }, { id, ...entry }, moderation).catch((err) =>
				console.error(`couldn't send review email for entry ${id}`, err),
			),
		)
	}

	return c.json<GuestbookSignResponse>({ id, status }, 201)
})

export default app
