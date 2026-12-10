'use strict';

const express = require('express');
const crypto = require('crypto');

module.exports = ({ Auth, Utils, CONFIG, logger, limiterAuth }) => {
  const router = express.Router();
  const D = () => require('../db');

  router.get('/check-username', (req, res) => {
    const { User } = D();
    const username = String(req.query.username || '').toLowerCase().trim();
    if (!/^[a-z][a-z0-9]{4,15}$/.test(username)) {
      return res.json({ available: false, error: 'Формат: 5-16 символов, начинается с буквы' });
    }
    if (User.findByUsername(username)) {
      return res.json({ available: false, error: 'Этот юзернейм уже занят' });
    }
    res.json({ available: true });
  });

  router.post('/register', limiterAuth, (req, res) => {
    const { User } = D();
    const { username, name, password, email } = req.body || {};
    const r = User.create({ username, name, password, email });
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, user: User.toPublic(r.user) });
  });

  router.post('/login', limiterAuth, (req, res) => {
    const { User, DB } = D();
    const { username, password } = req.body || {};
    if (!username || !password) return Utils.error(res, 400, 'Введи логин и пароль');
    
    const user = User.verifyPassword(username, password);
    if (!user) return Utils.error(res, 401, 'Неверный логин или пароль');

    const sessionId = crypto.randomBytes(12).toString('hex');
    DB.sessions.data.sessions.push({ id: sessionId, username: user.username, createdAt: Date.now() });
    DB.sessions.commit();

    res.cookie('access_token', Auth.signAccess(user), {
      httpOnly: true, secure: CONFIG.NODE_ENV === 'production', sameSite: 'lax', maxAge: 15 * 60 * 1000,
    });
    res.cookie('refresh_token', Auth.signRefresh(user, sessionId), {
      httpOnly: true, secure: CONFIG.NODE_ENV === 'production', sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000,
    });

    User.setOnline(user.username, true);
    res.json({ success: true, user: User.toPublic(user) });
  });

  router.post('/logout', Auth.optional(), (req, res) => {
    if (req.auth?.sub) D().User.setOnline(req.auth.sub, false);
    res.clearCookie('access_token');
    res.clearCookie('refresh_token');
    res.json({ success: true });
  });

  router.get('/me', Auth.optional(), (req, res) => {
    if (!req.auth) return Utils.error(res, 401, 'Не авторизован');
    const u = D().User.findByUsername(req.auth.sub);
    if (!u) return Utils.error(res, 404, 'Не найден');
    res.json({ success: true, user: D().User.toPublic(u) });
  });

  return router;
};