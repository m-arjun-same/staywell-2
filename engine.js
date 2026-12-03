/* engine.js — own implementation of the traced String-engine behaviours:
   smooth virtual scroll (wheel impulse -> target, rAF lerp, velocityThreshold .1),
   char splitter (-s-char/-s-word, --char-index, 27ms stagger, blur .05em),
   --progress / --progress-slice driver, string-lazy images, sequence
   (places 7), cursor lerp, header colour/state; v11 adds the dc-* sections. */
(function () {
  'use strict';
  document.documentElement.classList.add('dc-js');
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ---------- splitter ---------- */
  $$('[string-split]').forEach(function (el) {
    if (el.dataset.splitDone) return; el.dataset.splitDone = '1';
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'); w.className = '-s-word';
            part.split('').forEach(function (ch) {
              var c = document.createElement('span'); c.className = '-s-char';
              c.textContent = ch; frag.appendChild(w); w.appendChild(c);
            });
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    };
    walk(el);
  });
  $$('.-s-char').forEach(function (c, i, all) {
    var parent = c.closest('[string-split]');
    var idx = Array.prototype.indexOf.call(parent.querySelectorAll('.-s-char'), c);
    c.style.setProperty('--char-index', idx);
    c.style.setProperty('--char-total', parent.querySelectorAll('.-s-char').length);
  });

  /* ---------- lazy images ---------- */
  var lazyIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var img = e.target, src = img.getAttribute('string-lazy');
      if (src) { img.src = src; img.removeAttribute('string-lazy'); }
      img.addEventListener('load', function () { img.classList.add('-ld'); });
      if (img.complete && img.naturalWidth) img.classList.add('-ld');
      lazyIO.unobserve(img);
    });
  }, { rootMargin: '600px 0px' });
  $$('img[string-lazy]').forEach(function (i) { lazyIO.observe(i); });
  $$('img:not([string-lazy])').forEach(function (i) {
    if (i.complete) i.classList.add('-ld'); else i.addEventListener('load', function () { i.classList.add('-ld'); });
  });

  /* ---------- enter-viewport reveals + progress driver ---------- */
  var enterIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('-inview'); enterIO.unobserve(e.target); } });
  }, { threshold: .12 });
  $$('[string-enter-vp]').forEach(function (el) { enterIO.observe(el); });
  $$('[string-split]').forEach(function (el) {
    new IntersectionObserver(function (es, io) {
      es.forEach(function (e) { if (e.isIntersecting) { el.classList.add('-inview'); io.disconnect(); } });
    }, { threshold: .2 }).observe(el);
  });

  var progressEls = $$('[string-parallax], .c-places .sticky-container');
  function driveProgress(y) {
    progressEls.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
      el.style.setProperty('--progress', p.toFixed(4));
      el.style.setProperty('--progress-slice', Math.floor(p * 7));
    });
    /* places sequence: scroll-sliced step inside its sticky range */
    var pc = $('.c-places .sticky-container');
    if (pc) {
      var r3 = pc.getBoundingClientRect();
      var p3 = Math.min(1, Math.max(0, -r3.top / Math.max(1, r3.height - innerHeight * .4)));
      setPlace(Math.min(6, Math.floor(p3 * 7)), true);
    }
  }

  /* ---------- smooth virtual scroll (traced: impulse, lerp, threshold .1) ---------- */
  var target = scrollY, current = scrollY, lastSetY = -1, force = 0, running = false, stopT = 0;
  /* fail-safe: any engine error permanently hands scrolling back to the browser.
     The smooth wheel is a luxury; scrolling itself must never depend on it. */
  var hijackOff = false, progressDead = false;
  function safeProgress(y) {
    if (progressDead) return;
    try { driveProgress(y); } catch (e) { progressDead = true; hijackOff = true; }
  }
  addEventListener('error', function () { hijackOff = true; });
  var fine = matchMedia('(pointer:fine)').matches;
  function loop() {
    var diff = target - current;
    force = diff * .085;
    if (Math.abs(diff) < .1 && Math.abs(force) < .1) {
      running = false; stopT = performance.now();
      if (Math.abs(diff) > .01) { current = target; lastSetY = Math.round(current); scrollTo(0, current); }
      safeProgress(current); return;
    }
    current += force;
    lastSetY = Math.round(current);
    scrollTo(0, current);
    safeProgress(current);
    if (hijackOff) { running = false; return; }
    requestAnimationFrame(loop);
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(loop); } }
  if (fine) {
    addEventListener('wheel', function (e) {
      if (hijackOff) return;
      if (e.ctrlKey || document.body.classList.contains('-menu-open')) return;
      e.preventDefault();
      target = Math.min(document.body.scrollHeight - innerHeight, Math.max(0, target + e.deltaY));
      document.documentElement.classList.add(e.deltaY > 0 ? '-scrolling-forward' : '-scrolling-backward');
      kick();
    }, { passive: false });
    addEventListener('scroll', function () {
      if (running || performance.now() - stopT < 200) return;
      if (Math.abs(scrollY - lastSetY) > 2) { target = scrollY; current = scrollY; safeProgress(scrollY); }
    }, { passive: true });
  } else {
    addEventListener('scroll', function () { safeProgress(scrollY); }, { passive: true });
  }
  /* ---------- header state + colour ---------- */
  var header = $('#siteHeader');
  var sections = $$('[data-header-color]');
  function updateHeader() {
    header.classList.toggle('-scrolled', scrollY > innerHeight * .6);
    var darkText = false;
    sections.forEach(function (s) {
      var r = s.getBoundingClientRect();
      if (r.top <= innerHeight * .3 && r.bottom >= innerHeight * .3) darkText = s.dataset.headerColor === 'dark';
    });
    header.classList.toggle('-dark', darkText);
  }
  addEventListener('scroll', updateHeader, { passive: true });

  /* ---------- places sequence (7) ---------- */
  var placeNames = ['Physiotherapy', 'Registered Massage', 'Pelvic Health', 'Post-Surgical Rehab', 'Sports Rehab', 'TMJ & Headache Care', 'Chronic Pain Care'];
  var placeIdx = 3, placeLock = false;
  var placeFigs = $$('#placeSeq figure');
  function setPlace(i, fromScroll) {
    if (fromScroll && placeLock) return;
    i = (i + 7) % 7;
    if (i === placeIdx && fromScroll) { /* still sync figures */ }
    placeIdx = i;
    placeFigs.forEach(function (f, j) { f.classList.toggle('-on', j === i); });
    var nm = $('#placeName'), nu = $('#placeNum');
    if (nm) nm.textContent = placeNames[i];
    if (nu) nu.textContent = i + 1;
  }
  setPlace(3);
  function manualPlace(i) {
    placeLock = true; setPlace(i);
    setTimeout(function () { placeLock = false; }, 1600);
  }
  var pb = $('#placePrev'), nb = $('#placeNext');
  if (pb) pb.addEventListener('click', function () { manualPlace(placeIdx - 1); });
  if (nb) nb.addEventListener('click', function () { manualPlace(placeIdx + 1); });

  /* ---------- cursor lerp (traced: smoothedX/Y, snap when settled) ---------- */
  var cur = $('#cursor');
  if (cur && fine) {
    var cx = -100, cy = -100, sx = -100, sy = -100;
    addEventListener('pointermove', function (e) { cx = e.clientX; cy = e.clientY; }, { passive: true });
    (function cl() {
      sx += (cx - sx) * .18; sy += (cy - sy) * .18;
      if (Math.abs(cx - sx) < .1) sx = cx;
      if (Math.abs(cy - sy) < .1) sy = cy;
      cur.style.transform = 'translate(' + (sx - 7) + 'px,' + (sy - 7) + 'px)';
      requestAnimationFrame(cl);
    })();
  }

  /* ---------- menu overlay + booking ---------- */
  var overlay = $('#menuOverlay'), menuBtn = $('#menuBtn');
  function toggleMenu(open) {
    overlay.classList.toggle('-open', open);
    overlay.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('-menu-open', open);
    menuBtn.querySelector('.text').textContent = open ? 'Close' : 'Menu';
  }
  if (menuBtn) menuBtn.addEventListener('click', function () { toggleMenu(!overlay.classList.contains('-open')); });
  $$('a', overlay).forEach(function (a) { a.addEventListener('click', function () { toggleMenu(false); }); });

  /* absolute page top of an element (new sections sit inside a positioned wrapper) */
  function topOf(el) { return Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY)); }
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function goTo(el) {
    if (!el) return;
    var y = Math.min(topOf(el), document.body.scrollHeight - innerHeight);
    if (fine && !hijackOff && !RM) { current = scrollY; target = y; kick(); }
    else scrollTo({ top: y, behavior: RM ? 'auto' : 'smooth' });
  }
  $$('[data-book]').forEach(function (b) { b.addEventListener('click', function () { goTo($('#book')); }); });
  var anchorMap = { '#places': '.c-places', '#services': '.dc-pin-switch', '#expect': '.dc-expect', '#answers': '.dc-faq', '#book': '.dc-foot', '#top': '.c-welcome' };
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var sel = anchorMap[a.getAttribute('href')]; if (!sel) return;
      var t = $(sel); if (!t) return;
      e.preventDefault(); goTo(t);
    });
  });

  /* =====================================================================
     v11 sections (dc-*): pinned switcher scrub + states, carousel,
     photo switcher, accordion, footer form. Own code, no libraries.
     Pinning itself is CSS position:sticky, so it works with native touch
     scroll; the scrub below only reads the scroll position.
     ===================================================================== */
  function setOn(list, i) { list.forEach(function (el, j) { el.classList.toggle('-on', j === i); if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', j === i ? 'true' : 'false'); }); }

  /* reveals */
  var rvEls = $$('.dc [data-rv]'), stateSec = $('.dc-state');
  if ('IntersectionObserver' in window) {
    var rvIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('-in'); rvIO.unobserve(e.target); } });
    }, { threshold: .15 });
    rvEls.forEach(function (el) { rvIO.observe(el); });
    if (stateSec) rvIO.observe(stateSec);
  } else { rvEls.forEach(function (el) { el.classList.add('-in'); }); if (stateSec) stateSec.classList.add('-in'); }

  /* 1. switcher: scroll scrub (first 400px of the pin) + three states */
  var swPin = $('.dc-pin-switch'), sw = $('.dc-switch'), swDark = false;
  function scrubSwitch() {
    if (!swPin) return;
    var p = Math.min(1, Math.max(0, -swPin.getBoundingClientRect().top / 400));
    sw.style.setProperty('--sp', p.toFixed(4));
    var dk = p > .5;
    if (dk !== swDark) { swDark = dk; sw.classList.toggle('-dk', dk); sw.dataset.headerColor = dk ? 'light' : 'dark'; updateHeader(); }
  }
  if (sw) {
    var swThumbs = $$('.dc-sw-thumbs button', sw), swGroups = [$$('.dc-sw-bg span', sw), $$('.dc-sw-names span', sw), $$('.dc-sw-photo img', sw), swThumbs];
    swThumbs.forEach(function (b, i) { b.addEventListener('click', function () { swGroups.forEach(function (g) { setOn(g, i); }); }); });
    addEventListener('scroll', scrubSwitch, { passive: true });
    addEventListener('resize', scrubSwitch);
    scrubSwitch();
  }

  /* 2. carousel: native horizontal scroller, Prev/Next move one card */
  var arTrack = $('#arTrack'), arPrev = $('#arPrev'), arNext = $('#arNext');
  if (arTrack && arPrev && arNext) {
    var arStep = function () {
      var c = arTrack.children[0]; if (!c) return 0;
      return c.getBoundingClientRect().width + (parseFloat(getComputedStyle(arTrack).columnGap) || 0);
    };
    var arSync = function () {
      arPrev.disabled = arTrack.scrollLeft < 4;
      arNext.disabled = arTrack.scrollLeft > arTrack.scrollWidth - arTrack.clientWidth - 4;
    };
    var arGo = function (d) {
      var st = arStep(); if (!st) return;
      var i = Math.round(arTrack.scrollLeft / st) + d;
      arTrack.scrollTo({ left: Math.max(0, i * st), behavior: RM ? 'auto' : 'smooth' });
    };
    arPrev.addEventListener('click', function () { arGo(-1); });
    arNext.addEventListener('click', function () { arGo(1); });
    arTrack.addEventListener('scroll', arSync, { passive: true });
    addEventListener('resize', arSync);
    arSync();
  }

  /* 5. what to expect: names + thumbs switch photo / slide */
  var ex = $('.dc-expect');
  if (ex) {
    var exNames = $$('.dc-ex-names button', ex), exThumbs = $$('.dc-ex-thumbs button', ex);
    var exPhotos = $$('.dc-ex-photos img', ex), exSlides = $$('.dc-ex-slide', ex);
    var setEx = function (i) {
      setOn(exPhotos, i); setOn(exSlides, i); setOn(exThumbs, i);
      exNames.forEach(function (b) { var on = +b.dataset.i === i; b.classList.toggle('-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    };
    exNames.concat(exThumbs).forEach(function (b) { b.addEventListener('click', function () { setEx(+b.dataset.i); }); });
  }

  /* 6. answers accordion (one row open at a time) */
  var fqRows = $$('.dc-fq-row');
  fqRows.forEach(function (row) {
    row.addEventListener('click', function () {
      var open = !row.classList.contains('-open');
      fqRows.forEach(function (r) {
        var on = r === row && open;
        r.classList.toggle('-open', on);
        $('.dc-fq-btn', r).setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    });
  });

  /* 7. footer form -> WhatsApp (general enquiries only; same message format as before) */
  var form = $('#bookForm');
  if (form) {
    var fIn = $('input', form), fBtn = $('button', form);
    fIn.addEventListener('input', function () { fBtn.disabled = !fIn.value.trim(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = fIn.value.trim(); if (!name) return;
      var text = 'Hello Stay Well, I would like to book a visit.\nName: ' + name;
      open('https://wa.me/16478915272?text=' + encodeURIComponent(text), '_blank');
    });
  }
  /* footer wordmark: fit to the full width */
  var ftWord = $('.dc-ft-word');
  if (ftWord) {
    var fitFt = function () {
      ftWord.style.fontSize = '100px';
      var w = ftWord.firstElementChild.getBoundingClientRect().width, box = ftWord.clientWidth;
      if (w > 0 && box > 0) ftWord.style.fontSize = (100 * box * .975 / w) + 'px'; else ftWord.style.fontSize = '';
    };
    fitFt();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitFt);
    var ftT; addEventListener('resize', function () { clearTimeout(ftT); ftT = setTimeout(fitFt, 120); });
  }

  updateHeader();
  safeProgress(scrollY);
})();
