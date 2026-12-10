'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const D = () => require('../db');

  // ПОИСК ЛЮДЕЙ
  router.get('/search', Auth.optional(), (req, res) => {
    const { User } = D();
    const q = req.query.q || '';
    const excludeSelf = req.auth?.sub || null;
    
    let users = User.search(q);
    if (excludeSelf) {
      users = users.filter(u => u.username !== excludeSelf);
    }
    res.json({ success: true, users, count: users.length });
  });

  // ПОЛУЧИТЬ ВСЕХ (для отладки или списка контактов)
  router.get('/all', Auth.optional(), (_req, res) => {
    const { User, DB } = D();
    const users = DB.users.data.users.map(u => User.toPublic(u));
    res.json({ success: true, users });
  });

  // ПРОФИЛЬ ПО ЮЗЕРНЕЙМУ (клик по человеку)
  router.get('/by/:username', Auth.optional(), (req, res) => {
    const { User } = D();
    const u = User.findByUsername(req.params.username);
    if (!u) return Utils.error(res, 404, 'Пользователь не найден');
    res.json({ success: true, user: User.toPublic(u) });
  });

  // ОБНОВИТЬ ПРОФИЛЬ (имя, аватар, био)
  router.post('/profile', Auth.required(), (req, res) => {
    const { User } = D();
    const r = User.update(req.auth.sub, req.body || {});
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, user: User.toPublic(r.user) });
  });

  return router;
};