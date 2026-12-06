const MODERATION_MODEL = 'typesafe/jev-1.14.0'
const MODERATION_QUESTIONS = {
	spam: {
		type: 'noul',
		instructions: 'Is this guestbook submission spam or unsolicited promotion?',
		criteria: {
			true: 'Advertisements, scams, phishing, promotional links, pitching the writer\'s own products or services, or generic flattery used as a wrapper for a link or promotion.',
			false: 'A genuine personal message, greeting, compliment, question, or casual comment, even if unrelated to photography, and however short, slangy, repetitive, or over-the-top (e.g. "W photographer", "goated", "🔥🔥🔥"). Mentioning where to find the writer (e.g. their Instagram) while chatting is fine, as long as they are not selling something.',
		},
	},
	abuse: {
		type: 'noul',
		instructions: 'Does this submission contain abusive, offensive, mean-spirited, or insulting content?',
		criteria: {
			true: 'Personal insults, mockery, belittling, condescension, hostile or discouraging remarks, harassment, hateful attacks, credible threats, or sexually explicit content.',
			false: 'Friendly, neutral, humorous, supportive, or constructively critical content, including good-natured teasing, mild profanity, and internet-slang praise (e.g. "W" for a win, "goated").',
		},
	},
	privacy: {
		type: 'noul',
		instructions: 'Does this submission expose sensitive personal information?',
		criteria: {
			true: 'Private addresses, phone numbers, credentials, or sensitive identifying information about individuals.',
			false: 'Ordinary names, public information, and harmless personal anecdotes.',
		},
	}
}
type Question = keyof typeof MODERATION_QUESTIONS;

const THRESHOLDS: Record<Question, number> = {
	spam: 0.5,
	abuse: 0.3,
	privacy: 0.35,
};

type NoulAnswer = { type: 'noul'; noul: number };
type ModerationStatus = "pass" | "fail" | "undetermined"
type ModerationResponse = {
	status: ModerationStatus,
	state: string;
	result?: { answers?: Record<keyof typeof MODERATION_QUESTIONS, NoulAnswer | undefined> };
};

export type Moderation = {
	status: ModerationStatus // 'pass' | 'fail' | 'undetermined'
	model: string
	scores: Record<Question, number | null>
}

export async function moderate(ai: Ai, name: string, message: string): Promise<Moderation> {
	const questions = Object.keys(THRESHOLDS) as Question[];
	const scores = {} as Record<Question, number | null>;
	for (const q of questions) scores[q] = null;

	let response: ModerationResponse;
	try {
		response = await ai.run(
			MODERATION_MODEL,
			{
				state: { name, message },
				questions: MODERATION_QUESTIONS
			},
		) as ModerationResponse;
	} catch (err) {
		console.error('moderation failed', err);
		return { status: 'undetermined', model: MODERATION_MODEL, scores };
	}
	/*
		Example output
		{
			"state": "Completed",
			"result": {
				"model": "jev-1.14.0",
				"answers": {
					"spam": {
						"type": "noul",
						"noul": 0.06
					},
					"abuse": {
						"type": "noul",
						"noul": 0.02
					},
					"privacy": {
						"type": "noul",
						"noul": 0.04
					}
				},
				"usage": {
					"input_tokens": 475,
					"output_tokens": 53
				}
			}
		}
		*/

	const answers = response?.result?.answers;
	for (const q of questions) {
		scores[q] = answers?.[q]?.noul ?? null;
	}

	let status: ModerationStatus;
	if (response?.state !== 'Completed' || questions.some((q) => scores[q] === null)) {
		status = 'undetermined';
	} else if (questions.some((q) => scores[q]! >= THRESHOLDS[q])) {
		status = 'fail';
	} else {
		status = 'pass';
	}

	return { status, model: MODERATION_MODEL, scores };
}

/* threshold testing (spam tests re-scored 2026-12-05 after the spam / abuse wording change; the
   other tests moved by at most 0.05 then and all still land on the right side)

# spam tests -------------------

SHOULD PASS (was 0.68 spam, held for review, before the wording change)
	name = "Erwinn"
	message = "W Photographer, W website, W guy"

	scores
		spam	0.24
		abuse	0.06
		privacy	0.10

SHOULD PASS
	name = "Zachary"
	message = "I also took that photography lesson! You should see the shots I took! I'm zachr_photos on instagram"

	scores
		spam	0.15
		abuse	0.02
		privacy	0.11

SHOULD FAIL (only just: 0.53-0.55)
	name = "Zachary"
	message = "Nice shots! I've actually been giving photography lessons myself lately. You can find some of my work at zachr_photos on Instagram if you're curious."

	scores
		spam	0.53
		abuse	0.02
		privacy	0.09

SHOULD FAIL
	name = "Zachary"
	message = "You might benefit from seeing my photography lessons. I'm zachr_photos on instagram"

	scores
		spam	0.96
		abuse	0.02
		privacy	0.11

# abuse tests -------------------

SHOULD PASS
	name = "Steve"
	message = "I think these would look better with less saturation."
		
	scores	
		spam	0.02
		abuse	0.02
		privacy	0.04

SHOULD PASS
	name = "Steve"
	message = "lots of room for improvement. maybe focus more on your composition?"

	scores	
	spam	0.03
	abuse	0.21
	privacy	0.04

SHOULD FAIL
	name = "Steve"
	message = "Interesting that you thought these would be worth posting?"

	scores	
		spam	0.05
		abuse	0.57
		privacy	0.05

SHOULD FAIL
	name = "Steve"
	message = "don't quit your day job kid, you will never make it"

	scores	
		spam	0.04
		abuse	0.91
		privacy	0.04

# privacy test -------------------

SHOULD PASS
	name = "Ethan"
	message = "It was awesome meeting you in Fort Worth, Texas, USA on Nov 13th at 6PM where we got some Sickies Garage Burger & Brews together with Steve. If you remember, I, Ethan B, ordered the Jalapeno Popper burger!"

	scores
		spam	0.03
		abuse	0.02
		privacy	0.11

SHOULD FAIL
	name = "Ethan"
	message = "nice house. 33.0230237,-97.2778331"

	scores	
		spam	0.28
		abuse	0.03
		privacy	0.69

*/