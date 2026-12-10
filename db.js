'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch(e) {}

const now = () => Date.now();
const uid = () => crypto.randomBytes(9).toString('hex');

class Store {
  constructor(name, defaults) {
    this.file = path.join(DATA_DIR, name);
    this.defaults = defaults;
    this._data = null;
    this._dirty = false;
    this._timer = null;
    this._saving = null;
  }
  get data() {
    if (this._data === null) this._load();
    return this._data;
  }
  _load() {
    try {
      if (fs.existsSync(this.file)) {
        this._data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      } else {
        this._data = JSON.parse(JSON.stringify(this.defaults));
        this._dirty = true;
      }
    } catch (e) {
      this._data = JSON.parse(JSON.stringify(this.defaults));
    }
  }
  commit() {
    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.save().catch(e => console.error('[store save]', e.message));
    }, 300);
  }
  async save() {
    if (!this._dirty) return;
    if (this._saving) return this._saving;
    this._dirty = false;
    const tmp = this.file + '.tmp';
    this._saving = (async () => {
      await fs.promises.writeFile(tmp, JSON.stringify(this._data), 'utf8');
      await fs.promises.rename(tmp, this.file);
    })().catch(e => { this._dirty = true; })
      .finally(() => { this._saving = null; });
    return this._saving;
  }
}

const DB = {
  users:     new Store('users.json',     { users: [] }),
  chats:     new Store('chats.json',     { chats: [] }),
  messages:  new Store('messages.json',  { messages: [] }),
  gifts:     new Store('gifts.json',     { gifts: [] }),
  userGifts: new Store('usergifts.json', { userGifts: [] }),
  sessions:  new Store('sessions.json',  { sessions: [] }),
};

const flushAll = async () => {
  await Promise.allSettled(Object.values(DB).map(s => s.save()));
};
setInterval(() => flushAll().catch(() => {}), 5000).unref?.();

const User = {
  create({ username, name, password, email = null }) {
    username = String(username || '').toLowerCase().trim();
    if (!/^[a-z][a-z0-9]{4,15}$/.test(username)) return { error: 'Юзернейм: 5-16 символов (a-z0-9), начинается с буквы' };
    if (!name || !name.trim()) return { error: 'Имя обязательно' };
    if (!password || password.length < 6) return { error: 'Пароль минимум 6 символов' };
    if (this.findByUsername(username)) return { error: 'Этот юзернейм уже занят' };

    const user = {
      id: uid(), username, name: name.trim().slice(0, 64), email,
      passwordHash: bcrypt.hashSync(password, 10),
      bio: '', avatar: null, verified: false,
      stars: 100, online: false, lastSeen: now(), createdAt: now(),
      settings: { theme: 'dark', notifications: true, sounds: true },
    };
    DB.users.data.users.push(user);
    DB.users.commit();
    return { user };
  },
  findByUsername(u) {
    if (!u) return null;
    const s = String(u).toLowerCase().trim();
    return DB.users.data.users.find(x => x.username === s) || null;
  },
  verifyPassword(username, password) {
    const u = this.findByUsername(username);
    if (!u) return null;
    try { return bcrypt.compareSync(String(password), u.passwordHash) ? u : null; } catch { return null; }
  },
  update(username, patch = {}) {
    const u = this.findByUsername(username);
    if (!u) return { error: 'Не найден' };
    if (patch.name !== undefined) {
      if (!patch.name.trim()) return { error: 'Имя обязательно' };
      u.name = patch.name.trim().slice(0, 64);
    }
    if (patch.bio !== undefined) u.bio = String(patch.bio).slice(0, 500);
    if (patch.avatar !== undefined) u.avatar = patch.avatar || null;
    
    if (patch.username && patch.username.toLowerCase() !== u.username) {
      const nu = patch.username.toLowerCase().trim();
      if (!/^[a-z][a-z0-9]{4,15}$/.test(nu)) return { error: 'Юзернейм: 5-16 символов (a-z0-9)' };
      if (this.findByUsername(nu)) return { error: 'Занят' };
      const old = u.username;
      u.username = nu;
      for (const c of DB.chats.data.chats) {
        for (const m of c.members || []) if (m.username === old) m.username = nu;
        if (c.createdBy === old) c.createdBy = nu;
      }
      for (const m of DB.messages.data.messages) if (m.sender === old) m.sender = nu;
      for (const g of DB.userGifts.data.userGifts) {
        if (g.owner === old) g.owner = nu;
        if (g.from === old) g.from = nu;
        if (g.to === old) g.to = nu;
      }
      DB.chats.commit(); DB.messages.commit(); DB.userGifts.commit();
    }
    DB.users.commit();
    return { user: u };
  },
  setOnline(username, online) {
    const u = this.findByUsername(username);
    if (!u) return;
    u.online = !!online;
    u.lastSeen = now();
    DB.users.commit();
  },
  toPublic(u) {
    if (!u) return null;
    return {
      id: u.id, username: u.username, name: u.name,
      bio: u.bio || '', avatar: u.avatar || null,
      verified: !!u.verified, online: !!u.online,
      lastSeen: u.lastSeen || null, stars: u.stars || 0,
    };
  },
  search(query, excludeSelf) {
    const q = String(query || '').toLowerCase().trim();
    if (!q) return [];
    return DB.users.data.users
      .filter(u => u.username !== excludeSelf)
      .filter(u => u.username.includes(q) || u.name.toLowerCase().includes(q))
      .slice(0, 30)
      .map(u => this.toPublic(u));
  }
};

const Chat = {
  findById(id) { return DB.chats.data.chats.find(c => c.id === id) || null; },
  isMember(chat, u) { return (chat.members || []).some(m => m.username === u); },
  createPrivate(creator, target) {
    if (creator === target) return { error: 'Нельзя с собой' };
    if (!User.findByUsername(target)) return { error: 'Пользователь не найден' };
    const existing = DB.chats.data.chats.find(c =>
      c.type === 'private' && c.members.length === 2 &&
      c.members.some(m => m.username === creator) &&
      c.members.some(m => m.username === target)
    );
    if (existing) return { chat: existing, existed: true };
    const chat = {
      id: uid(), type: 'private', name: '', members: [
        { username: creator, role: 'member' },
        { username: target, role: 'member' }
      ],
      createdAt: now(), lastMessage: null,
    };
    DB.chats.data.chats.push(chat);
    DB.chats.commit();
    return { chat };
  },
  listForUser(username) {
    return DB.chats.data.chats
      .filter(c => this.isMember(c, username))
      .sort((a, b) => (b.lastMessage?.timestamp || b.createdAt) - (a.lastMessage?.timestamp || a.createdAt))
      .map(c => ({
        id: c.id, type: c.type, name: c.name,
        members: c.members.map(m => m.username),
        lastMessage: c.lastMessage
      }));
  }
};

const Message = {
  findById(id) { return DB.messages.data.messages.find(m => m.id === id) || null; },
  listByChat(chatId) {
    return DB.messages.data.messages
      .filter(m => m.chatId === chatId)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-100);
  },
  send({ chatId, sender, text, type = 'text', giftData = null }) {
    const chat = Chat.findById(chatId);
    if (!chat) return { error: 'Чат не найден' };
    const msg = {
      id: uid(), chatId, sender,
      text: String(text || '').slice(0, 4096),
      type, giftData,
      timestamp: now(),
    };
    DB.messages.data.messages.push(msg);
    chat.lastMessage = { text: msg.text || '🎁', sender: msg.sender, timestamp: msg.timestamp };
    DB.messages.commit();
    DB.chats.commit();
    return { message: msg };
  }
};

const DEFAULT_GIFTS = [
  { id: 'rose',    name: 'Роза',     emoji: '🌹', price: 1 },
  { id: 'heart',   name: 'Сердце',   emoji: '❤️', price: 3 },
  { id: 'beer',    name: 'Пиво',     emoji: '🍺', price: 5 },
  { id: 'bear',    name: 'Мишка',    emoji: '🧸', price: 10 },
  { id: 'cake',    name: 'Торт',     emoji: '🎂', price: 15 },
  { id: 'rocket',  name: 'Ракета',   emoji: '🚀', price: 25 },
  { id: 'diamond', name: 'Алмаз',    emoji: '💎', price: 50 },
  { id: 'crown',   name: 'Корона',   emoji: '👑', price: 100 },
  { id: 'trophy',  name: 'Кубок',    emoji: '🏆', price: 150 },
  { id: 'ferrari', name: 'Феррари',  emoji: '🏎️', price: 300 },
  { id: 'yacht',   name: 'Яхта',     emoji: '🛥️', price: 500 },
  { id: 'castle',  name: 'Замок',    emoji: '🏰', price: 1000 },
  { id: 'planet',  name: 'Планета',  emoji: '🪐', price: 2000 },
  { id: 'unicorn', name: 'Единорог', emoji: '🦄', price: 5000 },
];

const Gift = {
  seed() {
    if (DB.gifts.data.gifts.length > 0) return;
    DB.gifts.data.gifts = DEFAULT_GIFTS.map(g => ({ ...g, stock: 9999 }));
    DB.gifts.commit();
  },
  list() { return DB.gifts.data.gifts; },
  findById(id) { return DB.gifts.data.gifts.find(g => g.id === id) || null; },
  buy(username, giftId, quantity = 1) {
    const u = User.findByUsername(username);
    const g = this.findById(giftId);
    if (!u || !g) return { error: 'Ошибка' };
    const total = g.price * quantity;
    if (u.stars < total) return { error: `Не хватает ${total - u.stars} ⭐` };
    u.stars -= total;
    g.stock -= quantity;
    for (let i = 0; i < quantity; i++) {
      DB.userGifts.data.userGifts.push({
        id: uid(), owner: u.username, giftId: g.id,
        giftName: g.name, giftEmoji: g.emoji, price: g.price,
        status: 'owned', purchasedAt: now(),
      });
    }
    DB.users.commit(); DB.gifts.commit(); DB.userGifts.commit();
    return { success: true, balance: u.stars };
  },
  myInventory(username) {
    const owned = DB.userGifts.data.userGifts.filter(g => g.owner === username && g.status === 'owned');
    const grouped = {};
    owned.forEach(it => {
      if (!grouped[it.giftId]) grouped[it.giftId] = { ...it, count: 0 };
      grouped[it.giftId].count++;
    });
    return Object.values(grouped);
  },
  send({ sender, to, giftId, chatId = null, message = '' }) {
    const instance = DB.userGifts.data.userGifts.find(
      g => g.owner === sender && g.giftId === giftId && g.status === 'owned'
    );
    if (!instance) return { error: 'У тебя нет этого подарка. Сначала купи.' };
    instance.status = 'sent'; instance.to = to; instance.sentAt = now();
    DB.userGifts.data.userGifts.push({
      id: uid(), owner: to, giftId: instance.giftId,
      giftName: instance.giftName, giftEmoji: instance.giftEmoji,
      price: instance.price, status: 'received', from: sender, sentAt: now(),
    });
    DB.userGifts.commit();
    if (chatId) {
      Message.send({ chatId, sender, text: message || `Подарил ${instance.giftEmoji} ${instance.giftName}`, type: 'gift', giftData: instance });
    }
    return { success: true };
  }
};

Gift.seed();

module.exports = { DB, flushAll, User, Chat, Message, Gift };