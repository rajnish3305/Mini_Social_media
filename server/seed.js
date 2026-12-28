const bcrypt = require('bcryptjs');
const { query } = require('./db');

async function seedIfEmpty() {
  const { rows } = await query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count > 0) {
    return false;
  }

  const passwordHash = bcrypt.hashSync('password123', 10);

  const users = [
    {
      username: 'alex',
      email: 'alex@pulse.dev',
      display_name: 'Alex Rivera',
      bio: 'Full-stack developer building clean web apps. Coffee, code & weekend trails.',
      location: 'San Francisco, CA',
      website: 'https://alexrivera.dev',
      avatar_color: '#6366f1',
    },
    {
      username: 'maya',
      email: 'maya@pulse.dev',
      display_name: 'Maya Lin',
      bio: 'Product designer obsessed with typography, micro-interactions, and calm UI.',
      location: 'Seattle, WA',
      website: 'https://mayalin.design',
      avatar_color: '#ec4899',
    },
    {
      username: 'devon',
      email: 'devon@pulse.dev',
      display_name: 'Devon Brooks',
      bio: 'Photographer & traveler capturing quiet city mornings and golden hour skies.',
      location: 'Austin, TX',
      website: 'https://devonbrooks.photo',
      avatar_color: '#0ea5e9',
    },
    {
      username: 'priya',
      email: 'priya@pulse.dev',
      display_name: 'Priya Nair',
      bio: 'Data scientist & open-source contributor. Sharing notes on Python, SQL & AI.',
      location: 'Bengaluru, IN',
      website: 'https://priyanair.io',
      avatar_color: '#10b981',
    },
    {
      username: 'leo',
      email: 'leo@pulse.dev',
      display_name: 'Leo Martinez',
      bio: 'Indie maker & runner. Documenting small side projects every week.',
      location: 'Madrid, ES',
      website: '',
      avatar_color: '#f59e0b',
    },
  ];

  const userIds = {};
  for (const u of users) {
    const res = await query(
      `INSERT INTO users (username, email, password_hash, display_name, bio, location, website, avatar_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [u.username, u.email, passwordHash, u.display_name, u.bio, u.location, u.website, u.avatar_color]
    );
    userIds[u.username] = res.rows[0].id;
  }

  const posts = [
    {
      user: 'maya',
      content: 'Unpopular opinion: removing 30% of the borders and shadows in a UI almost always makes it feel twice as calm and readable. #design #ui',
      image_url: '',
      minutesAgo: 25,
    },
    {
      user: 'alex',
      content: 'Just migrated our lightweight social feed to PostgreSQL with Express.js and vanilla JS. Clean relational queries and super snappy! What stack are you shipping with this week? #webdev #javascript',
      image_url: '',
      minutesAgo: 95,
    },
    {
      user: 'devon',
      content: 'Caught this crisp morning fog rolling over the ridge right after sunrise. Definitely worth waking up at 5:30 AM. #photography #nature',
      image_url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1000&q=80',
      minutesAgo: 240,
    },
    {
      user: 'priya',
      content: 'Friendly reminder: adding proper indexes on your foreign keys in PostgreSQL makes feed queries with likes, comments, and follower joins dramatically faster. #sql #backend',
      image_url: '',
      minutesAgo: 420,
    },
    {
      user: 'leo',
      content: 'Finished a 10K run before work and finally fixed that stubborn state bug in my side project. Small wins compound. #indiemaker #running',
      image_url: '',
      minutesAgo: 680,
    },
    {
      user: 'maya',
      content: 'Favorite workspace setup lately: warm desk lamp, mechanical keyboard, single focus tab, and instrumental lo-fi. #workspace #design',
      image_url: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1000&q=80',
      minutesAgo: 1120,
    },
  ];

  const postIds = [];
  for (const p of posts) {
    const interval = `-${p.minutesAgo} minutes`;
    const res = await query(
      `INSERT INTO posts (user_id, content, image_url, created_at, updated_at)
       VALUES ($1, $2, $3, NOW() + $4::interval, NOW() + $4::interval)
       RETURNING id`,
      [userIds[p.user], p.content, p.image_url, interval]
    );
    postIds.push(res.rows[0].id);
  }

  const followPairs = [
    ['alex', 'maya'],
    ['alex', 'devon'],
    ['alex', 'priya'],
    ['maya', 'alex'],
    ['maya', 'devon'],
    ['devon', 'alex'],
    ['devon', 'leo'],
    ['priya', 'alex'],
    ['priya', 'maya'],
    ['leo', 'alex'],
    ['leo', 'priya'],
  ];
  for (const [f, t] of followPairs) {
    await query(
      `INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userIds[f], userIds[t]]
    );
  }

  const likePairs = [
    ['alex', 0], ['devon', 0], ['priya', 0],
    ['maya', 1], ['priya', 1], ['leo', 1], ['devon', 1],
    ['alex', 2], ['maya', 2], ['priya', 2],
    ['alex', 3], ['leo', 3],
    ['alex', 4], ['maya', 4],
    ['devon', 5], ['alex', 5],
  ];
  for (const [u, idx] of likePairs) {
    await query(
      `INSERT INTO likes (user_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userIds[u], postIds[idx]]
    );
  }

  const comments = [
    [postIds[0], 'alex', '100% agree. Whitespace does way more heavy lifting than extra divider lines.', '-18 minutes'],
    [postIds[0], 'priya', 'Yes! Soft surface contrast beats heavy borders every time.', '-10 minutes'],
    [postIds[1], 'maya', 'Love how fast vanilla JS feels when you keep the DOM updates simple.', '-70 minutes'],
    [postIds[1], 'leo', 'PostgreSQL + Express is such a rock-solid combo.', '-45 minutes'],
    [postIds[2], 'maya', 'That light is unreal. Wallpaper material!', '-190 minutes'],
    [postIds[3], 'alex', 'Learned this the hard way on a side project last month. Indexes saved it.', '-360 minutes'],
  ];
  for (const [postId, u, content, interval] of comments) {
    await query(
      `INSERT INTO comments (post_id, user_id, content, created_at)
       VALUES ($1, $2, $3, NOW() + $4::interval)`,
      [postId, userIds[u], content, interval]
    );
  }

  return true;
}

module.exports = { seedIfEmpty };
