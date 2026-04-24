import { useState, useEffect, useCallback, useRef } from 'react';
import ConversationList from '../components/ConversationList';
import ChatPanel from '../components/ChatPanel';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAuth } from '../context/AuthContext';
import * as api from '../services/api';

const WS_URL = process.env.REACT_APP_WS_URL || `ws://${window.location.hostname}:3000/ws`;

export default function InboxPage() {
  const { agent, logout } = useAuth();
  const [oaAccounts, setOaAccounts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [agents, setAgents] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [filter, setFilter] = useState('all');
  const [wsStatus, setWsStatus] = useState('connecting');
  const activePanelRef = useRef(null);

  // Initial data load
  useEffect(() => {
    Promise.all([api.getOAAccounts(), api.getConversations(), api.getAgents()])
      .then(([oas, convs, ags]) => {
        setOaAccounts(oas);
        setConversations(convs);
        setAgents(ags);
      })
      .catch(console.error);
  }, []);

  // WebSocket event handler
  const handleWsMessage = useCallback((event) => {
    setWsStatus('connected');

    if (event.type === 'new_message') {
      const { conversation_id, message } = event;

      // Update conversation list (bump preview + unread)
      setConversations(prev =>
        prev.map(c =>
          c.id === conversation_id
            ? {
                ...c,
                last_message: message.content,
                last_message_at: message.created_at,
                unread_count: c.id === activeConv?.id ? 0 : (c.unread_count || 0) + 1,
              }
            : c
        )
      );

      // If this conversation is open in the panel, push the message in
      if (activeConv?.id === conversation_id && activePanelRef.current?._appendMessage) {
        activePanelRef.current._appendMessage(message);
      }
    }

    if (event.type === 'new_conversation') {
      setConversations(prev => {
        if (prev.find(c => c.id === event.conversation.id)) return prev;
        return [event.conversation, ...prev];
      });
    }

    if (event.type === 'conversation_updated') {
      setConversations(prev =>
        prev.map(c => (c.id === event.conversation.id ? { ...c, ...event.conversation } : c))
      );
    }
  }, [activeConv?.id]);

  useWebSocket(WS_URL, { onMessage: handleWsMessage, oaIds: oaAccounts.map(o => o.id) });

  // Keep ref in sync with activeConv for WS callback
  useEffect(() => {
    activePanelRef.current = activeConv;
  }, [activeConv]);

  function handleSelectConv(conv) {
    setActiveConv(conv);
    // Clear unread locally immediately
    setConversations(prev =>
      prev.map(c => (c.id === conv.id ? { ...c, unread_count: 0 } : c))
    );
  }

  function handleConversationUpdate(updated) {
    setConversations(prev =>
      prev.map(c => (c.id === updated.id ? { ...c, ...updated } : c))
    );
    if (activeConv?.id === updated.id) setActiveConv(u => ({ ...u, ...updated }));
  }

  const wsIndicator = { connected: '#3B6D11', connecting: '#854F0B', disconnected: '#c0392b' };

  return (
    <div className="inbox-layout">
      <ConversationList
        conversations={conversations}
        oaAccounts={oaAccounts}
        activeId={activeConv?.id}
        onSelect={handleSelectConv}
        filter={filter}
        onFilterChange={setFilter}
      />

      <ChatPanel
        conversation={activeConv}
        oaAccounts={oaAccounts}
        agents={agents}
        onConversationUpdate={handleConversationUpdate}
      />

      {/* Floating status bar */}
      <div className="status-bar">
        <span className="ws-dot" style={{ background: wsIndicator[wsStatus] }} />
        <span className="ws-label">{wsStatus === 'connected' ? 'เชื่อมต่อแล้ว' : 'กำลังเชื่อมต่อ...'}</span>
        <span className="agent-name">👤 {agent?.name}</span>
        <button className="btn-logout" onClick={logout}>ออก</button>
      </div>
    </div>
  );
}
