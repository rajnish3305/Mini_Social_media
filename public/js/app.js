(() => {
  const state = {
    currentUser: null,
    showDemoHint: false,
    route: 'feed',
    feedTab: 'all', // 'all' | 'following'
    profileUsername: null,
    profileTab: 'posts', // 'posts' | 'likes'
    searchQuery: '',
    activeTag: '',
    posts: [],
    openComments: new Map(), // postId -> comments[]
    composerImageUrl: '',
    showImageUrlInput: false,
  };

  // ---- Theme ----
  function initTheme() {
    const saved = localStorage.getItem('pulse_theme') || 'light';
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('pulse_theme', theme);
    const label = document.getElementById('themeToggleLabel');
    if (label) {
      label.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ---- Auth UI ----
  function renderAuthAreas() {
    const navUser = document.getElementById('navUserArea');
    const mobileAuth = document.getElementById('mobileAuthArea');
    const navProfile = document.getElementById('navProfileLink');
    const mobileProfile = document.getElementById('mobileProfileLink');

    if (state.currentUser) {
      const u = state.currentUser;
      const profileHash = `#profile/${u.username}`;
      navProfile.href = profileHash;
      mobileProfile.href = profileHash;

      navUser.innerHTML = `
        <div class="nav-user-card">
          <div data-nav-profile="${UI.esc(u.username)}" style="cursor:pointer">${UI.avatarHtml(u, 'avatar-sm')}</div>
          <div class="nav-user-meta" data-nav-profile="${UI.esc(u.username)}">
            <div class="nav-user-name">${UI.esc(u.displayName)}</div>
            <div class="nav-user-handle">@${UI.esc(u.username)}</div>
          </div>
          <button class="btn-icon" data-action="logout" title="Sign out" aria-label="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          </button>
        </div>
      `;

      mobileAuth.innerHTML = `
        <button class="btn btn-outline btn-sm" data-action="logout" type="button">Sign out</button>
      `;
    } else {
      navProfile.href = '#profile';
      mobileProfile.href = '#profile';

      navUser.innerHTML = `
        <button class="btn btn-primary btn-block" data-action="open-login" type="button">Sign in</button>
      `;
      mobileAuth.innerHTML = `
        <button class="btn btn-primary btn-sm" data-action="open-login" type="button">Sign in</button>
      `;
    }
  }

  // ---- Modals ----
  function openAuthModal(mode = 'login') {
    if (mode === 'login') {
      UI.openModal(`
        <div class="modal-header">
          <h2>Sign in to Pulse</h2>
          <button class="btn-icon" data-action="close-modal" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div id="authError" class="form-error hidden"></div>
        <form id="loginForm">
          <div class="form-group">
            <label for="loginIdentifier">Email or Username</label>
            <input class="form-control" id="loginIdentifier" name="identifier" placeholder="alex@pulse.dev or alex" required />
          </div>
          <div class="form-group">
            <label for="loginPassword">Password</label>
            <input class="form-control" id="loginPassword" type="password" name="password" placeholder="Enter your password" required />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Sign in</button>
        </form>
        ${
          state.showDemoHint
            ? `<div class="demo-hint">
                 <span>Demo: <strong>alex@pulse.dev</strong> / <strong>password123</strong></span>
                 <button class="btn btn-secondary btn-sm" type="button" id="fillDemoBtn">Fill</button>
               </div>`
            : ''
        }
        <div class="auth-switch">
          New to Pulse? <button type="button" data-action="open-register">Create an account</button>
        </div>
      `);

      const fillBtn = document.getElementById('fillDemoBtn');
      if (fillBtn) {
        fillBtn.addEventListener('click', () => {
          document.getElementById('loginIdentifier').value = 'alex@pulse.dev';
          document.getElementById('loginPassword').value = 'password123';
        });
      }

      document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('authError');
        errBox.classList.add('hidden');
        const identifier = e.target.identifier.value.trim();
        const password = e.target.password.value;
        try {
          const { user } = await API.login({ identifier, password });
          state.currentUser = user;
          UI.closeModal();
          renderAuthAreas();
          await refreshSidebar();
          await renderCurrentRoute();
          UI.toast(`Welcome back, ${user.displayName}!`);
        } catch (err) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
      });
    } else {
      UI.openModal(`
        <div class="modal-header">
          <h2>Create your account</h2>
          <button class="btn-icon" data-action="close-modal" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div id="authError" class="form-error hidden"></div>
        <form id="registerForm">
          <div class="form-group">
            <label for="regDisplayName">Display Name</label>
            <input class="form-control" id="regDisplayName" name="displayName" placeholder="Jordan Lee" required />
          </div>
          <div class="form-group">
            <label for="regUsername">Username</label>
            <input class="form-control" id="regUsername" name="username" placeholder="jordan_lee" required />
          </div>
          <div class="form-group">
            <label for="regEmail">Email</label>
            <input class="form-control" id="regEmail" type="email" name="email" placeholder="jordan@example.com" required />
          </div>
          <div class="form-group">
            <label for="regPassword">Password</label>
            <input class="form-control" id="regPassword" type="password" name="password" placeholder="At least 6 characters" minlength="6" required />
          </div>
          <button class="btn btn-primary btn-block" type="submit">Create account</button>
        </form>
        <div class="auth-switch">
          Already have an account? <button type="button" data-action="open-login">Sign in</button>
        </div>
      `);

      document.getElementById('registerForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('authError');
        errBox.classList.add('hidden');
        try {
          const { user } = await API.register({
            displayName: e.target.displayName.value.trim(),
            username: e.target.username.value.trim(),
            email: e.target.email.value.trim(),
            password: e.target.password.value,
          });
          state.currentUser = user;
          UI.closeModal();
          renderAuthAreas();
          await refreshSidebar();
          await renderCurrentRoute();
          UI.toast('Account created! Welcome to Pulse.');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
      });
    }
  }

  function openEditProfileModal() {
    if (!state.currentUser) return openAuthModal('login');
    const u = state.currentUser;
    let selectedColor = u.avatarColor || '#6366f1';

    UI.openModal(`
      <div class="modal-header">
        <h2>Edit profile</h2>
        <button class="btn-icon" data-action="close-modal" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div id="editProfileError" class="form-error hidden"></div>
      <form id="editProfileForm">
        <div class="form-group">
          <label for="epDisplayName">Display Name</label>
          <input class="form-control" id="epDisplayName" name="displayName" value="${UI.esc(u.displayName)}" maxlength="50" required />
        </div>
        <div class="form-group">
          <label for="epBio">Bio</label>
          <textarea class="form-control" id="epBio" name="bio" rows="3" maxlength="220" placeholder="Tell people a bit about yourself...">${UI.esc(u.bio)}</textarea>
        </div>
        <div class="form-group">
          <label for="epLocation">Location</label>
          <input class="form-control" id="epLocation" name="location" value="${UI.esc(u.location)}" maxlength="60" placeholder="City, Country" />
        </div>
        <div class="form-group">
          <label for="epWebsite">Website</label>
          <input class="form-control" id="epWebsite" name="website" value="${UI.esc(u.website)}" placeholder="https://yoursite.com" />
        </div>
        <div class="form-group">
          <label for="epAvatarUrl">Avatar Image URL (optional)</label>
          <input class="form-control" id="epAvatarUrl" name="avatarUrl" value="${UI.esc(u.avatarUrl)}" placeholder="https://..." />
        </div>
        <div class="form-group">
          <label>Avatar Accent Color</label>
          <div class="color-swatches" id="colorSwatches">
            ${UI.AVATAR_COLORS.map(
              (c) => `<button type="button" class="color-swatch ${c.toLowerCase() === selectedColor.toLowerCase() ? 'selected' : ''}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`
            ).join('')}
          </div>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">Save changes</button>
        </div>
      </form>
    `);

    document.getElementById('colorSwatches').addEventListener('click', (e) => {
      const btn = e.target.closest('.color-swatch');
      if (!btn) return;
      selectedColor = btn.dataset.color;
      document.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
      btn.classList.add('selected');
    });

    document.getElementById('editProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('editProfileError');
      errBox.classList.add('hidden');
      try {
        const { user } = await API.updateProfile({
          displayName: e.target.displayName.value.trim(),
          bio: e.target.bio.value.trim(),
          location: e.target.location.value.trim(),
          website: e.target.website.value.trim(),
          avatarUrl: e.target.avatarUrl.value.trim(),
          avatarColor: selectedColor,
        });
        state.currentUser = user;
        UI.closeModal();
        renderAuthAreas();
        await renderCurrentRoute();
        UI.toast('Profile updated.');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  }

  function openEditPostModal(post) {
    UI.openModal(`
      <div class="modal-header">
        <h2>Edit post</h2>
        <button class="btn-icon" data-action="close-modal" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div id="editPostError" class="form-error hidden"></div>
      <form id="editPostForm">
        <div class="form-group">
          <label for="editPostContent">Content</label>
          <textarea class="form-control" id="editPostContent" name="content" rows="4" maxlength="500" required>${UI.esc(post.content)}</textarea>
        </div>
        <div class="form-group">
          <label for="editPostImage">Image URL (optional)</label>
          <input class="form-control" id="editPostImage" name="imageUrl" value="${UI.esc(post.imageUrl)}" placeholder="https://..." />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">Save</button>
        </div>
      </form>
    `);

    document.getElementById('editPostForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('editPostError');
      errBox.classList.add('hidden');
      try {
        const { post: updated } = await API.updatePost(post.id, {
          content: e.target.content.value.trim(),
          imageUrl: e.target.imageUrl.value.trim(),
        });
        state.posts = state.posts.map((p) => (p.id === updated.id ? updated : p));
        UI.closeModal();
        rerenderFeedListOnly();
        refreshTrending();
        UI.toast('Post updated.');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  }

  async function openFollowListModal(username, kind) {
    UI.openModal(`
      <div class="modal-header">
        <h2>${kind === 'followers' ? 'Followers' : 'Following'}</h2>
        <button class="btn-icon" data-action="close-modal" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div id="followModalBody"><div class="spinner"></div></div>
    `);

    try {
      const data =
        kind === 'followers'
          ? await API.getFollowers(username)
          : await API.getFollowing(username);
      const body = document.getElementById('followModalBody');
      if (!body) return;
      if (!data.users.length) {
        body.innerHTML = `<p style="color:var(--text-muted);text-align:center;margin:16px 0">No users to show yet.</p>`;
        return;
      }
      body.innerHTML = `<div class="modal-list">${data.users
        .map((u) => UI.renderUserRow(u, state.currentUser))
        .join('')}</div>`;
    } catch (err) {
      UI.toast(err.message, 'error');
      UI.closeModal();
    }
  }

  // ---- Sidebar ----
  async function refreshTrending() {
    const el = document.getElementById('trendingList');
    if (!el) return;
    try {
      const { tags } = await API.getTrending();
      if (!tags.length) {
        el.innerHTML = `<div style="color:var(--text-muted);font-size:0.86rem">Use #hashtags in posts to see trends.</div>`;
        return;
      }
      el.innerHTML = tags
        .map(
          (t) => `
          <button class="trending-item" data-tag="${UI.esc(t.tag.replace(/^#/, ''))}" type="button">
            <span class="trending-tag">${UI.esc(t.tag)}</span>
            <span class="trending-count">${t.count} ${t.count === 1 ? 'post' : 'posts'}</span>
          </button>
        `
        )
        .join('');
    } catch {
      el.innerHTML = '';
    }
  }

  async function refreshSuggestions() {
    const el = document.getElementById('suggestionsList');
    if (!el) return;
    try {
      const { users } = await API.getSuggestions(5);
      if (!users.length) {
        el.innerHTML = `<div style="color:var(--text-muted);font-size:0.86rem">You're all caught up!</div>`;
        return;
      }
      el.innerHTML = users.map((u) => UI.renderUserRow(u, state.currentUser)).join('');
    } catch {
      el.innerHTML = '';
    }
  }

  async function refreshSidebar() {
    await Promise.all([refreshTrending(), refreshSuggestions()]);
  }

  // ---- Composer ----
  function renderComposerHtml() {
    if (!state.currentUser) {
      return `
        <section class="card guest-banner">
          <div>
            <h3>Join the conversation</h3>
            <p>Sign in to publish posts, like updates, comment, and follow creators.</p>
          </div>
          <div class="guest-banner-actions">
            <button class="btn btn-secondary btn-sm" data-action="open-login" type="button">Sign in</button>
            <button class="btn btn-primary btn-sm" data-action="open-register" type="button">Sign up</button>
          </div>
        </section>
      `;
    }

    return `
      <section class="card composer">
        <form id="postComposerForm">
          <div class="composer-row">
            ${UI.avatarHtml(state.currentUser)}
            <div class="composer-body">
              <textarea id="composerInput" maxlength="500" placeholder="What's on your mind? Use #hashtags to categorize..."></textarea>
              <input type="url" id="composerImageUrlInput" class="composer-image-url ${state.showImageUrlInput ? '' : 'hidden'}" placeholder="Paste an image URL (https://...)" value="${UI.esc(state.composerImageUrl)}" />
              <div id="composerPreview" class="composer-preview ${state.composerImageUrl ? '' : 'hidden'}">
                <img src="${UI.esc(state.composerImageUrl)}" alt="Preview" />
                <button type="button" class="preview-remove" id="removePreviewBtn" aria-label="Remove image">&times;</button>
              </div>
              <div class="composer-footer">
                <div class="composer-tools">
                  <label class="btn-icon" title="Upload image" aria-label="Upload image" style="cursor:pointer">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                    <input type="file" id="composerFileInput" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
                  </label>
                  <button type="button" class="btn-icon" id="toggleUrlBtn" title="Attach image URL" aria-label="Attach image URL">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                  </button>
                </div>
                <div class="composer-right">
                  <span class="char-count" id="composerCharCount">0 / 500</span>
                  <button class="btn btn-primary btn-sm" type="submit" id="composerSubmitBtn">Post</button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </section>
    `;
  }

  function bindComposerEvents() {
    const form = document.getElementById('postComposerForm');
    if (!form) return;

    const textarea = document.getElementById('composerInput');
    const charCount = document.getElementById('composerCharCount');
    const urlInput = document.getElementById('composerImageUrlInput');
    const preview = document.getElementById('composerPreview');
    const previewImg = preview.querySelector('img');
    const fileInput = document.getElementById('composerFileInput');

    const updatePreview = (url) => {
      state.composerImageUrl = url;
      if (url) {
        previewImg.src = url;
        preview.classList.remove('hidden');
      } else {
        previewImg.removeAttribute('src');
        preview.classList.add('hidden');
      }
    };

    textarea.addEventListener('input', () => {
      const len = textarea.value.length;
      charCount.textContent = `${len} / 500`;
      charCount.classList.toggle('warn', len > 450);
    });

    document.getElementById('toggleUrlBtn').addEventListener('click', () => {
      state.showImageUrlInput = !state.showImageUrlInput;
      urlInput.classList.toggle('hidden', !state.showImageUrlInput);
      if (state.showImageUrlInput) urlInput.focus();
    });

    urlInput.addEventListener('input', () => {
      updatePreview(urlInput.value.trim());
    });

    document.getElementById('removePreviewBtn').addEventListener('click', () => {
      urlInput.value = '';
      fileInput.value = '';
      updatePreview('');
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        UI.toast('Image must be 5 MB or smaller.', 'error');
        fileInput.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const { url } = await API.uploadImage(reader.result);
          urlInput.value = '';
          updatePreview(url);
          UI.toast('Image attached.');
        } catch (err) {
          UI.toast(err.message, 'error');
        }
      };
      reader.readAsDataURL(file);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const content = textarea.value.trim();
      const imageUrl = state.composerImageUrl.trim();
      if (!content && !imageUrl) {
        return UI.toast('Write something or attach an image.', 'error');
      }

      const btn = document.getElementById('composerSubmitBtn');
      btn.disabled = true;
      try {
        const { post } = await API.createPost({ content, imageUrl });
        state.composerImageUrl = '';
        state.showImageUrlInput = false;
        textarea.value = '';
        urlInput.value = '';
        urlInput.classList.add('hidden');
        updatePreview('');
        charCount.textContent = '0 / 500';
        state.posts.unshift(post);
        rerenderFeedListOnly();
        refreshTrending();
        UI.toast('Post published!');
      } catch (err) {
        UI.toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ---- Views ----
  function setActiveNav(route) {
    document.querySelectorAll('[data-route]').forEach((el) => {
      el.classList.toggle('active', el.dataset.route === route);
    });
  }

  function rerenderFeedListOnly() {
    const list = document.getElementById('feedList');
    if (!list) return;
    if (!state.posts.length) {
      list.innerHTML = `
        <div class="empty-state">
          <h3>No posts found</h3>
          <p>${
            state.feedTab === 'following'
              ? 'Follow a few people to see their posts here.'
              : 'Be the first to share an update!'
          }</p>
        </div>
      `;
      return;
    }
    list.innerHTML = state.posts
      .map((post) =>
        UI.renderPostCard(post, state.currentUser, {
          expandedComments: state.openComments.has(post.id)
            ? state.openComments.get(post.id)
            : null,
        })
      )
      .join('');
  }

  async function renderFeedView() {
    setActiveNav('feed');
    const root = document.getElementById('viewRoot');
    const filterBanner = state.activeTag
      ? `<div class="filter-banner">
           <span>Showing posts tagged #${UI.esc(state.activeTag)}</span>
           <button class="btn btn-secondary btn-sm" data-action="clear-filter" type="button">Clear</button>
         </div>`
      : '';

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Home Feed</h1>
          <p class="page-subtitle">Latest updates from the community</p>
        </div>
      </div>

      ${renderComposerHtml()}

      <div class="tabs-bar">
        <button class="tab-btn ${state.feedTab === 'all' ? 'active' : ''}" data-feed-tab="all" type="button">For You</button>
        <button class="tab-btn ${state.feedTab === 'following' ? 'active' : ''}" data-feed-tab="following" type="button">Following</button>
      </div>

      ${filterBanner}

      <div id="feedList" class="feed-list"><div class="spinner"></div></div>
    `;

    bindComposerEvents();

    try {
      if (state.feedTab === 'following' && !state.currentUser) {
        document.getElementById('feedList').innerHTML = `
          <div class="empty-state">
            <h3>Sign in to see your Following feed</h3>
            <p>Follow creators to build a personalized timeline.</p>
            <button class="btn btn-primary" data-action="open-login" type="button">Sign in</button>
          </div>
        `;
        return;
      }
      const { posts } = await API.getPosts({
        feed: state.feedTab,
        tag: state.activeTag,
      });
      state.posts = posts;
      rerenderFeedListOnly();
    } catch (err) {
      document.getElementById('feedList').innerHTML = `<div class="empty-state"><p>${UI.esc(err.message)}</p></div>`;
    }
  }

  async function renderExploreView() {
    setActiveNav('explore');
    const root = document.getElementById('viewRoot');
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Explore</h1>
          <p class="page-subtitle">Discover people, posts, and trending topics</p>
        </div>
      </div>

      <form class="search-box" id="exploreSearchForm" style="margin-bottom:16px">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" id="exploreSearchInput" placeholder="Search posts, #hashtags, or @usernames..." value="${UI.esc(state.searchQuery)}" />
      </form>

      ${
        state.activeTag
          ? `<div class="filter-banner">
               <span>Filtered by #${UI.esc(state.activeTag)}</span>
               <button class="btn btn-secondary btn-sm" data-action="clear-filter" type="button">Clear</button>
             </div>`
          : ''
      }

      <div id="explorePeople"></div>
      <div id="feedList" class="feed-list"><div class="spinner"></div></div>
    `;

    document.getElementById('exploreSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.searchQuery = document.getElementById('exploreSearchInput').value.trim();
      state.activeTag = '';
      renderExploreView();
    });

    try {
      const [usersRes, postsRes] = await Promise.all([
        state.searchQuery
          ? API.searchUsers(state.searchQuery)
          : API.getSuggestions(8),
        API.getPosts({ feed: 'all', q: state.searchQuery, tag: state.activeTag }),
      ]);

      const peopleContainer = document.getElementById('explorePeople');
      if (usersRes.users.length) {
        peopleContainer.innerHTML = `
          <h3 style="margin:0 0 10px;font-size:0.95rem;color:var(--text-secondary)">${state.searchQuery ? 'Matching people' : 'People on Pulse'}</h3>
          <div class="people-grid">
            ${usersRes.users
              .map((u) => {
                const isMe = state.currentUser && state.currentUser.id === u.id;
                return `
                  <div class="person-card">
                    <div class="person-card-top" data-nav-profile="${UI.esc(u.username)}">
                      ${UI.avatarHtml(u)}
                      <div style="min-width:0">
                        <div class="user-row-name">${UI.esc(u.displayName)}</div>
                        <div class="user-row-handle">@${UI.esc(u.username)}</div>
                      </div>
                    </div>
                    <p class="person-card-bio">${UI.esc(u.bio || 'New on Pulse')}</p>
                    ${
                      isMe
                        ? `<button class="btn btn-secondary btn-sm btn-block" data-nav-profile="${UI.esc(u.username)}" type="button">View profile</button>`
                        : `<button class="btn btn-sm btn-block ${u.isFollowing ? 'btn-secondary' : 'btn-primary'}" data-action="toggle-follow" data-username="${UI.esc(u.username)}" type="button">${u.isFollowing ? 'Following' : 'Follow'}</button>`
                    }
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
      }

      state.posts = postsRes.posts;
      rerenderFeedListOnly();
    } catch (err) {
      document.getElementById('feedList').innerHTML = `<div class="empty-state"><p>${UI.esc(err.message)}</p></div>`;
    }
  }

  async function renderProfileView(username) {
    setActiveNav('profile');
    const root = document.getElementById('viewRoot');
    const targetUsername = username || state.currentUser?.username;

    if (!targetUsername) {
      root.innerHTML = `
        <div class="empty-state" style="margin-top:20px">
          <h3>Your profile awaits</h3>
          <p>Sign in or create an account to customize your profile, post updates, and track followers.</p>
          <div style="display:flex;gap:10px;justify-content:center">
            <button class="btn btn-secondary" data-action="open-login" type="button">Sign in</button>
            <button class="btn btn-primary" data-action="open-register" type="button">Create account</button>
          </div>
        </div>
      `;
      return;
    }

    root.innerHTML = `<div class="spinner"></div>`;

    try {
      const { user } = await API.getProfile(targetUsername);
      const isMe = state.currentUser && state.currentUser.id === user.id;

      const postsData =
        state.profileTab === 'likes'
          ? await API.getUserLikes(user.username)
          : await API.getUserPosts(user.username);
      state.posts = postsData.posts;

      const actionBtn = isMe
        ? `<button class="btn btn-secondary btn-sm" data-action="open-edit-profile" type="button">Edit profile</button>`
        : `<button class="btn btn-sm ${user.isFollowing ? 'btn-secondary' : 'btn-primary'}" data-action="toggle-follow" data-username="${UI.esc(user.username)}" type="button">${user.isFollowing ? 'Following' : 'Follow'}</button>`;

      const metaItems = [];
      if (user.location) {
        metaItems.push(`<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${UI.esc(user.location)}</span>`);
      }
      if (user.website) {
        const displaySite = user.website.replace(/^https?:\/\//i, '').replace(/\/$/, '');
        metaItems.push(`<a href="${UI.esc(user.website)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>${UI.esc(displaySite)}</a>`);
      }

      root.innerHTML = `
        <section class="card profile-card">
          <div class="profile-cover"></div>
          <div class="profile-body">
            <div class="profile-top-row">
              ${UI.avatarHtml(user, 'avatar-lg')}
              <div>${actionBtn}</div>
            </div>
            <h1 class="profile-name">${UI.esc(user.displayName)}</h1>
            <div class="profile-handle">@${UI.esc(user.username)}</div>
            ${user.bio ? `<p class="profile-bio">${UI.esc(user.bio)}</p>` : ''}
            ${metaItems.length ? `<div class="profile-meta">${metaItems.join('')}</div>` : ''}
            <div class="profile-stats">
              <span class="stat-btn"><strong>${user.postsCount}</strong> Posts</span>
              <button class="stat-btn" data-action="show-followers" data-username="${UI.esc(user.username)}" type="button"><strong id="profileFollowersCount">${user.followersCount}</strong> Followers</button>
              <button class="stat-btn" data-action="show-following" data-username="${UI.esc(user.username)}" type="button"><strong>${user.followingCount}</strong> Following</button>
            </div>
          </div>
        </section>

        <div class="tabs-bar">
          <button class="tab-btn ${state.profileTab === 'posts' ? 'active' : ''}" data-profile-tab="posts" type="button">Posts</button>
          <button class="tab-btn ${state.profileTab === 'likes' ? 'active' : ''}" data-profile-tab="likes" type="button">Liked</button>
        </div>

        <div id="feedList" class="feed-list"></div>
      `;

      rerenderFeedListOnly();
    } catch (err) {
      root.innerHTML = `
        <div class="empty-state">
          <h3>Profile not found</h3>
          <p>${UI.esc(err.message)}</p>
          <a href="#feed" class="btn btn-primary">Back to Home</a>
        </div>
      `;
    }
  }

  // ---- Routing ----
  function parseHash() {
    const raw = window.location.hash.replace(/^#/, '') || 'feed';
    if (raw.startsWith('profile/')) {
      return { route: 'profile', username: decodeURIComponent(raw.slice(8)) };
    }
    if (raw === 'profile') {
      return { route: 'profile', username: state.currentUser?.username || null };
    }
    if (raw === 'explore') {
      return { route: 'explore' };
    }
    return { route: 'feed' };
  }

  async function renderCurrentRoute() {
    const parsed = parseHash();
    state.route = parsed.route;
    if (parsed.route === 'profile') {
      state.profileUsername = parsed.username;
      await renderProfileView(parsed.username);
    } else if (parsed.route === 'explore') {
      await renderExploreView();
    } else {
      await renderFeedView();
    }
  }

  function navigateTo(hash) {
    if (window.location.hash === hash) {
      renderCurrentRoute();
    } else {
      window.location.hash = hash;
    }
  }

  // ---- Global Event Delegation ----
  function setupEvents() {
    document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
    document.getElementById('mobileThemeBtn').addEventListener('click', toggleTheme);

    const handleComposeClick = () => {
      if (!state.currentUser) return openAuthModal('login');
      navigateTo('#feed');
      setTimeout(() => {
        const input = document.getElementById('composerInput');
        if (input) {
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          input.focus();
        }
      }, 120);
    };
    document.getElementById('navComposeBtn').addEventListener('click', handleComposeClick);
    document.getElementById('mobileComposeBtn').addEventListener('click', handleComposeClick);

    document.getElementById('globalSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.searchQuery = document.getElementById('globalSearchInput').value.trim();
      state.activeTag = '';
      navigateTo('#explore');
    });

    document.getElementById('modalOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'modalOverlay') UI.closeModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') UI.closeModal();
    });

    document.addEventListener('click', async (e) => {
      const actionEl = e.target.closest('[data-action]');
      const profileNav = e.target.closest('[data-nav-profile]');
      const feedTabBtn = e.target.closest('[data-feed-tab]');
      const profileTabBtn = e.target.closest('[data-profile-tab]');
      const tagEl = e.target.closest('[data-tag]');

      if (tagEl && !actionEl) {
        state.activeTag = tagEl.dataset.tag;
        state.searchQuery = '';
        if (state.route === 'explore') {
          renderExploreView();
        } else {
          navigateTo('#feed');
        }
        return;
      }

      if (feedTabBtn) {
        state.feedTab = feedTabBtn.dataset.feedTab;
        renderFeedView();
        return;
      }

      if (profileTabBtn) {
        state.profileTab = profileTabBtn.dataset.profileTab;
        renderProfileView(state.profileUsername);
        return;
      }

      if (profileNav && !actionEl) {
        const username = profileNav.dataset.navProfile;
        if (username) {
          state.profileTab = 'posts';
          UI.closeModal();
          navigateTo(`#profile/${encodeURIComponent(username)}`);
        }
        return;
      }

      if (!actionEl) return;
      const action = actionEl.dataset.action;

      if (action === 'close-modal') return UI.closeModal();
      if (action === 'open-login') return openAuthModal('login');
      if (action === 'open-register') return openAuthModal('register');
      if (action === 'open-edit-profile') return openEditProfileModal();

      if (action === 'clear-filter') {
        state.activeTag = '';
        state.searchQuery = '';
        const si = document.getElementById('globalSearchInput');
        if (si) si.value = '';
        renderCurrentRoute();
        return;
      }

      if (action === 'logout') {
        try {
          await API.logout();
          state.currentUser = null;
          state.openComments.clear();
          renderAuthAreas();
          await refreshSidebar();
          await renderCurrentRoute();
          UI.toast('Signed out.');
        } catch (err) {
          UI.toast(err.message, 'error');
        }
        return;
      }

      if (action === 'toggle-like') {
        if (!state.currentUser) return openAuthModal('login');
        const id = Number(actionEl.dataset.id);
        try {
          const { isLiked, likesCount } = await API.toggleLike(id);
          const post = state.posts.find((p) => p.id === id);
          if (post) {
            post.isLiked = isLiked;
            post.likesCount = likesCount;
          }
          actionEl.classList.toggle('liked', isLiked);
          const countEl = actionEl.querySelector('.like-count');
          if (countEl) countEl.textContent = likesCount;
        } catch (err) {
          UI.toast(err.message, 'error');
        }
        return;
      }

      if (action === 'toggle-comments') {
        const id = Number(actionEl.dataset.id);
        const card = document.querySelector(`.post-card[data-post-id="${id}"]`);
        if (!card) return;
        if (state.openComments.has(id)) {
          state.openComments.delete(id);
          card.querySelector('.comments-section')?.remove();
          actionEl.classList.remove('open');
        } else {
          try {
            const { comments } = await API.getComments(id);
            state.openComments.set(id, comments);
            actionEl.classList.add('open');
            card.insertAdjacentHTML(
              'beforeend',
              UI.renderCommentsSection(id, comments, state.currentUser)
            );
            card.querySelector('.comment-input')?.focus();
          } catch (err) {
            UI.toast(err.message, 'error');
          }
        }
        return;
      }

      if (action === 'delete-comment') {
        const commentId = Number(actionEl.dataset.id);
        const postId = Number(actionEl.dataset.postId);
        try {
          const { commentsCount } = await API.deleteComment(commentId);
          const list = (state.openComments.get(postId) || []).filter((c) => c.id !== commentId);
          state.openComments.set(postId, list);
          const post = state.posts.find((p) => p.id === postId);
          if (post) post.commentsCount = commentsCount;

          const card = document.querySelector(`.post-card[data-post-id="${postId}"]`);
          if (card) {
            card.querySelector('.comment-count').textContent = commentsCount;
            card.querySelector('.comments-section')?.remove();
            card.insertAdjacentHTML(
              'beforeend',
              UI.renderCommentsSection(postId, list, state.currentUser)
            );
          }
          UI.toast('Comment deleted.');
        } catch (err) {
          UI.toast(err.message, 'error');
        }
        return;
      }

      if (action === 'edit-post') {
        const id = Number(actionEl.dataset.id);
        const post = state.posts.find((p) => p.id === id);
        if (post) openEditPostModal(post);
        return;
      }

      if (action === 'delete-post') {
        const id = Number(actionEl.dataset.id);
        if (!window.confirm('Delete this post permanently?')) return;
        try {
          await API.deletePost(id);
          state.posts = state.posts.filter((p) => p.id !== id);
          state.openComments.delete(id);
          rerenderFeedListOnly();
          refreshTrending();
          UI.toast('Post deleted.');
        } catch (err) {
          UI.toast(err.message, 'error');
        }
        return;
      }

      if (action === 'toggle-follow') {
        if (!state.currentUser) return openAuthModal('login');
        const username = actionEl.dataset.username;
        try {
          const { isFollowing, followersCount } = await API.toggleFollow(username);
          document
            .querySelectorAll(`[data-action="toggle-follow"][data-username="${CSS.escape(username)}"]`)
            .forEach((btn) => {
              btn.textContent = isFollowing ? 'Following' : 'Follow';
              btn.classList.toggle('btn-secondary', isFollowing);
              btn.classList.toggle('btn-primary', !isFollowing);
            });
          if (state.route === 'profile' && state.profileUsername === username) {
            const fc = document.getElementById('profileFollowersCount');
            if (fc) fc.textContent = followersCount;
          }
          UI.toast(isFollowing ? `Following @${username}` : `Unfollowed @${username}`);
          refreshSuggestions();
        } catch (err) {
          UI.toast(err.message, 'error');
        }
        return;
      }

      if (action === 'show-followers') {
        return openFollowListModal(actionEl.dataset.username, 'followers');
      }
      if (action === 'show-following') {
        return openFollowListModal(actionEl.dataset.username, 'following');
      }
    });

    // Comment submit delegation
    document.addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      if (!state.currentUser) return openAuthModal('login');

      const postId = Number(form.dataset.commentForm);
      const input = form.querySelector('input[name="content"]');
      const content = input.value.trim();
      if (!content) return;

      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        const { comment, commentsCount } = await API.addComment(postId, content);
        const list = [...(state.openComments.get(postId) || []), comment];
        state.openComments.set(postId, list);
        const post = state.posts.find((p) => p.id === postId);
        if (post) post.commentsCount = commentsCount;

        const card = document.querySelector(`.post-card[data-post-id="${postId}"]`);
        if (card) {
          card.querySelector('.comment-count').textContent = commentsCount;
          card.querySelector('.comments-section')?.remove();
          card.insertAdjacentHTML(
            'beforeend',
            UI.renderCommentsSection(postId, list, state.currentUser)
          );
          card.querySelector('.comment-input')?.focus();
        }
      } catch (err) {
        UI.toast(err.message, 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });

    window.addEventListener('hashchange', renderCurrentRoute);
  }

  // ---- Init ----
  async function init() {
    initTheme();
    setupEvents();
    try {
      const { user, showDemoHint } = await API.me();
      state.currentUser = user;
      state.showDemoHint = Boolean(showDemoHint);
    } catch {
      state.currentUser = null;
      state.showDemoHint = false;
    }
    renderAuthAreas();
    await Promise.all([refreshSidebar(), renderCurrentRoute()]);
  }

  init();
})();
