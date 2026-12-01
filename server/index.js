const path = require('path');
const express = require('express');
const app = require('./app');

app.use(express.static(path.join(__dirname, '..', 'public')));
// The Vue app (/v2) is a single-page app: its routes (/v2/admin) all answer with its index.html. On Vercel vercel.json does this.
app.get(/^\/v2\/(?!assets\/).*/, (req, res, next) => res.sendFile(path.join(__dirname, '..', 'public', 'v2', 'index.html'), err => err && next()));
const port = process.env.PORT || 3000;
// Node's default accept queue is 511: a burst of new connections beyond that is refused outright.
app.listen({ port, backlog: Number(process.env.LISTEN_BACKLOG) || 4096 }, () => console.log(`http://localhost:${port}`));
