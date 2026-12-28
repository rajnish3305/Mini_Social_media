# Pulse — Mini Social Media Platform

A full-stack mini social media application built with **HTML, CSS, vanilla JavaScript**, **Express.js**, and **PostgreSQL**.

## Features

- **User Authentication & Profiles**
  - Register, sign in, and sign out with hashed passwords (`bcryptjs`) and DB-backed `HttpOnly` sessions
  - Customizable profiles (display name, bio, location, website, avatar URL or accent color)
  - Profile stats for posts, followers, and following (with clickable Followers/Following lists)
  - Liked posts tab on every profile
- **Posts & Comments**
  - Create posts with text, `#hashtags`, image URLs, or local image uploads (`POST /api/upload`, up to 5 MB)
  - Edit and delete your own posts
  - Home Feed with **For You** and **Following** tabs
  - Inline expandable comments with add and delete support
- **Like / Follow System**
  - Like / unlike posts with live counts
  - Follow / unfollow users from the feed, sidebar suggestions, Explore page, or profile view
- **Search, Explore & Theme**
  - Search posts, `#hashtags`, and users
  - Trending hashtags widget in the sidebar
  - Light / Dark mode toggle (persisted in `localStorage`)

## PostgreSQL Setup (pgAdmin 4)

1. Open **pgAdmin 4** and ensure a database named **`socal_media`** exists.
2. Open [`.env`](.env) and set your PostgreSQL password:
   ```env
   PGHOST=localhost
   PGPORT=5432
   PGDATABASE=socal_media
   PGUSER=postgres
   PGPASSWORD=your_actual_password
   ```
   *(Or provide a full `DATABASE_URL` instead.)*
3. Start the server:
   ```bash
   npm install
   npm start
   ```
4. Open **http://localhost:3000** in your browser.

On first launch, all tables and indexes are created automatically in `socal_media`, and sample users, posts, comments, likes, and follows are seeded if `users` is empty.

**Demo account:** `alex@pulse.dev` / `password123`

## Database Schema

- `users` — accounts and profile details (case-insensitive unique indexes on `username` and `email`)
- `sessions` — active session tokens with expiry
- `posts` — text and optional image attachments
- `comments` — post replies
- `likes` — `(user_id, post_id)` composite primary key
- `follows` — `(follower_id, following_id)` composite primary key
