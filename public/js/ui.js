const UI = (() => {
  const AVATAR_COLORS = [
    '#6366f1', '#ec4899', '#0ea5e9', '#10b981',
    '#f59e0b', '#8b5cf6', '#ef4444', '#14b8a6',
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function avatarHtml(user, sizeClass = '') {
    const color = user?.avatarColor || '#6366f1';
    const label = esc(initials(user?.displayName || user?.username));
    if (user?.avatarUrl) {
      return `<div class="avatar ${sizeClass}" style="background:${esc(color)}"><img src="${esc(user.avatarUrl)}" alt="${esc(user.displayName)}" loading="lazy" /></div>`;
    }
    return `<div class="avatar ${sizeClass}" style="background:${esc(color)}">${label}</div>`;
  }

  function formatRelativeTime(sqliteDate) {
    if (!sqliteDate) return '';
    // SQLite CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS"
    const normalized = String(sqliteDate).includes('T')
      ? sqliteDate
      : String(sqliteDate).replace(' ', 'T') + 'Z';
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return '';

    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 45) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatPostContent(text) {
    const safe = esc(text);
    return safe.replace(/#([a-zA-Z0-9_]{2,30})/g, (_m, tag) => {
      return `<span class="hashtag" data-tag="${esc(tag.toLowerCase())}">#${esc(tag)}</span>`;
    });
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 2900);
  }

  function openModal(html) {
    const overlay = document.getElementById('modalOverlay');
    const content = document.getElementById('modalContent');
    content.innerHTML = html;
    overlay.classList.remove('hidden');
  }

  function closeModal() {
    const overlay = document.getElementById('modalOverlay');
    const content = document.getElementById('modalContent');
    overlay.classList.add('hidden');
    content.innerHTML = '';
  }

  function renderPostCard(post, currentUser, { expandedComments = null } = {}) {
    const isOwner = currentUser && currentUser.id === post.author.id;
    const isExpanded = expandedComments !== null;

    const ownerActions = isOwner
      ? `
        <button class="btn-icon" data-action="edit-post" data-id="${post.id}" title="Edit post" aria-label="Edit post">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </button>
        <button class="btn-icon danger" data-action="delete-post" data-id="${post.id}" title="Delete post" aria-label="Delete post">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      `
      : '';

    const commentsHtml = isExpanded
      ? renderCommentsSection(post.id, expandedComments, currentUser)
      : '';

    return `
      <article class="post-card" data-post-id="${post.id}">
        <div class="post-header">
          <div class="post-author" data-nav-profile="${esc(post.author.username)}">
            ${avatarHtml(post.author)}
            <div class="post-author-meta">
              <div class="post-author-name">${esc(post.author.displayName)}</div>
              <div class="post-author-sub">@${esc(post.author.username)} &middot; ${formatRelativeTime(post.createdAt)}</div>
            </div>
          </div>
          <div class="post-menu-actions">${ownerActions}</div>
        </div>

        ${post.content ? `<p class="post-content">${formatPostContent(post.content)}</p>` : ''}
        ${
          post.imageUrl
            ? `<div class="post-image-wrap"><img src="${esc(post.imageUrl)}" alt="Post attachment" loading="lazy" /></div>`
            : ''
        }

        <div class="post-actions">
          <button class="action-btn like-btn ${post.isLiked ? 'liked' : ''}" data-action="toggle-like" data-id="${post.id}" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
            <span class="like-count">${post.likesCount}</span>
          </button>

          <button class="action-btn comment-btn ${isExpanded ? 'open' : ''}" data-action="toggle-comments" data-id="${post.id}" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span class="comment-count">${post.commentsCount}</span>
          </button>
        </div>

        ${commentsHtml}
      </article>
    `;
  }

  function renderCommentsSection(postId, comments, currentUser) {
    const formHtml = currentUser
      ? `
        <form class="comment-form" data-comment-form="${postId}">
          ${avatarHtml(currentUser, 'avatar-sm')}
          <input type="text" class="comment-input" name="content" maxlength="300" placeholder="Write a comment..." required />
          <button class="btn btn-primary btn-sm" type="submit">Reply</button>
        </form>
      `
      : `<div class="comments-empty">Sign in to join the conversation.</div>`;

    const listHtml =
      comments.length === 0
        ? `<div class="comments-empty">No comments yet. Be the first to reply!</div>`
        : comments
            .map((c) => {
              const canDelete = currentUser && currentUser.id === c.author.id;
              return `
                <div class="comment-item" data-comment-id="${c.id}">
                  <div data-nav-profile="${esc(c.author.username)}" style="cursor:pointer">
                    ${avatarHtml(c.author, 'avatar-sm')}
                  </div>
                  <div class="comment-bubble">
                    <div class="comment-header">
                      <div>
                        <span class="comment-author" data-nav-profile="${esc(c.author.username)}">${esc(c.author.displayName)}</span>
                        <span class="comment-time">${formatRelativeTime(c.createdAt)}</span>
                      </div>
                      ${
                        canDelete
                          ? `<button class="btn-icon danger" style="width:24px;height:24px" data-action="delete-comment" data-id="${c.id}" data-post-id="${postId}" title="Delete comment" aria-label="Delete comment">
                              <svg style="width:14px;height:14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
                            </button>`
                          : ''
                      }
                    </div>
                    <p class="comment-text">${esc(c.content)}</p>
                  </div>
                </div>
              `;
            })
            .join('');

    return `
      <div class="comments-section" data-comments-for="${postId}">
        ${formHtml}
        <div class="comments-list">${listHtml}</div>
      </div>
    `;
  }

  function renderUserRow(user, currentUser) {
    const isMe = currentUser && currentUser.id === user.id;
    const followBtn = isMe
      ? ''
      : `<button class="btn btn-sm ${user.isFollowing ? 'btn-secondary' : 'btn-primary'}" data-action="toggle-follow" data-username="${esc(user.username)}" type="button">
           ${user.isFollowing ? 'Following' : 'Follow'}
         </button>`;

    return `
      <div class="user-row">
        <div data-nav-profile="${esc(user.username)}" style="cursor:pointer">
          ${avatarHtml(user)}
        </div>
        <div class="user-row-info" data-nav-profile="${esc(user.username)}">
          <div class="user-row-name">${esc(user.displayName)}</div>
          <div class="user-row-handle">@${esc(user.username)}</div>
        </div>
        ${followBtn}
      </div>
    `;
  }

  return {
    AVATAR_COLORS,
    esc,
    initials,
    avatarHtml,
    formatRelativeTime,
    formatPostContent,
    toast,
    openModal,
    closeModal,
    renderPostCard,
    renderCommentsSection,
    renderUserRow,
  };
})();
