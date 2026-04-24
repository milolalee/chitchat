// src/routes/index.js
const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const conversationService = require('../services/conversationService');
const lineService = require('../services/lineService');
const ws = require('../utils/websocket');
const { handleWebhook } = require('../controllers/webhookController');
const crypto = require('crypto');

// ── Auth (simple JWT-lite for demo — swap in bcrypt+JWT in production) ──
router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const { rows } = await db.query('SELECT * FROM agents WHERE email = $1', [email]);
    if (!rows.length) return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    const agent = rows[0];
    // NOTE: In production, use bcrypt.compare. Here we do SHA-256 for simplicity.
    const hash = crypto.createHash('sha256').update(password).digest('hex');
    if (hash !== agent.password_hash) return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    const token = Buffer.from(`${agent.id}:${Date.now()}`).toString('base64');
    const { password_hash, ...safeAgent } = agent;
    res.json({ token, agent: safeAgent });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Webhook (no auth — verified by Line signature) ──
router.post('/webhook/:channelId', express.raw({ type: 'application/json' }), handleWebhook);

// ── Simple auth middleware ──
function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ message: 'Unauthorized' });
  // In production: verify JWT. Here we trust the token for demo.
  next();
}
router.use(authMiddleware);

// ── OA Accounts ──
router.get('/oa', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT id, name, channel_id, picture_url, color, is_active, created_at FROM oa_accounts ORDER BY name');
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post('/oa', async (req, res) => {
  try {
    const { name, channel_id, channel_secret, access_token, color } = req.body;
    const { rows } = await db.query(
      `INSERT INTO oa_accounts (name, channel_id, channel_secret, access_token, color)
       VALUES ($1,$2,$3,$4,$5) RETURNING id, name, channel_id, color, is_active, created_at`,
      [name, channel_id, channel_secret, access_token, color || '#185FA5']
    );
    res.status(201).json(rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/oa/:id', async (req, res) => {
  try {
    const { name, channel_secret, access_token, color, is_active } = req.body;
    const { rows } = await db.query(
      `UPDATE oa_accounts SET
         name = COALESCE($1, name),
         channel_secret = COALESCE($2, channel_secret),
         access_token = COALESCE($3, access_token),
         color = COALESCE($4, color),
         is_active = COALESCE($5, is_active)
       WHERE id = $6
       RETURNING id, name, channel_id, color, is_active`,
      [name, channel_secret, access_token, color, is_active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Not found' });
    lineService.invalidateClient(rows[0].channel_id);
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.delete('/oa/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM oa_accounts WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Conversations ──
router.get('/conversations', async (req, res) => {
  try {
    const { oa_ids, status, agent_id, limit, offset } = req.query;
    const conversations = await conversationService.listConversations({
      oaIds: oa_ids ? String(oa_ids).split(',').map(Number) : undefined,
      status,
      agentId: agent_id ? Number(agent_id) : undefined,
      limit: limit ? Number(limit) : 50,
      offset: offset ? Number(offset) : 0,
    });
    res.json(conversations);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get('/conversations/:id/messages', async (req, res) => {
  try {
    const messages = await conversationService.getMessages(Number(req.params.id), {
      limit: req.query.limit ? Number(req.query.limit) : 50,
      before: req.query.before ? Number(req.query.before) : undefined,
    });
    res.json(messages);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post('/conversations/:id/messages', async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ message: 'text is required' });

    // Get conversation + OA info
    const { rows } = await db.query(
      'SELECT c.*, oa.channel_id, oa.access_token, oa.channel_secret FROM conversations c JOIN oa_accounts oa ON oa.id = c.oa_id WHERE c.id = $1',
      [convId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Conversation not found' });
    const conv = rows[0];

    // ดึง reply token ล่าสุดที่ยังไม่ได้ใช้ (อายุ 30 วินาที)
    const { rows: tokenRows } = await db.query(
      `SELECT reply_token FROM messages
       WHERE conversation_id = $1
         AND direction = 'inbound'
         AND reply_token IS NOT NULL
         AND created_at > NOW() - INTERVAL '29 seconds'
       ORDER BY created_at DESC LIMIT 1`,
      [convId]
    );

    const oa = { channel_id: conv.channel_id, access_token: conv.access_token };

    if (tokenRows.length) {
      await lineService.replyMessage(oa, tokenRows[0].reply_token, text.trim());
      // ลบ token เพื่อไม่ใช้ซ้ำ
      await db.query(
        `UPDATE messages SET reply_token = NULL WHERE conversation_id = $1 AND reply_token = $2`,
        [convId, tokenRows[0].reply_token]
      );
    } else {
      await lineService.pushMessage(oa, conv.line_user_id, text.trim());
    }

    // TODO: get real agent ID from token
    const agentId = null;
    const message = await conversationService.saveOutboundMessage(convId, agentId, text.trim());

    // Broadcast
    ws.broadcast({ type: 'new_message', oa_id: conv.oa_id, conversation_id: convId, message });

    res.status(201).json(message);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/conversations/:id/assign', async (req, res) => {
  try {
    const updated = await conversationService.assignAgent(Number(req.params.id), req.body.agent_id || null);
    ws.broadcast({ type: 'conversation_updated', conversation: updated });
    res.json(updated);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/conversations/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['open', 'pending', 'closed'].includes(status)) return res.status(400).json({ message: 'Invalid status' });
    const updated = await conversationService.updateStatus(Number(req.params.id), status);
    ws.broadcast({ type: 'conversation_updated', conversation: updated });
    res.json(updated);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ── Agents ──
router.get('/agents', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT id, name, email, role, is_online FROM agents ORDER BY name');
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
