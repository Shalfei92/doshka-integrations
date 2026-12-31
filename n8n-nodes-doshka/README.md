# n8n-nodes-doshka

[n8n](https://n8n.io) community nodes for [Doshka](https://doshka-online.ru), an online whiteboard.

- **Doshka**: create and rename boards, read a board, add sticky notes (input items are sent in batches of 100),
  create, update and delete elements, draw a diagram of shapes and connected arrows with automatic layout.
- **Doshka Trigger**: starts a workflow when sticky notes are created, updated or deleted, when a comment is added,
  or on any board change. n8n subscribes and unsubscribes by itself and checks the signature of every message.

## Install

n8n → Settings → Community nodes → Install → `n8n-nodes-doshka`.
Without npm access: copy this folder to `~/.n8n/custom/n8n-nodes-doshka` and restart n8n.

## Credentials

Doshka home page → **API keys** → **Create key**. In n8n create **Doshka API** credentials and paste the key (`dk_…`).
The Test button checks it.

## Examples

- Google Sheets / Airtable rows → **Doshka: Sticky Note → Add**: every row becomes a sticky note on a planning board.
- **Doshka Trigger** (Sticky Note Created) → Jira / Trello / Bitrix24: a sticky note on the board becomes a task.
- **Doshka Trigger** (Comment Added) → Telegram / Slack: comments from the board go to the team chat.
- **Doshka: Diagram → Draw** with elements from an AI step: a described process becomes a flowchart.

The trigger needs a public https address of n8n on port 443 (Doshka does not send webhooks to internal networks).
Changes made through the Doshka API do not start the trigger, so a workflow that writes to the same board does not loop.

API documentation: https://doshka-online.ru/en/developers

Source and issues: https://github.com/Shalfei92/doshka-integrations
