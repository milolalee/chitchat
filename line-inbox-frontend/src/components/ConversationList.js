import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/th';
dayjs.extend(relativeTime);
dayjs.locale('th');

function Avatar({ name = '', color = '#185FA5', size = 36 }) {
  const initials = name.trim().slice(0, 2) || '??';
  const bg = hexToSoft(color);
  return (
    <div className="avatar" style={{ width: size, height: size, background: bg, color }}>
      {initials}
    </div>
  );
}

function hexToSoft(hex) {
  // Turn a hex brand color into a 15%-opacity background
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},0.12)`;
}

export default function ConversationList({
  conversations = [],
  oaAccounts = [],
  activeId,
  onSelect,
  filter,
  onFilterChange,
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    let list = conversations;
    if (filter !== 'all') list = list.filter(c => c.oa_id === Number(filter));
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        c =>
          c.display_name?.toLowerCase().includes(q) ||
          c.last_message?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [conversations, filter, search]);

  const totalUnread = conversations.reduce((s, c) => s + (c.unread_count || 0), 0);

  return (
    <aside className="sidebar">
      {/* Header */}
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <div className="logo-mark">L</div>
          <div>
            <div className="sidebar-title">Line Inbox</div>
            <div className="sidebar-sub">{totalUnread > 0 ? `${totalUnread} ข้อความใหม่` : 'ไม่มีข้อความใหม่'}</div>
          </div>
        </div>
      </div>

      {/* OA filter chips */}
      <div className="oa-filter">
        <button
          className={`oa-chip ${filter === 'all' ? 'active' : ''}`}
          onClick={() => onFilterChange('all')}
        >
          ทั้งหมด
          {totalUnread > 0 && <span className="chip-badge">{totalUnread}</span>}
        </button>
        {oaAccounts.map(oa => {
          const unread = conversations
            .filter(c => c.oa_id === oa.id)
            .reduce((s, c) => s + (c.unread_count || 0), 0);
          return (
            <button
              key={oa.id}
              className={`oa-chip ${filter === String(oa.id) ? 'active' : ''}`}
              style={filter === String(oa.id) ? { background: oa.color, borderColor: oa.color, color: '#fff' } : { borderColor: oa.color + '66', color: oa.color }}
              onClick={() => onFilterChange(String(oa.id))}
            >
              {oa.name}
              {unread > 0 && <span className="chip-badge" style={{ background: oa.color }}>{unread}</span>}
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="search-wrap">
        <span className="search-icon">⌕</span>
        <input
          className="search-input"
          placeholder="ค้นหาแชท..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* List */}
      <div className="chat-list">
        {filtered.length === 0 && (
          <div className="empty-state">ไม่มีแชท</div>
        )}
        {filtered.map(conv => {
          const oa = oaAccounts.find(o => o.id === conv.oa_id);
          const isActive = conv.id === activeId;
          const hasUnread = conv.unread_count > 0;
          return (
            <div
              key={conv.id}
              className={`chat-item ${isActive ? 'active' : ''} ${hasUnread ? 'unread' : ''}`}
              onClick={() => onSelect(conv)}
            >
              <Avatar name={conv.display_name} color={oa?.color || '#185FA5'} />
              <div className="chat-info">
                <div className="chat-name">{conv.display_name || 'ผู้ใช้ไม่ระบุชื่อ'}</div>
                <div className="chat-preview">{conv.last_message || '—'}</div>
                {oa && (
                  <span className="oa-tag" style={{ background: hexToSoft(oa.color), color: oa.color }}>
                    {oa.name}
                  </span>
                )}
              </div>
              <div className="chat-meta">
                <span className="chat-time">
                  {conv.last_message_at ? dayjs(conv.last_message_at).fromNow(true) : ''}
                </span>
                {hasUnread && (
                  <span className="unread-badge">{conv.unread_count}</span>
                )}
                <span className={`status-dot status-${conv.status}`} title={conv.status} />
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
