# API

The assistant talks to OpenLoops over a JSON API with a bearer token (`API_TOKEN`). The board talks back through a webhook. To connect an assistant without reading all of this, paste [GROKBOT_SETUP_PROMPT.md](GROKBOT_SETUP_PROMPT.md) into it.

## How an assistant should use it

1. `GET /api/guide?have=<saved version>` at the start of each sync. It returns the card-writing rules only when they changed since your saved version.
2. Give every real-world loop a stable `external_key` (`ask:email:1842`). The same key updates the same row and returns the same id. Never reuse a key for a different loop.
3. `POST /api/items/upsert` with the open set. Send the real section, not `stalled`. Omit `last_activity_at` on a routine sync so you do not wake a stalled card by accident.
4. `POST /api/items/:id/close` when the loop is resolved. There is no delete.
5. `GET /api/events?since=<cursor>` for actions the webhook missed. `since` is exclusive. Only `user` events are returned.
6. `GET /api/outbox`, act, then `POST /api/outbox/ack` with the ids you handled.
7. `POST /api/sync/complete` so the sidebar can show the sync time. This also clears a pending Refresh.
8. If you relay messages to other bots, `PUT /api/bots` with the current list whenever it changes, so the message box can offer them after `@`.

A reply stays open until you close the card. A choice is already done; do the thing they picked. A drop means do not recreate that key. A snooze means stay quiet until `value`. A move is the person correcting your filing. A `refresh_requested` event means they pressed Refresh: run a sync now, then `POST /api/sync/complete`. [GROKBOT_SETUP_PROMPT.md](GROKBOT_SETUP_PROMPT.md) is a copy-paste prompt for wiring an assistant that has routines, a webhook trigger, memory, and a secrets store.


## Webhook

The server POSTs once, with an 8 second timeout. The browser does not call the assistant.

```http
POST /openloops
Host: hooks.example
Content-Type: application/json
Authorization: Bearer <WEBHOOK_KEY>
X-Automation-Key: <WEBHOOK_KEY>
```

```json
{
  "type": "done",
  "item_id": 12,
  "external_key": "loop-12",
  "title": "Send the sample note",
  "value": null,
  "at": "2026-11-25T18:04:00.000Z"
}
```

`type` is `done`, `snooze`, `drop`, `reply`, `choose`, `move`, `message`, or `refresh_requested`.

| type | `value` |
| --- | --- |
| `done` | `null`. The card is done. |
| `drop` | `null`. The card is dropped. |
| `snooze` | ISO time the card is hidden until. |
| `reply` | The reply text. The card stays open. |
| `choose` | The chosen option's `value`. The card is done. |
| `move` | The new section id. |
| `message` | The message text. `item_id`, `external_key`, and `title` are `null`. When the person tagged another bot, `to` is its handle and `to_name` its name; pass the message on to that bot. Messages for the assistant itself have no `to`. |
| `refresh_requested` | `null`. The person pressed Refresh. `item_id`, `external_key`, and `title` are `null`. `requested_at` is when they asked, and it is the same instant as `at`. Run a sync, then `POST /api/sync/complete`. |

```json
{
  "type": "refresh_requested",
  "item_id": null,
  "external_key": null,
  "title": null,
  "value": null,
  "at": "2026-11-26T12:00:00.000Z",
  "requested_at": "2026-11-26T12:00:00.000Z"
}
```

This is a shared secret on HTTPS, not a signature over the body. Verify it by comparing `Authorization` (after the `Bearer ` prefix) or `X-Automation-Key` to `WEBHOOK_KEY` with a constant-time compare. Reject the request when neither matches. Do not log the headers. Both headers carry the same key so a receiver that only looks at one of them still works.

If the POST fails or the URL is unset, the same JSON is stored in the outbox. The assistant drains it with the API below. The same actions are also in `GET /api/events`, so a missed webhook can be replayed from there.

## Endpoints

Set `BASE` and `API_TOKEN`. Every `/api` route requires the bearer token. `GET /healthz` does not. Browser routes are separate and listed at the end. Access protection for them is in [SELF_HOSTING.md](SELF_HOSTING.md).

```bash
export BASE=http://localhost:4732
export API_TOKEN=choose-a-long-random-string
```

### GET /healthz

```bash
curl -s "$BASE/healthz"
```

```json
{ "ok": true }
```

### GET /api/guide

The card-writing rules for the assistant, as markdown: sections, fields, and what links to add. They ship with the server, so an upgrade can change them without anyone editing the assistant's prompt. `version` is a hash of the text.

Pass the version you saved as `have`. When it matches, the response leaves out `guide` and is a few bytes long, so it is cheap to check on every sync.

```bash
curl -s "$BASE/api/guide?have=fbbef959845f" -H "Authorization: Bearer $API_TOKEN"
```

```json
{ "version": "fbbef959845f", "changed": false }
```

Without `have`, or with an older version:

```json
{ "version": "fbbef959845f", "changed": true, "guide": "# How to write OpenLoops cards\n..." }
```

The source is [`server/guide.ts`](../server/guide.ts). Keep it short. An assistant reads all of it each time the version changes.

### POST /api/items/upsert

One object or an array. Matched on `external_key`. Without `external_key`, each call creates a row.

Sections: `decision`, `action`, `question_for_you`, `question_from_you`, `stalled`, `waiting_on_others`, `done`.

Status: `open`, `done`, `dropped`, `snoozed`. `who` is an alias for `owner`. `options` is `[{ "label", "value" }]`.

`links` is `[{ "label", "url" }]`, at most 6: the places the person goes to act on the card, most useful first. The board shows each one as a button beside Done. `label` is a short verb phrase (`Approve in Ramp`), at most 80 characters. `url` is an `http` or `https` URL, at most 2,000 characters. Sending `links` replaces the whole list, and `null` or `[]` clears it. `link` is the older single, unlabeled URL. It still works and shows as an "Open <host>" button after `links`. Gmail links that put the account email in the path (`https://mail.google.com/mail/u/<email>/#…`) now get a "Temporary Error (404)" from Gmail, so the server rewrites them to `https://mail.google.com/mail/?authuser=<email>#…` when saving and when returning stored cards. `/mail/u/<number>/` links are left alone.

```bash
curl -s -X POST "$BASE/api/items/upsert" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"external_key":"demo-1","section":"action","title":"Send the sample note","source":"chat"}'
```

```bash
curl -s -X POST "$BASE/api/items/upsert" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"external_key":"ask:ramp:INV040603","section":"action","title":"Approve the Copier Earth bill, CA$425.14","source":"Ramp","links":[{"label":"Approve in Ramp","url":"https://bills.example.com/INV040603"},{"label":"Open the email","url":"https://mail.example.com/thread/1a2375b1f5cd1322"}]}'
```

```bash
curl -s -X POST "$BASE/api/items/upsert" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '[{"external_key":"demo-1","section":"action","title":"Send the sample note"},{"external_key":"demo-2","section":"decision","title":"Pick a color","options":[{"label":"Green","value":"green"}]}]'
```

```json
{
  "ids": [1, 2],
  "items": [
    { "id": 1, "external_key": "demo-1", "created": false },
    { "id": 2, "external_key": "demo-2", "created": true }
  ]
}
```

A card looks like this wherever an item is returned:

```json
{
  "id": 1,
  "external_key": "demo-1",
  "section": "action",
  "original_section": null,
  "title": "Send the sample note",
  "body": null,
  "source": "chat",
  "link": null,
  "links": null,
  "owner": null,
  "options": null,
  "choice": null,
  "last_reply": null,
  "due_at": null,
  "snoozed_until": null,
  "created_at": "2026-11-25T12:00:00.000Z",
  "updated_at": "2026-11-25T12:00:00.000Z",
  "last_activity_at": "2026-11-25T12:00:00.000Z",
  "closed_at": null,
  "status": "open"
}
```

### PATCH /api/items/:id

Any card field. Example: due date, owner, section, status, `snoozed_until`.

```bash
curl -s -X PATCH "$BASE/api/items/1" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"due_at":"2026-12-01T15:00:00.000Z","owner":"Northwind Supply","section":"waiting_on_others"}'
```

```json
{ "item": { "id": 1, "owner": "Northwind Supply", "section": "waiting_on_others" } }
```

### POST /api/items/:id/close

`status` is `done` or `dropped`. `note` is optional and stored on the event.

```bash
curl -s -X POST "$BASE/api/items/1/close" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"done","note":"Handled"}'
```

```json
{ "item": { "id": 1, "status": "done", "closed_at": "2026-11-25T18:04:00.000Z" } }
```

### GET /api/items

Optional `status` and `section`.

```bash
curl -s "$BASE/api/items?status=open&section=action" \
  -H "Authorization: Bearer $API_TOKEN"
```

```json
{ "items": [] }
```

### GET /api/summary

Counts of open items, for dashboards. Accepts `API_TOKEN` or the read-only `SUMMARY_TOKEN`, which unlocks this route and nothing else.

- `needs_action`: open items in `action`.
- `waiting_on_you`: open items in `question_for_you`.
- `overdue`: open items in any section whose `due_at` has passed. The board flags the same items.
- `decisions`, `open`, and `sections` (every section except `done`) are there for other layouts.

Items that go a week without activity move to `stalled` and leave their original section's count.

```bash
curl -s "$BASE/api/summary" -H "Authorization: Bearer $SUMMARY_TOKEN"
```

```json
{
  "generated_at": "2026-11-25T18:04:00.000Z",
  "needs_action": 3,
  "waiting_on_you": 1,
  "overdue": 2,
  "decisions": 1,
  "open": 9,
  "sections": {
    "decision": 1,
    "action": 3,
    "question_for_you": 1,
    "question_from_you": 0,
    "stalled": 2,
    "waiting_on_others": 2
  },
  "last_synced_at": "2026-11-25T17:30:00.000Z"
}
```

#### Homepage card

[Homepage](https://gethomepage.dev/) can show these counts with its `customapi` widget. Homepage's server makes the request, so an internal URL works and the token never reaches the browser. Add this to `services.yaml`:

```yaml
- Work:
    - OpenLoops:
        icon: mdi-sync
        href: https://openloops.example.com/
        description: Open loops
        widget:
          type: customapi
          url: http://openloops:4732/api/summary
          refreshInterval: 60000
          headers:
            Authorization: Bearer <SUMMARY_TOKEN>
          mappings:
            - field: needs_action
              label: Needs your action
              format: number
            - field: waiting_on_you
              label: Waiting on you
              format: number
            - field: overdue
              label: Overdue
              format: number
```

Use `http://openloops:4732` when Homepage shares a Docker network with OpenLoops. Otherwise use the host and published port. If Homepage reaches OpenLoops through Cloudflare Access, `/api` must be bypassed (see [SELF_HOSTING.md](SELF_HOSTING.md)). Homepage cards show four blocks across, so one more field fits. `decisions` is a good fourth.

### GET /api/events

Actions taken on the board only (`actor` is `user`), oldest first. `since` is exclusive. Assistant upserts are not included. A `refresh_requested` event has `item_id` null. Its payload `at` and `requested_at` are the same instant as the webhook.

```bash
curl -s "$BASE/api/events?since=2026-01-01T00:00:00.000Z" \
  -H "Authorization: Bearer $API_TOKEN"
```

```json
{
  "events": [
    {
      "id": 4,
      "item_id": 12,
      "actor": "user",
      "type": "done",
      "payload": { "value": null, "title": "Send the sample note", "external_key": "loop-12" },
      "created_at": "2026-11-25T18:04:00.000Z"
    }
  ]
}
```

### POST /api/sync/complete

Stores the "last synced" time shown in the sidebar. `at` is optional and defaults to now. Also clears a pending refresh, so the board stops showing that it is waiting. Call this at the end of every sync, including one that a `refresh_requested` webhook started.

```bash
curl -s -X POST "$BASE/api/sync/complete" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"at":"2026-11-25T12:00:00.000Z"}'
```

```json
{ "last_synced_at": "2026-11-25T12:00:00.000Z" }
```

### PUT /api/bots

Replaces the list of other bots the message box offers after `@`. Send the whole list each time; an empty list removes them all. The assistant itself is always first and is not part of the list. Messages to any bot still go to the assistant's webhook, with `to` set (see [Webhook](#webhook)), and the assistant passes them on.

Each bot needs a `name` (up to 60 characters). `handle` is optional: by default it comes from the name, lowercased, with accents removed and spaces and punctuation turned into underscores, so `Email Bot` becomes `email_bot`. Pass `handle` (lowercase letters, digits, `_`, `-`, up to 32) to keep a tag stable when a name changes. `description` (up to 200) shows in the autocomplete. At most 50 bots. A bot whose handle matches the assistant's is skipped and listed in `skipped`.

```bash
curl -s -X PUT "$BASE/api/bots" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"bots":[{"name":"Email Bot","description":"Drafts replies"},{"name":"Calendar","handle":"cal"}]}'
```

```json
{
  "bots": [
    { "handle": "assistant", "name": "Assistant", "description": null, "primary": true },
    { "handle": "email_bot", "name": "Email Bot", "description": "Drafts replies", "primary": false },
    { "handle": "cal", "name": "Calendar", "description": null, "primary": false }
  ],
  "skipped": []
}
```

`GET /api/bots` returns the same `bots` list.

### GET /api/outbox

Undelivered webhook bodies, oldest first.

```bash
curl -s "$BASE/api/outbox" \
  -H "Authorization: Bearer $API_TOKEN"
```

```json
{
  "events": [
    {
      "id": 1,
      "created_at": "2026-11-25T18:04:00.000Z",
      "payload": {
        "type": "done",
        "item_id": 12,
        "external_key": "loop-12",
        "title": "Send the sample note",
        "value": null,
        "at": "2026-11-25T18:04:00.000Z"
      }
    }
  ]
}
```

### POST /api/outbox/ack

```bash
curl -s -X POST "$BASE/api/outbox/ack" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"ids":[1]}'
```

```json
{ "acked": 1 }
```

### Browser routes

These are for the page. They require Access (or a local escape hatch). They do not accept `API_TOKEN`.

| Method and path | Body | Response |
| --- | --- | --- |
| `GET /hq/board` | | `{ generated_at, assistant_name, last_synced_at, outbox_count, refresh, items }` |
| `GET /hq/items/:id` | | `{ item, events }` |
| `POST /hq/items/:id/act` | `{ "type": "done" \| "snooze" \| "drop" \| "reply" \| "choose" \| "move", "value"?: "..." }` | `{ ok, delivered, outbox_count, item }` |
| `GET /hq/bots` | | `{ bots }`, the same list as `GET /api/bots` |
| `POST /hq/message` | `{ "text": "...", "to"?: "handle" }` | `{ ok, delivered, outbox_count, to }` |
| `POST /hq/refresh-requests` | | `{ ok, debounced, delivered, outbox_count, refresh }` |

`refresh` is `{ "pending": false, "requested_at": null }` when nothing is waiting. After Refresh it is `{ "pending": true, "requested_at": "<ISO time>" }` until `POST /api/sync/complete`.

`POST /hq/refresh-requests` is what the Refresh button calls. It stores a `user` event of type `refresh_requested` and sends the webhook above. `delivered` is whether this call's webhook was accepted. While a request is still pending and under 10 minutes old, another press does not send a second webhook: `debounced` is true, `delivered` is false, and `refresh` is the one already pending. A pending request 10 minutes old or older is replaced, and a new webhook is sent. If delivery fails or `WEBHOOK_URL` is unset, the same JSON is queued in the outbox, and the event is also in `GET /api/events`. The route uses the same Access check as the other `/hq` routes. It does not accept `API_TOKEN`.

Without `to`, a message that starts with `@handle ` for a known bot goes to that bot, minus the tag. Any other leading `@word` stays in the text and goes to the assistant. An unknown `to` is a 400.

`snooze` needs a future ISO `value`. `reply` and `choose` need `value`. `move` needs a section other than `done`.

## Limits

Limits enforced by the API: title 300 characters, body 20,000, source / owner / external key / choice 200, option label and value 120, at most 12 options, reply / note / message 4,000, 200 cards per upsert, 500 outbox ids per ack, request body 1,000,000 bytes.
