'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const D = () => require('../db');

  router.get('/:chatId', Auth.optional(), (req, res) => {
    const { Message, Chat } = D();
    const chat = Chat.findById(req.params.chatId);
    if (!chat) return Utils.error(res, 404, 'Чат не найден');
    res.json(Message.listByChat(req.params.chatId));
  });

  router.post('/send', Auth.required(), (req, res) => {
    const { Message } = D();
    const { chatId, text, type = 'text', giftData = null } = req.body || {};
    if (!chatId) return Utils.error(res, 400, 'Не указан чат');
    if (!text && !giftData) return Utils.error(res, 400, 'Пустое сообщение');

    const r = Message.send({ chatId, sender: req.auth.sub, text, type, giftData });
    if (r.error) return Utils.error(res, 400, r.error);

    const io = req.app.get('io');
    if (io) io.to(chatId).emit('new_message', r.message);

    res.json({ success: true, message: r.message });
  });

  return router;
};