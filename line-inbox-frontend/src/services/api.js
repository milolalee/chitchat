const BASE = process.env.REACT_APP_API_URL || '';

async function request(path, options = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch(`${BASE}/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || 'Request failed');
  }
  return res.json();
}

// Auth
export const login = (email, password) =>
  request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });

// OA Accounts
export const getOAAccounts = () => request('/oa');
export const createOAAccount = (data) => request('/oa', { method: 'POST', body: JSON.stringify(data) });
export const updateOAAccount = (id, data) => request(`/oa/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteOAAccount = (id) => request(`/oa/${id}`, { method: 'DELETE' });

// Conversations
export const getConversations = (params = {}) => {
  const q = new URLSearchParams(params).toString();
  return request(`/conversations${q ? `?${q}` : ''}`);
};

export const getMessages = (convId, params = {}) => {
  const q = new URLSearchParams(params).toString();
  return request(`/conversations/${convId}/messages${q ? `?${q}` : ''}`);
};

export const sendMessage = (convId, text) =>
  request(`/conversations/${convId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });

export const assignAgent = (convId, agentId) =>
  request(`/conversations/${convId}/assign`, {
    method: 'PUT',
    body: JSON.stringify({ agent_id: agentId }),
  });

export const updateStatus = (convId, status) =>
  request(`/conversations/${convId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

// Agents
export const getAgents = () => request('/agents');
