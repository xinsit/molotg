'use strict';
const express = require('express');

module.exports = ({ Auth, Utils, upload }) => {
  const router = express.Router();
  const D = () => require('../db');

  // ПОЛУЧИТЬ СООБЩЕНИЯ
  router.get('/:chatId', Auth.optional(), (req, res) => {
    const { Message, Chat } = D();
    if (!Chat.findById(req.params.chatId)) return Utils.error(res, 404, 'Чат не найден');
    
    const messages = Message.listByChat(req.params.chatId);
    res.json(messages);
  });

  // ОТПРАВИТЬ СООБЩЕНИЕ
  router.post('/send', Auth.required(), (req, res) => {
    const { Message } = D();
    const { chatId, text, type = 'text', giftData = null, replyToId = null } = req.body || {};
    
    if (!chatId) return Utils.error(res, 400, 'Не указан чат');
    if (!text && !giftData) return Utils.error(res, 400, 'Пустое сообщение');

    // Создаем сообщение в базе
    const r = Message.send({
      chatId,
      sender: req.auth.sub,
      text,
      type,
      giftData,
      replyToId
    });

    if (r.error) return Utils.error(res, 400, r.error);

    // Отправляем сокет-событие ТОЛЬКО другим участникам (чтобы у отправителя не дублировалось)
    const io = req.app.get('io');
    if (io) {
      // Отправляем всем в комнате, КРОМЕ самого отправителя
      // (отправитель уже добавит сообщение у себя на клиенте через ответ API)
      const socketId = req.headers['x-socket-id']; // Опционально, если передаем ID сокета
      if (socketId) {
         io.to(chatId).except(socketId).emit('new_message', r.message);
      } else {
         // Фолбэк: отправляем всем в комнате
         io.to(chatId).emit('new_message', r.message);
      }
    }

    // Возвращаем созданное сообщение клиенту, который его отправил
    res.json({ success: true, message: r.message });
  });

  // ЗАГРУЗКА ФАЙЛОВ (Фото, Голосовые, Кружочки)
  router.post('/upload', Auth.required(), upload.single('file'), (req, res) => {
    if (!req.file) return Utils.error(res, 400, 'Файл не загружен');
    
    // Возвращаем ссылку на файл
    res.json({ success: true, url: '/uploads/' + req.file.filename });
  });

  return router;
};