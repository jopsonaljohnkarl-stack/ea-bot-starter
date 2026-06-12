'use strict';

const https = require('https');

function slackGet(path) {
  return new Promise((resolve, reject) => {
    const req = https.get(`https://slack.com/api${path}`, {
      headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` },
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({ ok: false, body }); } });
    });
    req.on('error', reject);
  });
}

function slackPost(apiPath, payload) {
  return new Promise((resolve, reject) => {
    const buf = Buffer.from(JSON.stringify(payload));
    const req = https.request({
      hostname: 'slack.com',
      path: `/api${apiPath}`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
        'Content-Type': 'application/json',
        'Content-Length': buf.length,
      },
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({ ok: false, body }); } });
    });
    req.on('error', reject);
    req.write(buf);
    req.end();
  });
}

// not_in_channel is the most common confusion — translate it for the model
function friendlyError(error) {
  if (error === 'not_in_channel' || error === 'channel_not_found') {
    return `${error} — the bot is not in that channel. Ask the user to run /invite @<bot name> in the channel, then retry.`;
  }
  return error;
}

async function listChannels() {
  const res = await slackGet('/conversations.list?types=public_channel,private_channel&limit=200&exclude_archived=true');
  if (!res.ok) return { error: friendlyError(res.error) };
  return { channels: (res.channels || []).map((c) => ({ id: c.id, name: c.name, is_private: c.is_private, is_member: c.is_member })) };
}

async function getChannelHistory({ channel, limit = 50, oldest }) {
  let path = `/conversations.history?channel=${channel}&limit=${Math.min(limit, 200)}`;
  if (oldest) path += `&oldest=${oldest}`;
  const res = await slackGet(path);
  if (!res.ok) return { error: friendlyError(res.error) };
  return {
    messages: (res.messages || []).map((m) => ({
      ts: m.ts,
      user: m.user,
      text: m.text,
      reply_count: m.reply_count || undefined,
      thread_ts: m.thread_ts || undefined,
    })),
  };
}

async function getThreadReplies({ channel, thread_ts, limit = 100 }) {
  const res = await slackGet(`/conversations.replies?channel=${channel}&ts=${thread_ts}&limit=${Math.min(limit, 200)}`);
  if (!res.ok) return { error: friendlyError(res.error) };
  return { messages: (res.messages || []).map((m) => ({ ts: m.ts, user: m.user, text: m.text })) };
}

async function listUsers() {
  const res = await slackGet('/users.list?limit=200');
  if (!res.ok) return { error: friendlyError(res.error) };
  return {
    users: (res.members || [])
      .filter((u) => !u.deleted && !u.is_bot && u.id !== 'USLACKBOT')
      .map((u) => ({ id: u.id, name: u.profile.display_name || u.real_name || u.name })),
  };
}

async function postMessage({ channel, text, thread_ts }) {
  const payload = { channel, text };
  if (thread_ts) payload.thread_ts = thread_ts;
  const res = await slackPost('/chat.postMessage', payload);
  return res.ok ? { ok: true, ts: res.ts } : { error: friendlyError(res.error) };
}

module.exports = {
  definitions: [
    {
      name: 'slack_list_channels',
      description: 'List all Slack channels visible to the bot. Returns id, name, is_private, and is_member (whether the bot can read it). Use this first when you need to find a channel ID by name.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'slack_get_channel_history',
      description: 'Read recent messages from a Slack channel. Messages with a reply_count have threads — use slack_get_thread_replies to read them. User fields are IDs; use slack_list_users to map IDs to names.',
      input_schema: {
        type: 'object',
        properties: {
          channel: { type: 'string', description: 'Slack channel ID (e.g. C0123ABC)' },
          limit: { type: 'number', description: 'Number of messages to fetch (default 50, max 200)' },
          oldest: { type: 'string', description: 'Only messages after this Unix timestamp (e.g. for "since yesterday")' },
        },
        required: ['channel'],
      },
    },
    {
      name: 'slack_get_thread_replies',
      description: 'Read all replies in a Slack thread, given the channel ID and the thread_ts of the parent message.',
      input_schema: {
        type: 'object',
        properties: {
          channel: { type: 'string', description: 'Slack channel ID' },
          thread_ts: { type: 'string', description: 'Timestamp of the thread parent message' },
          limit: { type: 'number', description: 'Max replies to fetch (default 100, max 200)' },
        },
        required: ['channel', 'thread_ts'],
      },
    },
    {
      name: 'slack_list_users',
      description: 'List workspace members (id + display name). Use this to turn user IDs from channel history into real names before summarizing.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'slack_post_message',
      description: 'Post a message to a Slack channel or thread. Only use when the user explicitly asks you to post somewhere — for client replies, give them a draft instead.',
      input_schema: {
        type: 'object',
        properties: {
          channel: { type: 'string', description: 'Channel ID' },
          text: { type: 'string', description: 'Message text (Slack mrkdwn: *bold*, _italics_)' },
          thread_ts: { type: 'string', description: 'Thread timestamp to reply in a thread (optional)' },
        },
        required: ['channel', 'text'],
      },
    },
  ],
  handlers: {
    slack_list_channels: listChannels,
    slack_get_channel_history: getChannelHistory,
    slack_get_thread_replies: getThreadReplies,
    slack_list_users: listUsers,
    slack_post_message: postMessage,
  },
};
