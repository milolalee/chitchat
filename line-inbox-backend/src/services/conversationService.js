const db = require('../../config/db');

/**
 * Find or create a conversation for a given OA + Line user.
 * Upserts display_name and picture_url from Line profile.
 */
async function upsertConversation(oaId, lineUserId, profile = {}) {
  const { rows } = await db.query(
    `INSERT INTO conversations (oa_id, line_user_id, display_name, picture_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (oa_id, line_user_id)
     DO UPDATE SET
       display_name = COALESCE($3, conversations.display_name),
       picture_url  = COALESCE($4, conversations.picture_url)
     RETURNING *`,
    [oaId, lineUserId, profile.displayName || null, profile.pictureUrl || null]
  );
  return rows[0];
}

/**
 * Save an inbound message from a Line user.
 */
async function saveInboundMessage(conversationId, { content, messageType, lineMessageId, replyToken }) {
  const { rows } = await db.query(
    `INSERT INTO messages (conversation_id, direction, message_type, content, line_message_id, reply_token)
     VALUES ($1, 'inbound', $2, $3, $4, $5)
     RETURNING *`,
    [conversationId, messageType || 'text', content, lineMessageId, replyToken]
  );

  await db.query(
    `UPDATE conversations
     SET unread_count = unread_count + 1,
         last_message = $1,
         last_message_at = NOW(),
         status = CASE WHEN status = 'closed' THEN 'open' ELSE status END
     WHERE id = $2`,
    [content, conversationId]
  );

  return rows[0];
}

/**
 * Save an outbound message sent by an agent.
 */
async function saveOutboundMessage(conversationId, agentId, content) {
  const { rows } = await db.query(
    `INSERT INTO messages (conversation_id, direction, message_type, content, sent_by_agent_id, is_read)
     VALUES ($1, 'outbound', 'text', $2, $3, true)
     RETURNING *`,
    [conversationId, content, agentId]
  );

  await db.query(
    `UPDATE conversations
     SET last_message = $1, last_message_at = NOW()
     WHERE id = $2`,
    [content, conversationId]
  );

  return rows[0];
}

/**
 * List conversations with optional filters.
 */
async function listConversations({ oaIds, status, agentId, limit = 50, offset = 0 } = {}) {
  const conditions = [];
  const params = [];
  let i = 1;

  if (oaIds && oaIds.length > 0) {
    conditions.push(`c.oa_id = ANY($${i++})`);
    params.push(oaIds);
  }
  if (status) {
    conditions.push(`c.status = $${i++}`);
    params.push(status);
  }
  if (agentId) {
    conditions.push(`c.assigned_agent_id = $${i++}`);
    params.push(agentId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  params.push(limit, offset);

  const { rows } = await db.query(
    `SELECT
       c.*,
       oa.name        AS oa_name,
       oa.color       AS oa_color,
       ag.name        AS agent_name
     FROM conversations c
     JOIN oa_accounts oa ON oa.id = c.oa_id
     LEFT JOIN agents ag ON ag.id = c.assigned_agent_id
     ${where}
     ORDER BY c.last_message_at DESC
     LIMIT $${i++} OFFSET $${i}`,
    params
  );
  return rows;
}

/**
 * Get messages for a conversation (paginated, newest last).
 */
async function getMessages(conversationId, { limit = 50, before } = {}) {
  const params = [conversationId, limit];
  const beforeClause = before ? `AND m.id < $3` : '';
  if (before) params.push(before);

  const { rows } = await db.query(
    `SELECT m.*, ag.name AS agent_name
     FROM messages m
     LEFT JOIN agents ag ON ag.id = m.sent_by_agent_id
     WHERE m.conversation_id = $1 ${beforeClause}
     ORDER BY m.created_at ASC
     LIMIT $2`,
    params
  );

  // Mark as read
  await db.query(
    `UPDATE messages SET is_read = true WHERE conversation_id = $1 AND direction = 'inbound' AND is_read = false`,
    [conversationId]
  );
  await db.query(
    `UPDATE conversations SET unread_count = 0 WHERE id = $1`,
    [conversationId]
  );

  return rows;
}

/**
 * Assign a conversation to an agent.
 */
async function assignAgent(conversationId, agentId) {
  const { rows } = await db.query(
    `UPDATE conversations SET assigned_agent_id = $1 WHERE id = $2 RETURNING *`,
    [agentId, conversationId]
  );
  return rows[0];
}

/**
 * Update conversation status (open / pending / closed).
 */
async function updateStatus(conversationId, status) {
  const { rows } = await db.query(
    `UPDATE conversations SET status = $1 WHERE id = $2 RETURNING *`,
    [status, conversationId]
  );
  return rows[0];
}

module.exports = {
  upsertConversation,
  saveInboundMessage,
  saveOutboundMessage,
  listConversations,
  getMessages,
  assignAgent,
  updateStatus,
};
