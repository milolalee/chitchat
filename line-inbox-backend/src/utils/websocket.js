const { WebSocketServer } = require('ws');

let wss = null;

function init(server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    console.log('WS client connected');
    ws.isAlive = true;

    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        // Client can subscribe to specific OA IDs
        if (msg.type === 'subscribe' && Array.isArray(msg.oa_ids)) {
          ws.subscribedOAs = new Set(msg.oa_ids.map(Number));
        }
      } catch (_) {}
    });

    ws.on('close', () => { console.log('WS client disconnected'); });
  });

  // Heartbeat — drop dead connections every 30s
  setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  console.log('WebSocket server ready on /ws');
}

/**
 * Broadcast an event to all connected clients.
 * If event has oa_id, only send to clients subscribed to that OA
 * (or clients with no subscription filter = receive everything).
 */
function broadcast(event) {
  if (!wss) return;
  const payload = JSON.stringify(event);

  wss.clients.forEach((ws) => {
    if (ws.readyState !== 1) return; // OPEN
    const sub = ws.subscribedOAs;
    if (sub && event.oa_id && !sub.has(event.oa_id)) return;
    ws.send(payload);
  });
}

module.exports = { init, broadcast };
