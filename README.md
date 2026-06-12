# EA Bot Starter

A Slack AI assistant for executive assistants and their clients. It lives in your Slack workspace and answers questions like:

- *"What did I miss in this channel since yesterday?"*
- *"Summarize this thread"*
- *"What did the client say about the deadline?"* — answered with the actual message quoted
- *"What's still open here?"* — unanswered questions and action items, who owes what
- *"Draft a reply to this"* — you copy, edit, and send it yourself

It **drafts, you send** — the bot never sends anything outside Slack on its own.

## Install (the easy way)

If you use Claude Code, this is the entire setup. Open Claude Code in your workspace and paste:

> Install the EA bot from https://github.com/jopsonaljohnkarl-stack/ea-bot-starter into my project, then walk me through setup.
> Start by reading INSTALL.md in that repo and following it exactly.

Your Claude will copy the bot in, then guide you click-by-click through connecting Slack and Claude (about 20–30 minutes, no coding). It can test everything itself as you go.

## Install (manual)

1. Copy the `bot/` folder into your project (e.g. `projects/ea-bot/`)
2. Follow `SETUP.md` step by step
3. Run `npm run check` — it verifies every credential and tells you in plain English what's wrong

## What's inside

| File | What it is |
|------|-----------|
| `bot/server.js` | The bot: listens to Slack (DMs, @mentions, threads), runs Claude, calls tools |
| `bot/system-prompt.js` | The bot's personality and rules — customize per client via `.env` |
| `bot/tools/slack.js` | The five Slack tools the bot can use |
| `bot/scripts/check.js` | `npm run check` — plain-English setup verification |
| `bot/slack-app-manifest.json` | Paste this at api.slack.com/apps to create the Slack app in one step |
| `SETUP.md` | Step-by-step setup checklist with verification at every step |
| `INSTALL.md` | Runbook for an AI agent installing this into a workspace |
| `.claude/skills/ea-bot-setup/` | Claude Code skill — setup help in every future session |

## Design notes

- **Socket Mode:** the bot connects out to Slack, so it runs on a laptop with no public URL, no webhooks, no deploy. Render deploy (24/7) is an optional last step.
- **Tools auto-load:** any file in `bot/tools/` exporting `{ definitions, handlers }` becomes available to the bot on restart. That's how v2 grows.
- **Costs:** Claude API usage for a small team is typically a few dollars per month. The bot uses prompt caching to keep it down.

## Roadmap (v2 ideas)

- Gmail: read inbox, search, create drafts
- Google Calendar: today's schedule, availability checks
- Scheduled daily digest posted to a channel
- Slack search (needs a user token — left out of v1 to keep setup simple)
