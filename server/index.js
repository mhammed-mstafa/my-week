const path = require('path');
const express = require('express');
const app = require('./app');

app.use(express.static(path.join(__dirname, '..', 'public')));
// Old links to the app's previous home go to the root, which is where it lives now.
app.get(/^\/v2(\/.*)?$/, (req, res) => res.redirect(307, '/'));
// The old admin page link goes to the app's admin route.
app.get('/admin.html', (req, res) => res.redirect(307, '/admin'));
// The app is a single-page app at the root: /admin (and anything else unknown) answers with its index.html.
// On Vercel vercel.json does this.
app.get(/^\/(?!api\/|assets\/|legacy\/|v2\/|js\/|fonts\/|sounds\/).*/, (req, res, next) =>
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'), err => err && next()));
const port = process.env.PORT || 3000;
// Node's default accept queue is 511: a burst of new connections beyond that is refused outright.
app.listen({ port, backlog: Number(process.env.LISTEN_BACKLOG) || 4096 }, () => console.log(`http://localhost:${port}`));
