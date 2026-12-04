// Shared helpers for all pages.

const USERS_CACHE = {};

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

function userName(id) {
  const user = USERS_CACHE[String(id)];
  return user ? user.name : 'Unknown';
}

function initials(name) {
  return (name || '?')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function roleBadge(role) {
  return `<span class="badge badge-${role}">${role}</span>`;
}

function personHtml(id) {
  const name = userName(id);
  return `<span class="person"><span class="avatar">${initials(name)}</span>${escapeHtml(name)}</span>`;
}

function money(amount) {
  return '$' + Number(amount || 0).toFixed(2);
}

let toastTimer;
function showToast(message) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 2200);
}

function openModal(id) {
  document.getElementById(id).hidden = false;
}

function closeModal(id) {
  document.getElementById(id).hidden = true;
}

// Close a modal when clicking the dark backdrop or any [data-close] button
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-backdrop')) e.target.hidden = true;
  const closer = e.target.closest('[data-close]');
  if (closer) closeModal(closer.dataset.close);
});

// Fill in the navbar user chip and wire up Sign out on every page
document.addEventListener('DOMContentLoaded', () => {
  const currentUser = getCurrentUser();
  const slot = document.getElementById('nav-user-name');

  if (slot && currentUser) {
    const uid = String(currentUser._id || currentUser.id || currentUser.userId || '');
    const name = currentUser.name || currentUser.email || 'Account';
    if (uid) {
      USERS_CACHE[uid] = { _id: uid, name, email: currentUser.email || '' };
    }
    slot.innerHTML = `<span class="person"><span class="avatar">${initials(name)}</span>${escapeHtml(name)}</span>`;
  }

  document.querySelector('.nav-user a[href="index.html"]')?.addEventListener('click', () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  });
});