---
name: ea-bot-setup
description: Set up, troubleshoot, or customize the EA Bot (Slack AI assistant). Trigger phrases - "set up the ea bot", "ea bot setup", "the bot isn't replying", "customize the bot", "deploy the bot", "resume setting up the bot".
---

# Skill: EA Bot Setup

## What the EA Bot is

A Slack AI assistant for executive assistants and their clients. One Node.js server (Socket Mode — no public URL needed) that answers DMs, @mentions, and thread replies using Claude with five Slack tools: list channels, read channel history, read thread replies, list users, post message.

What it's for: channel catch-ups ("what did I miss?"), thread summaries, answering from history with quotes, listing open action items, drafting replies (human sends).

**Bot location:** `projects/ea-bot/` (update this line if installed elsewhere)

## How to run setup

Follow `SETUP.md` in the bot folder, one step at a time. The user is non-technical:

- Explain each step in plain language before doing it. Browser steps (Slack app creation, Anthropic console) are theirs — give click-by-click guidance.
- Run each step's **Verify** line yourself where possible. The key command is `npm run check` (from the bot folder) — it tests all three credentials with plain-English pass/fail.
- **Never echo tokens or API keys back in chat.** When the user pastes one, write it to `.env` and reply "saved".
- Setup is done when `npm run check` passes and the bot answers a DM.

## Quick reference

| Task | Command (from the bot folder) |
|------|------|
| Verify all credentials | `npm run check` |
| Start the bot | `npm start` |
| Clear a stuck conversation | user DMs/replies `reset` to the bot |
| Customize name/company/timezone | edit `.env` (`BOT_NAME`, `COMPANY_NAME`, `TIMEZONE`), restart |
| Change bot behavior/rules | edit `system-prompt.js`, restart |
| Add a new tool | drop a file in `tools/` exporting `{ definitions, handlers }`, restart |

## Troubleshooting

Use the Troubleshooting table at the bottom of `SETUP.md` first. The three most common issues:

1. **Bot silent in a channel** → it was never invited: `/invite @<bot name>` in that channel.
2. **Bot silent everywhere** → `npm start` not running, or tokens wrong → run `npm run check`.
3. **`invalid_auth`** → app was reinstalled and tokens rotated → re-copy both Slack tokens into `.env`.

## Boundaries

- v1 is Slack-only. If the user asks for email or calendar: that's v2 — don't build it ad hoc inside this bot without a plan.
- The bot drafts external replies; humans send them. Don't weaken this rule in `system-prompt.js` without the user explicitly deciding to.
