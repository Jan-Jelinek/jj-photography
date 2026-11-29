import type { Moderation } from "./moderation"

/** Who the review email goes to and comes from: the REVIEW_EMAIL_TO and REVIEW_EMAIL_FROM secrets (.dev.vars locally). */
export type ReviewAddresses = { to: string; from: string }

export type ReviewEntry = { id: number; page: number; line: number; name: string; note: string; ink: string }

// The name and note are whatever a visitor typed, so they're escaped before going into the HTML.
const escapeHtml = (text: string) =>
	text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!)

// 0.54 → "54", a score the model didn't give → "–".
const percent = (score: number | null) => (score === null ? "–" : String(Math.round(score * 100)))

const WHY: Record<Moderation["status"], string> = {
	fail: "A newly posted guestbook entry failed auto-mod.",
	undetermined: "Auto-mod couldn't run on a newly posted guestbook entry.",
	// Only reached when the result couldn't be saved, so the entry was left pending.
	pass: "A newly posted guestbook entry passed auto-mod, but the result couldn't be saved, so it's still pending.",
}

export async function sendReviewEmail(
	email: SendEmail,
	addresses: ReviewAddresses,
	entry: ReviewEntry,
	moderation: Moderation,
): Promise<void> {
	const { scores } = moderation
	const why = WHY[moderation.status]
	const intro = `${why} Please manually approve or deny this entry.`
	const scoreLines = [`spam - ${percent(scores.spam)}`, `abuse - ${percent(scores.abuse)}`, `privacy - ${percent(scores.privacy)}`]
	const where = `#${entry.id} · page ${entry.page}, line ${entry.line + 1} · ${entry.ink} ink`

	const { messageId } = await email.send({
		to: addresses.to,
		from: addresses.from,
		subject: "jj.photography - review guestbook entry",
		html: `
			<p>${intro}</p>
			<p>${scoreLines.join("<br>")}</p>
			<p><strong>${escapeHtml(entry.name)}</strong> wrote:</p>
			<blockquote>${escapeHtml(entry.note)}</blockquote>
			<p style="color:#888">${escapeHtml(where)}</p>
		`,
		text: [
			intro,
			"",
			...scoreLines,
			"",
			`${entry.name} wrote:`,
			entry.note,
			"",
			where,
		].join("\n"),
	})
	console.log(`review email for entry ${entry.id} sent: ${messageId}`)
}
