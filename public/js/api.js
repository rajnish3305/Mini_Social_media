const API = (() => {
  async function request(path, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: { ...(options.headers || {}) },
      ...options,
    };

    if (config.body && typeof config.body === 'object') {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(config.body);
    }

    const res = await fetch(path, config);
    let data = {};
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await res.json();
    }

    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    // Auth
    me: () => request('/api/auth/me'),
    register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
    login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),

    // Users
    updateProfile: (payload) => request('/api/users/me', { method: 'PUT', body: payload }),
    getProfile: (username) => request(`/api/users/${encodeURIComponent(username)}`),
    getSuggestions: (limit = 5) => request(`/api/users/suggestions?limit=${limit}`),
    searchUsers: (q) => request(`/api/users/search?q=${encodeURIComponent(q)}`),
    toggleFollow: (username) =>
      request(`/api/users/${encodeURIComponent(username)}/follow`, { method: 'POST' }),
    getFollowers: (username) => request(`/api/users/${encodeURIComponent(username)}/followers`),
    getFollowing: (username) => request(`/api/users/${encodeURIComponent(username)}/following`),
    getUserPosts: (username) => request(`/api/users/${encodeURIComponent(username)}/posts`),
    getUserLikes: (username) => request(`/api/users/${encodeURIComponent(username)}/likes`),

    // Posts
    getPosts: ({ feed = 'all', q = '', tag = '', limit = 30, offset = 0 } = {}) => {
      const params = new URLSearchParams();
      params.set('feed', feed);
      if (q) params.set('q', q);
      if (tag) params.set('tag', tag);
      params.set('limit', String(limit));
      params.set('offset', String(offset));
      return request(`/api/posts?${params.toString()}`);
    },
    createPost: (payload) => request('/api/posts', { method: 'POST', body: payload }),
    updatePost: (id, payload) => request(`/api/posts/${id}`, { method: 'PUT', body: payload }),
    deletePost: (id) => request(`/api/posts/${id}`, { method: 'DELETE' }),
    toggleLike: (id) => request(`/api/posts/${id}/like`, { method: 'POST' }),

    // Comments
    getComments: (postId) => request(`/api/posts/${postId}/comments`),
    addComment: (postId, content) =>
      request(`/api/posts/${postId}/comments`, { method: 'POST', body: { content } }),
    deleteComment: (commentId) => request(`/api/comments/${commentId}`, { method: 'DELETE' }),

    // Upload & Trending
    uploadImage: (dataUrl) => request('/api/upload', { method: 'POST', body: { dataUrl } }),
    getTrending: () => request('/api/trending'),
  };
})();
