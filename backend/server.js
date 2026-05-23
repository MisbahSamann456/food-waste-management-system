const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

// ── Socket.IO setup ──────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// In-memory store: messages + online users per room
const chatRooms  = {};  // { foodId: [messages] }
const roomUsers  = {};  // { foodId: Set of userNames }

io.on("connection", (socket) => {
  console.log("🔌 User connected:", socket.id);

  // ── Join room ──────────────────────────────────────────────────────────────
  socket.on("joinRoom", ({ foodId, userName }) => {
    socket.join(foodId);
    socket.userName = userName;
    socket.foodId   = foodId;
    console.log(`💬 ${userName} joined room: ${foodId}`);

    // Track online users per room
    if (!roomUsers[foodId]) roomUsers[foodId] = new Set();
    roomUsers[foodId].add(userName);

    // Send message history to newly joined user
    if (chatRooms[foodId]) {
      socket.emit("messageHistory", chatRooms[foodId]);
    }

    // Tell newly joined user who else is online
    socket.emit("onlineUsers", { users: [...roomUsers[foodId]] });

    // Tell everyone else this user joined
    socket.to(foodId).emit("userJoined", { userName });

    // Tell everyone the updated online list
    io.to(foodId).emit("onlineUsers", { users: [...roomUsers[foodId]] });
  });

  // ── Send message ───────────────────────────────────────────────────────────
  socket.on("sendMessage", ({ foodId, message, userName, userRole }) => {
    const msgObj = {
      id:        Date.now(),
      text:      message,
      userName,
      userRole,
      seen:      false,
      time:      new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      timestamp: Date.now()
    };

    // Store in memory
    if (!chatRooms[foodId]) chatRooms[foodId] = [];
    chatRooms[foodId].push(msgObj);

    // Keep last 100 messages per room
    if (chatRooms[foodId].length > 100) {
      chatRooms[foodId] = chatRooms[foodId].slice(-100);
    }

    // Broadcast to all in room
    io.to(foodId).emit("receiveMessage", msgObj);
  });

  // ── Message seen receipt ───────────────────────────────────────────────────
  socket.on("messageSeen", ({ foodId, messageId, seenBy }) => {
    // Update in-memory store
    if (chatRooms[foodId]) {
      const msg = chatRooms[foodId].find(m => m.id === messageId);
      if (msg && msg.userName !== seenBy) {
        msg.seen = true;
      }
    }
    // Notify everyone in room about the seen status
    io.to(foodId).emit("messageSeenUpdate", { messageId, seenBy });
  });

  // ── Typing indicators ──────────────────────────────────────────────────────
  socket.on("typing", ({ foodId, userName }) => {
    socket.to(foodId).emit("userTyping", { userName });
  });

  socket.on("stopTyping", ({ foodId }) => {
    socket.to(foodId).emit("userStopTyping");
  });

  // ── Disconnect ─────────────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    console.log("❌ User disconnected:", socket.id);
    const { foodId, userName } = socket;

    if (foodId && userName) {
      // Remove from online users
      if (roomUsers[foodId]) {
        roomUsers[foodId].delete(userName);
        if (roomUsers[foodId].size === 0) delete roomUsers[foodId];
      }

      // Notify others
      socket.to(foodId).emit("userLeft", { userName });

      // Update online list for remaining users
      if (roomUsers[foodId]) {
        io.to(foodId).emit("onlineUsers", { users: [...roomUsers[foodId]] });
      }
    }
  });
});
// ─────────────────────────────────────────────────────────────────────────────

app.use(cors());
app.use(express.json());

const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  console.error('Missing MONGO_URI in .env');
  process.exit(1);
}

mongoose.connect(mongoUri)
  .then(() => console.log('MongoDB Connected!'))
  .catch(err => console.log('DB Connection Error:', err));

// Routes
const userRoutes  = require('./routes/user-routes');
const adminRoutes = require('./routes/admin-routes');

app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);

app.get("/", (req, res) => res.send("Backend running 🚀"));

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on ${PORT}`));