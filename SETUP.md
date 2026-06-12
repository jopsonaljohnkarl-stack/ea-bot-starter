# EA Bot — Setup Guide

Follow these steps in order. Each step ends with a **Verify** line — confirm it before moving on.

Time required: about 20–30 minutes. No coding involved.

---

## What you need before starting

- [ ] **Node.js 18 or newer** installed — check with `node --version`. If missing: https://nodejs.org (download the LTS version)
- [ ] **Admin access to your Slack workspace** (you need permission to install apps)
- [ ] **An Anthropic account with billing set up** — https://console.anthropic.com (the bot's "brain"; typical usage costs a few dollars per month)

---

## Step 1 — Create the Slack app (5 min)

1. Open https://api.slack.com/apps and click **Create New App**
2. Choose **From a manifest**
3. Pick your workspace
4. When asked for the manifest, select **JSON** and paste the full contents of `slack-app-manifest.json` (in this folder)
5. Click **Next**, then **Create**
6. Tip: before creating, you can edit `"name": "EA Bot"` in the manifest to whatever you want the bot called

**Verify:** you land on the app's settings page and the left sidebar shows "Basic Information".

## Step 2 — Install the app and collect the two Slack tokens (5 min)

1. On the app page, go to **OAuth & Permissions** (left sidebar) → click **Install to Workspace** → **Allow**
2. Still on that page: copy the **Bot User OAuth Token** (starts with `xoxb-`) — this is your `SLACK_BOT_TOKEN`
3. Go to **Basic Information** → scroll to **App-Level Tokens** → **Generate Token and Scopes**
   - Name: `socket`
   - Add scope: `connections:write`
   - Click **Generate**
4. Copy the token (starts with `xapp-`) — this is your `SLACK_APP_TOKEN`

**Verify:** you have two tokens saved somewhere temporary — one `xoxb-...` and one `xapp-...`.

## Step 3 — Get your Anthropic API key (3 min)

1. Go to https://console.anthropic.com → **API Keys** → **Create Key**
2. Copy the key (starts with `sk-ant-`) — you can only see it once
3. Make sure billing is set up (Settings → Billing) — without it, the bot can't respond

**Verify:** you have a key starting with `sk-ant-`.

## Step 4 — Configure the bot (2 min)

1. In this folder, copy `.env.example` to a new file named `.env`
2. Fill in the three values from steps 2 and 3
3. Optional: set `BOT_NAME`, `COMPANY_NAME`, and `TIMEZONE` (e.g. `Asia/Manila`) to personalize the bot

**Verify:** `.env` exists and has no `...` placeholders left in the three required lines.

## Step 5 — Install and check (3 min)

In a terminal, from this folder:

```
npm install
npm run check
```

The check tests each credential and tells you in plain English what's wrong if anything fails.

**Verify:** the check prints "All checks passed."

## Step 6 — Start the bot and say hello (2 min)

```
npm start
```

Leave that running. In Slack:

1. Find the bot under **Apps** in the left sidebar (search for its name)
2. Send it a DM: `hello`

**Verify:** the bot replies in the DM.

## Step 7 — Invite it to a channel and try the real thing

In any channel you want the bot to read, type:

```
/invite @EA Bot
```

(using whatever name you gave it). Then try:

- `@EA Bot what did I miss in this channel this week?`
- `@EA Bot summarize this thread` (as a reply inside a thread)
- `@EA Bot draft a reply to the last question here`

**Verify:** the bot answers with real content from the channel.

---

## Step 8 (optional) — Run it 24/7

While `npm start` runs on your computer, the bot is alive; when you close the terminal, it goes offline. That's fine for testing. To keep it always on, deploy to Render (free tier works):

1. Push this folder to a private GitHub repo
2. Go to https://render.com → **New** → **Web Service** → connect the repo
3. Render reads `render.yaml` automatically; when prompted, paste the three values from your `.env` as environment variables
4. Deploy. Once live, stop the local `npm start` — Slack only allows the same app connected from a few places at once, and you want one clean instance

**Verify:** with nothing running on your computer, the bot still replies to a DM.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| Bot doesn't reply to DMs | Bot not running, or wrong tokens | Is `npm start` still running? Run `npm run check` |
| "not_in_channel" or silence in a channel | Bot wasn't invited | `/invite @EA Bot` in that channel |
| Bot replies "rate limit hit" | Too many requests in one minute | Wait 30 seconds; if frequent, upgrade your Anthropic tier |
| `invalid_auth` in check | Token copied wrong or app reinstalled | Re-copy tokens from the Slack app page into `.env` |
| Check fails on Anthropic with HTTP 4xx | Billing not set up | console.anthropic.com → Settings → Billing |
| Bot gives confused answers in an old conversation | Stale conversation memory | DM or reply `reset` to clear that conversation |
