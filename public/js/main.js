// ─── Toast Notifications ────────────────────────────────────────────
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
  }, 3000);
}

// ─── Create Room ────────────────────────────────────────────────────
document.getElementById('createForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('createUsername').value.trim();
  const roomName = document.getElementById('roomName').value.trim();
  const btn = document.getElementById('createBtn');

  if (!username || !roomName) {
    showToast('Please fill in all fields', 'error');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Creating...';

  try {
    const response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomName, username })
    });

    const data = await response.json();

    if (data.success) {
      sessionStorage.setItem('username', username);
      sessionStorage.setItem('roomId', data.roomId);
      showToast(`Room created! Code: ${data.roomId}`, 'success');

      setTimeout(() => {
        window.location.href = `/room/${data.roomId}`;
      }, 500);
    } else {
      showToast(data.error || 'Failed to create room', 'error');
      btn.disabled = false;
      btn.innerHTML = '✨ Create Room';
    }
  } catch (err) {
    console.error('Create room error:', err);
    showToast('Network error. Please try again.', 'error');
    btn.disabled = false;
    btn.innerHTML = '✨ Create Room';
  }
});

// ─── Join Room ──────────────────────────────────────────────────────
document.getElementById('joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('joinUsername').value.trim();
  const roomCode = document.getElementById('roomCode').value.trim().toUpperCase();
  const btn = document.getElementById('joinBtn');

  if (!username || !roomCode) {
    showToast('Please fill in all fields', 'error');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Joining...';

  try {
    const response = await fetch(`/api/rooms/${roomCode}`);
    const data = await response.json();

    if (data.success) {
      sessionStorage.setItem('username', username);
      sessionStorage.setItem('roomId', roomCode);
      showToast(`Joining room: ${data.room.name}`, 'success');

      setTimeout(() => {
        window.location.href = `/room/${roomCode}`;
      }, 500);
    } else {
      showToast(data.error || 'Room not found', 'error');
      btn.disabled = false;
      btn.innerHTML = '🔗 Join Room';
    }
  } catch (err) {
    console.error('Join room error:', err);
    showToast('Network error. Please try again.', 'error');
    btn.disabled = false;
    btn.innerHTML = '🔗 Join Room';
  }
});

// ─── Auto-fill from URL params ──────────────────────────────────────
(function () {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (code) {
    document.getElementById('roomCode').value = code.toUpperCase();
    document.getElementById('joinUsername').focus();
  }
})();