'use strict';

const express = require('express');

module.exports = ({ Auth, Utils, logger }) => {
  const router = express.Router();
  const D = () => require('../db');

  // ПОЛУЧИТЬ СООБЩЕНИЯ ЧАТА
  router.get('/:chatId', Auth.optional(), (req, res) => {
    const { Message, Chat } = D();
    const chat = Chat.findById(req.params.chatId);
    if (!chat) return Utils.error(res, 404, 'Чат не найден');
    
    const messages = Message.listByChat(req.params.chatId);
    res.json(messages);
  });

  // ОТПРАВИТЬ СООБЩЕНИЕ
  router.post('/send', Auth.required(), (req, res) => {
    const { Message } = D();
    const { chatId, text, type = 'text', replyToId = null, giftData = null } = req.body || {};
    
    if (!chatId) return Utils.error(res, 400, 'Не указан чат');
    if (!text && !giftData) return Utils.error(res, 400, 'Пустое сообщение');

    const r = Message.send({
      chatId,
      sender: req.auth.sub,
      text,
      type,
      replyToId,
      giftData
    });

    if (r.error) return Utils.error(res, 400, r.error);

    // Отправляем через Socket.IO (если он подключен в server.js)
    const io = req.app.get('io');
    if (io) {
      io.to(chatId).emit('new_message', r.message);
    }

    res.json({ success: true, message: r.message });
  });

  // РЕДАКТИРОВАТЬ СООБЩЕНИЕ
  router.post('/:id/edit', Auth.required(), (req, res) => {
    const { Message } = D();
    const { text } = req.body || {};
    const r = Message.edit(req.params.id, req.auth.sub, text);
    
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true, message: r.message });
  });

  // УДАЛИТЬ СООБЩЕНИЕ
  router.delete('/:id', Auth.required(), (req, res) => {
    const { Message } = D();
    const r = Message.delete(req.params.id, req.auth.sub);
    
    if (r.error) return Utils.error(res, 400, r.error);
    res.json({ success: true });
  });

  // ОТМЕТИТЬ КАК ПРОЧИТАННОЕ
  router.post('/:chatId/read', Auth.required(), (req, res) => {
    const { Message, Chat } = D();
    Message.markSeen(req.params.chatId, req.auth.sub);
    Chat.markRead(req.params.chatId, req.auth.sub);
    res.json({ success: true });
  });

  return router;
};