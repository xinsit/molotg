'use strict';

const express = require('express');
const crypto = require('crypto');

module.exports = ({ Auth, Utils, CONFIG, logger, limiterAuth }) => {
  const router = express.Router();
  const D = () => require('../db');

  // РЕГИСТРАЦИЯ
  router.post('/register', limiterAuth, (req, res) => {
    const { User } = D();
    const { username, name, password, email } = req.body || {};
    const r = User.create({ username, name, password, email });
    if (r.error) return Utils.error(res, 400, r.error);
    logger.info(`[auth] registered: ${r.user.username}`);
    res.json({ success: true, user: User.toPublic(r.user) });
  });

  // ВХОД
  router.post('/login', limiterAuth, (req, res) => {
    const { User, DB } = D();
    const { username, password } = req.body || {};
    if (!username || !password) return Utils.error(res, 400, 'Введи логин и пароль');
    
    const user = User.verifyPassword(username, password);
    if (!user) return Utils.error(res, 401, 'Неверный логин или пароль');

    const sessionId = crypto.randomBytes(12).toString('hex');
    DB.sessions.data.sessions.push({
      id: sessionId, username: user.username,
      createdAt: Date.now(), lastActiveAt: Date.now(),
    });
    DB.sessions.commit();

    const access = Auth.signAccess(user);
    const refresh = Auth.signRefresh(user, sessionId);
    
    // Устанавливаем куки для безопасности
    res.cookie('access_token', access, {
      httpOnly: true,
      secure: CONFIG.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('refresh_token', refresh, {
      httpOnly: true,
      secure: CONFIG.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 3600 * 1000,
    });

    User.setOnline(user.username, true);
    logger.info(`[auth] login: ${user.username}`);
    res.json({ success: true, user: User.toPublic(user) });
  });

  // ВЫХОД
  router.post('/logout', Auth.optional(), (req, res) => {
    if (req.auth?.sub) {
      const { User } = D();
      User.setOnline(req.auth.sub, false);
    }
    res.clearCookie('access_token');
    res.clearCookie('refresh_token');
    res.json({ success: true });
  });

  // ПРОВЕРКА СЕССИИ
  router.get('/me', Auth.optional(), (req, res) => {
    if (!req.auth) return Utils.error(res, 401, 'Не авторизован');
    const { User } = D();
    const u = User.findByUsername(req.auth.sub);
    if (!u) return Utils.error(res, 404, 'Не найден');
    res.json({ success: true, user: User.toPublic(u) });
  });

  return router;
};