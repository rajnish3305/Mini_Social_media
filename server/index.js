require('dotenv').config();

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { pool, query, initSchema } = require('./db');
const { seedIfEmpty } = require('./seed');
const {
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
} = require('./utils');

const UPLOADS_DIR = path.join(__dirname, '..', 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SHOW_DEMO_HINT = !IS_PROD || process.env.SHOW_DEMO_HINT === 'true';

// Trust first reverse proxy (Render, Railway, Nginx, etc.)
if (IS_PROD) {
  app.set('trust proxy', 1);
}

// Security headers (allow Google Fonts and external images)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
        connectSrc: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

app.use('/api', apiLimiter);
app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Helper to wrap async route handlers cleanly
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// ---- Session / Auth Middleware ----

function setSessionCookie(res, token) {
  const maxAge = SESSION_TTL_DAYS * 24 * 60 * 60;
  const secureFlag = IS_PROD ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`
  );
}

function clearSessionCookie(res) {
  const secureFlag = IS_PROD ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

async function createSession(userId) {
  const token = generateToken();
  await query(
    `INSERT INTO sessions (token, user_id, expires_at)
     VALUES ($1, $2, NOW() + $3::interval)`,
    [token, userId, `${SESSION_TTL_DAYS} days`]
  );
  return token;
}

const attachUser = asyncHandler(async (req, _res, next) => {
  req.user = null;
  req.sessionToken = null;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return next();

  const { rows } = await query(
    `SELECT u.id, u.username, u.email, u.display_name, u.bio, u.location,
            u.website, u.avatar_url, u.avatar_color, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token]
  );

  if (rows[0]) {
    req.user = rows[0];
    req.sessionToken = token;
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

app.use(attachUser);

// ---- Helper Queries ----

async function getUserWithStats(userId, viewerId) {
  const v = viewerId || 0;
  const { rows } = await query(
    `SELECT u.id, u.username, u.display_name, u.bio, u.location, u.website,
            u.avatar_url, u.avatar_color, u.created_at,
            (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
            (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count,
            (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
            EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id) AS is_following
     FROM users u
     WHERE u.id = $2`,
    [v, userId]
  );
  return formatUserRow(rows[0]);
}

function formatPostRow(row) {
  return {
    id: row.id,
    content: row.content,
    imageUrl: row.image_url || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    likesCount: Number(row.likes_count ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    isLiked: Boolean(row.is_liked),
    author: {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url || '',
      avatarColor: row.avatar_color || '#6366f1',
      isFollowing: Boolean(row.is_following),
    },
  };
}

async function getPostById(postId, viewerId) {
  const v = viewerId || 0;
  const { rows } = await query(
    `SELECT p.id, p.user_id, p.content, p.image_url, p.created_at, p.updated_at,
            u.username, u.display_name, u.avatar_url, u.avatar_color,
            (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
            (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS is_liked,
            EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) AS is_following
     FROM posts p
     JOIN users u ON u.id = p.user_id
     WHERE p.id = $2`,
    [v, postId]
  );
  return rows[0] ? formatPostRow(rows[0]) : null;
}

// ---- Health Check ----

app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    await query('SELECT 1');
    res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
  })
);

// ---- Auth Routes ----

app.get(
  '/api/auth/me',
  asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.json({ user: null, showDemoHint: SHOW_DEMO_HINT });
    }
    const user = await getUserWithStats(req.user.id, req.user.id);
    res.json({ user: { ...user, email: req.user.email }, showDemoHint: SHOW_DEMO_HINT });
  })
);

app.post(
  '/api/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.body.username);
    const email = String(req.body.email || '').trim().toLowerCase();
    const displayName = String(req.body.displayName || '').trim();
    const password = String(req.body.password || '');

    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Username must be 3–24 characters using lowercase letters, numbers, or underscores.',
      });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (displayName.length < 2 || displayName.length > 50) {
      return res.status(400).json({ error: 'Display name must be between 2 and 50 characters.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const { rows: existingRows } = await query(
      `SELECT id, username, email FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)`,
      [username, email]
    );
    const existing = existingRows[0];
    if (existing) {
      if (existing.username.toLowerCase() === username) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarColor = randomAvatarColor();

    const { rows } = await query(
      `INSERT INTO users (username, email, password_hash, display_name, avatar_color)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [username, email, passwordHash, displayName, avatarColor]
    );

    const userId = rows[0].id;
    const token = await createSession(userId);
    setSessionCookie(res, token);

    const user = await getUserWithStats(userId, userId);
    res.status(201).json({ user: { ...user, email } });
  })
);

app.post(
  '/api/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const identifier = String(req.body.identifier || req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Please enter your email/username and password.' });
    }

    const { rows } = await query(
      `SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2)`,
      [identifier, identifier.replace(/^@/, '')]
    );
    const row = rows[0];

    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please try again.' });
    }

    const token = await createSession(row.id);
    setSessionCookie(res, token);

    const user = await getUserWithStats(row.id, row.id);
    res.json({ user: { ...user, email: row.email } });
  })
);

app.post(
  '/api/auth/logout',
  asyncHandler(async (req, res) => {
    if (req.sessionToken) {
      await query('DELETE FROM sessions WHERE token = $1', [req.sessionToken]);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

// ---- Upload Route ----

app.post('/api/upload', requireAuth, (req, res) => {
  const dataUrl = String(req.body.dataUrl || '');
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Only PNG, JPG, WEBP, or GIF images are supported.' });
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image must be 5 MB or smaller.' });
  }

  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const filepath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(filepath, buffer);

  res.status(201).json({ url: `/uploads/${filename}` });
});

// ---- Users & Profiles Routes ----

app.put(
  '/api/users/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const displayName = String(req.body.displayName || '').trim();
    const bio = String(req.body.bio || '').trim().slice(0, 220);
    const location = String(req.body.location || '').trim().slice(0, 60);
    const websiteRaw = String(req.body.website || '').trim();
    const website = websiteRaw
      ? sanitizeUrl(websiteRaw.match(/^https?:\/\//i) ? websiteRaw : `https://${websiteRaw}`)
      : '';
    const avatarUrl = sanitizeUrl(req.body.avatarUrl || '');
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor || '')
      ? req.body.avatarColor
      : req.user.avatar_color;

    if (displayName.length < 2 || displayName.length > 50) {
      return res.status(400).json({ error: 'Display name must be between 2 and 50 characters.' });
    }

    await query(
      `UPDATE users
       SET display_name = $1, bio = $2, location = $3, website = $4, avatar_url = $5, avatar_color = $6
       WHERE id = $7`,
      [displayName, bio, location, website, avatarUrl, avatarColor, req.user.id]
    );

    const user = await getUserWithStats(req.user.id, req.user.id);
    res.json({ user: { ...user, email: req.user.email } });
  })
);

app.get(
  '/api/users/suggestions',
  asyncHandler(async (req, res) => {
    const viewerId = req.user ? req.user.id : 0;
    const limit = Math.min(Number(req.query.limit) || 5, 20);

    const { rows } = await query(
      `SELECT u.id, u.username, u.display_name, u.bio, u.location, u.website,
              u.avatar_url, u.avatar_color, u.created_at,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count,
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id) AS is_following
       FROM users u
       WHERE u.id <> $1
       ORDER BY is_following ASC, followers_count DESC, u.created_at DESC
       LIMIT $2`,
      [viewerId, limit]
    );

    res.json({ users: rows.map(formatUserRow) });
  })
);

app.get(
  '/api/users/search',
  asyncHandler(async (req, res) => {
    const viewerId = req.user ? req.user.id : 0;
    const q = String(req.query.q || '').trim().replace(/^@/, '');
    if (!q) {
      return res.json({ users: [] });
    }
    const pattern = `%${q}%`;
    const { rows } = await query(
      `SELECT u.id, u.username, u.display_name, u.bio, u.location, u.website,
              u.avatar_url, u.avatar_color, u.created_at,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id = u.id) AS following_count,
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = u.id) AS is_following
       FROM users u
       WHERE u.username ILIKE $2 OR u.display_name ILIKE $2 OR u.bio ILIKE $2
       ORDER BY followers_count DESC
       LIMIT 20`,
      [viewerId, pattern]
    );

    res.json({ users: rows.map(formatUserRow) });
  })
);

app.get(
  '/api/users/:username',
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const viewerId = req.user ? req.user.id : 0;
    const { rows } = await query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [
      username,
    ]);
    if (!rows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const user = await getUserWithStats(rows[0].id, viewerId);
    res.json({ user });
  })
);

app.post(
  '/api/users/:username/follow',
  requireAuth,
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const { rows: targetRows } = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    const target = targetRows[0];
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }

    const { rows: existing } = await query(
      'SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2',
      [req.user.id, target.id]
    );

    let isFollowing;
    if (existing.length > 0) {
      await query('DELETE FROM follows WHERE follower_id = $1 AND following_id = $2', [
        req.user.id,
        target.id,
      ]);
      isFollowing = false;
    } else {
      await query('INSERT INTO follows (follower_id, following_id) VALUES ($1, $2)', [
        req.user.id,
        target.id,
      ]);
      isFollowing = true;
    }

    const { rows: fCountRows } = await query(
      'SELECT COUNT(*)::int AS c FROM follows WHERE following_id = $1',
      [target.id]
    );
    const { rows: myCountRows } = await query(
      'SELECT COUNT(*)::int AS c FROM follows WHERE follower_id = $1',
      [req.user.id]
    );

    res.json({
      isFollowing,
      followersCount: fCountRows[0].c,
      myFollowingCount: myCountRows[0].c,
    });
  })
);

app.get(
  '/api/users/:username/followers',
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const viewerId = req.user ? req.user.id : 0;
    const { rows: targetRows } = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    if (!targetRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { rows } = await query(
      `SELECT u.id, u.username, u.display_name, u.bio, u.location, u.website,
              u.avatar_url, u.avatar_color, u.created_at,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.follower_id = u.id) AS following_count,
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = $1 AND f3.following_id = u.id) AS is_following
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $2
       ORDER BY f.created_at DESC`,
      [viewerId, targetRows[0].id]
    );

    res.json({ users: rows.map(formatUserRow) });
  })
);

app.get(
  '/api/users/:username/following',
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const viewerId = req.user ? req.user.id : 0;
    const { rows: targetRows } = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    if (!targetRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { rows } = await query(
      `SELECT u.id, u.username, u.display_name, u.bio, u.location, u.website,
              u.avatar_url, u.avatar_color, u.created_at,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.following_id = u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f2 WHERE f2.follower_id = u.id) AS following_count,
              (SELECT COUNT(*)::int FROM posts p WHERE p.user_id = u.id) AS posts_count,
              EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = $1 AND f3.following_id = u.id) AS is_following
       FROM follows f
       JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = $2
       ORDER BY f.created_at DESC`,
      [viewerId, targetRows[0].id]
    );

    res.json({ users: rows.map(formatUserRow) });
  })
);

app.get(
  '/api/users/:username/posts',
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const viewerId = req.user ? req.user.id : 0;
    const { rows: targetRows } = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    if (!targetRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { rows } = await query(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.created_at, p.updated_at,
              u.username, u.display_name, u.avatar_url, u.avatar_color,
              (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS is_liked,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) AS is_following
       FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $2
       ORDER BY p.created_at DESC`,
      [viewerId, targetRows[0].id]
    );

    res.json({ posts: rows.map(formatPostRow) });
  })
);

app.get(
  '/api/users/:username/likes',
  asyncHandler(async (req, res) => {
    const username = normalizeUsername(req.params.username);
    const viewerId = req.user ? req.user.id : 0;
    const { rows: targetRows } = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    if (!targetRows[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { rows } = await query(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.created_at, p.updated_at,
              u.username, u.display_name, u.avatar_url, u.avatar_color,
              (SELECT COUNT(*)::int FROM likes l2 WHERE l2.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              EXISTS(SELECT 1 FROM likes l2 WHERE l2.post_id = p.id AND l2.user_id = $1) AS is_liked,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) AS is_following
       FROM likes l
       JOIN posts p ON p.id = l.post_id
       JOIN users u ON u.id = p.user_id
       WHERE l.user_id = $2
       ORDER BY l.created_at DESC`,
      [viewerId, targetRows[0].id]
    );

    res.json({ posts: rows.map(formatPostRow) });
  })
);

// ---- Posts Routes ----

app.get(
  '/api/posts',
  asyncHandler(async (req, res) => {
    const viewerId = req.user ? req.user.id : 0;
    const feed = String(req.query.feed || 'all').toLowerCase();
    const q = String(req.query.q || '').trim();
    const tag = String(req.query.tag || '').trim().replace(/^#/, '').toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const where = [];
    const params = [viewerId];

    if (feed === 'following') {
      if (!req.user) {
        return res.json({ posts: [], total: 0 });
      }
      params.push(req.user.id);
      const idx = params.length;
      where.push(
        `(p.user_id = $${idx} OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $${idx} AND f.following_id = p.user_id))`
      );
    }

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      where.push(`(p.content ILIKE $${idx} OR u.username ILIKE $${idx} OR u.display_name ILIKE $${idx})`);
    }

    if (tag) {
      params.push(`%#${tag}%`);
      const idx = params.length;
      where.push(`LOWER(p.content) LIKE $${idx}`);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const { rows } = await query(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.created_at, p.updated_at,
              u.username, u.display_name, u.avatar_url, u.avatar_color,
              (SELECT COUNT(*)::int FROM likes l WHERE l.post_id = p.id) AS likes_count,
              (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comments_count,
              EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS is_liked,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.following_id = p.user_id) AS is_following
       FROM posts p
       JOIN users u ON u.id = p.user_id
       ${whereClause}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    res.json({ posts: rows.map(formatPostRow) });
  })
);

app.get(
  '/api/posts/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid post id.' });
    }
    const post = await getPostById(id, req.user ? req.user.id : 0);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    res.json({ post });
  })
);

app.post(
  '/api/posts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const content = String(req.body.content || '').trim();
    const imageUrl = sanitizeUrl(req.body.imageUrl || '');

    if (!content && !imageUrl) {
      return res.status(400).json({ error: 'Write something or attach an image to post.' });
    }
    if (content.length > 500) {
      return res.status(400).json({ error: 'Posts must be 500 characters or fewer.' });
    }

    const { rows } = await query(
      `INSERT INTO posts (user_id, content, image_url) VALUES ($1, $2, $3) RETURNING id`,
      [req.user.id, content, imageUrl]
    );

    const post = await getPostById(rows[0].id, req.user.id);
    res.status(201).json({ post });
  })
);

app.put(
  '/api/posts/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { rows } = await query('SELECT id, user_id FROM posts WHERE id = $1', [id]);
    const existing = rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own posts.' });
    }

    const content = String(req.body.content || '').trim();
    const imageUrl = req.body.imageUrl !== undefined ? sanitizeUrl(req.body.imageUrl) : undefined;

    if (!content) {
      return res.status(400).json({ error: 'Post content cannot be empty.' });
    }
    if (content.length > 500) {
      return res.status(400).json({ error: 'Posts must be 500 characters or fewer.' });
    }

    if (imageUrl !== undefined) {
      await query(
        `UPDATE posts SET content = $1, image_url = $2, updated_at = NOW() WHERE id = $3`,
        [content, imageUrl, id]
      );
    } else {
      await query(`UPDATE posts SET content = $1, updated_at = NOW() WHERE id = $2`, [content, id]);
    }

    const post = await getPostById(id, req.user.id);
    res.json({ post });
  })
);

app.delete(
  '/api/posts/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { rows } = await query('SELECT id, user_id FROM posts WHERE id = $1', [id]);
    const existing = rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }

    await query('DELETE FROM posts WHERE id = $1', [id]);
    res.json({ ok: true });
  })
);

app.post(
  '/api/posts/:id/like',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { rows: postRows } = await query('SELECT id FROM posts WHERE id = $1', [id]);
    if (!postRows[0]) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const { rows: existing } = await query(
      'SELECT 1 FROM likes WHERE user_id = $1 AND post_id = $2',
      [req.user.id, id]
    );

    let isLiked;
    if (existing.length > 0) {
      await query('DELETE FROM likes WHERE user_id = $1 AND post_id = $2', [req.user.id, id]);
      isLiked = false;
    } else {
      await query('INSERT INTO likes (user_id, post_id) VALUES ($1, $2)', [req.user.id, id]);
      isLiked = true;
    }

    const { rows: countRows } = await query(
      'SELECT COUNT(*)::int AS c FROM likes WHERE post_id = $1',
      [id]
    );

    res.json({ isLiked, likesCount: countRows[0].c });
  })
);

// ---- Comments Routes ----

app.get(
  '/api/posts/:id/comments',
  asyncHandler(async (req, res) => {
    const postId = Number(req.params.id);
    const { rows } = await query(
      `SELECT c.id, c.post_id, c.user_id, c.content, c.created_at,
              u.username, u.display_name, u.avatar_url, u.avatar_color
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.post_id = $1
       ORDER BY c.created_at ASC, c.id ASC`,
      [postId]
    );

    const comments = rows.map((row) => ({
      id: row.id,
      postId: row.post_id,
      content: row.content,
      createdAt: row.created_at,
      author: {
        id: row.user_id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url || '',
        avatarColor: row.avatar_color || '#6366f1',
      },
    }));

    res.json({ comments });
  })
);

app.post(
  '/api/posts/:id/comments',
  requireAuth,
  asyncHandler(async (req, res) => {
    const postId = Number(req.params.id);
    const { rows: postRows } = await query('SELECT id FROM posts WHERE id = $1', [postId]);
    if (!postRows[0]) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const content = String(req.body.content || '').trim();
    if (!content) {
      return res.status(400).json({ error: 'Comment cannot be empty.' });
    }
    if (content.length > 300) {
      return res.status(400).json({ error: 'Comments must be 300 characters or fewer.' });
    }

    const { rows: inserted } = await query(
      `INSERT INTO comments (post_id, user_id, content) VALUES ($1, $2, $3) RETURNING id`,
      [postId, req.user.id, content]
    );

    const { rows } = await query(
      `SELECT c.id, c.post_id, c.user_id, c.content, c.created_at,
              u.username, u.display_name, u.avatar_url, u.avatar_color
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.id = $1`,
      [inserted[0].id]
    );
    const row = rows[0];

    const { rows: countRows } = await query(
      'SELECT COUNT(*)::int AS c FROM comments WHERE post_id = $1',
      [postId]
    );

    res.status(201).json({
      comment: {
        id: row.id,
        postId: row.post_id,
        content: row.content,
        createdAt: row.created_at,
        author: {
          id: row.user_id,
          username: row.username,
          displayName: row.display_name,
          avatarUrl: row.avatar_url || '',
          avatarColor: row.avatar_color || '#6366f1',
        },
      },
      commentsCount: countRows[0].c,
    });
  })
);

app.delete(
  '/api/comments/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { rows } = await query('SELECT id, post_id, user_id FROM comments WHERE id = $1', [id]);
    const comment = rows[0];
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }
    if (comment.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own comments.' });
    }

    await query('DELETE FROM comments WHERE id = $1', [id]);
    const { rows: countRows } = await query(
      'SELECT COUNT(*)::int AS c FROM comments WHERE post_id = $1',
      [comment.post_id]
    );

    res.json({ ok: true, postId: comment.post_id, commentsCount: countRows[0].c });
  })
);

// ---- Trending Hashtags ----

app.get(
  '/api/trending',
  asyncHandler(async (_req, res) => {
    const { rows } = await query('SELECT content FROM posts ORDER BY created_at DESC LIMIT 200');
    const counts = new Map();
    for (const row of rows) {
      for (const tag of extractHashtags(row.content)) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    const tags = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag, count]) => ({ tag, count }));

    res.json({ tags });
  })
);

// Fallback for SPA routing
app.get('/{*splat}', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint not found.' });
  }
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

async function cleanupExpiredSessions() {
  try {
    const res = await query('DELETE FROM sessions WHERE expires_at <= NOW()');
    if (res.rowCount > 0) {
      console.log(`Cleaned up ${res.rowCount} expired session(s).`);
    }
  } catch (err) {
    console.error('Session cleanup error:', err.message);
  }
}

async function start() {
  try {
    await initSchema();
    const seeded = await seedIfEmpty();
    if (seeded) {
      console.log('Seeded initial users, posts, comments, likes, and follows in PostgreSQL.');
    }
    await cleanupExpiredSessions();
    setInterval(cleanupExpiredSessions, 60 * 60 * 1000).unref();

    app.listen(PORT, () => {
      console.log(
        `Pulse Social Media Platform running at http://localhost:${PORT} (PostgreSQL, ${IS_PROD ? 'production' : 'development'})`
      );
    });
  } catch (err) {
    console.error('Failed to connect/initialize PostgreSQL database:', err.message);
    console.error(
      'Check your .env file (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD or DATABASE_URL) and ensure PostgreSQL is running.'
    );
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

start();
