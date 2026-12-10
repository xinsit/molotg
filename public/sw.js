self.addEventListener('push', function(event) {
    let data = { title: 'MolotGram', body: 'Новое сообщение' };
    if (event.data) {
        try { data = event.data.json(); } catch(e) { data.body = event.data.text(); }
    }
    const options = { body: data.body, vibrate: [200, 100, 200], data: { url: '/' } };
    event.waitUntil(self.registration.showNotification(data.title, options));
});
self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    event.waitUntil(clients.openWindow('/'));
});