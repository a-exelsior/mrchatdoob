const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Store recent messages in memory (last 50)
const messages = [];
const MAX_MESSAGES = 50;

// SMS endpoint
app.post('/send-sms', async (req, res) => {
  const { to, message } = req.body;

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return res.status(503).json({
      error: 'SMS is not configured. Please set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER secrets.'
    });
  }

  if (!to || !message) {
    return res.status(400).json({ error: 'Phone number and message are required.' });
  }

  // Basic phone number validation
  const phoneRegex = /^\+?[1-9]\d{6,14}$/;
  if (!phoneRegex.test(to.replace(/[\s\-\(\)]/g, ''))) {
    return res.status(400).json({ error: 'Invalid phone number. Use international format, e.g. +15551234567' });
  }

  try {
    const twilio = require('twilio')(accountSid, authToken);
    const msg = await twilio.messages.create({
      body: message,
      from: fromNumber,
      to: to.replace(/[\s\-\(\)]/g, '')
    });
    res.json({ success: true, sid: msg.sid });
  } catch (err) {
    console.error('Twilio error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Socket.io chat
let onlineCount = 0;

io.on('connection', (socket) => {
  onlineCount++;
  io.emit('online', onlineCount);

  // Send existing messages to new user
  socket.emit('history', messages);

  socket.on('chat message', (data) => {
    const msg = {
      _sid: socket.id,
      username: (data.username || 'Anonymous').slice(0, 30),
      text: (data.text || '').slice(0, 500),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    if (!msg.text.trim()) return;

    messages.push(msg);
    if (messages.length > MAX_MESSAGES) messages.shift();

    io.emit('chat message', msg);
  });

  socket.on('disconnect', () => {
    onlineCount = Math.max(0, onlineCount - 1);
    io.emit('online', onlineCount);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
