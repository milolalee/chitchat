// src/controllers/webhookController.js
// รับ webhook event จาก Line และส่งต่อข้อมูลผ่าน WebSocket
const db = require('../../config/db');
const lineService = require('../services/lineService');
const conversationService = require('../services/conversationService');
const ws = require('../utils/websocket');

/**
 * POST /api/webhook/:channelId
 * Line ส่ง event มาที่ URL นี้ทุกครั้งที่มีข้อความใหม่
 */
async function handleWebhook(req, res) {
  const { channelId } = req.params;
  const signature = req.headers['x-line-signature'];

  // 1. หา OA account จาก channelId
  const { rows } = await db.query(
    'SELECT * FROM oa_accounts WHERE channel_id = $1 AND is_active = true',
    [channelId]
  );
  if (!rows.length) return res.status(404).json({ message: 'OA not found' });
  const oa = rows[0];

  // 2. ตรวจสอบ signature (ป้องกัน request ปลอม)
  const rawBody = JSON.stringify(req.body); // ต้องใช้ raw body สำหรับ verify
  if (!lineService.verifySignature(oa.channel_secret, rawBody, signature)) {
    return res.status(401).json({ message: 'Invalid signature' });
  }

  // 3. ตอบ 200 กลับ Line ก่อนทันที (Line timeout 30s)
  res.status(200).json({ status: 'ok' });

  // 4. Process events แบบ async
  const events = req.body.events || [];
  for (const event of events) {
    await processEvent(oa, event).catch((err) =>
      console.error(`[Webhook] Error processing event:`, err.message)
    );
  }
}

async function processEvent(oa, event) {
  if (event.type !== 'message') return; // รองรับแค่ message event ก่อน
  if (event.source.type !== 'user') return; // รองรับแค่ 1:1 chat

  const lineUserId = event.source.userId;

  // ดึง profile ของ user จาก Line
  const profile = await lineService.getUserProfile(oa, lineUserId);

  // upsert conversation
  const conv = await conversationService.upsertConversation(oa.id, lineUserId, profile);

  // บันทึก message
  let content = '';
  let messageType = event.message.type;

  if (messageType === 'text') {
    content = event.message.text;
  } else if (messageType === 'image') {
    content = '[รูปภาพ]';
  } else if (messageType === 'sticker') {
    content = '[สติกเกอร์]';
  } else if (messageType === 'location') {
    content = `[ตำแหน่ง: ${event.message.title || 'ไม่ระบุ'}]`;
  } else {
    content = `[${messageType}]`;
  }

  const message = await conversationService.saveInboundMessage(conv.id, {
    content,
    messageType,
    lineMessageId: event.message.id,
    replyToken: event.replyToken,
  });

  // ดึง conversation ใหม่พร้อม oa_name สำหรับส่งไปยัง frontend
  const { rows } = await db.query(
    `SELECT c.*, oa.name AS oa_name, oa.color AS oa_color
     FROM conversations c
     JOIN oa_accounts oa ON oa.id = c.oa_id
     WHERE c.id = $1`,
    [conv.id]
  );
  const updatedConv = rows[0];

  // Broadcast ไปยัง frontend ผ่าน WebSocket
  ws.broadcast({
    type: 'new_message',
    oa_id: oa.id,
    conversation_id: conv.id,
    conversation: updatedConv,
    message: { ...message, agent_name: null },
  });

  // ถ้า conversation ใหม่ ส่ง event แยก
  if (conv.created_at === conv.last_message_at) {
    ws.broadcast({
      type: 'new_conversation',
      oa_id: oa.id,
      conversation: updatedConv,
    });
  }
}

module.exports = { handleWebhook };
