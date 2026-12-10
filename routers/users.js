'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const D = () => require('../db');

  router.get('/search', Auth.optional(), (req, res) => {
    const { User } = D();
    const q = req.query.q || '';
    const excludeSelf = req.auth?.sub || null;
    const users = User.search(q, excludeSelf);
    res.json({ success: true, users });
  });

  router.get('/by/:username', Auth.optional(), (req, res) => {
    const { User } = D();
    const u = User.findByUsername(req.params.username);
    if (!u) return Utils.error(res, 404, 'Пользователь не найден');
    res.json({ success: true, user: User.toPublic(u) });
  });

  router.post('/profile', Auth.required(), (req, res) => {
    const { User } = D();
    const r = User.update(req.auth.sub, req.body || {});
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, user: User.toPublic(r.user) });
  });

  return router;
};