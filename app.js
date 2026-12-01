/**
 * Inkwell Application Controller
 */
(function (global) {
  'use strict';

  var CATEGORIES = ['All', 'Engineering', 'Design', 'Tutorials', 'Product'];

  var state = {
    route: 'feed', // 'feed' | 'my-posts' | 'article' | 'api-inspector'
    category: 'All',
    search: '',
    sort: 'newest',
    activePostId: null,
    activeReplyId: null,
    pendingDeletePostId: null,
    dbTable: 'posts'
  };

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(global.BlogDB.KEYS.THEME, theme);
    var isDark = theme === 'dark';
    document.getElementById('icon-sun').classList.toggle('hidden', !isDark);
    document.getElementById('icon-moon').classList.toggle('hidden', isDark);
  }

  function showAlert(id, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
  }

  function updateAuthHeader() {
    var user = global.BlogAPI.getCurrentUser();
    var authSlot = document.getElementById('auth-header-slot');
    var userSlot = document.getElementById('user-header-slot');
    var myPostsNav = document.getElementById('nav-my-posts-btn');

    if (user) {
      authSlot.classList.add('hidden');
      userSlot.classList.remove('hidden');
      myPostsNav.classList.remove('hidden');
      document.getElementById('hero-demo-admin-btn').classList.add('hidden');
      document.getElementById('hero-demo-author-btn').classList.add('hidden');
      document.getElementById('header-avatar').textContent = user.name.slice(0, 2).toUpperCase();
      document.getElementById('header-user-name').textContent = user.name;
      var roleEl = document.getElementById('header-user-role');
      roleEl.textContent = user.role;
      roleEl.className = 'role-pill role-' + user.role;
    } else {
      authSlot.classList.remove('hidden');
      userSlot.classList.add('hidden');
      myPostsNav.classList.add('hidden');
      document.getElementById('hero-demo-admin-btn').classList.remove('hidden');
      document.getElementById('hero-demo-author-btn').classList.remove('hidden');
      if (state.route === 'my-posts') state.route = 'feed';
    }
  }

  async function renderAll() {
    updateAuthHeader();
    var user = global.BlogAPI.getCurrentUser();

    document.querySelectorAll('.nav-link').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-route') === state.route);
    });

    var isFeedOrMine = state.route === 'feed' || state.route === 'my-posts';
    document.getElementById('view-feed').classList.toggle('hidden', !isFeedOrMine);
    document.getElementById('view-article').classList.toggle('hidden', state.route !== 'article');
    document.getElementById('view-api-inspector').classList.toggle('hidden', state.route !== 'api-inspector');

    if (isFeedOrMine) {
      document.getElementById('feed-hero').classList.toggle('hidden', state.route === 'my-posts');
      document.getElementById('my-posts-header').classList.toggle('hidden', state.route !== 'my-posts');
      global.BlogUI.renderStats(global.BlogAPI.getWorkspaceStats());
      global.BlogUI.renderCategoryChips(CATEGORIES, state.category);
      var posts = await global.BlogAPI.getPosts({
        onlyMine: state.route === 'my-posts',
        category: state.category,
        search: state.search,
        sort: state.sort
      });
      global.BlogUI.renderPostsFeed(posts, user);
    } else if (state.route === 'article') {
      var post = await global.BlogAPI.getPostById(state.activePostId);
      if (!post) {
        state.route = 'feed';
        return renderAll();
      }
      var comments = await global.BlogAPI.getCommentsByPost(post.id);
      global.BlogUI.renderArticleReader(post, comments, user, state.activeReplyId);
    } else if (state.route === 'api-inspector') {
      global.BlogUI.renderApiInspector(global.BlogAPI.getApiLogs(), state.dbTable);
    }
  }

  function openAuthModal(open) {
    showAlert('login-error', '');
    showAlert('register-error', '');
    document.getElementById('auth-modal').classList.toggle('hidden', !open);
  }

  async function openPostModal(postId) {
    var user = global.BlogAPI.getCurrentUser();
    if (!user) {
      openAuthModal(true);
      global.BlogUI.showToast('Please sign in to write or edit articles.', 'info');
      return;
    }

    showAlert('post-form-error', '');
    if (postId) {
      var post = await global.BlogAPI.getPostById(postId);
      if (!post || !global.BlogAPI.canModifyPost(user, post)) {
        global.BlogUI.showToast('You can only edit your own articles.', 'error');
        return;
      }
      document.getElementById('post-modal-title').textContent = 'Edit Article';
      document.getElementById('post-id').value = post.id;
      document.getElementById('post-title').value = post.title;
      document.getElementById('post-category').value = post.category;
      document.getElementById('post-status').value = post.status;
      document.getElementById('post-tags').value = (post.tags || []).join(', ');
      document.getElementById('post-content').value = post.content;
    } else {
      document.getElementById('post-modal-title').textContent = 'Write New Article';
      document.getElementById('post-id').value = '';
      document.getElementById('post-form').reset();
    }
    document.getElementById('post-modal').classList.remove('hidden');
  }

  function closePostModal() {
    document.getElementById('post-modal').classList.add('hidden');
  }

  function openConfirmDelete(postId) {
    state.pendingDeletePostId = postId;
    document.getElementById('confirm-modal').classList.remove('hidden');
  }

  function closeConfirmDelete() {
    state.pendingDeletePostId = null;
    document.getElementById('confirm-modal').classList.add('hidden');
  }

  function bindEvents() {
    document.getElementById('mobile-menu-btn').addEventListener('click', function () {
      document.getElementById('main-nav').classList.toggle('open');
    });

    document.querySelectorAll('[data-route]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        state.route = el.getAttribute('data-route');
        state.activeReplyId = null;
        document.getElementById('main-nav').classList.remove('open');
        window.scrollTo(0, 0);
        renderAll();
      });
    });

    document.getElementById('theme-toggle-btn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });

    // Write post triggers
    document.getElementById('write-post-btn').addEventListener('click', function () { openPostModal(null); });
    document.getElementById('hero-write-btn').addEventListener('click', function () { openPostModal(null); });
    document.getElementById('my-posts-new-btn').addEventListener('click', function () { openPostModal(null); });

    // Demo hero shortcuts
    document.getElementById('hero-demo-admin-btn').addEventListener('click', async function () {
      var user = await global.BlogAPI.loginDemo('maya@inkwell.dev');
      await renderAll();
      global.BlogUI.showToast('Signed in as Admin (' + user.name + ')', 'success');
    });

    document.getElementById('hero-demo-author-btn').addEventListener('click', async function () {
      var user = await global.BlogAPI.loginDemo('devon@inkwell.dev');
      await renderAll();
      global.BlogUI.showToast('Signed in as Author (' + user.name + ')', 'success');
    });

    // Auth modal
    document.getElementById('open-auth-btn').addEventListener('click', function () { openAuthModal(true); });
    document.getElementById('close-auth-modal-btn').addEventListener('click', function () { openAuthModal(false); });

    document.getElementById('auth-tab-login').addEventListener('click', function () {
      this.classList.add('active');
      document.getElementById('auth-tab-register').classList.remove('active');
      document.getElementById('login-form').classList.remove('hidden');
      document.getElementById('register-form').classList.add('hidden');
    });

    document.getElementById('auth-tab-register').addEventListener('click', function () {
      this.classList.add('active');
      document.getElementById('auth-tab-login').classList.remove('active');
      document.getElementById('register-form').classList.remove('hidden');
      document.getElementById('login-form').classList.add('hidden');
    });

    document.querySelectorAll('[data-demo-email]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var user = await global.BlogAPI.loginDemo(btn.getAttribute('data-demo-email'));
        openAuthModal(false);
        await renderAll();
        global.BlogUI.showToast('Signed in as ' + user.name + ' (' + user.role + ')', 'success');
      });
    });

    document.getElementById('login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAlert('login-error', '');
      try {
        var user = await global.BlogAPI.login(
          document.getElementById('login-email').value,
          document.getElementById('login-password').value
        );
        openAuthModal(false);
        await renderAll();
        global.BlogUI.showToast('Welcome back, ' + user.name + '!', 'success');
      } catch (err) {
        showAlert('login-error', err.message);
      }
    });

    document.getElementById('register-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAlert('register-error', '');
      try {
        var user = await global.BlogAPI.register({
          name: document.getElementById('register-name').value,
          email: document.getElementById('register-email').value,
          password: document.getElementById('register-password').value,
          role: document.getElementById('register-role').value
        });
        openAuthModal(false);
        await renderAll();
        global.BlogUI.showToast('Welcome to Inkwell, ' + user.name + '!', 'success');
      } catch (err) {
        showAlert('register-error', err.message);
      }
    });

    document.getElementById('logout-btn').addEventListener('click', function () {
      global.BlogAPI.logout();
      renderAll();
      global.BlogUI.showToast('Signed out.', 'info');
    });

    // Feed filtering & sorting
    document.getElementById('feed-search').addEventListener('input', function (e) {
      state.search = e.target.value;
      renderAll();
    });

    document.getElementById('category-chips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-category]');
      if (!btn) return;
      state.category = btn.getAttribute('data-category');
      renderAll();
    });

    document.getElementById('feed-sort').addEventListener('change', function (e) {
      state.sort = e.target.value;
      renderAll();
    });

    // Feed card actions
    document.getElementById('posts-grid').addEventListener('click', async function (e) {
      var likeBtn = e.target.closest('[data-action="like-post"]');
      if (likeBtn) {
        try {
          await global.BlogAPI.toggleLikePost(likeBtn.getAttribute('data-id'));
          await renderAll();
        } catch (err) {
          openAuthModal(true);
          global.BlogUI.showToast('Please sign in to like articles.', 'info');
        }
        return;
      }

      var openBtn = e.target.closest('[data-action="open-post"]');
      if (openBtn) {
        state.activePostId = openBtn.getAttribute('data-id');
        state.activeReplyId = null;
        state.route = 'article';
        window.scrollTo(0, 0);
        await renderAll();
      }
    });

    // Article reader actions & comment section
    document.getElementById('back-to-feed-btn').addEventListener('click', function () {
      state.route = 'feed';
      state.activeReplyId = null;
      window.scrollTo(0, 0);
      renderAll();
    });

    document.getElementById('view-article').addEventListener('click', async function (e) {
      var actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      var action = actionEl.getAttribute('data-action');
      var id = actionEl.getAttribute('data-id');

      if (action === 'edit-post') {
        openPostModal(id);
      } else if (action === 'delete-post') {
        openConfirmDelete(id);
      } else if (action === 'like-post') {
        try {
          await global.BlogAPI.toggleLikePost(id);
          await renderAll();
        } catch (err) {
          openAuthModal(true);
          global.BlogUI.showToast('Please sign in to like articles.', 'info');
        }
      } else if (action === 'reply-comment') {
        if (!global.BlogAPI.getCurrentUser()) {
          openAuthModal(true);
          global.BlogUI.showToast('Please sign in to reply.', 'info');
          return;
        }
        state.activeReplyId = id;
        await renderAll();
      } else if (action === 'cancel-reply') {
        state.activeReplyId = null;
        await renderAll();
      } else if (action === 'delete-comment') {
        try {
          await global.BlogAPI.deleteComment(id);
          await renderAll();
          global.BlogUI.showToast('Comment deleted.', 'info');
        } catch (err) {
          global.BlogUI.showToast(err.message, 'error');
        }
      }
    });

    document.getElementById('comment-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAlert('comment-form-error', '');
      if (!global.BlogAPI.getCurrentUser()) {
        openAuthModal(true);
        global.BlogUI.showToast('Please sign in to post a comment.', 'info');
        return;
      }
      var input = document.getElementById('comment-input');
      try {
        await global.BlogAPI.addComment(state.activePostId, input.value, null);
        input.value = '';
        await renderAll();
        global.BlogUI.showToast('Comment posted!', 'success');
      } catch (err) {
        showAlert('comment-form-error', err.message);
      }
    });

    document.getElementById('comments-list').addEventListener('submit', async function (e) {
      var form = e.target.closest('[data-reply-form]');
      if (!form) return;
      e.preventDefault();
      var parentId = form.getAttribute('data-reply-form');
      var input = form.querySelector('input');
      try {
        await global.BlogAPI.addComment(state.activePostId, input.value, parentId);
        state.activeReplyId = null;
        await renderAll();
        global.BlogUI.showToast('Reply posted!', 'success');
      } catch (err) {
        global.BlogUI.showToast(err.message, 'error');
      }
    });

    // Post modal save
    document.getElementById('close-post-modal-btn').addEventListener('click', closePostModal);
    document.getElementById('cancel-post-modal-btn').addEventListener('click', closePostModal);

    document.getElementById('post-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      showAlert('post-form-error', '');
      var postId = document.getElementById('post-id').value;
      var tags = document.getElementById('post-tags').value
        .split(',')
        .map(function (t) { return t.trim().toLowerCase(); })
        .filter(Boolean);

      var payload = {
        title: document.getElementById('post-title').value,
        category: document.getElementById('post-category').value,
        status: document.getElementById('post-status').value,
        tags: tags,
        content: document.getElementById('post-content').value
      };

      try {
        var saved;
        if (postId) {
          saved = await global.BlogAPI.updatePost(postId, payload);
          global.BlogUI.showToast('Article updated.', 'success');
        } else {
          saved = await global.BlogAPI.createPost(payload);
          global.BlogUI.showToast(saved.status === 'draft' ? 'Saved as draft!' : 'Article published!', 'success');
        }
        closePostModal();
        state.activePostId = saved.id;
        state.route = 'article';
        window.scrollTo(0, 0);
        await renderAll();
      } catch (err) {
        showAlert('post-form-error', err.message);
      }
    });

    // Delete confirmation
    document.getElementById('close-confirm-btn').addEventListener('click', closeConfirmDelete);
    document.getElementById('cancel-confirm-btn').addEventListener('click', closeConfirmDelete);
    document.getElementById('accept-confirm-btn').addEventListener('click', async function () {
      if (!state.pendingDeletePostId) return;
      try {
        await global.BlogAPI.deletePost(state.pendingDeletePostId);
        closeConfirmDelete();
        state.activePostId = null;
        state.route = 'feed';
        window.scrollTo(0, 0);
        await renderAll();
        global.BlogUI.showToast('Article deleted.', 'info');
      } catch (err) {
        closeConfirmDelete();
        global.BlogUI.showToast(err.message, 'error');
      }
    });

    // API & DB Inspector
    document.getElementById('db-table-select').addEventListener('change', function (e) {
      state.dbTable = e.target.value;
      renderAll();
    });
    document.getElementById('clear-api-log-btn').addEventListener('click', function () {
      global.BlogAPI.clearApiLogs();
      renderAll();
    });
  }

  async function bootstrap() {
    applyTheme(localStorage.getItem(global.BlogDB.KEYS.THEME) || 'light');
    await global.BlogDB.seedIfEmpty();
    bindEvents();
    await renderAll();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
