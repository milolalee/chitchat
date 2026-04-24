require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const wsManager = require('./utils/websocket');

const app = express();
const server = http.createServer(app);

// ── Middleware ────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));

// Webhook endpoints need raw body for signature verification
app.use('/api/webhook', express.raw({ type: 'application/json' }));

// All other routes use JSON
app.use(express.json());

// ── Routes ────────────────────────────────────────────
app.use('/api', routes);

app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

// ── WebSocket ─────────────────────────────────────────
wsManager.init(server);

// ── Start ─────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════╗
║   Line Inbox Backend              ║
║   http://localhost:${PORT}           ║
║   ws://localhost:${PORT}/ws          ║
╚═══════════════════════════════════╝
  `);
});

module.exports = { app, server };
