/* =========================================================
   陈希望 · 网页版简历 · 视图逻辑
   数据源：resume.json（file:// 下自动回退到 resume-data.js）
   ========================================================= */
(function () {
  'use strict';

  var STORAGE_KEY = 'cv-site-state-v1';
  /* 数据结构版本：数据内容大改时递增，旧的本机编辑缓存自动失效 */
  var DATA_VERSION = '20261209c';
  var THEME_KEY = 'cv-site-theme';
  var DATA = null;      // 当前渲染数据
  var DEFAULTS = null;   // 初始数据快照
  var pendingImagePath = null;

  var ui = {
    editing: false,
    galleryCat: '全部',
    galExpanded: false,
    videoCat: '全部',
    vidExpanded: false,
    open: {}
  };

  /* 作品墙首屏展示张数：桌面 3 列 × 3 行，合计 9 张，其余收进「展开全部」 */
  var GAL_PREVIEW = 9;
  /* 影像作品首屏展示条数，与作品墙保持一致 */
  var VID_PREVIEW = 9;

  /* ---------------- 基础工具 ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function get(obj, path) {
    return path.split('.').reduce(function (o, k) { return (o === null || o === undefined) ? undefined : o[k]; }, obj);
  }
  function set(obj, path, val) {
    var keys = path.split('.');
    var last = keys.pop();
    var target = keys.reduce(function (o, k) { return o[k]; }, obj);
    target[last] = val;
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }

  /* ---------------- 数据加载 / 保存 ---------------- */
  function loadData() {
    return fetch('resume.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .catch(function () {
        if (window.__RESUME_DATA__) return clone(window.__RESUME_DATA__);
        throw new Error('resume.json 与内嵌数据均不可用');
      });
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ver: DATA_VERSION, at: Date.now(), data: DATA }));
    } catch (e) { /* 隐私模式或容量超限时静默失败 */ }
  }
  function readLocal() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || !box.data) return null;
      /* 版本不一致说明站点数据已更新，旧的本机缓存必须作废，否则会渲染出过期内容 */
      if (box.ver !== DATA_VERSION) { clearLocal(); return null; }
      return box.data;
    } catch (e) { return null; }
  }
  function clearLocal() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  /* ---------------- 渲染：Hero ---------------- */
  function renderHero() {
    var p = DATA.profile;
    $('#heroAvatar').src = p.avatar;
    $('#heroAvatar').setAttribute('data-imgpath', 'profile.avatar');
    $('#heroAvatar').alt = p.name + ' 照片';
    var hn = $('#heroName');
    if (hn && hn.children.length >= 2) {
      hn.children[0].textContent = p.name || '';
      hn.children[1].textContent = p.nameEn || '';
    }
    ['eyebrow', 'title', 'tagline'].forEach(function (k) {
      var el = document.querySelector('[data-edit="profile.' + k + '"]');
      if (el) el.textContent = p[k] || '';
    });
    var meta = (p.tags || []).map(function (t, i) {
      return '<span class="chip' + (i === 0 ? ' chip-accent' : '') + '">' + esc(t) + '</span>';
    }).join('');
    $('#heroMeta').innerHTML = meta;
  }

  /* ---------------- 渲染：数据看板 ---------------- */
  function renderStats() {
    var box = $('#statsGrid');
    box.innerHTML = (DATA.stats.items || []).map(function (s, i) {
      return '<div class="stat">' +
        '<div class="stat-num"><span data-edit="stats.items.' + i + '.value">' + esc(s.value) + '</span>' +
        (s.suffix ? '<small data-edit="stats.items.' + i + '.suffix">' + esc(s.suffix) + '</small>' : '') +
        '</div>' +
        '<div class="stat-label" data-edit="stats.items.' + i + '.label">' + esc(s.label) + '</div>' +
        '<div class="stat-sub" data-edit="stats.items.' + i + '.sub">' + esc(s.sub || '') + '</div>' +
        itemTools('stats.items', i) +
        '</div>' +
        (s.suffix === undefined || s.suffix === null ?
          '' : '');
    }).join('');
    $('#statsFoot').innerHTML = '<span data-edit="stats.note">' + esc(DATA.stats.note || '') + '</span>';
  }

  /* ---------------- 渲染：工作经历 ---------------- */
  function itemTools(path, i, extra) {
    var arr = get(DATA, path);
    var total = arr && arr.length ? arr.length : 0;
    var noUp = i <= 0;
    var noDown = i >= total - 1;
    return '<div class="item-tools">' +
      '<button class="tool-btn" type="button" title="上移" data-act="up" data-path="' + path + '" data-i="' + i + '"' + (noUp ? ' disabled' : '') + '>↑</button>' +
      '<button class="tool-btn" type="button" title="下移" data-act="down" data-path="' + path + '" data-i="' + i + '"' + (noDown ? ' disabled' : '') + '>↓</button>' +
      '<button class="tool-btn danger" type="button" title="删除" data-act="del" data-path="' + path + '" data-i="' + i + '"' + (extra || '') + '>×</button>' +
      '</div>';
  }

  function mediaHtml(list, i) {
    if (!list || !list.length) {
      return '<div class="exp-media"><button class="btn btn-dash btn-sm add-inline" type="button" data-act="addimg" data-path="experiences.' + i + '.media">＋ 添加图片</button></div>';
    }
    return '<div class="exp-media">' + list.map(function (src, j) {
      return '<span class="media-item">' +
        '<img src="' + esc(src) + '" alt="" data-imgpath="experiences.' + i + '.media.' + j + '" data-zoom="' + esc(src) + '">' +
        '<button class="tool-btn danger media-del" type="button" title="删除图片" data-act="del" data-path="experiences.' + i + '.media" data-i="' + j + '">×</button>' +
        '</span>';
    }).join('') +
      '<button class="btn btn-dash btn-sm add-inline" type="button" data-act="addimg" data-path="experiences.' + i + '.media">＋</button>' +
      '</div>';
  }

  function renderExperience() {
    $('#timeline').innerHTML = (DATA.experiences || []).map(function (e, i) {
      var open = !!ui.open[e.id];
      var tags = (e.tags || []).map(function (t, j) {
        return '<span class="tag" data-edit="experiences.' + i + '.tags.' + j + '">' + esc(t) + '</span>';
      }).join('');
      var list = (e.highlights || []).map(function (h, j) {
        var idx = h.indexOf('：');
        var body = idx > 0 && idx < 26
          ? '<b>' + esc(h.slice(0, idx)) + '</b>' + esc(h.slice(idx))
          : esc(h);
        return '<li>' + itemTools('experiences.' + i + '.highlights', j, ' data-sub="1"') +
          '<span data-edit="experiences.' + i + '.highlights.' + j + '">' + body + '</span></li>';
      }).join('');

      return '<article class="exp' + (open ? ' open' : '') + '" data-eid="' + esc(e.id) + '">' +
        '<div class="exp-when"><span data-edit="experiences.' + i + '.period">' + esc(e.period) + '</span>' +
        (e.current ? '<span class="exp-now">NOW</span>' : '') + '</div>' +
        '<div class="exp-main">' +
        '<div class="exp-head" data-act="toggle" data-eid="' + esc(e.id) + '">' +
        '<div class="exp-top">' +
        '<span class="exp-company" data-edit="experiences.' + i + '.company">' + esc(e.company) + '</span>' +
        '<span class="exp-role" data-edit="experiences.' + i + '.role">' + esc(e.role) + '</span>' +
        (function () { var t = itemTools('experiences', i); return t; })() +
        '<span class="exp-toggle"><span>' + (open ? '收起' : '展开') + '</span><i>+</i></span>' +
        '</div>' +
        '<p class="exp-summary" data-edit="experiences.' + i + '.summary">' + esc(e.summary || '') + '</p>' +
        '</div>' +
        '<div class="exp-body">' +
        '<ul class="exp-list">' + list + '</ul>' +
        '<div class="exp-tags">' + tags +
        '<button class="btn btn-dash btn-sm add-inline" type="button" data-act="add" data-path="experiences.' + i + '.tags" data-tpl="tag">＋ 标签</button>' +
        '</div>' +
        '<div class="exp-actions">' +
        '<button class="btn btn-dash btn-sm add-inline" type="button" data-act="add" data-path="experiences.' + i + '.highlights" data-tpl="highlight">＋ 添加一条要点</button>' +
        '</div>' +
        mediaHtml(e.media, i) +
        '</div>' +
        '</div>' +
        '</article>';
    }).join('');
  }

  /* ---------------- 渲染：项目 ---------------- */
  function renderProjects() {
    $('#projGrid').innerHTML = (DATA.projects || []).map(function (p, i) {
      var metrics = (p.metrics || []).map(function (m, j) {
        return '<div class="proj-metric">' +
          '<b data-edit="projects.' + i + '.metrics.' + j + '.value">' + esc(m.value) + '</b>' +
          '<span data-edit="projects.' + i + '.metrics.' + j + '.label">' + esc(m.label) + '</span>' +
          '</div>';
      }).join('');
      return '<article class="proj">' +
        '<div class="proj-cover">' +
        '<img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" data-imgpath="projects.' + i + '.cover" data-zoom="' + esc(p.cover) + '">' +
        '</div>' +
        '<div class="proj-body">' +
        '<div class="proj-top">' +
        '<h3 class="proj-title" data-edit="projects.' + i + '.title">' + esc(p.title) + '</h3>' +
        itemTools('projects', i) +
        '</div>' +
        '<div class="proj-role" data-edit="projects.' + i + '.role">' + esc(p.role || '') + '</div>' +
        '<p class="proj-desc" data-edit="projects.' + i + '.desc">' + esc(p.desc || '') + '</p>' +
        '<div class="proj-metrics">' + metrics + '</div>' +
        '</div>' +
        '</article>';
    }).join('');
  }

  /* ---------------- 渲染：画廊 ---------------- */
  function currentGallery() {
    var all = DATA.gallery || [];
    if (ui.galleryCat === '全部') return all.map(function (g, i) { return { item: g, index: i }; });
    var out = [];
    all.forEach(function (g, i) { if (g.cat === ui.galleryCat) out.push({ item: g, index: i }); });
    return out;
  }

  /* 「工作证据」：后台与界面截图，单独归入小卡片网格，不参与大图通栏 */
  var EVIDENCE_CATS = ['数据后台', '产品界面'];

  function isEvidenceCat(cat) { return EVIDENCE_CATS.indexOf(cat) !== -1; }

  function galleryCard(g, i, cats, mode, extra) {
    var catOptions = cats.filter(function (c) { return c !== '全部'; }).map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === g.cat ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    return '<figure class="gal' + (g.portrait ? ' portrait' : '') + (mode === 'evidence' ? ' is-evidence' : '') + (extra ? ' is-extra' : '') + '" data-cat="' + esc(g.cat) + '">' +
      '<img src="' + esc(g.src) + '" alt="' + esc(g.cap) + '" data-imgpath="gallery.' + i + '.src" data-zoom="' + esc(g.src) + '" data-zoom-index="' + i + '">' +
      '<figcaption class="gal-cap" data-edit="gallery.' + i + '.cap">' + esc(g.cap) + '</figcaption>' +
      '<select class="gal-cat" data-catpath="gallery.' + i + '.cat">' + catOptions + '</select>' +
      itemTools('gallery', i) +
      '</figure>';
  }

  function renderGallery() {
    var cats = DATA.galleryCats && DATA.galleryCats.length ? DATA.galleryCats : ['全部'];
    $('#galTabs').innerHTML = cats.map(function (c) {
      return '<button class="tab' + (c === ui.galleryCat ? ' on' : '') + '" type="button" data-act="cat" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');

    var list = currentGallery();
    var big = [], small = [];
    var evBox = $('#galEvidence');
    list.forEach(function (row) {
      if (evBox && isEvidenceCat(row.item.cat)) small.push(row);
      else big.push(row);
    });

    $('#galGrid').innerHTML = big.map(function (row, k) {
      return galleryCard(row.item, row.index, cats, 'works', k >= GAL_PREVIEW);
    }).join('');
    if (evBox) {
      evBox.innerHTML = small.map(function (row) {
        return galleryCard(row.item, row.index, cats, 'evidence');
      }).join('');
    }

    /* 默认只露 9 张，其余收进「展开全部」；编辑态与打印态由 CSS 强制全量显示 */
    var extraCount = Math.max(0, big.length - GAL_PREVIEW);
    var moreRow = $('#galMoreRow');
    var moreBtn = $('#galMore');
    if (moreRow) moreRow.hidden = extraCount === 0;
    if (moreBtn) {
      var on = !!ui.galExpanded;
      moreBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      var label = moreBtn.querySelector('.gal-more-label');
      if (label) label.textContent = on ? '收起，仅看精选' : '展开全部作品';
      var num = $('#galMoreNum');
      if (num) num.textContent = on ? '' : '+' + extraCount;
    }
    document.body.classList.toggle('gal-expanded', !!ui.galExpanded);

    var worksBlock = $('#galWorksBlock');
    if (worksBlock) worksBlock.hidden = big.length === 0;
    var evBlock = $('#galEvidenceBlock');
    if (evBlock) evBlock.hidden = small.length === 0;
  }

  /* ---------------- 渲染：影像作品 ---------------- */
  function currentVideos() {
    var all = DATA.videos || [];
    if (ui.videoCat === '全部') return all.map(function (v, i) { return { item: v, index: i }; });
    var out = [];
    all.forEach(function (v, i) { if (v.cat === ui.videoCat) out.push({ item: v, index: i }); });
    return out;
  }

  function videoCard(v, i, extra) {
    return '<figure class="vid' + (v.portrait ? ' portrait' : '') + (extra ? ' is-extra' : '') +
      '" data-vid="' + i + '" data-cat="' + esc(v.cat) + '" role="button" tabindex="0" aria-label="播放：' + esc(v.title) + '">' +
      '<span class="vid-frame">' +
        '<img src="' + esc(v.poster) + '" alt="' + esc(v.title) + '" loading="lazy" decoding="async">' +
        '<span class="vid-cat">' + esc(v.cat) + '</span>' +
        '<span class="vid-play" aria-hidden="true"></span>' +
      '</span>' +
      '<figcaption class="vid-meta">' +
        '<b class="vid-title">' + esc(v.title) + '</b>' +
        '<span class="vid-sub">' + esc(v.sub || '') + '</span>' +
      '</figcaption>' +
      '</figure>';
  }

  function renderVideos() {
    var grid = $('#vidGrid');
    if (!grid) return;
    var cats = DATA.videoCats && DATA.videoCats.length ? DATA.videoCats : ['全部'];
    var tabs = $('#vidTabs');
    if (tabs) {
      tabs.innerHTML = cats.map(function (c) {
        return '<button class="tab' + (c === ui.videoCat ? ' on' : '') + '" type="button" data-vact="vcat" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('');
    }
    var list = currentVideos();
    grid.innerHTML = list.map(function (row, k) {
      return videoCard(row.item, row.index, k >= VID_PREVIEW);
    }).join('');

    var extraCount = Math.max(0, list.length - VID_PREVIEW);
    var moreRow = $('#vidMoreRow');
    var moreBtn = $('#vidMore');
    if (moreRow) moreRow.hidden = extraCount === 0;
    if (moreBtn) {
      var on = !!ui.vidExpanded;
      moreBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      var label = moreBtn.querySelector('.gal-more-label');
      if (label) label.textContent = on ? '收起，仅看精选' : '展开全部影像';
      var num = $('#vidMoreNum');
      if (num) num.textContent = on ? '' : '+' + extraCount;
    }
    document.body.classList.toggle('vid-expanded', !!ui.vidExpanded);
  }

  /* ---------------- 渲染：技能 ---------------- */
  function renderSkills() {
    $('#skillGrid').innerHTML = (DATA.skills.groups || []).map(function (g, i) {
      var tags = (g.items || []).map(function (t, j) {
        return '<span class="tag">' + itemTools('skills.groups.' + i + '.items', j, ' data-sub="1"') +
          '<span data-edit="skills.groups.' + i + '.items.' + j + '">' + esc(t) + '</span></span>';
      }).join('');
      return '<div class="skill-card">' +
        '<div class="skill-head">' +
        '<span class="skill-name" data-edit="skills.groups.' + i + '.group">' + esc(g.group) + '</span>' +
        '<span class="skill-count">' + (g.items || []).length + ' 项</span>' +
        itemTools('skills.groups', i) +
        '</div>' +
        '<div class="skill-tags">' + tags +
        '<button class="btn btn-dash btn-sm add-inline" type="button" data-act="add" data-path="skills.groups.' + i + '.items" data-tpl="tag">＋</button>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  /* ---------------- 渲染：教育 / 荣誉 ---------------- */
  function renderEducation() {
    var ed = DATA.education;
    $('#eduCard').innerHTML =
      '<div class="edu-school" data-edit="education.school">' + esc(ed.school) + '</div>' +
      '<div class="edu-major"><span data-edit="education.major">' + esc(ed.major) + '</span> · <span data-edit="education.degree">' + esc(ed.degree) + '</span></div>' +
      '<div class="edu-row">' + (ed.meta || []).map(function (m, i) {
        return '<div class="edu-kv"><span data-edit="education.meta.' + i + '.k">' + esc(m.k) + '</span>' +
          '<b data-edit="education.meta.' + i + '.v">' + esc(m.v) + '</b></div>';
      }).join('') + '</div>' +
      '<div class="edu-courses">' +
      '<h4>主修课程 MAIN COURSES</h4>' +
      '<div class="course-tags">' + (ed.courses || []).map(function (c, i) {
        return '<span><span data-edit="education.courses.' + i + '">' + esc(c) + '</span>' +
          '<button class="tool-btn danger tag-del" type="button" data-act="del" data-path="education.courses" data-i="' + i + '">×</button></span>';
      }).join('') +
      '<button class="btn btn-dash btn-sm add-inline" type="button" data-act="add" data-path="education.courses" data-tpl="course">＋</button>' +
      '</div></div>';

    $('#honorCard').innerHTML =
      '<h4 class="honor-title">荣誉奖项 HONORS</h4>' +
      '<div class="honor-list">' + (DATA.honors || []).map(function (h, i) {
        return '<div class="honor">' +
          '<img src="' + esc(h.img) + '" alt="' + esc(h.name) + '" data-imgpath="honors.' + i + '.img" data-zoom="' + esc(h.img) + '">' +
          '<div>' +
          '<div class="honor-name" data-edit="honors.' + i + '.name">' + esc(h.name) + '</div>' +
          '<div class="honor-sub" data-edit="honors.' + i + '.sub">' + esc(h.sub || '') + '</div>' +
          '</div>' +
          itemTools('honors', i) +
          '</div>';
      }).join('') + '</div>';
  }

  /* ---------------- 渲染：联系 ---------------- */
  function renderContact() {
    var c = DATA.contact;
    $('#contactMain').innerHTML =
      '<h3 class="contact-title" data-edit="contact.title">' + esc(c.title) + '</h3>' +
      '<p class="contact-sub" data-edit="contact.sub">' + esc(c.sub) + '</p>' +
      '<div class="contact-ways">' + (c.ways || []).map(function (w, i) {
        return '<a class="way" href="' + esc(w.href || '#') + '">' +
          '<span class="way-k" data-edit="contact.ways.' + i + '.k">' + esc(w.k) + '</span>' +
          '<span class="way-v" data-edit="contact.ways.' + i + '.v">' + esc(w.v) + '</span>' +
          '</a>';
      }).join('') + '</div>';

    $('#contactFacts').innerHTML = (c.facts || []).map(function (f, i) {
      return '<div class="fact"><span class="fact-k" data-edit="contact.facts.' + i + '.k">' + esc(f.k) + '</span>' +
        '<span class="fact-v" data-edit="contact.facts.' + i + '.v">' + esc(f.v) + '</span>' +
        itemTools('contact.facts', i) + '</div>';
    }).join('');
  }

  /* ---------------- 可编辑绑定 ---------------- */
  function bindEditable() {
    $$('[data-edit]').forEach(function (el) {
      if (el.__bound) return;
      el.__bound = true;
      el.setAttribute('spellcheck', 'false');
    });
    $$('[data-edit]').forEach(function (el) {
      var allow = ui.editing;
      if (el.getAttribute('contenteditable') !== String(allow)) {
        el.setAttribute('contenteditable', allow ? 'true' : 'false');
      }
    });
  }

  function commitEdit(el) {
    var path = el.getAttribute('data-edit');
    if (!path) return;
    var text = el.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    var old = get(DATA, path);
    if (old === text) return;
    set(DATA, path, text);
    // 联系方式联动 href
    var m = path.match(/^contact\.ways\.(\d+)\.v$/);
    if (m) {
      var w = DATA.contact.ways[+m[1]];
      if (w.href && /^(tel:|mailto:)/i.test(w.href)) {
        w.href = (w.href.indexOf('tel:') === 0 ? 'tel:' : 'mailto:') + text;
        renderContact(); bindEditable();
      }
    }
    saveLocal();
  }

  function renderAll() {
    renderHero();
    renderStats();
    renderExperience();
    renderProjects();
    renderVideos();
    renderGallery();
    renderSkills();
    renderEducation();
    renderContact();
    bindEditable();
    document.body.classList.toggle('editing', ui.editing);
    $('#editbar').hidden = !ui.editing;
    $('#btnEdit').textContent = ui.editing ? '退出编辑' : '编辑模式';
  }

  /* ---------------- 增删改排序 ---------------- */
  var TEMPLATES = {
    experience: function () {
      return {
        id: 'exp-' + Date.now(),
        period: '2025.01 — 至今',
        current: true,
        company: '公司名称',
        role: '职位名称',
        summary: '一句话概括这段经历的价值。',
        highlights: ['要点：在这里写具体做了什么、拿到什么结果。'],
        tags: ['标签'],
        media: []
      };
    },
    project: function () {
      return {
        title: '新项目',
        role: '担任角色',
        desc: '项目背景与你的关键动作。',
        cover: 'assets/img/p03_06.jpg',
        metrics: [{ value: '—', label: '指标名' }]
      };
    },
    gallery: function () {
      return { src: 'assets/img/p03_06.jpg', cat: (ui.galleryCat === '全部' ? 'AI 创作' : ui.galleryCat), cap: '作品说明', portrait: false };
    },
    skill: function () { return { group: '新分组', items: ['技能'] }; },
    stat: function () { return { value: '0', suffix: '', label: '指标名称', sub: '指标说明' }; },
    tag: function () { return '新标签'; },
    highlight: function () { return '要点：描述内容与结果。'; },
    course: function () { return '新课程'; }
  };

  function moveItem(path, i, dir) {
    var arr = get(DATA, path);
    if (!arr) return;
    var j = i + dir;
    if (j < 0 || j >= arr.length) return;
    var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    saveLocal(); renderAll();
  }

  function deleteItem(path, i) {
    var arr = get(DATA, path);
    if (!arr) return;
    if (arr.length <= 1 && /highlights$/.test(path)) { toast('至少保留一条要点'); return; }
    arr.splice(i, 1);
    saveLocal(); renderAll();
    toast('已删除一项');
  }

  function addItem(path, tpl) {
    var arr = get(DATA, path);
    if (!arr) return;
    var factory = TEMPLATES[tpl] || TEMPLATES.tag;
    arr.push(factory());
    saveLocal(); renderAll();
    toast('已新增一项，可直接编辑文字');
  }

  /* ---------------- 图片替换 ---------------- */
  function pickImage(path) {
    pendingImagePath = path;
    $('#fileImg').value = '';
    $('#fileImg').click();
  }

  /* ---------------- 灯箱 ---------------- */
  var lbList = [], lbIndex = 0;

  function openLightbox(src) {
    var list = currentGallery().map(function (r) { return { src: r.item.src, cap: r.item.cap }; });
    var idx = 0;
    for (var i = 0; i < list.length; i++) { if (list[i].src === src) { idx = i; break; } }
    // 非画廊图片（项目封面、证书等）单独成组
    if (!list.length || list[idx].src !== src) list = [{ src: src, cap: '' }];
    lbList = list; lbIndex = idx;
    showLightbox();
  }
  /* 灯箱内的视频元素：关闭时必须暂停并销毁，避免后台继续播放 */
  function destroyLbVideo() {
    var old = $('#lbVideo');
    if (old) {
      try { old.pause(); } catch (err) {}
      old.removeAttribute('src');
      old.innerHTML = '';
      try { old.load(); } catch (err) {}
      if (old.parentNode) old.parentNode.removeChild(old);
    }
    var fb = $('#lbFallback');
    if (fb) fb.hidden = true;
    document.body.classList.remove('lb-video');
    var img = $('#lbImg');
    if (img) img.hidden = false;
  }

  function openVideoLightbox(i) {
    var v = (DATA.videos || [])[i];
    if (!v) return;
    lbList = [{ video: v }];
    lbIndex = 0;
    showLightbox();
  }

  function showLbVideo(v) {
    destroyLbVideo();
    var media = $('#lbMedia');
    var img = $('#lbImg');
    var cap = $('#lbCap');
    if (cap) cap.textContent = v.title + (v.sub ? ' · ' + v.sub : '');
    if (!media) return;
    img.hidden = true;
    document.body.classList.add('lb-video');
    var video = document.createElement('video');
    video.id = 'lbVideo';
    video.controls = true;
    video.autoplay = true;
    video.preload = 'none';
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    if (v.poster) video.setAttribute('poster', v.poster);
    video.setAttribute('src', v.src);
    video.addEventListener('error', function () {
      var fb = $('#lbFallback');
      var link = $('#lbFallbackLink');
      if (link) link.setAttribute('href', v.src);
      if (fb) fb.hidden = false;
    });
    media.appendChild(video);
    var pr = video.play();
    if (pr && pr.catch) pr.catch(function () {});
  }

  function showLightbox() {
    var item = lbList[lbIndex];
    if (!item) return;
    if (item.video) {
      $('#lightbox').hidden = false;
      document.documentElement.style.overflow = 'hidden';
      showLbVideo(item.video);
      return;
    }
    destroyLbVideo();
    $('#lbImg').src = item.src;
    $('#lbCap').textContent = item.cap || '';
    $('#lightbox').hidden = false;
    document.documentElement.style.overflow = 'hidden';
  }
  function closeLightbox() {
    destroyLbVideo();
    $('#lightbox').hidden = true;
    var img = $('#lbImg');
    if (img) img.removeAttribute('src');
    document.documentElement.style.overflow = '';
  }
  function stepLightbox(d) {
    if (lbList.length < 2) return;
    lbIndex = (lbIndex + d + lbList.length) % lbList.length;
    showLightbox();
  }

  /* ---------------- 事件 ---------------- */
  function bindEvents() {
    // 编辑文字提交
    document.addEventListener('blur', function (e) {
      var el = e.target;
      if (el && el.nodeType === 1 && el.hasAttribute && el.hasAttribute('data-edit')) commitEdit(el);
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-edit') && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.target.blur();
      }
      if (e.key === 'Enter' || e.key === ' ') {
        var vc = e.target && e.target.closest ? e.target.closest('.vid') : null;
        if (vc) {
          e.preventDefault();
          openVideoLightbox(parseInt(vc.getAttribute('data-vid'), 10));
          return;
        }
      }
      if (!$('#lightbox').hidden) {
        if (e.key === 'Escape') closeLightbox();
        if (e.key === 'ArrowLeft') stepLightbox(-1);
        if (e.key === 'ArrowRight') stepLightbox(1);
      }
    });

    // 全局点击代理
    document.addEventListener('click', function (e) {
      if (ui.editing) {
        var tel = e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
        if (tel) e.preventDefault();
      }
      // 影像作品：展开全部 / 收起
      if (e.target.closest('#vidMore')) {
        ui.vidExpanded = !ui.vidExpanded;
        renderVideos(); bindEditable();
        return;
      }
      // 影像作品：分类筛选
      var vbtn = e.target.closest('[data-vact]');
      if (vbtn) {
        ui.videoCat = vbtn.getAttribute('data-cat');
        ui.vidExpanded = false;
        renderVideos(); bindEditable();
        return;
      }
      // 影像作品：点击卡片播放
      var vcard = e.target.closest('.vid');
      if (vcard) {
        openVideoLightbox(parseInt(vcard.getAttribute('data-vid'), 10));
        return;
      }
      // 作品墙「展开全部 / 收起」
      if (e.target.closest('#galMore')) {
        ui.galExpanded = !ui.galExpanded;
        renderGallery(); bindEditable();
        return;
      }
      var btn = e.target.closest('[data-act]');
      if (btn) {
        var act = btn.getAttribute('data-act');
        var path = btn.getAttribute('data-path');
        var i = parseInt(btn.getAttribute('data-i'), 10);

        if (act === 'toggle') {
          if (ui.editing && !e.target.closest('.exp-toggle')) return;
          var eid = btn.getAttribute('data-eid');
          ui.open[eid] = !ui.open[eid];
          renderExperience(); bindEditable();
          return;
        }
        if (act === 'cat') {
          ui.galleryCat = btn.getAttribute('data-cat');
          ui.galExpanded = false;
          renderGallery(); bindEditable();
          return;
        }
        if (!ui.editing) return;
        if (act === 'up') { moveItem(path, i, -1); return; }
        if (act === 'down') { moveItem(path, i, 1); return; }
        if (act === 'del') { deleteItem(path, i); return; }
        if (act === 'add') { addItem(path, btn.getAttribute('data-tpl')); return; }
        if (act === 'addimg') { pickImage(path + '.' + (get(DATA, path) || []).length); return; }
        return;
      }

      // 图片：编辑模式替换，否则放大
      var img = e.target.closest('img');
      if (img) {
        if (ui.editing && img.hasAttribute('data-imgpath')) {
          pickImage(img.getAttribute('data-imgpath'));
        } else if (img.hasAttribute('data-zoom')) {
          openLightbox(img.getAttribute('data-zoom'));
        }
        return;
      }
      if (e.target.id === 'lbClose') closeLightbox();
      if (e.target.id === 'lbPrev') stepLightbox(-1);
      if (e.target.id === 'lbNext') stepLightbox(1);
      if (e.target.id === 'lightbox') closeLightbox();
    });

    // 画廊类目切换
    document.addEventListener('change', function (e) {
      var sel = e.target;
      if (sel.hasAttribute && sel.hasAttribute('data-catpath')) {
        set(DATA, sel.getAttribute('data-catpath'), sel.value);
        saveLocal(); renderGallery(); bindEditable();
      }
    });

    // 工具栏
    $('#btnEdit').addEventListener('click', function () {
      ui.editing = true;
      renderAll();
      window.scrollTo({ top: Math.max(0, $('#stats').offsetTop - 80), behavior: 'smooth' });
      toast('编辑模式已开启');
    });
    $('#btnDone').addEventListener('click', function () {
      ui.editing = false;
      renderAll();
      toast('已退出编辑，修改已自动保存在本机');
    });
    $('#btnPdf').addEventListener('click', function () {
      if (ui.editing) { ui.editing = false; renderAll(); }
      // 打印前展开全部经历
      DATA.experiences.forEach(function (x) { ui.open[x.id] = true; });
      renderExperience(); bindEditable();
      var oldTitle = document.title;
      document.title = '陈希望-简历';
      toast('在打印窗口选择「另存为 PDF」，取消勾选页眉页脚可获得纯净版式');
      setTimeout(function () {
        window.print();
        setTimeout(function () { document.title = oldTitle; }, 500);
      }, 260);
    });
    $('#btnTheme').addEventListener('click', function () {
      var cur = document.body.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.body.setAttribute('data-theme', cur);
      try { localStorage.setItem(THEME_KEY, cur); } catch (err) {}
    });

    $('#btnExport').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(DATA, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'resume.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
      toast('已导出 resume.json，可覆盖站点同名文件');
    });

    $('#btnImport').addEventListener('click', function () { $('#fileJson').value = ''; $('#fileJson').click(); });
    $('#fileJson').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var obj = JSON.parse(reader.result);
          if (!obj.profile || !obj.experiences) throw new Error('结构不符');
          DATA = obj;
          saveLocal(); renderAll();
          toast('已导入 JSON 并重新渲染');
        } catch (err) {
          toast('导入失败：JSON 结构不符合要求');
        }
      };
      reader.readAsText(f, 'utf-8');
    });

    $('#btnReset').addEventListener('click', function () {
      if (!window.confirm('将放弃本机所有编辑，恢复为 resume.json 的初始内容。确定继续？')) return;
      clearLocal();
      DATA = clone(DEFAULTS);
      renderAll();
      toast('已恢复初始数据');
    });

    $('#fileImg').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f || !pendingImagePath) return;
      if (f.size > 4 * 1024 * 1024) { toast('图片建议小于 4MB，否则导出会过大'); }
      var reader = new FileReader();
      reader.onload = function () {
        var arr = get(DATA, pendingImagePath.replace(/\.\d+$/, ''));
        set(DATA, pendingImagePath, reader.result);
        saveLocal(); renderAll();
        toast('图片已替换（导出 JSON 可固化到文件）');
        pendingImagePath = null;
      };
      reader.readAsDataURL(f);
    });
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    var theme = 'dark';
    try { theme = localStorage.getItem(THEME_KEY) || 'dark'; } catch (e) {}
    document.body.setAttribute('data-theme', theme);
    $('#year').textContent = new Date().getFullYear();

    loadData().then(function (json) {
      DEFAULTS = clone(json);
      var saved = readLocal();
      DATA = saved || clone(json);
      if (saved) setTimeout(function () { toast('已载入上次在本机保存的编辑内容'); }, 600);
      // 可通过 index.html#edit 直接以编辑模式打开
      if (location.hash === '#edit') ui.editing = true;
      renderAll();
      bindEvents();
    }).catch(function (err) {
      document.querySelector('#app').innerHTML =
        '<div style="padding:80px 24px;text-align:center;font-family:sans-serif">' +
        '<h2 style="margin:0 0 12px">数据加载失败</h2>' +
        '<p style="color:#888;font-size:14px">' + esc(err.message) + '</p>' +
        '<p style="color:#888;font-size:13px">请确认 resume.json 与 index.html 在同一目录；直接双击打开时请勿删除 resume-data.js。</p>' +
        '</div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* 兜底：影像列表若为空，提示强制刷新，避免整块空白无法判断原因 */
(function () {
  function guard() {
    var g = document.getElementById('vidGrid');
    if (!g || g.children.length > 0) return;
    var p = document.createElement('p');
    p.style.cssText = 'color:rgba(255,255,255,.55);font-size:12px;letter-spacing:.1em;padding:18px 0';
    p.textContent = '影像数据未加载，请按 Ctrl+F5 强制刷新页面。';
    g.appendChild(p);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(guard, 400); });
  } else { setTimeout(guard, 400); }
})();
