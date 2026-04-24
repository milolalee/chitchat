import { useState, useEffect, useRef, useCallback } from 'react';
import dayjs from 'dayjs';
import * as api from '../services/api';
import { useAuth } from '../context/AuthContext';

function Bubble({ msg, agentName }) {
  const isOut = msg.direction === 'outbound';
  return (
    <div className={`msg-row ${isOut ? 'outbound' : 'inbound'}`}>
      <div className="bubble-wrap">
        {!isOut && msg.agent_name && (
          <div className="msg-sender">{msg.agent_name}</div>
        )}
        <div className={`bubble ${isOut ? 'bubble-out' : 'bubble-in'}`}>
          {msg.content}
        </div>
        <div className="msg-time">{dayjs(msg.created_at).format('HH:mm')}</div>
      </div>
    </div>
  );
}

export default function ChatPanel({ conversation, oaAccounts, agents, onConversationUpdate }) {
  const { agent: me } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  const oa = oaAccounts.find(o => o.id === conversation?.oa_id);

  // Load messages when conversation changes
  useEffect(() => {
    if (!conversation) return;
    setLoading(true);
    setMessages([]);
    api.getMessages(conversation.id)
      .then(setMessages)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [conversation?.id]); // eslint-disable-line

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Called by parent when WS delivers a new message for this conversation
  const appendMessage = useCallback((msg) => {
    setMessages(prev => {
      if (prev.find(m => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  }, []);

  // Expose appendMessage to parent via ref-like prop pattern
  useEffect(() => {
    if (conversation) conversation._appendMessage = appendMessage;
  }, [conversation, appendMessage]);

  async function handleSend() {
    if (!text.trim() || !conversation || sending) return;
    setSending(true);
    try {
      const msg = await api.sendMessage(conversation.id, text.trim());
      setMessages(prev => [...prev, msg]);
      setText('');
      onConversationUpdate?.({ ...conversation, last_message: text.trim(), last_message_at: new Date() });
    } catch (err) {
      alert('ส่งข้อความไม่สำเร็จ: ' + err.message);
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  async function handleAssign(agentId) {
    try {
      const updated = await api.assignAgent(conversation.id, agentId || null);
      onConversationUpdate?.(updated);
    } catch (err) { alert(err.message); }
  }

  async function handleStatus(status) {
    try {
      const updated = await api.updateStatus(conversation.id, status);
      onConversationUpdate?.(updated);
    } catch (err) { alert(err.message); }
  }

  if (!conversation) {
    return (
      <main className="chat-panel empty-panel">
        <div className="empty-hint">
          <div className="empty-icon">💬</div>
          <p>เลือกแชทจากซ้ายมือเพื่อเริ่มต้น</p>
        </div>
      </main>
    );
  }

  const assignedAgent = agents.find(a => a.id === conversation.assigned_agent_id);
  const statusColors = { open: '#3B6D11', pending: '#854F0B', closed: '#666' };

  return (
    <main className="chat-panel">
      {/* Header */}
      <div className="chat-header">
        <div className="header-left">
          <div className="header-avatar" style={{ background: oa ? oa.color + '22' : '#e6f1fb', color: oa?.color || '#185FA5' }}>
            {(conversation.display_name || '?').slice(0, 2)}
          </div>
          <div>
            <div className="header-name">{conversation.display_name || 'ผู้ใช้ไม่ระบุชื่อ'}</div>
            <div className="header-sub">
              {oa && <span className="oa-dot" style={{ background: oa.color }} />}
              {oa?.name || 'OA ไม่ระบุ'}
              <span className="status-label" style={{ color: statusColors[conversation.status] }}>
                · {conversation.status === 'open' ? 'เปิด' : conversation.status === 'pending' ? 'รอดำเนินการ' : 'ปิดแล้ว'}
              </span>
            </div>
          </div>
        </div>
        <div className="header-actions">
          {/* Assign agent */}
          <select
            className="agent-select-sm"
            value={conversation.assigned_agent_id || ''}
            onChange={e => handleAssign(e.target.value)}
            title="มอบหมาย Agent"
          >
            <option value="">— มอบหมาย Agent —</option>
            {agents.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          {/* Status actions */}
          {conversation.status !== 'closed' ? (
            <button className="btn-action btn-close" onClick={() => handleStatus('closed')}>
              ✓ ปิดแชท
            </button>
          ) : (
            <button className="btn-action btn-reopen" onClick={() => handleStatus('open')}>
              ↩ เปิดใหม่
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="messages-area">
        {loading && <div className="loading-msgs">กำลังโหลด...</div>}
        {messages.map(msg => (
          <Bubble key={msg.id} msg={msg} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Compose */}
      <div className="compose-area">
        <div className="compose-meta">
          <span className="compose-as">ตอบในนามของ: <strong>{me?.name || 'คุณ'}</strong></span>
          {assignedAgent && assignedAgent.id !== me?.id && (
            <span className="compose-assigned">มอบหมายให้: {assignedAgent.name}</span>
          )}
        </div>
        <div className="compose-row">
          <textarea
            ref={textareaRef}
            className="compose-input"
            placeholder={conversation.status === 'closed' ? 'แชทนี้ปิดแล้ว — กด "เปิดใหม่" เพื่อตอบ' : 'พิมพ์ข้อความ... (Enter ส่ง, Shift+Enter ขึ้นบรรทัดใหม่)'}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending || conversation.status === 'closed'}
            rows={3}
          />
          <button
            className={`btn-send ${sending ? 'sending' : ''}`}
            onClick={handleSend}
            disabled={sending || !text.trim() || conversation.status === 'closed'}
          >
            {sending ? '...' : '→'}
          </button>
        </div>
      </div>
    </main>
  );
}
