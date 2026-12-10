'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const D = () => require('../db');

  router.get('/:username', Auth.optional(), (req, res) => {
    const { Chat } = D();
    res.json(Chat.listForUser(req.params.username));
  });

  router.post('/create-private', Auth.required(), (req, res) => {
    const { Chat } = D();
    const { targetUser } = req.body || {};
    if (!targetUser) return Utils.error(res, 400, 'Не указан пользователь');
    const r = Chat.createPrivate(req.auth.sub, targetUser);
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, chatId: r.chat.id, chat: r.chat, existed: r.existed });
  });

  return router;
};