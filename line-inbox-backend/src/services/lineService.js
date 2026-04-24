const line = require('@line/bot-sdk');
const db = require('../../config/db');

// Cache Line clients per channel_id to avoid recreating them on every request
const clientCache = new Map();

function getClient(oa) {
  if (!clientCache.has(oa.channel_id)) {
    clientCache.set(
      oa.channel_id,
      new line.messagingApi.MessagingApiClient({
        channelAccessToken: oa.access_token,
      })
    );
  }
  return clientCache.get(oa.channel_id);
}

// Invalidate cache when an OA's token is updated
function invalidateClient(channelId) {
  clientCache.delete(channelId);
}

/**
 * Verify Line signature for a given OA's channel secret.
 * Returns true if valid.
 */
function verifySignature(channelSecret, body, signature) {
  return line.validateSignature(body, channelSecret, signature);
}

/**
 * Reply to a message using the reply token (free, must use within 30s of webhook).
 */
async function replyMessage(oa, replyToken, text) {
  const client = getClient(oa);
  return client.replyMessage({
    replyToken,
    messages: [{ type: 'text', text }],
  });
}

/**
 * Push a message to a user (costs a message credit).
 * Use this when there's no reply token available.
 */
async function pushMessage(oa, lineUserId, text) {
  const client = getClient(oa);
  return client.pushMessage({
    to: lineUserId,
    messages: [{ type: 'text', text }],
  });
}

/**
 * Fetch Line user profile (display name + avatar).
 */
async function getUserProfile(oa, lineUserId) {
  try {
    const client = getClient(oa);
    return await client.getProfile(lineUserId);
  } catch {
    return { displayName: 'Unknown User', pictureUrl: null };
  }
}

module.exports = { verifySignature, replyMessage, pushMessage, getUserProfile, invalidateClient };
