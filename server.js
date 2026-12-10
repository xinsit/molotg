'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');
require('dotenv').config();

const { DB, flushAll } = require('./db');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'molotgram-dev-secret';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'molotgram-dev-refresh';

const Utils = {
  error: (res, status, message) => res.status(status).json({ success: false, error: message }),
};

const Auth = {
  signAccess: (user) => jwt.sign({ sub: user.username, uid: user.id }, JWT_SECRET, { expiresIn: '15m' }),
  signRefresh: (user, sid) => jwt.sign({ sub: user.username, sid }, JWT_REFRESH_SECRET, { expiresIn: '30d' }),
  verifyAccess: (token) => { try { return jwt.verify(token, JWT_SECRET); } catch (e) { return null; } },
  required: () => (req, res, next) => {
    const token = req.cookies?.access_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const payload = token ? Auth.verifyAccess(token) : null;
    if (!payload) return Utils.error(res, 401, 'Не авторизован');
    req.auth = payload; next();
  },
  optional: () => (req, res, next) => {
    const token = req.cookies?.access_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (token) {
      const payload = Auth.verifyAccess(token);
      if (payload) req.auth = payload;
    }
    next();
  }
};

const limiterAuth = rateLimit({
  windowMs: 15 * 60 * 1000, max: 50,
  message: { success: false, error: 'Слишком много попыток' }
});

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Раздача статики (HTML)
app.use(express.static(path.join(__dirname, 'public')));

const routeCtx = { Auth, Utils, CONFIG: { NODE_ENV: process.env.NODE_ENV }, logger: console, limiterAuth };

try { app.use('/api/auth', require('./routers/auth')(routeCtx)); } catch (e) { console.error('Auth route error', e.message); }
try { app.use('/api/users', require('./routers/users')(routeCtx)); } catch (e) { console.error('Users route error', e.message); }
try { app.use('/api/chats', require('./routers/chats')(routeCtx)); } catch (e) { console.error('Chats route error', e.message); }
try { app.use('/api/messages', require('./routers/messages')(routeCtx)); } catch (e) { console.error('Messages route error', e.message); }
try { app.use('/api/gifts', require('./routers/gifts')(routeCtx)); } catch (e) { console.error('Gifts route error', e.message); }

app.get('/health', (req, res) => res.json({ status: 'ok', time: Date.now() }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, credentials: true } });

app.set('io', io);

io.on('connection', (socket) => {
  socket.on('join_chat', (chatId) => socket.join(chatId));
  socket.on('leave_chat', (chatId) => socket.leave(chatId));
  socket.on('typing', (data) => socket.to(data.chatId).emit('user_typing', data));
});

server.listen(PORT, () => {
  console.log(`⚡ MolotGram Server started on port ${PORT}`);
});

process.on('SIGTERM', async () => {
  await flushAll();
  process.exit(0);
});