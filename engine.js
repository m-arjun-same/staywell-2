/* engine.js — own implementation of the traced String-engine behaviours:
   char splitter (-s-char/-s-word, --char-index, 27ms stagger, blur .05em),
   --progress / --progress-slice driver, string-lazy images, sequence
   (places 7), cursor lerp, header colour/state; v11 adds the dc-* sections.
   v12: smooth scroll is Lenis (pointer:fine only) and the dc-* motion is GSAP +
   ScrollTrigger (vendor/). Without them, or with reduced motion, or after any
   error, the page falls back to native scroll with everything visible. */
(function () {
  'use strict';
  var root = document.documentElement;
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GS = !RM && !!(window.gsap && window.ScrollTrigger);
  root.classList.add('dc-on', GS ? 'dc-gs' : 'dc-js');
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

  /* ---------- smooth scroll: Lenis on pointer:fine, native on touch ----------
     fail-safe: any error destroys Lenis and hands scrolling back to the browser.
     The kept sections only read the scroll position (scroll event). */
  var hijackOff = false, progressDead = false, lenis = null;
  function safeProgress(y) {
    if (progressDead) return;
    try { driveProgress(y); } catch (e) { progressDead = true; killSmooth(); }
  }
  function killSmooth() {
    hijackOff = true;
    if (lenis) { try { lenis.destroy(); } catch (e) {} lenis = null; }
  }
  addEventListener('error', killSmooth);
  var fine = matchMedia('(pointer:fine)').matches;
  function lenisRaf(t) { if (lenis) lenis.raf(t * 1000); }
  if (fine && !RM && window.Lenis) {
    try {
      lenis = new Lenis({ lerp: .09, smoothWheel: true });
      if (GS) {
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(lenisRaf);
        gsap.ticker.lagSmoothing(0);
      } else {
        (function lr(t) { if (!lenis) return; lenis.raf(t); requestAnimationFrame(lr); })(performance.now());
      }
    } catch (e) { killSmooth(); }
  }
  addEventListener('scroll', function () { safeProgress(scrollY); }, { passive: true });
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
    if (lenis) { if (open) lenis.stop(); else lenis.start(); }
    menuBtn.querySelector('.text').textContent = open ? 'Close' : 'Menu';
  }
  if (menuBtn) menuBtn.addEventListener('click', function () { toggleMenu(!overlay.classList.contains('-open')); });
  $$('a', overlay).forEach(function (a) { a.addEventListener('click', function () { toggleMenu(false); }); });

  /* absolute page top of an element (new sections sit inside a positioned wrapper) */
  function topOf(el) { return Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY)); }
  function goTo(el) {
    if (!el) return;
    var y = Math.min(topOf(el), document.body.scrollHeight - innerHeight);
    if (lenis) lenis.scrollTo(y, { duration: 1.5, easing: function (t) { return t < .5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2; } });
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
  function ioReveals() {
    var rvIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('-in'); rvIO.unobserve(e.target); } });
    }, { threshold: .15 });
    rvEls.forEach(function (el) { rvIO.observe(el); });
    if (stateSec) rvIO.observe(stateSec);
  }
  function showAll() { rvEls.forEach(function (el) { el.classList.add('-in'); }); if (stateSec) stateSec.classList.add('-in'); }
  if (!GS) { if ('IntersectionObserver' in window) ioReveals(); else showAll(); }

  /* 1. switcher: scroll scrub (first 400px of the pin) + three states */
  var swPin = $('.dc-pin-switch'), sw = $('.dc-switch'), swDark = false;
  function scrubSwitch() {
    if (!swPin) return;
    var p = Math.min(1, Math.max(0, -swPin.getBoundingClientRect().top / 400));
    if (RM) p = p > .5 ? 1 : 0;   /* reduced motion: a step, not a scrub */
    sw.style.setProperty('--sp', p.toFixed(4));
    swTone(p);
  }
  function swTone(p) {
    var dk = p > .5;
    if (dk !== swDark) { swDark = dk; sw.classList.toggle('-dk', dk); sw.dataset.headerColor = dk ? 'light' : 'dark'; updateHeader(); }
  }
  if (sw) {
    var swThumbs = $$('.dc-sw-thumbs button', sw), swGroups = [$$('.dc-sw-bg span', sw), $$('.dc-sw-names span', sw), $$('.dc-sw-photo img', sw), swThumbs];
    var swCur = 0;
    var setSw = function (i) {
      if (i === swCur) return;
      var imgs = swGroups[2], nw = imgs[i], old = imgs[swCur]; swCur = i;
      [swGroups[0], swGroups[1], swThumbs].forEach(function (g) { setOn(g, i); });
      if (!GS) { setOn(imgs, i); return; }
      /* photo: the new one wipes up through a clip while both scale */
      gsap.killTweensOf(imgs);
      imgs.forEach(function (im) { if (im !== nw && im !== old) { im.classList.remove('-on'); gsap.set(im, { clearProps: 'clipPath,transform,zIndex' }); } });
      gsap.set(old, { zIndex: 1, clipPath: 'inset(0% 0% 0% 0%)' });
      nw.classList.add('-on');
      gsap.fromTo(nw, { zIndex: 2, clipPath: 'inset(100% 0% 0% 0%)', scale: 1.2 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: 1.1, ease: 'power3.inOut',
        onComplete: function () { old.classList.remove('-on'); gsap.set(old, { clearProps: 'clipPath,transform,zIndex' }); } });
      gsap.to(old, { scale: 1.08, duration: 1.1, ease: 'power3.inOut' });
    };
    swThumbs.forEach(function (b, i) { b.addEventListener('click', function () { setSw(i); }); });
    var swNative = function () {
      addEventListener('scroll', scrubSwitch, { passive: true });
      addEventListener('resize', scrubSwitch);
      scrubSwitch();
    };
    if (!GS) swNative();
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
      if (GS && exRise) exRise(exSlides[i]);
    };
    var exRise = null;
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

  /* =====================================================================
     v12 motion: GSAP + ScrollTrigger. Eases: power4.out = (.22,1,.36,1),
     power3.inOut = (.76,0,.24,1). Everything hidden here is hidden by GSAP
     at start-up, never by CSS, so no-JS / failed-JS pages show all content.
     ===================================================================== */
  function initMotion() {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({ ignoreMobileResize: true });
    var OUT = 'power4.out', PAGE = 'power3.inOut', touched = [];
    var T = function (x) { $$a(x).forEach(function (e) { if (touched.indexOf(e) < 0) touched.push(e); }); return x; };
    function $$a(x) { return typeof x === 'string' ? $$(x) : (x && x.nodeType ? [x] : Array.prototype.slice.call(x || [])); }
    initMotion.touched = touched;
    var once = function (trigger, start) { return { trigger: trigger, start: start || 'top 85%', once: true }; };
    var rise = function (els, trigger, o) {
      els = $$a(els); if (!els.length) return;
      o = o || {};
      gsap.from(T(els), { y: o.y || 44, opacity: 0, duration: o.d || 1.1, ease: OUT, stagger: o.s == null ? .09 : o.s, delay: o.delay || 0, clearProps: 'transform,opacity', scrollTrigger: once(trigger || els[0], o.start) });
    };

    /* ---- line masks on the big caps headings ---- */
    function maskLines(h) {
      var lines = $$('span', h).filter(function (x) { return x.parentNode === h; });
      if (!lines.length) { var w = document.createElement('span'); while (h.firstChild) w.appendChild(h.firstChild); h.appendChild(w); lines = [w]; }
      return lines.map(function (l) {
        var inn = document.createElement('span'); inn.className = 'dc-ln';
        while (l.firstChild) inn.appendChild(l.firstChild);
        l.appendChild(inn); l.classList.add('dc-lm'); return inn;
      });
    }
    [['.dc-sw-intro', '.dc-pin-switch', 'top 75%'], ['.dc-sp-h', null, 'top 82%'], ['.dc-fq-top h2', null, 'top 88%'], ['.dc-ft-top h2', null, 'top 88%']].forEach(function (c) {
      var h = $(c[0]); if (!h) return;
      gsap.from(T(maskLines(h)), { yPercent: 118, duration: 1.25, ease: OUT, stagger: .11, scrollTrigger: once(c[1] ? $(c[1]) : h, c[2]) });
    });

    /* ---- word masks (serif sentences that wrap) ---- */
    function maskWords(p) {
      var words = p.textContent.trim().split(/\s+/); p.textContent = '';
      return words.map(function (w, i) {
        var o = document.createElement('span'), inn = document.createElement('span');
        o.className = 'dc-w'; inn.textContent = w; o.appendChild(inn); p.appendChild(o);
        if (i < words.length - 1) p.appendChild(document.createTextNode(' '));
        return inn;
      });
    }
    function riseWords(inners, delay) {
      var tops = [], d = delay || 0;
      inners.forEach(function (w) { var t = w.parentNode.offsetTop; if (tops.indexOf(t) < 0) tops.push(t); });
      gsap.killTweensOf(inners);
      inners.forEach(function (w) {
        gsap.fromTo(w, { yPercent: 130 }, { yPercent: 0, duration: 1.1, ease: OUT, delay: d + tops.indexOf(w.parentNode.offsetTop) * .09 });
      });
    }

    /* ---- 1. switcher: scrubbed morph (drives --sp; CSS maps it to ground, heading, photo, chips) ---- */
    if (sw && swPin) {
      T(sw);
      gsap.fromTo(sw, { '--sp': 0 }, { '--sp': 1, ease: 'sine.inOut',
        scrollTrigger: { trigger: swPin, start: 'top top', end: '+=400', scrub: .5, onUpdate: function (st) { swTone(st.progress); }, onRefresh: function (st) { swTone(st.progress); } } });
      rise(['.dc-sw-sub', '.dc-sw-stage', '.dc-sw-bar'].map(function (q) { return $(q, sw); }), swPin, { start: 'top 70%', s: .12, delay: .15 });
      /* leaving: the pinned scene eases back and dims while the carousel slides over it */
      gsap.to(T('.dc-sw-in'), { scale: .94, opacity: .5, ease: 'sine.in', scrollTrigger: { trigger: '.dc-areas', start: 'top bottom', end: 'top top', scrub: true } });
    }

    /* ---- 2. carousel ---- */
    rise('.dc-ar-top > *', $('.dc-ar-top'), { s: .1 });
    rise('.dc-ar-card', arTrack, { y: 80, s: .1, d: 1.3, start: 'top 88%' });
    gsap.fromTo(T('.dc-ar-img img'), { yPercent: -6, scale: 1.14 }, { yPercent: 6, scale: 1.14, ease: 'none', scrollTrigger: { trigger: arTrack, start: 'top bottom', end: 'bottom top', scrub: true } });

    /* ---- 3. dark split ---- */
    var spPhoto = $('.dc-sp-photo');
    if (spPhoto) {
      gsap.fromTo(T(spPhoto), { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.5, ease: PAGE, clearProps: 'clipPath', scrollTrigger: once(spPhoto, 'top 80%') });
      gsap.fromTo(T($('img', spPhoto)), { yPercent: -8, scale: 1.2 }, { yPercent: 8, scale: 1.2, ease: 'none', scrollTrigger: { trigger: spPhoto, start: 'top bottom', end: 'bottom top', scrub: true } });
      $$('.dc-sp-item').forEach(function (it, i) {
        var st = once(it, 'top 90%'), d = (i % 4) * .08;
        gsap.from(T($$('h3,p', it)), { y: 36, opacity: 0, duration: 1.1, ease: OUT, stagger: .08, delay: d, clearProps: 'transform,opacity', scrollTrigger: st });
        gsap.fromTo(T(it), { '--ln': 0 }, { '--ln': 1, duration: 1.4, ease: PAGE, delay: d, scrollTrigger: once(it, 'top 90%') });
      });
    }

    /* ---- 4. statement: words scrub in, then the scene eases back as the next section covers it ---- */
    var pinState = $('.dc-pin-state');
    if (pinState) {
      var stWords = $$('.dc-st-h b').map(function (b) { var inn = document.createElement('span'); while (b.firstChild) inn.appendChild(b.firstChild); b.appendChild(inn); return inn; });
      gsap.fromTo(T(stWords), { yPercent: 112 }, { yPercent: 0, ease: 'power2.out', stagger: .14, scrollTrigger: { trigger: pinState, start: 'top 85%', end: 'top 12%', scrub: .5 } });
      rise('.dc-st-foot > *', pinState, { start: 'top 35%', s: .12 });
      gsap.to(T('.dc-st-in'), { scale: .94, opacity: .5, ease: 'sine.in', scrollTrigger: { trigger: '.dc-expect', start: 'top bottom', end: 'top top', scrub: true } });
    }

    /* ---- 5. what to expect ---- */
    if (ex) {
      var exWords = $$('.dc-ex-slide p', ex).map(maskWords);
      exWords.forEach(T);
      exRise = function (slide) { var i = $$('.dc-ex-slide', ex).indexOf(slide); if (i > -1) riseWords(exWords[i], .12); };
      gsap.fromTo(T('.dc-ex-photos'), { yPercent: -5, scale: 1.12 }, { yPercent: 5, scale: 1.12, ease: 'none', scrollTrigger: { trigger: ex, start: 'top bottom', end: 'bottom top', scrub: true } });
      rise([$('.dc-lab', ex)].concat($$('.dc-ex-names button', ex)), ex, { start: 'top 55%', y: 30, s: .08 });
      rise($$('.dc-ex-slide-img, .dc-ex-slide small, .dc-ex-thumbs', ex), ex, { start: 'top 45%', y: 30, s: .06 });
      gsap.set(exWords[0], { yPercent: 130 });
      ScrollTrigger.create({ trigger: ex, start: 'top 45%', once: true, onEnter: function () { var on = $$('.dc-ex-slide', ex).indexOf($('.dc-ex-slide.-on', ex)); exWords.forEach(function (w, j) { if (j === on) riseWords(w, .1); else gsap.set(w, { yPercent: 0 }); }); } });
    }

    /* ---- 6. answers ---- */
    rise('.dc-fq-top a', $('.dc-fq-top'), { start: 'top 88%', delay: .3 });
    rise('.dc-fq-row', $('.dc-fq-list'), { y: 36, s: .07, start: 'top 86%' });

    /* ---- 7. footer ---- */
    rise($$('.dc-ft-top p').concat($$('.dc-ft-form')), $('.dc-ft-top'), { start: 'top 85%', s: .1, delay: .2 });
    rise('.dc-ft-col', $('.dc-ft-cols'), { start: 'top 92%', s: .1 });
    if (ftWord) {
      var ws = ftWord.firstElementChild, txt = ws.textContent; ws.textContent = '';
      var letters = txt.split('').map(function (ch) {
        if (ch === ' ') { ws.appendChild(document.createTextNode(' ')); return null; }
        var l = document.createElement('span'); l.textContent = ch; ws.appendChild(l); return l;
      }).filter(Boolean);
      gsap.from(T(letters), { yPercent: 105, duration: 1.4, ease: OUT, stagger: .055, scrollTrigger: { trigger: ftWord, start: 'clamp(top 97%)', once: true } });
    }

    /* ---- background change: one ground colour shared by the open sections, eased
       from one section's ground to the next as it enters; text and header follow ---- */
    var dc = $('.dc'), INK = [20, 18, 17], WHITE = [255, 255, 255];
    var gSecs = $$('.dc-areas, .dc-split, .dc-state, .dc-faq, .dc-foot');
    var stops = [
      { el: $('.dc-split'), to: [21, 17, 15], fg: WHITE },
      { el: pinState, to: [255, 255, 255], fg: INK },
      { el: $('.dc-faq'), from: [16, 13, 12], fromFg: WHITE, to: [255, 255, 255], fg: INK },
      { el: $('.dc-foot'), to: [255, 255, 255], fg: INK }
    ].filter(function (s) { return s.el; });
    var mix = function (a, b, p) { return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p]; };
    var rgb = function (c) { return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'; };
    var lastTone = '';
    function ground() {
      var bg = [255, 255, 255], fg = INK, vh = innerHeight;
      stops.forEach(function (s) {
        var p = (vh * .62 - s.el.getBoundingClientRect().top) / (vh * .5);
        if (p <= 0) return;
        if (s.from) { bg = s.from; fg = s.fromFg; }
        p = Math.min(1, p); p = .5 - Math.cos(Math.PI * p) / 2;
        bg = mix(bg, s.to, p);
        /* fg used to ease 40%->60% of the bg blend, so mid-change it was grey on
           grey. Snap it instead at the exact scroll point where the ground's
           luminance crosses the header tone threshold, so text is always full
           ink on light or full white on dark, never in between. */
        fg = null;
      });
      var tone = (bg[0] * .299 + bg[1] * .587 + bg[2] * .114) < 140 ? 'light' : 'dark';
      dc.style.setProperty('--gbg', rgb(bg));
      dc.style.setProperty('--ga', Math.max(0, Math.min(1, ((bg[0] * .299 + bg[1] * .587 + bg[2] * .114) - 150) / 100)).toFixed(3));
      dc.style.setProperty('--gfg', tone === 'light' ? rgb(WHITE) : rgb(INK));
      if (tone !== lastTone) { lastTone = tone; gSecs.forEach(function (s) { s.dataset.headerColor = tone; }); updateHeader(); }
    }
    initMotion.ground = ground;
    addEventListener('scroll', ground, { passive: true });
    addEventListener('resize', ground);
    ground();

    var refresh = function () { ScrollTrigger.refresh(); };
    /* late layout changes (lazy photos, fonts) move the sections: re-measure when the page height changes */
    if ('ResizeObserver' in window) {
      var lastH = document.body.offsetHeight, rT;
      new ResizeObserver(function () {
        var h = document.body.offsetHeight; if (h === lastH) return; lastH = h;
        clearTimeout(rT); rT = setTimeout(refresh, 150);
      }).observe(document.body);
    }
    addEventListener('load', refresh);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  }
  if (GS) {
    try { initMotion(); }
    catch (e) {
      /* motion failed: undo it and fall back to the plain v11 behaviour, everything visible */
      try { ScrollTrigger.getAll().forEach(function (t) { t.kill(); }); } catch (e2) {}
      try { var tt = initMotion.touched || []; gsap.killTweensOf(tt); gsap.set(tt, { clearProps: 'opacity,visibility,transform,clipPath,zIndex' }); } catch (e3) {}
      if (initMotion.ground) { removeEventListener('scroll', initMotion.ground); removeEventListener('resize', initMotion.ground); }
      GS = false; exRise = null;
      root.classList.remove('dc-gs'); root.classList.add('dc-js');
      showAll();
      if (typeof swNative === 'function') swNative();
      if (window.console) console.warn('motion disabled', e);
    }
  }

  updateHeader();
  safeProgress(scrollY);
})();
