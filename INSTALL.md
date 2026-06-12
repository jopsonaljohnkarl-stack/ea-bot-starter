# INSTALL.md — Instructions for the Installing Agent

> **You are an AI coding agent (e.g. Claude Code) installing the EA Bot starter into the user's workspace.** Follow this runbook exactly. The user is non-technical — explain each step in plain language, never assume jargon is understood, and verify every step before moving to the next.

## What this is

A Slack AI assistant bot: one Node.js server that receives Slack messages (DMs, @mentions, thread replies) and answers using Claude with five Slack tools (list channels, read history, read threads, list users, post message). Slack-only v1 — no email or calendar yet.

## Installation steps

1. **Ask the user where to install** if their workspace layout isn't obvious. Default: `projects/ea-bot/` inside their workspace root.

2. **Copy the `bot/` folder contents** from this repository into that destination. Exclude nothing — all files are needed (`server.js`, `system-prompt.js`, `tools/`, `scripts/`, `package.json`, `.env.example`, `slack-app-manifest.json`, `render.yaml`, `.gitignore`). Also copy `SETUP.md` from the repository root into the same destination, so setup instructions live next to the bot.

3. **Copy the setup skill** from `.claude/skills/ea-bot-setup/` in this repository into the user's workspace at `.claude/skills/ea-bot-setup/`. This makes setup help available in every future session.

4. **Protect secrets.** Verify the user's workspace `.gitignore` (or the bot folder's own `.gitignore`) covers `.env` and `node_modules/`. If the workspace has no git repo, skip this but mention that `.env` must never be shared or uploaded anywhere.

5. **Update the skill's path reference.** Open the copied `ea-bot-setup/SKILL.md` and set the "Bot location" line to the actual install path from step 1.

6. **Start setup.** Tell the user: "The bot is installed. I'll now walk you through connecting it to Slack — about 20 minutes, no coding." Then follow `SETUP.md` (now in the bot folder) step by step:
   - Present ONE step at a time, in your own plain words.
   - After each step, run its **Verify** line yourself where possible (e.g. run `npm run check`, read `.env` to confirm placeholders are gone — but never echo token values back into the chat).
   - The user must do the browser steps (Slack app creation, Anthropic key) — give them click-by-click guidance and wait for them to paste results.

7. **Confirm success.** Setup is complete when `npm run check` passes and the user confirms the bot replied to a DM. Suggest the three demo asks from SETUP.md step 7 as the first real test.

## Rules for the installing agent

- Never print, log, or repeat the user's tokens or API keys. When they paste a token, put it straight into `.env` and confirm with "saved" only.
- Never commit `.env` to git.
- If a step fails, diagnose using the Troubleshooting table in SETUP.md before improvising.
- Do not modify `server.js` or `tools/slack.js` during install. Customization (bot name, company, timezone) belongs in `.env`.
- If the user asks for capabilities beyond Slack (email, calendar), note it as "v2 — coming later" rather than attempting to build it now.
