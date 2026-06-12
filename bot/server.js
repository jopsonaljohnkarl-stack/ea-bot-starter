'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

// Load .env from this folder
const envPath = path.resolve(__dirname, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
    const m = line.match(/^([^#=\s][^=]*)=(.+)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  });
}

const { App } = require('@slack/bolt');
const Anthropic = require('@anthropic-ai/sdk');
const { buildSystemPrompt } = require('./system-prompt');

const PORT = process.env.PORT || 3001;

// ---------------------------------------------------------------------------
// Tool registry — auto-discovers all files in ./tools/
// Drop a new tools/xyz.js and it's live on next restart, no changes needed here
// ---------------------------------------------------------------------------

const ALL_TOOLS = [];
const HANDLERS = {};
fs.readdirSync(path.join(__dirname, 'tools'))
  .filter((f) => f.endsWith('.js'))
  .forEach((f) => {
    const mod = require(`./tools/${f}`);
    if (Array.isArray(mod.definitions)) ALL_TOOLS.push(...mod.definitions);
    if (mod.handlers && typeof mod.handlers === 'object') Object.assign(HANDLERS, mod.handlers);
    console.log(`Loaded tool module: ${f} (${(mod.definitions || []).length} tools)`);
  });

// ---------------------------------------------------------------------------
// Anthropic client
// ---------------------------------------------------------------------------

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const SYSTEM_PROMPT = buildSystemPrompt();
const CACHED_SYSTEM = [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }];

// conversation history per thread (keyed by channel+thread_ts, or channel for DMs)
const conversations = new Map();

function getConvKey(channel, thread_ts) {
  return thread_ts ? `${channel}:${thread_ts}` : channel;
}

// Download a Slack-hosted file using the bot token (files are auth-gated)
function downloadSlackFile(urlPrivate) {
  return new Promise((resolve, reject) => {
    const https = require('https');
    const url = new URL(urlPrivate);
    const opts = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` },
    };
    https.get(opts, (res) => {
      const collect = (r) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => resolve(Buffer.concat(chunks)));
      };
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        https.get(res.headers.location, collect).on('error', reject);
      } else {
        collect(res);
      }
    }).on('error', reject);
  });
}

// Build a user content block — text plus any image/PDF attachments
async function buildUserContent(text, files) {
  const blocks = [{ type: 'text', text: text || '(no text)' }];
  const supported = (files || []).filter((f) => f.mimetype && (f.mimetype.startsWith('image/') || f.mimetype === 'application/pdf'));

  for (const file of supported) {
    try {
      const buf = await downloadSlackFile(file.url_private);
      const isPdf = file.mimetype === 'application/pdf';
      blocks.push(isPdf
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } }
        : { type: 'image', source: { type: 'base64', media_type: file.mimetype, data: buf.toString('base64') } }
      );
    } catch (e) {
      console.error('File download failed:', file.url_private, e.message);
      blocks.push({ type: 'text', text: `[File could not be loaded: ${file.name || file.id}]` });
    }
  }
  return blocks.length === 1 && !supported.length ? text : blocks;
}

async function runAgent(userContent, convKey) {
  // "reset" command clears stale history for this conversation
  const rawText = typeof userContent === 'string' ? userContent : (userContent.find((b) => b.type === 'text') || {}).text || '';
  if (rawText.trim().toLowerCase() === 'reset') {
    conversations.delete(convKey);
    return 'Conversation reset. Start fresh.';
  }

  const history = conversations.get(convKey) || [];
  history.push({ role: 'user', content: userContent });

  const messages = [...history];
  let finalText = '';

  const LOOP_DEADLINE = Date.now() + 5 * 60 * 1000; // 5-minute hard cap

  try {
    // agentic loop — keep calling until no more tool_use
    while (true) {
      if (Date.now() > LOOP_DEADLINE) {
        finalText = 'That took too long to complete — the task may be partially done. Ask me to continue if needed.';
        break;
      }

      let response;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          response = await anthropic.messages.create({
            model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
            max_tokens: 2048,
            system: CACHED_SYSTEM,
            tools: ALL_TOOLS.map((t, i) => i === ALL_TOOLS.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t),
            messages,
          });
          break;
        } catch (e) {
          const isOverloaded = e.status === 529 || (e.message && e.message.includes('overloaded'));
          const isRateLimit = e.status === 429;
          if (isOverloaded && attempt < 3) {
            await new Promise((r) => setTimeout(r, (attempt + 1) * 8000));
            continue;
          }
          if (isRateLimit && attempt < 1) {
            await new Promise((r) => setTimeout(r, 8000));
            continue;
          }
          throw e;
        }
      }

      messages.push({ role: 'assistant', content: response.content });

      const toolUseBlocks = response.content.filter((b) => b.type === 'tool_use');

      // end_turn or max_tokens with no pending tool calls → done
      if (response.stop_reason === 'end_turn' || (response.stop_reason === 'max_tokens' && toolUseBlocks.length === 0)) {
        finalText = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
        break;
      }

      // tool_use → run tools and continue the loop
      if (toolUseBlocks.length > 0) {
        const toolResults = await Promise.all(toolUseBlocks.map(async (block) => {
          const handler = HANDLERS[block.name];
          let result;
          try {
            result = handler ? await handler(block.input) : { error: `Unknown tool: ${block.name}` };
          } catch (e) {
            result = { error: e.message };
          }
          return { type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) };
        }));
        messages.push({ role: 'user', content: toolResults });
        continue;
      }

      break;
    }

    // persist last 20 turns to keep context manageable
    conversations.set(convKey, messages.slice(-20));
  } catch (e) {
    conversations.delete(convKey);
    if (e.status === 429) {
      return 'Rate limit hit — too many requests this minute. Wait 30 seconds and try again.';
    }
    if (e.status === 401) {
      return 'My Anthropic API key is invalid or expired. Ask whoever set me up to run `npm run check`.';
    }
    throw e;
  }

  return finalText || '(no response)';
}

// ---------------------------------------------------------------------------
// Slack Bolt app — Socket Mode (no public URL or signing secret needed)
// ---------------------------------------------------------------------------

// Deduplicate Slack event retries — track processed event IDs for 5 min
const processedEvents = new Map();
function isDuplicate(eventId) {
  if (!eventId) return false;
  if (processedEvents.has(eventId)) return true;
  processedEvents.set(eventId, Date.now());
  const cutoff = Date.now() - 5 * 60 * 1000;
  for (const [k, v] of processedEvents) if (v < cutoff) processedEvents.delete(k);
  return false;
}

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

async function resolveDisplayName(client, userId) {
  try {
    const res = await client.users.info({ user: userId });
    return res.user && (res.user.profile.display_name || res.user.real_name || res.user.name) || userId;
  } catch {
    return userId;
  }
}

function withContext(text, displayName, threadTs, channel) {
  const parts = [`[Requester: ${displayName}]`];
  if (channel) parts.push(`[Slack Channel: ${channel}]`);
  if (threadTs) parts.push(`[Slack Thread TS: ${threadTs}]`);
  return `${parts.join(' ')}\n${text}`;
}

// DMs and thread follow-ups
app.event('message', async ({ event, say, client }) => {
  if (event.bot_id || (event.subtype && event.subtype !== 'file_share')) return;

  // Thread follow-ups in channels — only when the bot is already in that conversation
  if (event.thread_ts && event.channel_type !== 'im') {
    const threadKey = getConvKey(event.channel, event.thread_ts);
    if (!conversations.has(threadKey)) return;
    if (isDuplicate(event.client_msg_id || event.ts)) return;
    try {
      const displayName = await resolveDisplayName(client, event.user);
      const contextText = withContext(event.text || '', displayName, event.thread_ts, event.channel);
      const userContent = await buildUserContent(contextText, event.files);
      const reply = await runAgent(userContent, threadKey);
      await say({ text: reply, thread_ts: event.thread_ts });
    } catch (e) {
      console.error('Thread follow-up error:', e);
      await say({ text: `Error: ${e.message}`, thread_ts: event.thread_ts });
    }
    return;
  }

  // Only handle DMs — channel @mentions are handled by app_mention
  if (event.channel_type !== 'im') return;

  if (isDuplicate(event.client_msg_id || event.ts)) return;

  const convKey = getConvKey(event.channel, null);
  try {
    const displayName = await resolveDisplayName(client, event.user);
    const text = withContext(event.text || '', displayName, event.ts, event.channel);
    const userContent = await buildUserContent(text, event.files);
    const reply = await runAgent(userContent, convKey);
    await say({ text: reply, thread_ts: event.ts });
  } catch (e) {
    console.error('DM handler error:', e);
    await say({ text: `Error: ${e.message}` });
  }
});

// @mentions in channels
app.event('app_mention', async ({ event, say, client }) => {
  if (isDuplicate(event.client_msg_id || event.ts)) return;
  const text = (event.text || '').replace(/<@[A-Z0-9]+>/g, '').trim();
  const convKey = getConvKey(event.channel, event.thread_ts || event.ts);
  try {
    const displayName = await resolveDisplayName(client, event.user);
    const contextText = withContext(text, displayName, event.thread_ts || event.ts, event.channel);
    const userContent = await buildUserContent(contextText, event.files);
    const reply = await runAgent(userContent, convKey);
    await say({ text: reply, thread_ts: event.thread_ts || event.ts });
  } catch (e) {
    console.error('Mention handler error:', e);
    await say({ text: `Error: ${e.message}`, thread_ts: event.thread_ts || event.ts });
  }
});

// ---------------------------------------------------------------------------
// Start — plus a tiny health endpoint so hosts like Render see an open port
// ---------------------------------------------------------------------------

(async () => {
  await app.start();
  http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ts: new Date().toISOString() }));
  }).listen(PORT);
  console.log(`ea-bot running (Socket Mode) — health on port ${PORT}`);
  console.log(`Env: SLACK_BOT_TOKEN=${process.env.SLACK_BOT_TOKEN ? 'set' : 'MISSING'} | SLACK_APP_TOKEN=${process.env.SLACK_APP_TOKEN ? 'set' : 'MISSING'} | ANTHROPIC_API_KEY=${process.env.ANTHROPIC_API_KEY ? 'set' : 'MISSING'}`);
})();
