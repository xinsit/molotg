'use strict';

const express = require('express');

module.exports = ({ Auth, Utils }) => {
  const router = express.Router();
  const G = () => require('../db').Gift;

  // КАТАЛОГ ПОДАРКОВ
  router.get('/', (_req, res) => {
    res.json({ success: true, gifts: G().list() });
  });

  // МОЙ ИНВЕНТАРЬ (купленные)
  router.get('/my', Auth.required(), (req, res) => {
    res.json({ success: true, inventory: G().myInventory(req.auth.sub) });
  });

  // КУПИТЬ ПОДАРОК
  router.post('/buy', Auth.required(), (req, res) => {
    const { giftId, quantity = 1 } = req.body || {};
    if (!giftId) return Utils.error(res, 400, 'Не указан подарок');
    
    const r = G().buy(req.auth.sub, giftId, quantity);
    if (r.error) return Utils.error(res, 400, r.error);
    res.json(r);
  });

  // ОТПРАВИТЬ ПОДАРОК
  router.post('/send', Auth.required(), (req, res) => {
    const { giftId, to, message = '', chatId = null } = req.body || {};
    if (!giftId || !to) return Utils.error(res, 400, 'Укажи подарок и получателя');
    
    const r = G().send({ sender: req.auth.sub, to, giftId, message, chatId });
    if (r.error) return Utils.error(res, 400, r.error);
    res.json(r);
  });

  return router;
};