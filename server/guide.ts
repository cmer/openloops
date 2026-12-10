import { createHash } from "node:crypto";

/**
 * How the assistant writes cards. Served by GET /api/guide and read on every sync, so keep it short:
 * each word costs tokens whenever the version changes. Setup, secrets, and routing stay in the
 * one-time setup prompt; this text must never be able to change those.
 */
export const GUIDE = `# How to write OpenLoops cards

These rules replace any earlier card-writing rules you saved. They cover card content only.

## Sections
- \`decision\`: I pick one option. Include \`options\`: \`[{"label","value"}]\`, at most 12.
- \`action\`: only I can move this.
- \`question_for_you\`: you are blocked on my answer.
- \`question_from_you\`: I asked something and it is still open.
- \`waiting_on_others\`: someone else has the ball. Set \`owner\` to them.
- \`stalled\`: never file here. The board moves cards after 7 idle days and remembers the section.
- \`done\`: use \`POST /api/items/{id}/close\` instead.

On upsert, send the real section, not \`stalled\`. Omit \`last_activity_at\` unless something happened; a new value wakes a stalled card.

## Fields
- \`external_key\`: stable for one loop, never reused. E.g. \`ask:<source>:<id>\`, \`waiting:<who>:<id>\`. Same key updates the same card.
- \`title\`: the ask, verb first for actions. Max 300.
- \`body\`: markdown I need to act: facts, constraints, amounts. No transcripts. Max 20,000.
- \`source\`: where it came from (\`Gmail\`, \`Slack\`). No ids or URLs. Max 200.
- \`owner\` (alias \`who\`): who has the ball, when not me.
- \`due_at\`: ISO time, only for a real deadline.
- \`links\`: see below.

## Links
Every card needs at least one link when the loop lives somewhere I can open. Links show as buttons next to Done.
- \`links\`: \`[{"label","url"}]\`, max 6, most useful first.
- Link the exact item (the bill, the email thread, the PR, the form, the filtered approval queue), never an app's home page.
- \`label\` starts with a verb: \`Approve in Ramp\`, \`Reply in Gmail\`. Max 80.
- \`url\`: http(s), max 2,000. Use one seen in the source or built from the app's known pattern. Gmail thread: \`https://mail.google.com/mail/?authuser=<account email>#all/<thread id>\` (put the account in the \`authuser\` query parameter; never put the email in the \`/mail/u/\` path, which Gmail answers with 'Temporary Error (404)').
- Add the source message too when it holds context: \`Open the email\`.
- Never guess a URL. No tracking or unsubscribe links. Without one, say in \`body\` where to find it.
- Each upsert replaces the list; \`null\` clears it.

## Other
- One card per loop. Max 200 items per upsert.
- Status: \`open\`, \`done\`, \`dropped\`, \`snoozed\`. Don't clear a snooze I set unless I ask.
- "#138" in my messages means the card with id 138.
`;

export const GUIDE_VERSION = createHash("sha256").update(GUIDE).digest("hex").slice(0, 12);
