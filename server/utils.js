const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'pulse_session';
const SESSION_TTL_DAYS = 14;

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function sanitizeUrl(value) {
  if (!value) return '';
  const trimmed = String(value).trim();
  if (!trimmed) return '';
  // Allow relative local uploads
  if (trimmed.startsWith('/uploads/')) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.href;
    }
  } catch {
    return '';
  }
  return '';
}

const AVATAR_COLORS = [
  '#6366f1', '#ec4899', '#0ea5e9', '#10b981',
  '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6',
];

function randomAvatarColor() {
  return AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
}

function normalizeUsername(raw) {
  return String(raw || '').trim().toLowerCase().replace(/^@/, '');
}

function isValidUsername(username) {
  return /^[a-z0-9_]{3,24}$/.test(username);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function extractHashtags(text) {
  const matches = String(text || '').match(/#[a-zA-Z0-9_]{2,30}/g) || [];
  return [...new Set(matches.map((t) => t.toLowerCase()))];
}

function formatUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio || '',
    location: row.location || '',
    website: row.website || '',
    avatarUrl: row.avatar_url || '',
    avatarColor: row.avatar_color || '#6366f1',
    createdAt: row.created_at,
    followersCount: Number(row.followers_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
    postsCount: Number(row.posts_count ?? 0),
    isFollowing: Boolean(row.is_following),
  };
}

module.exports = {
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  parseCookies,
  generateToken,
  sanitizeUrl,
  randomAvatarColor,
  normalizeUsername,
  isValidUsername,
  isValidEmail,
  extractHashtags,
  formatUserRow,
};
