/**
 * Inkwell Client-Side Database Engine
 * Persists relational tables (users, posts, comments, session, api_logs)
 * in localStorage with initial seeded articles and comments.
 */
(function (global) {
  'use strict';

  var KEYS = {
    USERS: 'inkwell_db_users_v1',
    POSTS: 'inkwell_db_posts_v1',
    COMMENTS: 'inkwell_db_comments_v1',
    SESSION: 'inkwell_db_session_v1',
    API_LOGS: 'inkwell_db_apilogs_v1',
    THEME: 'inkwell_theme_v1'
  };

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function readTable(key, fallback) {
    return safeParse(localStorage.getItem(key), fallback);
  }

  function writeTable(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function generateId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function fallbackHash(str) {
    var hash = 2166136261;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return 'fh_' + (hash >>> 0).toString(16);
  }

  async function hashPassword(password) {
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      try {
        var bytes = new global.TextEncoder().encode('inkwell_salt:' + password);
        var digest = await global.crypto.subtle.digest('SHA-256', bytes);
        return 'sha256_' + Array.from(new Uint8Array(digest)).map(function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
      } catch (err) {
        return fallbackHash('inkwell_salt:' + password);
      }
    }
    return fallbackHash('inkwell_salt:' + password);
  }

  async function seedIfEmpty() {
    if (!readTable(KEYS.USERS, null)) {
      var demoHash = await hashPassword('Demo@123');
      writeTable(KEYS.USERS, [
        {
          id: 'usr_maya',
          name: 'Maya Lin',
          email: 'maya@inkwell.dev',
          role: 'admin',
          passwordHash: demoHash,
          createdAt: new Date(Date.now() - 10 * 86400000).toISOString()
        },
        {
          id: 'usr_devon',
          name: 'Devon Brooks',
          email: 'devon@inkwell.dev',
          role: 'author',
          passwordHash: demoHash,
          createdAt: new Date(Date.now() - 7 * 86400000).toISOString()
        }
      ]);
    }

    if (!readTable(KEYS.POSTS, null)) {
      writeTable(KEYS.POSTS, [
        {
          id: 'pst_101',
          title: 'Designing Clean REST APIs Without Boilerplate',
          category: 'Engineering',
          status: 'published',
          tags: ['rest', 'javascript', 'architecture'],
          content:
            '## Why Predictable Contracts Matter\n\nEvery full-stack application benefits from separating **storage**, **business rules**, and **presentation**. Even when prototyping in the browser, modeling endpoints like `POST /api/posts` keeps your UI clean.\n\n- Enforce ownership checks inside the API layer, not just in button visibility.\n- Return consistent error messages with HTTP-style status codes.\n- Keep mutations atomic so related tables stay synchronized.',
          authorId: 'usr_maya',
          likes: ['usr_devon'],
          createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
          updatedAt: new Date(Date.now() - 3 * 86400000).toISOString()
        },
        {
          id: 'pst_102',
          title: 'Typography & Spacing Rules for Readable Long-Form Blogs',
          category: 'Design',
          status: 'published',
          tags: ['typography', 'css', 'ux'],
          content:
            '## Comfort First Reading\n\nGood editorial layouts feel effortless because line length, contrast, and vertical rhythm work together.\n\n- Aim for `1.6` to `1.75` line-height on body copy.\n- Use CSS custom properties so light and dark themes share exact hierarchy.\n- Give comment threads subtle indentation so replies read naturally on mobile.',
          authorId: 'usr_devon',
          likes: ['usr_maya'],
          createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
          updatedAt: new Date(Date.now() - 2 * 86400000).toISOString()
        },
        {
          id: 'pst_103',
          title: 'Building Threaded Comments with Cascading Deletes',
          category: 'Tutorials',
          status: 'published',
          tags: ['comments', 'database', 'tutorial'],
          content:
            '## Modeling Parent-Child Discussions\n\nStoring comments in their own normalized table with `postId` and optional `parentId` lets you support nested replies cleanly.\n\n- Filter top-level comments by `parentId === null`.\n- Attach replies directly beneath their parent comment.\n- When a post or parent comment is deleted, cascade delete child rows to avoid orphan records.',
          authorId: 'usr_devon',
          likes: [],
          createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
          updatedAt: new Date(Date.now() - 1 * 86400000).toISOString()
        },
        {
          id: 'pst_104',
          title: 'Q4 Content Roadmap & Editorial Guidelines',
          category: 'Product',
          status: 'published',
          tags: ['roadmap', 'community'],
          content:
            '## Welcome to Inkwell\n\nWe are opening up technical deep-dives, UI case studies, and step-by-step tutorials from the community.\n\n- Sign in or register to publish your first article.\n- Save works-in-progress as drafts before publishing.\n- Jump into any comment thread to share feedback.',
          authorId: 'usr_maya',
          likes: ['usr_maya', 'usr_devon'],
          createdAt: new Date(Date.now() - 5 * 3600000).toISOString(),
          updatedAt: new Date(Date.now() - 5 * 3600000).toISOString()
        }
      ]);
    }

    if (!readTable(KEYS.COMMENTS, null)) {
      writeTable(KEYS.COMMENTS, [
        {
          id: 'cmt_201',
          postId: 'pst_101',
          parentId: null,
          authorId: 'usr_devon',
          text: 'Keeping authorization inside the API service saved us from duplicate checks across modals!',
          createdAt: new Date(Date.now() - 2 * 86400000).toISOString()
        },
        {
          id: 'cmt_202',
          postId: 'pst_101',
          parentId: 'cmt_201',
          authorId: 'usr_maya',
          text: 'Agreed — plus logging every simulated call makes debugging ownership rules super transparent.',
          createdAt: new Date(Date.now() - 36 * 3600000).toISOString()
        },
        {
          id: 'cmt_203',
          postId: 'pst_102',
          parentId: null,
          authorId: 'usr_maya',
          text: 'The CSS variable setup makes dark mode feel crisp without washing out secondary text.',
          createdAt: new Date(Date.now() - 12 * 3600000).toISOString()
        }
      ]);
    }

    if (!readTable(KEYS.API_LOGS, null)) {
      writeTable(KEYS.API_LOGS, []);
    }
  }

  global.BlogDB = {
    KEYS: KEYS,
    readTable: readTable,
    writeTable: writeTable,
    generateId: generateId,
    hashPassword: hashPassword,
    seedIfEmpty: seedIfEmpty
  };
})(window);
