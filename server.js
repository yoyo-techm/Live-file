require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e8 // 100 MB
});

const PORT = process.env.PORT || 3000;
const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE) || 104857600; // 100MB
const UPLOAD_DIR = process.env.UPLOAD_DIR || 'uploads';

// ─── In-Memory Store ────────────────────────────────────────────────
const rooms = new Map();
// rooms = Map<roomId, { id, name, createdAt, createdBy, users: Map<socketId, username>, files: [] }>

// ─── Ensure upload directory exists ─────────────────────────────────
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ─── Multer Configuration ───────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const roomId = req.params.roomId;
    const roomDir = path.join(UPLOAD_DIR, roomId);
    if (!fs.existsSync(roomDir)) {
      fs.mkdirSync(roomDir, { recursive: true });
    }
    cb(null, roomDir);
  },
  filename: (req, file, cb) => {
    const uniqueId = uuidv4().slice(0, 8);
    const sanitized = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${uniqueId}-${sanitized}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE }
});

// ─── Middleware ──────────────────────────────────────────────────────
app.use(express.static('public'));
app.use(express.json());

// ─── Helper Functions ───────────────────────────────────────────────
function generateRoomId() {
  return uuidv4().slice(0, 8).toUpperCase();
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getFileIcon(mimetype) {
  if (!mimetype) return 'file';
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype.startsWith('video/')) return 'video';
  if (mimetype.startsWith('audio/')) return 'audio';
  if (mimetype.includes('pdf')) return 'pdf';
  if (mimetype.includes('zip') || mimetype.includes('rar') || mimetype.includes('tar')) return 'archive';
  if (mimetype.includes('word') || mimetype.includes('document')) return 'word';
  if (mimetype.includes('sheet') || mimetype.includes('excel')) return 'excel';
  if (mimetype.includes('presentation') || mimetype.includes('powerpoint')) return 'powerpoint';
  if (mimetype.startsWith('text/')) return 'text';
  return 'file';
}

function getRoomInfo(roomId) {
  const room = rooms.get(roomId);
  if (!room) return null;
  return {
    id: room.id,
    name: room.name,
    createdAt: room.createdAt,
    createdBy: room.createdBy,
    userCount: room.users.size,
    users: Array.from(room.users.values()),
    files: room.files
  };
}

// ─── API Routes ─────────────────────────────────────────────────────

// Create a new room
app.post('/api/rooms', (req, res) => {
  const { roomName, username } = req.body;

  if (!roomName || !username) {
    return res.status(400).json({ error: 'Room name and username are required' });
  }

  const roomId = generateRoomId();

  rooms.set(roomId, {
    id: roomId,
    name: roomName.trim(),
    createdAt: new Date().toISOString(),
    createdBy: username.trim(),
    users: new Map(),
    files: []
  });

  console.log(`📁 Room created: ${roomId} - "${roomName}" by ${username}`);

  res.json({
    success: true,
    roomId,
    roomName: roomName.trim()
  });
});

// Check if room exists
app.get('/api/rooms/:roomId', (req, res) => {
  const { roomId } = req.params;
  const room = rooms.get(roomId.toUpperCase());

  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  res.json({
    success: true,
    room: getRoomInfo(roomId.toUpperCase())
  });
});

// Upload file to room
app.post('/api/rooms/:roomId/upload', (req, res) => {
  const roomId = req.params.roomId.toUpperCase();
  const room = rooms.get(roomId);

  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: `File too large. Max size: ${formatFileSize(MAX_FILE_SIZE)}` });
      }
      return res.status(500).json({ error: 'Upload failed: ' + err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const username = req.body.username || 'Anonymous';
    const fileInfo = {
      id: uuidv4(),
      originalName: req.file.originalname,
      storedName: req.file.filename,
      size: req.file.size,
      sizeFormatted: formatFileSize(req.file.size),
      mimetype: req.file.mimetype,
      icon: getFileIcon(req.file.mimetype),
      uploadedBy: username,
      uploadedAt: new Date().toISOString(),
      roomId: roomId
    };

    room.files.push(fileInfo);

    console.log(`📤 File uploaded to room ${roomId}: ${req.file.originalname} by ${username}`);

    // Notify all users in the room
    io.to(roomId).emit('file-uploaded', fileInfo);

    res.json({
      success: true,
      file: fileInfo
    });
  });
});

// Download file
app.get('/api/rooms/:roomId/files/:fileId/download', (req, res) => {
  const roomId = req.params.roomId.toUpperCase();
  const { fileId } = req.params;
  const room = rooms.get(roomId);

  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  const file = room.files.find(f => f.id === fileId);
  if (!file) {
    return res.status(404).json({ error: 'File not found' });
  }

  const filePath = path.join(UPLOAD_DIR, roomId, file.storedName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File no longer exists on server' });
  }

  res.download(filePath, file.originalName);
});

// Preview file (for images, PDFs, etc.)
app.get('/api/rooms/:roomId/files/:fileId/preview', (req, res) => {
  const roomId = req.params.roomId.toUpperCase();
  const { fileId } = req.params;
  const room = rooms.get(roomId);

  if (!room) return res.status(404).json({ error: 'Room not found' });

  const file = room.files.find(f => f.id === fileId);
  if (!file) return res.status(404).json({ error: 'File not found' });

  const filePath = path.join(UPLOAD_DIR, roomId, file.storedName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found' });

  res.setHeader('Content-Type', file.mimetype);
  res.sendFile(path.resolve(filePath));
});

// Delete file
app.delete('/api/rooms/:roomId/files/:fileId', (req, res) => {
  const roomId = req.params.roomId.toUpperCase();
  const { fileId } = req.params;
  const room = rooms.get(roomId);

  if (!room) return res.status(404).json({ error: 'Room not found' });

  const fileIndex = room.files.findIndex(f => f.id === fileId);
  if (fileIndex === -1) return res.status(404).json({ error: 'File not found' });

  const file = room.files[fileIndex];
  const filePath = path.join(UPLOAD_DIR, roomId, file.storedName);

  // Remove from disk
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  // Remove from memory
  room.files.splice(fileIndex, 1);

  // Notify room
  io.to(roomId).emit('file-deleted', { fileId, fileName: file.originalName });

  console.log(`🗑️ File deleted from room ${roomId}: ${file.originalName}`);

  res.json({ success: true });
});

// Serve room page
app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'room.html'));
});

// ─── Socket.IO ──────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`🔌 User connected: ${socket.id}`);

  socket.on('join-room', ({ roomId, username }) => {
    const room = rooms.get(roomId);
    if (!room) {
      socket.emit('error-message', { message: 'Room not found' });
      return;
    }

    socket.join(roomId);
    socket.roomId = roomId;
    socket.username = username;
    room.users.set(socket.id, username);

    console.log(`👤 ${username} joined room ${roomId}`);

    // Send current room state to the joining user
    socket.emit('room-state', getRoomInfo(roomId));

    // Notify others
    socket.to(roomId).emit('user-joined', {
      username,
      userCount: room.users.size,
      users: Array.from(room.users.values())
    });
  });

  socket.on('chat-message', ({ roomId, message, username }) => {
    io.to(roomId).emit('chat-message', {
      username,
      message,
      timestamp: new Date().toISOString()
    });
  });

  socket.on('disconnect', () => {
    const { roomId, username } = socket;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      room.users.delete(socket.id);

      console.log(`👤 ${username} left room ${roomId}`);

      io.to(roomId).emit('user-left', {
        username,
        userCount: room.users.size,
        users: Array.from(room.users.values())
      });

      // Clean up empty rooms after 1 hour
      if (room.users.size === 0) {
        setTimeout(() => {
          if (rooms.has(roomId) && rooms.get(roomId).users.size === 0) {
            // Delete room files
            const roomDir = path.join(UPLOAD_DIR, roomId);
            if (fs.existsSync(roomDir)) {
              fs.rmSync(roomDir, { recursive: true, force: true });
            }
            rooms.delete(roomId);
            console.log(`🧹 Empty room cleaned up: ${roomId}`);
          }
        }, 3600000); // 1 hour
      }
    }
  });
});

// ─── Start Server ───────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`
  ╔═══════════════════════════════════════════╗
  ║   🚀 FileShare Rooms running on          ║
  ║   http://localhost:${PORT}                  ║
  ╚═══════════════════════════════════════════╝
  `);
});