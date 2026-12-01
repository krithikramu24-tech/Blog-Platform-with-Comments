/**
 * Inkwell Simulated RESTful API Layer
 * Implements auth, post CRUD, draft visibility, threaded comments, likes,
 * ownership/admin authorization, and request logging.
 */
(function (global) {
  'use strict';

  function logApi(method, path, status, detail) {
    var logs = global.BlogDB.readTable(global.BlogDB.KEYS.API_LOGS, []);
    logs.unshift({
      id: global.BlogDB.generateId('api'),
      method: method,
      path: path,
      status: status,
      detail: detail || '',
      timestamp: new Date().toISOString()
    });
    if (logs.length > 35) {
      logs = logs.slice(0, 35);
    }
    global.BlogDB.writeTable(global.BlogDB.KEYS.API_LOGS, logs);
  }

  function getCurrentUser() {
    var session = global.BlogDB.readTable(global.BlogDB.KEYS.SESSION, null);
    if (!session || !session.userId) return null;
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    return users.find(function (u) { return u.id === session.userId; }) || null;
  }

  function requireAuth() {
    var user = getCurrentUser();
    if (!user) {
      throw new Error('401 Unauthorized: Please sign in first.');
    }
    return user;
  }

  function canModifyPost(user, post) {
    if (!user || !post) return false;
    return user.role === 'admin' || post.authorId === user.id;
  }

  function canDeleteComment(user, comment, post) {
    if (!user || !comment) return false;
    if (user.role === 'admin') return true;
    if (comment.authorId === user.id) return true;
    return Boolean(post && post.authorId === user.id);
  }

  // ---- Auth ----
  async function login(email, password) {
    var clean = (email || '').trim().toLowerCase();
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    var user = users.find(function (u) { return u.email.toLowerCase() === clean; });
    if (!user) {
      logApi('POST', '/api/auth/login', 401, 'Unknown email');
      throw new Error('No account found with that email.');
    }
    var hash = await global.BlogDB.hashPassword(password || '');
    if (user.passwordHash !== hash) {
      logApi('POST', '/api/auth/login', 401, 'Invalid password');
      throw new Error('Incorrect password. Demo password is Demo@123.');
    }
    global.BlogDB.writeTable(global.BlogDB.KEYS.SESSION, { userId: user.id, role: user.role });
    logApi('POST', '/api/auth/login', 200, 'Signed in as ' + user.email);
    return user;
  }

  async function loginDemo(email) {
    var clean = (email || '').trim().toLowerCase();
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    var user = users.find(function (u) { return u.email.toLowerCase() === clean; });
    if (!user) {
      logApi('POST', '/api/auth/demo', 404, 'Demo user missing');
      throw new Error('Demo account not found.');
    }
    global.BlogDB.writeTable(global.BlogDB.KEYS.SESSION, { userId: user.id, role: user.role });
    logApi('POST', '/api/auth/demo', 200, 'Demo sign-in (' + user.role + ')');
    return user;
  }

  async function register(payload) {
    var name = (payload.name || '').trim();
    var email = (payload.email || '').trim().toLowerCase();
    var password = payload.password || '';
    var role = payload.role === 'admin' ? 'admin' : 'author';

    if (name.length < 2) {
      logApi('POST', '/api/auth/register', 400, 'Display name too short');
      throw new Error('Display name must be at least 2 characters.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      logApi('POST', '/api/auth/register', 400, 'Invalid email');
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      logApi('POST', '/api/auth/register', 400, 'Weak password');
      throw new Error('Password must be at least 6 characters.');
    }

    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    if (users.some(function (u) { return u.email.toLowerCase() === email; })) {
      logApi('POST', '/api/auth/register', 409, 'Email exists');
      throw new Error('An account with this email already exists.');
    }

    var newUser = {
      id: global.BlogDB.generateId('usr'),
      name: name,
      email: email,
      role: role,
      passwordHash: await global.BlogDB.hashPassword(password),
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    global.BlogDB.writeTable(global.BlogDB.KEYS.USERS, users);
    global.BlogDB.writeTable(global.BlogDB.KEYS.SESSION, { userId: newUser.id, role: newUser.role });
    logApi('POST', '/api/auth/register', 201, 'Registered ' + newUser.email);
    return newUser;
  }

  function logout() {
    global.BlogDB.writeTable(global.BlogDB.KEYS.SESSION, null);
    logApi('POST', '/api/auth/logout', 200, 'Session cleared');
  }

  // ---- Posts CRUD ----
  function enrichPosts(posts) {
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    var userMap = {};
    users.forEach(function (u) { userMap[u.id] = u; });

    return posts.map(function (p) {
      var author = userMap[p.authorId];
      var commentCount = comments.filter(function (c) { return c.postId === p.id; }).length;
      return Object.assign({}, p, {
        authorName: author ? author.name : 'Unknown Author',
        authorRole: author ? author.role : 'author',
        commentCount: commentCount
      });
    });
  }

  async function getPosts(filters) {
    var opts = filters || {};
    var user = getCurrentUser();
    var allPosts = enrichPosts(global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []));

    var filtered = allPosts.filter(function (p) {
      if (opts.onlyMine) {
        if (!user || p.authorId !== user.id) return false;
      } else {
        var canSeeDraft = user && (user.role === 'admin' || p.authorId === user.id);
        if (p.status === 'draft' && !canSeeDraft) return false;
      }

      if (opts.category && opts.category !== 'All' && p.category !== opts.category) {
        return false;
      }

      if (opts.search) {
        var q = opts.search.trim().toLowerCase();
        var hay = [p.title, p.content, p.authorName, (p.tags || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (opts.sort === 'likes') {
      filtered.sort(function (a, b) { return (b.likes || []).length - (a.likes || []).length; });
    } else if (opts.sort === 'comments') {
      filtered.sort(function (a, b) { return b.commentCount - a.commentCount; });
    } else {
      filtered.sort(function (a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); });
    }

    return filtered;
  }

  async function getPostById(postId) {
    var enriched = enrichPosts(global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []));
    return enriched.find(function (p) { return p.id === postId; }) || null;
  }

  async function createPost(payload) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('POST', '/api/posts', 401, err.message);
      throw err;
    }

    var title = (payload.title || '').trim();
    var content = (payload.content || '').trim();
    if (!title || !content) {
      logApi('POST', '/api/posts', 400, 'Missing title or content');
      throw new Error('Both article title and content are required.');
    }

    var now = new Date().toISOString();
    var post = {
      id: global.BlogDB.generateId('pst'),
      title: title,
      category: payload.category || 'Engineering',
      status: payload.status === 'draft' ? 'draft' : 'published',
      tags: Array.isArray(payload.tags) ? payload.tags.filter(Boolean) : [],
      content: content,
      authorId: user.id,
      likes: [],
      createdAt: now,
      updatedAt: now
    };

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    posts.unshift(post);
    global.BlogDB.writeTable(global.BlogDB.KEYS.POSTS, posts);
    logApi('POST', '/api/posts', 201, 'Created "' + post.title + '" (' + post.status + ')');
    return getPostById(post.id);
  }

  async function updatePost(postId, payload) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('PATCH', '/api/posts/' + postId, 401, err.message);
      throw err;
    }

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    var idx = posts.findIndex(function (p) { return p.id === postId; });
    if (idx === -1) {
      logApi('PATCH', '/api/posts/' + postId, 404, 'Post not found');
      throw new Error('Article not found.');
    }

    if (!canModifyPost(user, posts[idx])) {
      logApi('PATCH', '/api/posts/' + postId, 403, 'Forbidden edit');
      throw new Error('403 Forbidden: You can only edit your own articles.');
    }

    var title = (payload.title || '').trim();
    var content = (payload.content || '').trim();
    if (!title || !content) {
      logApi('PATCH', '/api/posts/' + postId, 400, 'Invalid fields');
      throw new Error('Title and content cannot be empty.');
    }

    posts[idx] = Object.assign({}, posts[idx], {
      title: title,
      category: payload.category || posts[idx].category,
      status: payload.status === 'draft' ? 'draft' : 'published',
      tags: Array.isArray(payload.tags) ? payload.tags.filter(Boolean) : posts[idx].tags,
      content: content,
      updatedAt: new Date().toISOString()
    });

    global.BlogDB.writeTable(global.BlogDB.KEYS.POSTS, posts);
    logApi('PATCH', '/api/posts/' + postId, 200, 'Updated "' + posts[idx].title + '"');
    return getPostById(postId);
  }

  async function deletePost(postId) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('DELETE', '/api/posts/' + postId, 401, err.message);
      throw err;
    }

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    var target = posts.find(function (p) { return p.id === postId; });
    if (!target) {
      logApi('DELETE', '/api/posts/' + postId, 404, 'Not found');
      throw new Error('Article not found.');
    }
    if (!canModifyPost(user, target)) {
      logApi('DELETE', '/api/posts/' + postId, 403, 'Forbidden delete');
      throw new Error('403 Forbidden: You can only delete your own articles.');
    }

    global.BlogDB.writeTable(
      global.BlogDB.KEYS.POSTS,
      posts.filter(function (p) { return p.id !== postId; })
    );

    // Cascade delete post comments
    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    global.BlogDB.writeTable(
      global.BlogDB.KEYS.COMMENTS,
      comments.filter(function (c) { return c.postId !== postId; })
    );

    logApi('DELETE', '/api/posts/' + postId, 200, 'Deleted "' + target.title + '" + comments');
    return target;
  }

  async function toggleLikePost(postId) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('POST', '/api/posts/' + postId + '/like', 401, err.message);
      throw err;
    }

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    var idx = posts.findIndex(function (p) { return p.id === postId; });
    if (idx === -1) throw new Error('Article not found.');

    var likes = posts[idx].likes || [];
    var hasLiked = likes.indexOf(user.id) !== -1;
    posts[idx].likes = hasLiked
      ? likes.filter(function (id) { return id !== user.id; })
      : likes.concat([user.id]);

    global.BlogDB.writeTable(global.BlogDB.KEYS.POSTS, posts);
    logApi('POST', '/api/posts/' + postId + '/like', 200, hasLiked ? 'Unliked' : 'Liked');
    return getPostById(postId);
  }

  // ---- Comments ----
  async function getCommentsByPost(postId) {
    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    var userMap = {};
    users.forEach(function (u) { userMap[u.id] = u; });

    return comments
      .filter(function (c) { return c.postId === postId; })
      .map(function (c) {
        var author = userMap[c.authorId];
        return Object.assign({}, c, {
          authorName: author ? author.name : 'Unknown User',
          authorRole: author ? author.role : 'author'
        });
      })
      .sort(function (a, b) { return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); });
  }

  async function addComment(postId, text, parentId) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('POST', '/api/posts/' + postId + '/comments', 401, err.message);
      throw err;
    }

    var clean = (text || '').trim();
    if (!clean) {
      logApi('POST', '/api/posts/' + postId + '/comments', 400, 'Empty comment');
      throw new Error('Comment text cannot be empty.');
    }

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    if (!posts.some(function (p) { return p.id === postId; })) {
      logApi('POST', '/api/posts/' + postId + '/comments', 404, 'Post not found');
      throw new Error('Article not found.');
    }

    var comment = {
      id: global.BlogDB.generateId('cmt'),
      postId: postId,
      parentId: parentId || null,
      authorId: user.id,
      text: clean,
      createdAt: new Date().toISOString()
    };

    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    comments.push(comment);
    global.BlogDB.writeTable(global.BlogDB.KEYS.COMMENTS, comments);

    logApi('POST', '/api/posts/' + postId + '/comments', 201, parentId ? 'Added reply' : 'Added comment');
    return comment;
  }

  async function deleteComment(commentId) {
    var user;
    try {
      user = requireAuth();
    } catch (err) {
      logApi('DELETE', '/api/comments/' + commentId, 401, err.message);
      throw err;
    }

    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    var target = comments.find(function (c) { return c.id === commentId; });
    if (!target) {
      logApi('DELETE', '/api/comments/' + commentId, 404, 'Not found');
      throw new Error('Comment not found.');
    }

    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    var post = posts.find(function (p) { return p.id === target.postId; });

    if (!canDeleteComment(user, target, post)) {
      logApi('DELETE', '/api/comments/' + commentId, 403, 'Forbidden delete');
      throw new Error('403 Forbidden: You do not have permission to delete this comment.');
    }

    // Cascade delete direct child replies
    var remaining = comments.filter(function (c) {
      return c.id !== commentId && c.parentId !== commentId;
    });
    global.BlogDB.writeTable(global.BlogDB.KEYS.COMMENTS, remaining);
    logApi('DELETE', '/api/comments/' + commentId, 200, 'Deleted comment');
    return target;
  }

  function getWorkspaceStats() {
    var posts = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    var comments = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    var users = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []);
    return {
      publishedPosts: posts.filter(function (p) { return p.status === 'published'; }).length,
      totalComments: comments.length,
      contributors: users.length
    };
  }

  function getApiLogs() {
    return global.BlogDB.readTable(global.BlogDB.KEYS.API_LOGS, []);
  }

  function clearApiLogs() {
    global.BlogDB.writeTable(global.BlogDB.KEYS.API_LOGS, []);
  }

  global.BlogAPI = {
    getCurrentUser: getCurrentUser,
    canModifyPost: canModifyPost,
    canDeleteComment: canDeleteComment,
    login: login,
    loginDemo: loginDemo,
    register: register,
    logout: logout,
    getPosts: getPosts,
    getPostById: getPostById,
    createPost: createPost,
    updatePost: updatePost,
    deletePost: deletePost,
    toggleLikePost: toggleLikePost,
    getCommentsByPost: getCommentsByPost,
    addComment: addComment,
    deleteComment: deleteComment,
    getWorkspaceStats: getWorkspaceStats,
    getApiLogs: getApiLogs,
    clearApiLogs: clearApiLogs
  };
})(window);
