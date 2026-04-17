// ─── Global State ───────────────────────────────────────────────────
let socket = null;
let roomId = null;
let username = null;
let currentFiles = [];

// ─── Utility Functions ──────────────────────────────────────────────
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span>${message}</span>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function formatTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name) {
  return name
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function getFileIconEmoji(icon) {
  const map = {
    image: '🖼️',
    video: '🎬',
    audio: '🎵',
    pdf: '📕',
    archive: '📦',
    word: '📘',
    excel: '📗',
    powerpoint: '📙',
    text: '📄',
    file: '📎'
  };
  return map[icon] || '📎';
}

// ─── Extract Room ID from URL ───────────────────────────────────────
function getRoomIdFromUrl() {
  const pathParts = window.location.pathname.split('/');
  return pathParts[pathParts.length - 1].toUpperCase();
}

// ─── Initialize ─────────────────────────────────────────────────────
(function init() {
  roomId = getRoomIdFromUrl();
  username = sessionStorage.getItem('username');

  if (!roomId) {
    window.location.href = '/';
    return;
  }

  if (!username) {
    showUsernameModal();
  } else {
    connectToRoom();
  }
})();

// ─── Username Modal ─────────────────────────────────────────────────
function showUsernameModal() {
  document.getElementById('usernameModal').style.display = 'flex';
  document.getElementById('modalUsername').focus();

  document.getElementById('usernameForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('modalUsername').value.trim();
    if (!name) return;

    username = name;
    sessionStorage.setItem('username', username);
    document.getElementById('usernameModal').style.display = 'none';
    connectToRoom();
  });
}

// ─── Connect to Room ────────────────────────────────────────────────
function connectToRoom() {
  socket = io();

  socket.on('connect', () => {
    console.log('🔌 Connected to server');
    socket.emit('join-room', { roomId, username });
  });

  socket.on('room-state', (room) => {
    console.log('📦 Room state received:', room);
    updateRoomHeader(room);
    updateUsersList(room.users);
    document.getElementById('userCount').textContent = room.userCount;

    currentFiles = room.files || [];
    renderFiles();

    addSystemMessage(`You joined the room`);
  });

  socket.on('user-joined', ({ username: joinedUser, userCount, users }) => {
    document.getElementById('userCount').textContent = userCount;
    updateUsersList(users);
    addSystemMessage(`${joinedUser} joined the room`);
    showToast(`${joinedUser} joined the room`, 'info');
  });

  socket.on('user-left', ({ username: leftUser, userCount, users }) => {
    document.getElementById('userCount').textContent = userCount;
    updateUsersList(users);
    addSystemMessage(`${leftUser} left the room`);
  });

  socket.on('file-uploaded', (file) => {
    currentFiles.push(file);
    renderFiles();
    if (file.uploadedBy !== username) {
      showToast(`${file.uploadedBy} shared "${file.originalName}"`, 'info');
    }
  });

  socket.on('file-deleted', ({ fileId, fileName }) => {
    currentFiles = currentFiles.filter(f => f.id !== fileId);
    renderFiles();
    showToast(`File "${fileName}" was deleted`, 'info');
  });

  socket.on('chat-message', (msg) => {
    addChatMessage(msg);
  });

  socket.on('error-message', ({ message }) => {
    showToast(message, 'error');
    setTimeout(() => {
      window.location.href = '/';
    }, 2000);
  });

  socket.on('disconnect', () => {
    showToast('Disconnected from server. Reconnecting...', 'error');
  });

  socket.on('reconnect', () => {
    showToast('Reconnected!', 'success');
    socket.emit('join-room', { roomId, username });
  });
}

// ─── Update Room Header ────────────────────────────────────────────
function updateRoomHeader(room) {
  document.getElementById('roomTitle').textContent = room.name;
  document.getElementById('roomIdText').textContent = room.id;
  document.getElementById('roomCreator').textContent = `Created by ${room.createdBy}`;
  document.title = `${room.name} - FileShare`;
}

// ─── Update Users List ──────────────────────────────────────────────
function updateUsersList(users) {
  const list = document.getElementById('usersList');
  list.innerHTML = '';

  users.forEach((user, index) => {
    const item = document.createElement('div');
    item.className = 'user-item';
    const isYou = user === username;
    item.innerHTML = `
      <div class="user-avatar">${getInitials(user)}</div>
      <span class="user-name">${escapeHtml(user)}</span>
      ${isYou ? '<span class="user-badge">You</span>' : ''}
    `;
    list.appendChild(item);
  });
}

// ─── Render Files ───────────────────────────────────────────────────
function renderFiles() {
  const grid = document.getElementById('filesGrid');
  const empty = document.getElementById('emptyState');
  const countBadge = document.getElementById('fileCount');

  countBadge.textContent = currentFiles.length;

  if (currentFiles.length === 0) {
    empty.style.display = 'block';
    grid.innerHTML = '';
    return;
  }

  empty.style.display = 'none';
  grid.innerHTML = '';

  // Show newest first
  const sortedFiles = [...currentFiles].reverse();

  sortedFiles.forEach((file) => {
    const card = document.createElement('div');
    card.className = 'file-card';
    card.setAttribute('data-file-id', file.id);

    const isPreviewable = file.mimetype && (
      file.mimetype.startsWith('image/') ||
      file.mimetype.startsWith('video/') ||
      file.mimetype.startsWith('audio/') ||
      file.mimetype === 'application/pdf'
    );

    card.innerHTML = `
      <div class="file-card-header">
        <div class="file-type-icon ${file.icon}">
          ${getFileIconEmoji(file.icon)}
        </div>
        <div class="file-details">
          <div class="file-name" title="${escapeHtml(file.originalName)}">${escapeHtml(file.originalName)}</div>
          <div class="file-meta">
            <span>${file.sizeFormatted}</span>
            <span>•</span>
            <span>${formatTime(file.uploadedAt)}</span>
          </div>
        </div>
      </div>
      <div class="file-card-footer">
        <div class="file-uploader">
          👤 ${escapeHtml(file.uploadedBy)}
        </div>
        <div class="file-actions">
          ${isPreviewable ? `
            <button class="file-action-btn preview" onclick="previewFile('${file.id}', '${file.mimetype}')" title="Preview">
              👁️
            </button>
          ` : ''}
          <button class="file-action-btn download" onclick="downloadFile('${file.id}')" title="Download">
            ⬇️
          </button>
          <button class="file-action-btn delete" onclick="deleteFile('${file.id}', '${escapeHtml(file.originalName)}')" title="Delete">
            🗑️
          </button>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ─── File Actions ───────────────────────────────────────────────────
function downloadFile(fileId) {
  const link = document.createElement('a');
  link.href = `/api/rooms/${roomId}/files/${fileId}/download`;
  link.download = '';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Download started', 'success');
}

function deleteFile(fileId, fileName) {
  if (!confirm(`Delete "${fileName}"? This cannot be undone.`)) return;

  fetch(`/api/rooms/${roomId}/files/${fileId}`, {
    method: 'DELETE'
  })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast('File deleted', 'success');
      } else {
        showToast(data.error || 'Failed to delete file', 'error');
      }
    })
    .catch(() => {
      showToast('Network error', 'error');
    });
}

function previewFile(fileId, mimetype) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
  };

  const modal = document.createElement('div');
  modal.className = 'modal preview-modal';

  const url = `/api/rooms/${roomId}/files/${fileId}/preview`;

  let content = '';

  if (mimetype.startsWith('image/')) {
    content = `<img src="${url}" alt="Preview" style="max-width:100%; max-height:75vh; border-radius:8px;">`;
  } else if (mimetype.startsWith('video/')) {
    content = `<video controls autoplay style="max-width:100%; max-height:75vh; border-radius:8px;">
      <source src="${url}" type="${mimetype}">
      Your browser does not support this video.
    </video>`;
  } else if (mimetype.startsWith('audio/')) {
    content = `<div style="padding:40px 20px; text-align:center;">
      <div style="font-size:64px; margin-bottom:20px;">🎵</div>
      <audio controls autoplay style="width:100%;">
        <source src="${url}" type="${mimetype}">
        Your browser does not support this audio.
      </audio>
    </div>`;
  } else if (mimetype === 'application/pdf') {
    content = `<iframe src="${url}" style="width:100%; height:75vh; border:none; border-radius:8px;"></iframe>`;
  }

  modal.innerHTML = `
    <div style="display:flex; justify-content:flex-end; margin-bottom:12px;">
      <button onclick="this.closest('.modal-overlay').remove()" 
              style="background:var(--bg-tertiary); border:1px solid var(--border-color); color:var(--text-primary); 
                     width:36px; height:36px; border-radius:8px; cursor:pointer; font-size:16px;">✕</button>
    </div>
    ${content}
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// ─── File Upload ────────────────────────────────────────────────────
const uploadZone = document.getElementById('uploadZone');
const fileInput = document.getElementById('fileInput');
const uploadProgress = document.getElementById('uploadProgress');
const progressBar = document.getElementById('progressBar');
const progressFileName = document.getElementById('progressFileName');
const progressPercent = document.getElementById('progressPercent');

// Click to browse
uploadZone.addEventListener('click', () => {
  fileInput.click();
});

// File input change
fileInput.addEventListener('change', (e) => {
  const files = e.target.files;
  if (files.length > 0) {
    uploadFiles(files);
  }
  fileInput.value = '';
});

// Drag & Drop
uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const files = e.dataTransfer.files;
  if (files.length > 0) {
    uploadFiles(files);
  }
});

// Prevent default drag behavior on document
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// Upload files sequentially
async function uploadFiles(fileList) {
  const files = Array.from(fileList);

  for (let i = 0; i < files.length; i++) {
    await uploadSingleFile(files[i], i + 1, files.length);
  }
}

function uploadSingleFile(file, current, total) {
  return new Promise((resolve) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('username', username);

    const xhr = new XMLHttpRequest();

    // Show progress
    uploadProgress.classList.add('active');
    const label = total > 1 ? `(${current}/${total}) ${file.name}` : file.name;
    progressFileName.textContent = `Uploading: ${label}`;
    progressPercent.textContent = '0%';
    progressBar.style.width = '0%';

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const percent = Math.round((e.loaded / e.total) * 100);
        progressBar.style.width = `${percent}%`;
        progressPercent.textContent = `${percent}%`;
      }
    });

    xhr.addEventListener('load', () => {
      try {
        const response = JSON.parse(xhr.responseText);
        if (xhr.status === 200 && response.success) {
          showToast(`"${file.name}" uploaded successfully!`, 'success');
        } else {
          showToast(response.error || `Failed to upload "${file.name}"`, 'error');
        }
      } catch (e) {
        showToast(`Failed to upload "${file.name}"`, 'error');
      }

      // Hide progress after last file
      if (current === total) {
        setTimeout(() => {
          uploadProgress.classList.remove('active');
          progressBar.style.width = '0%';
        }, 1000);
      }
      resolve();
    });

    xhr.addEventListener('error', () => {
      showToast(`Network error uploading "${file.name}"`, 'error');
      if (current === total) {
        uploadProgress.classList.remove('active');
      }
      resolve();
    });

    xhr.addEventListener('abort', () => {
      showToast(`Upload cancelled: "${file.name}"`, 'error');
      if (current === total) {
        uploadProgress.classList.remove('active');
      }
      resolve();
    });

    xhr.open('POST', `/api/rooms/${roomId}/upload`);
    xhr.send(formData);
  });
}

// ─── Copy Room ID ───────────────────────────────────────────────────
document.getElementById('roomIdBadge').addEventListener('click', () => {
  const id = document.getElementById('roomIdText').textContent;
  navigator.clipboard.writeText(id).then(() => {
    showToast('Room code copied to clipboard!', 'success');
  }).catch(() => {
    // Fallback copy
    const textArea = document.createElement('textarea');
    textArea.value = id;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    showToast('Room code copied to clipboard!', 'success');
  });
});

// ─── Sidebar Tabs ───────────────────────────────────────────────────
const tabUsers = document.getElementById('tabUsers');
const tabChat = document.getElementById('tabChat');
const usersPanel = document.getElementById('usersPanel');
const chatPanel = document.getElementById('chatPanel');

tabUsers.addEventListener('click', () => {
  tabUsers.classList.add('active');
  tabChat.classList.remove('active');
  usersPanel.classList.add('active');
  chatPanel.classList.remove('active');
});

tabChat.addEventListener('click', () => {
  tabChat.classList.add('active');
  tabUsers.classList.remove('active');
  chatPanel.classList.add('active');
  usersPanel.classList.remove('active');
});

// ─── Chat ───────────────────────────────────────────────────────────
const chatInput = document.getElementById('chatInput');
const chatSendBtn = document.getElementById('chatSendBtn');
const chatMessages = document.getElementById('chatMessages');

function sendChatMessage() {
  const message = chatInput.value.trim();
  if (!message || !socket) return;

  socket.emit('chat-message', {
    roomId,
    message,
    username
  });

  chatInput.value = '';
  chatInput.focus();
}

chatSendBtn.addEventListener('click', sendChatMessage);

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
});

function addChatMessage(msg) {
  const div = document.createElement('div');
  div.className = 'chat-message';
  div.innerHTML = `
    <div class="chat-message-header">
      <span class="chat-message-user">${escapeHtml(msg.username)}</span>
      <span class="chat-message-time">${formatTime(msg.timestamp)}</span>
    </div>
    <div class="chat-message-text">${escapeHtml(msg.message)}</div>
  `;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addSystemMessage(text) {
  const div = document.createElement('div');
  div.className = 'chat-message system';
  div.innerHTML = `
    <div class="chat-message-text">${escapeHtml(text)}</div>
  `;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// ─── Sidebar Toggle (Mobile) ────────────────────────────────────────
const sidebarToggle = document.getElementById('sidebarToggle');
const sidebar = document.getElementById('sidebar');

sidebarToggle.addEventListener('click', () => {
  sidebar.classList.toggle('open');
});

// Close sidebar when clicking outside on mobile
document.addEventListener('click', (e) => {
  if (window.innerWidth <= 900 &&
    sidebar.classList.contains('open') &&
    !sidebar.contains(e.target) &&
    e.target !== sidebarToggle) {
    sidebar.classList.remove('open');
  }
});

// ─── Escape HTML ────────────────────────────────────────────────────
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ─── Paste file support ─────────────────────────────────────────────
document.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;

  const files = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].kind === 'file') {
      const file = items[i].getAsFile();
      if (file) files.push(file);
    }
  }

  if (files.length > 0) {
    e.preventDefault();
    uploadFiles(files);
    showToast(`Pasted ${files.length} file(s) for upload`, 'info');
  }
});

// ─── Keyboard Shortcuts ─────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  // Ctrl+U to upload
  if ((e.ctrlKey || e.metaKey) && e.key === 'u') {
    e.preventDefault();
    fileInput.click();
  }
});

// ─── Warn before leaving ────────────────────────────────────────────
window.addEventListener('beforeunload', (e) => {
  if (uploadProgress.classList.contains('active')) {
    e.preventDefault();
    e.returnValue = 'Upload in progress. Are you sure you want to leave?';
  }
});