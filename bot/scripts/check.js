'use strict';

// Setup verification — run with: npm run check
// Tests each credential and prints plain-English pass/fail.

const fs = require('fs');
const path = require('path');
const https = require('https');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
    const m = line.match(/^([^#=\s][^=]*)=(.+)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  });
}

const PASS = '  [PASS]';
const FAIL = '  [FAIL]';
let failures = 0;

function pass(msg) { console.log(`${PASS} ${msg}`); }
function fail(msg, fix) {
  failures++;
  console.log(`${FAIL} ${msg}`);
  if (fix) console.log(`         Fix: ${fix}`);
}

function get(hostname, apiPath, headers) {
  return new Promise((resolve, reject) => {
    const req = https.get({ hostname, path: apiPath, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(body) }); }
        catch { resolve({ status: res.statusCode, json: null, body }); }
      });
    });
    req.on('error', reject);
  });
}

(async () => {
  console.log('\nChecking EA Bot setup...\n');

  // --- 1. Env vars present and look right ---
  console.log('1. Environment file (.env)');
  if (!fs.existsSync(envPath)) {
    fail('.env file not found', 'Copy .env.example to .env and fill in the three values');
  } else {
    pass('.env file exists');
  }

  const bot = process.env.SLACK_BOT_TOKEN || '';
  const appTok = process.env.SLACK_APP_TOKEN || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || '';

  if (!bot) fail('SLACK_BOT_TOKEN is missing', 'Slack app page > OAuth & Permissions > Bot User OAuth Token (starts with xoxb-)');
  else if (!bot.startsWith('xoxb-')) fail('SLACK_BOT_TOKEN does not start with xoxb-', 'You may have copied the wrong token — use the Bot User OAuth Token, not the app token');
  else pass('SLACK_BOT_TOKEN looks right (xoxb-...)');

  if (!appTok) fail('SLACK_APP_TOKEN is missing', 'Slack app page > Basic Information > App-Level Tokens > create one with the connections:write scope (starts with xapp-)');
  else if (!appTok.startsWith('xapp-')) fail('SLACK_APP_TOKEN does not start with xapp-', 'Use the App-Level Token from Basic Information, not the bot token');
  else pass('SLACK_APP_TOKEN looks right (xapp-...)');

  if (!anthropicKey) fail('ANTHROPIC_API_KEY is missing', 'Create one at console.anthropic.com > API Keys (starts with sk-ant-)');
  else if (!anthropicKey.startsWith('sk-ant-')) fail('ANTHROPIC_API_KEY does not start with sk-ant-', 'Copy the full key from console.anthropic.com');
  else pass('ANTHROPIC_API_KEY looks right (sk-ant-...)');

  // --- 2. Slack bot token works ---
  console.log('\n2. Slack connection');
  if (bot) {
    try {
      const res = await get('slack.com', '/api/auth.test', { Authorization: `Bearer ${bot}` });
      if (res.json && res.json.ok) {
        pass(`Connected to Slack workspace "${res.json.team}" as @${res.json.user}`);
      } else {
        fail(`Slack rejected the bot token (${res.json && res.json.error})`, 'Reinstall the app to your workspace (OAuth & Permissions > Reinstall), then copy the new token');
      }
    } catch (e) {
      fail(`Could not reach Slack: ${e.message}`, 'Check your internet connection');
    }

    // Channel visibility — warns rather than fails, since DMs work regardless
    try {
      const res = await get('slack.com', '/api/conversations.list?types=public_channel,private_channel&limit=200&exclude_archived=true', { Authorization: `Bearer ${bot}` });
      if (res.json && res.json.ok) {
        const member = (res.json.channels || []).filter((c) => c.is_member);
        if (member.length === 0) {
          console.log('  [NOTE] The bot is not in any channels yet. DMs will work now; for channels, run /invite @<bot name> in each channel you want it to read.');
        } else {
          pass(`Bot is a member of ${member.length} channel(s): ${member.slice(0, 5).map((c) => '#' + c.name).join(', ')}${member.length > 5 ? ', ...' : ''}`);
        }
      } else {
        fail(`Could not list channels (${res.json && res.json.error})`, 'The app may be missing scopes — recreate it from slack-app-manifest.json and reinstall');
      }
    } catch (e) {
      fail(`Could not list channels: ${e.message}`);
    }
  } else {
    console.log('  (skipped — no bot token)');
  }

  // --- 3. Anthropic key works ---
  console.log('\n3. Claude (Anthropic) connection');
  if (anthropicKey) {
    try {
      const res = await get('api.anthropic.com', '/v1/models', {
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
      });
      if (res.status === 200) {
        pass('Anthropic API key is valid');
      } else if (res.status === 401) {
        fail('Anthropic rejected the API key', 'The key is wrong or was revoked — create a new one at console.anthropic.com');
      } else {
        fail(`Unexpected response from Anthropic (HTTP ${res.status})`, 'Check console.anthropic.com — your account may need billing set up');
      }
    } catch (e) {
      fail(`Could not reach Anthropic: ${e.message}`, 'Check your internet connection');
    }
  } else {
    console.log('  (skipped — no API key)');
  }

  // --- Result ---
  console.log('');
  if (failures === 0) {
    console.log('All checks passed. Start the bot with: npm start');
    console.log('Then open Slack and send the bot a DM saying "hello".\n');
  } else {
    console.log(`${failures} problem(s) found — fix the items above and run "npm run check" again.\n`);
    process.exit(1);
  }
})();
