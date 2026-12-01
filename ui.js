/**
 * Inkwell UI Rendering Layer
 * Provides XSS-safe markdown-lite rendering, feed cards, article reader,
 * nested comment threads, and API/DB inspection views.
 */
(function (global) {
  'use strict';

  var CATEGORY_GRADIENTS = {
    Engineering: 'linear-gradient(90deg, #2563eb, #4f46e5)',
    Design: 'linear-gradient(90deg, #db2777, #7c3aed)',
    Tutorials: 'linear-gradient(90deg, #059669, #0d9488)',
    Product: 'linear-gradient(90deg, #d97706, #ea580c)'
  };

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(isoStr) {
    if (!isoStr) return '';
    return new Date(isoStr).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '';
    return new Date(isoStr).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function estimateReadTime(content) {
    var words = String(content || '').trim().split(/\s+/).filter(Boolean).length;
    var mins = Math.max(1, Math.ceil(words / 180));
    return mins + ' min read';
  }

  function formatInlineMarkdown(escapedLine) {
    return escapedLine
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function renderArticleMarkdown(rawText) {
    var lines = escapeHtml(rawText).split('\n');
    var html = [];
    var inList = false;

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        return;
      }

      if (trimmed.indexOf('- ') === 0) {
        if (!inList) {
          html.push('<ul>');
          inList = true;
        }
        html.push('<li>' + formatInlineMarkdown(trimmed.slice(2)) + '</li>');
        return;
      }

      if (inList) {
        html.push('</ul>');
        inList = false;
      }

      if (trimmed.indexOf('### ') === 0) {
        html.push('<h3>' + formatInlineMarkdown(trimmed.slice(4)) + '</h3>');
      } else if (trimmed.indexOf('## ') === 0) {
        html.push('<h2>' + formatInlineMarkdown(trimmed.slice(3)) + '</h2>');
      } else if (trimmed.indexOf('# ') === 0) {
        html.push('<h2>' + formatInlineMarkdown(trimmed.slice(2)) + '</h2>');
      } else {
        html.push('<p>' + formatInlineMarkdown(trimmed) + '</p>');
      }
    });

    if (inList) {
      html.push('</ul>');
    }
    return html.join('');
  }

  function plainExcerpt(content) {
    return String(content || '')
      .replace(/^#+\s*/gm, '')
      .replace(/[*`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function showToast(message, type) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 3200);
  }

  function renderStats(stats) {
    document.getElementById('stat-posts').textContent = String(stats.publishedPosts);
    document.getElementById('stat-comments').textContent = String(stats.totalComments);
    document.getElementById('stat-authors').textContent = String(stats.contributors);
  }

  function renderCategoryChips(categories, active) {
    var el = document.getElementById('category-chips');
    el.innerHTML = categories.map(function (cat) {
      return '<button type="button" class="chip-btn' + (cat === active ? ' active' : '') + '" data-category="' + escapeHtml(cat) + '">' + escapeHtml(cat) + '</button>';
    }).join('');
  }

  function renderPostsFeed(posts, currentUser) {
    var grid = document.getElementById('posts-grid');
    var empty = document.getElementById('feed-empty');

    if (!posts.length) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    grid.innerHTML = posts.map(function (post) {
      var gradient = CATEGORY_GRADIENTS[post.category] || CATEGORY_GRADIENTS.Engineering;
      var likes = post.likes || [];
      var liked = currentUser && likes.indexOf(currentUser.id) !== -1;
      var tagsHtml = (post.tags || []).slice(0, 3).map(function (t) {
        return '<span class="tag-chip">#' + escapeHtml(t) + '</span>';
      }).join('');

      return (
        '<article class="post-card">' +
          '<div class="post-cover" style="background:' + gradient + ';"></div>' +
          '<div class="post-card-body">' +
            '<div class="post-meta-top">' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
                '<span class="category-pill">' + escapeHtml(post.category) + '</span>' +
                (post.status === 'draft' ? '<span class="status-badge status-draft">Draft</span>' : '') +
              '</div>' +
              '<span class="post-read-time">' + escapeHtml(estimateReadTime(post.content)) + '</span>' +
            '</div>' +
            '<h3 class="post-title" data-action="open-post" data-id="' + escapeHtml(post.id) + '">' + escapeHtml(post.title) + '</h3>' +
            '<p class="post-excerpt">' + escapeHtml(plainExcerpt(post.content)) + '</p>' +
            (tagsHtml ? '<div class="post-tags">' + tagsHtml + '</div>' : '') +
            '<div class="post-card-foot">' +
              '<span class="author-inline">' +
                '<span class="avatar" style="width:24px;height:24px;font-size:0.68rem;">' + escapeHtml(post.authorName.slice(0, 2).toUpperCase()) + '</span>' +
                '<span>' + escapeHtml(post.authorName) + '</span>' +
              '</span>' +
              '<div class="post-stats-inline">' +
                '<button type="button" class="stat-pill-btn' + (liked ? ' liked' : '') + '" data-action="like-post" data-id="' + escapeHtml(post.id) + '" aria-label="Like article">' +
                  '<span>&#9829;</span><span>' + likes.length + '</span>' +
                '</button>' +
                '<button type="button" class="stat-pill-btn" data-action="open-post" data-id="' + escapeHtml(post.id) + '" aria-label="View comments">' +
                  '<span>&#128172;</span><span>' + post.commentCount + '</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function renderArticleReader(post, comments, currentUser, activeReplyId) {
    var ownerActions = document.getElementById('article-owner-actions');
    var canModify = global.BlogAPI.canModifyPost(currentUser, post);

    ownerActions.innerHTML = canModify
      ? '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-post" data-id="' + escapeHtml(post.id) + '">Edit Post</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-action="delete-post" data-id="' + escapeHtml(post.id) + '">Delete Post</button>'
      : '';

    var likes = post.likes || [];
    var liked = currentUser && likes.indexOf(currentUser.id) !== -1;
    var tagsHtml = (post.tags || []).map(function (t) {
      return '<span class="tag-chip">#' + escapeHtml(t) + '</span>';
    }).join('');

    document.getElementById('article-container').innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<span class="category-pill">' + escapeHtml(post.category) + '</span>' +
        (post.status === 'draft' ? '<span class="status-badge status-draft">Draft</span>' : '') +
        '<span class="post-read-time">' + escapeHtml(estimateReadTime(post.content)) + '</span>' +
      '</div>' +
      '<h1 class="article-title">' + escapeHtml(post.title) + '</h1>' +
      '<div class="article-author-bar">' +
        '<div class="author-inline">' +
          '<span class="avatar">' + escapeHtml(post.authorName.slice(0, 2).toUpperCase()) + '</span>' +
          '<div>' +
            '<div>' + escapeHtml(post.authorName) + ' <span class="role-pill role-' + escapeHtml(post.authorRole) + '">' + escapeHtml(post.authorRole) + '</span></div>' +
            '<small style="color:var(--text-muted);">Published ' + escapeHtml(formatDate(post.createdAt)) + '</small>' +
          '</div>' +
        '</div>' +
        (tagsHtml ? '<div class="post-tags">' + tagsHtml + '</div>' : '') +
      '</div>' +
      '<div class="article-content">' + renderArticleMarkdown(post.content) + '</div>' +
      '<div class="article-engagement-bar">' +
        '<button type="button" class="btn ' + (liked ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-action="like-post" data-id="' + escapeHtml(post.id) + '">' +
          '<span>&#9829;</span> ' + (liked ? 'Liked' : 'Like Article') + ' (' + likes.length + ')' +
        '</button>' +
        '<span style="font-size:0.84rem;color:var(--text-muted);">' + comments.length + ' comment' + (comments.length === 1 ? '' : 's') + '</span>' +
      '</div>';

    document.getElementById('comments-heading').textContent = 'Comments (' + comments.length + ')';
    document.getElementById('comment-auth-hint').textContent = currentUser
      ? 'Commenting as ' + currentUser.name
      : 'Sign in to post a comment.';

    var topLevel = comments.filter(function (c) { return !c.parentId; });
    var repliesByParent = {};
    comments.filter(function (c) { return Boolean(c.parentId); }).forEach(function (r) {
      if (!repliesByParent[r.parentId]) repliesByParent[r.parentId] = [];
      repliesByParent[r.parentId].push(r);
    });

    var commentsEl = document.getElementById('comments-list');
    if (!topLevel.length) {
      commentsEl.innerHTML = '<div class="empty-state"><p>No comments yet. Be the first to share your thoughts!</p></div>';
      return;
    }

    commentsEl.innerHTML = topLevel.map(function (c) {
      var canDel = global.BlogAPI.canDeleteComment(currentUser, c, post);
      var replies = repliesByParent[c.id] || [];
      var repliesHtml = replies.length
        ? '<div class="replies-list">' + replies.map(function (r) {
            var canDelReply = global.BlogAPI.canDeleteComment(currentUser, r, post);
            return (
              '<div class="comment-item">' +
                '<div class="comment-head">' +
                  '<strong>' + escapeHtml(r.authorName) + ' <span class="role-pill role-' + escapeHtml(r.authorRole) + '">' + escapeHtml(r.authorRole) + '</span></strong>' +
                  '<span>' + escapeHtml(formatDateTime(r.createdAt)) + '</span>' +
                '</div>' +
                '<p class="comment-text">' + escapeHtml(r.text) + '</p>' +
                (canDelReply ? '<div class="comment-actions"><button type="button" class="stat-pill-btn" style="color:var(--danger);" data-action="delete-comment" data-id="' + escapeHtml(r.id) + '">Delete</button></div>' : '') +
              '</div>'
            );
          }).join('') + '</div>'
        : '';

      var replyFormHtml = activeReplyId === c.id
        ? '<form class="reply-form" data-reply-form="' + escapeHtml(c.id) + '">' +
            '<input type="text" placeholder="Write a reply..." required />' +
            '<button type="submit" class="btn btn-primary btn-sm">Reply</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-reply">Cancel</button>' +
          '</form>'
        : '';

      return (
        '<div class="comment-item">' +
          '<div class="comment-head">' +
            '<strong>' + escapeHtml(c.authorName) + ' <span class="role-pill role-' + escapeHtml(c.authorRole) + '">' + escapeHtml(c.authorRole) + '</span></strong>' +
            '<span>' + escapeHtml(formatDateTime(c.createdAt)) + '</span>' +
          '</div>' +
          '<p class="comment-text">' + escapeHtml(c.text) + '</p>' +
          '<div class="comment-actions">' +
            '<button type="button" class="stat-pill-btn" data-action="reply-comment" data-id="' + escapeHtml(c.id) + '">Reply</button>' +
            (canDel ? '<button type="button" class="stat-pill-btn" style="color:var(--danger);" data-action="delete-comment" data-id="' + escapeHtml(c.id) + '">Delete</button>' : '') +
          '</div>' +
          replyFormHtml +
          repliesHtml +
        '</div>'
      );
    }).join('');
  }

  function renderApiInspector(logs, tableName) {
    var list = document.getElementById('api-log-list');
    if (!logs.length) {
      list.innerHTML = '<li class="api-log-item">No REST requests recorded yet. Create a post, like an article, or post a comment!</li>';
    } else {
      list.innerHTML = logs.map(function (l) {
        var cls = l.status >= 400 ? 'api-status-err' : 'api-status-ok';
        return (
          '<li class="api-log-item">' +
            '<div><span class="api-method">' + escapeHtml(l.method) + '</span><strong>' + escapeHtml(l.path) + '</strong> <span class="' + cls + '">[' + l.status + ']</span></div>' +
            '<div style="color:var(--text-muted);margin-top:3px;">' + escapeHtml(l.detail) + ' · ' + escapeHtml(formatDateTime(l.timestamp)) + '</div>' +
          '</li>'
        );
      }).join('');
    }

    var data = [];
    if (tableName === 'posts') {
      data = global.BlogDB.readTable(global.BlogDB.KEYS.POSTS, []);
    } else if (tableName === 'comments') {
      data = global.BlogDB.readTable(global.BlogDB.KEYS.COMMENTS, []);
    } else {
      data = global.BlogDB.readTable(global.BlogDB.KEYS.USERS, []).map(function (u) {
        return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt };
      });
    }
    document.getElementById('db-snapshot-pre').textContent = JSON.stringify(data, null, 2);
  }

  global.BlogUI = {
    showToast: showToast,
    renderStats: renderStats,
    renderCategoryChips: renderCategoryChips,
    renderPostsFeed: renderPostsFeed,
    renderArticleReader: renderArticleReader,
    renderApiInspector: renderApiInspector
  };
})(window);
