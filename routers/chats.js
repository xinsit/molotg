'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const D = () => require('../db');

  // СПИСОК ЧАТОВ ПОЛЬЗОВАТЕЛЯ
  router.get('/:username', Auth.optional(), (req, res) => {
    const { Chat } = D();
    res.json(Chat.listForUser(req.params.username));
  });

  // СОЗДАТЬ ЛИЧНЫЙ ЧАТ (вызывается, когда тыкаешь на человека в поиске)
  router.post('/create-private', Auth.required(), (req, res) => {
    const { Chat } = D();
    const { targetUser } = req.body || {};
    if (!targetUser) return Utils.error(res, 400, 'Не указан пользователь');
    
    const r = Chat.createPrivate(req.auth.sub, targetUser);
    if (r.error) return Utils.error(res, 400, r.error);
    
    res.json({ success: true, chatId: r.chat.id, chat: r.chat, existed: r.existed });
  });

  // СОЗДАТЬ ГРУППУ ИЛИ КАНАЛ
  router.post('/create-group', Auth.required(), (req, res) => {
    const { Chat } = D();
    const { name, type = 'group', members = [] } = req.body || {};
    const r = Chat.createGroup({ creator: req.auth.sub, name, type, members });
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, chatId: r.chat.id, chat: r.chat });
  });

  return router;
};