// Tilt Effect Initialization
function initTilt() {

  const tiltElements =
    document.querySelectorAll('.tilt-element');

  tiltElements.forEach(element => {

    // Prevent duplicate event listeners
    if (element.dataset.tiltInit) return;

    element.dataset.tiltInit = "true";

    const intensity =
      parseFloat(element.dataset.intensity) || 10;

    element.addEventListener('mousemove', (e) => {

      const rect = element.getBoundingClientRect();

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const mouseX = e.clientX - centerX;
      const mouseY = e.clientY - centerY;

      const rotateX =
        (mouseY / (rect.height / 2)) * -intensity;

      const rotateY =
        (mouseX / (rect.width / 2)) * intensity;

      element.style.transform =
        `perspective(1000px)
         rotateX(${rotateX}deg)
         rotateY(${rotateY}deg)
         translateY(-2px)
         scale(1.02)`;

    });

    element.addEventListener('mouseleave', () => {

      element.style.transform =
        'perspective(1000px) rotateX(0deg) rotateY(0deg)';

    });

  });

}

// Theme Toggle
const desktopThemeToggle = document.getElementById('themeToggle');
const mobileThemeToggle = document.getElementById('mobileThemeToggle');

const sunIcon = document.getElementById('sunIcon');
const moonIcon = document.getElementById('moonIcon');

const html = document.documentElement;

// Default Theme
const currentTheme = localStorage.getItem('theme') || 'dark';

html.classList.toggle('dark', currentTheme === 'dark');

updateThemeIcons();

// THEME FUNCTION
function toggleTheme() {

  html.classList.toggle('dark');

  const theme = html.classList.contains('dark')
    ? 'dark'
    : 'light';

  localStorage.setItem('theme', theme);

  updateThemeIcons();
}

// DESKTOP BUTTON
if (desktopThemeToggle) {
  desktopThemeToggle.addEventListener('click', toggleTheme);
}

// MOBILE BUTTON
if (mobileThemeToggle) {
  mobileThemeToggle.addEventListener('click', toggleTheme);
}

// UPDATE ICONS
function updateThemeIcons() {

  const isDark = html.classList.contains('dark');

  if (sunIcon) {
    sunIcon.style.display = isDark ? 'block' : 'none';
  }

  if (moonIcon) {
    moonIcon.style.display = isDark ? 'none' : 'block';
  }
}

// 3D Tilt Effect
initTilt();

// Smooth Scrolling
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function (e) {
    e.preventDefault();
    const target = document.querySelector(this.getAttribute('href'));
    if (target) {
      target.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }
  });
});

// Submit button states: idle -> loading -> success / error -> idle
const SB_ICONS =
  '<svg class="sb-spin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="40 100"/></svg>' +
  '<svg class="sb-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg>' +
  '<svg class="sb-cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

function setBtnState(btn, state, text) {
  if (!btn) return;
  clearTimeout(btn._slow);
  clearTimeout(btn._reset);

  if (!btn._ready) { // first call: wrap the text so the icon can slide in next to it
    btn.dataset.label = btn.textContent.trim();
    btn.innerHTML = '<span class="sb-icon" aria-hidden="true">' + SB_ICONS + '</span><span class="sb-text"></span>';
    btn._label = btn.querySelector(".sb-text");
    btn._label.textContent = btn.dataset.label;
    btn.setAttribute("aria-live", "polite");
    btn._ready = true;
  }

  const setText = (t) => {
    if (btn._label.textContent === t) return;
    btn._label.textContent = t;
    btn._label.classList.remove("sb-swap");
    void btn._label.offsetWidth; // restart the slide animation
    btn._label.classList.add("sb-swap");
  };

  btn.classList.remove("is-loading", "is-success", "is-error");
  void btn.offsetWidth; // lets the shake / pulse play again on repeated errors

  if (state === "loading") {
    btn.classList.add("is-loading");
    btn.disabled = true;
    setText(text || "Sending...");
    btn._slow = setTimeout(() => setText("Still working, almost there..."), 2500);
  } else if (state === "success") {
    btn.classList.add("is-success");
    btn.disabled = true;
    setText(text || "Done");
    btn._reset = setTimeout(() => setBtnState(btn, "idle"), 2600);
  } else if (state === "error") {
    btn.classList.add("is-error");
    btn.disabled = false;
    setText(text || "Something went wrong");
    btn._reset = setTimeout(() => setBtnState(btn, "idle"), 2800);
  } else {
    btn.disabled = false;
    setText(btn.dataset.label);
  }
}

// EmailJS public key (safe to keep in the frontend). The guard keeps the whole
// script working even if the EmailJS CDN is blocked.
// Where the backend lives (reviews, saved contact messages, admin page)
const API_BASE = "https://portfolio-beryl-delta-52.vercel.app";

// EmailJS public key (safe to keep in the frontend). The guard keeps the whole
// script working even if the EmailJS CDN is blocked.
if (window.emailjs) emailjs.init({ publicKey: "xveZzrfHpZjEcv8o-" });

const form = document.getElementById("contact-form");
const status = document.getElementById("form-status");
if (form) {
  form.addEventListener("submit", function (e) {
    e.preventDefault();

    const btn = form.querySelector(".submit-button");
    const name = form.querySelector('[name="name"]').value.trim();
    const email = form.querySelector('[name="email"]').value.trim();
    const message = form.querySelector('[name="message"]').value.trim();

    status.style.display = "none";
    setBtnState(btn, "loading", "Sending...");

    // 1) the email notification (EmailJS)   2) a saved copy for the admin page.
    // The message counts as delivered if EITHER of the two worked.
    const mailJob = window.emailjs
      ? emailjs.send("service_lgozq4v", "template_8sjln8m", {
        // same value under every name a template commonly uses
        name: name, from_name: name, user_name: name,
        email: email, from_email: email, user_email: email, reply_to: email,
        message: message
      })
      : Promise.reject(new Error("EmailJS did not load"));

    const saveJob = fetch(API_BASE + "/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name, email: email, message: message })
    }).then(res => {
      if (!res.ok) throw new Error("Saving the message failed: " + res.status);
    });

    Promise.allSettled([mailJob, saveJob]).then(results => {
      results.forEach(r => { if (r.status === "rejected") console.log(r.reason); });

      const delivered = results.some(r => r.status === "fulfilled");

      status.style.display = "";

      if (delivered) {
        setBtnState(btn, "success", "Message sent!");
        status.className = "form-status success";
        status.innerHTML = "✅ Your message has been sent successfully. I will get back to you soon.";
        setTimeout(() => { status.style.display = "none"; }, 4000);
        form.reset();
      } else {
        setBtnState(btn, "error", "Couldn't send, try again");
        status.className = "form-status error";
        status.innerHTML = "❌ Something went wrong. Please try again later.";
      }
    });
  });
}

function toggleMenu() {
  document.getElementById("resumeMenu").classList.toggle("show");
}

// Close dropdown when clicking outside
window.addEventListener("click", function (e) {
  if (!e.target.closest(".resume-dropdown")) {
    document.getElementById("resumeMenu").classList.remove("show");
  }
});

function toggleMobileMenu() {
  document.getElementById("mobileNav").classList.toggle("active");
}

// AUTO CLOSE MOBILE MENU
document.querySelectorAll('.mobile-nav a').forEach(link => {

  link.addEventListener('click', () => {

    document
      .getElementById('mobileNav')
      .classList.remove('active');

  });

});


const reviewForm = document.getElementById("reviewForm");

if (reviewForm) {

  reviewForm.addEventListener("submit", async (e) => {

    e.preventDefault();

    const msg = document.getElementById("reviewMessage");
    const reviewBtn = reviewForm.querySelector(".submit-review-btn");

    const showMsg = (type, text) => {
      msg.className = type;
      msg.style.display = "block";
      msg.textContent = text;
      setTimeout(() => {
        msg.style.display = "none";
      }, 5000);
    };

    const selectedRating = document.querySelector('input[name="rating"]:checked');

    if (!selectedRating) {
      showMsg("error", "✗ Please select a rating before submitting.");
      setBtnState(reviewBtn, "error", "Select a rating");
      return;
    }

    setBtnState(reviewBtn, "loading", "Submitting...");

    const data = {
      name: document.getElementById("reviewerName").value,
      email: document.getElementById("email").value.trim(),
      country: document.getElementById("country").value,
      service: document.getElementById("service").value,
      review: document.getElementById("reviewText").value,
      rating: selectedRating.value,
      recommend: document.getElementById("recommend").value,
    };

    try {
      const res = await fetch(
        "https://portfolio-beryl-delta-52.vercel.app/api/reviews",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        }
      );

      // a server error (400/500) must not look like a success
      if (!res.ok) throw new Error("Request failed: " + res.status);

      setBtnState(reviewBtn, "success", "Review submitted!");
      showMsg("success", "✓ Review received! Awaiting approval from the website owner.");

      reviewForm.reset();
      await loadReviews();

    } catch (err) {
      console.log(err);
      setBtnState(reviewBtn, "error", "Couldn't submit, try again");
      showMsg("error", "✗ Failed to submit review. Please try again.");
    }
  });
}


// Review text comes from visitors, so it is escaped before it goes into innerHTML
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

async function loadReviews() {

  const reviewsList =
    document.getElementById("reviewsList");

  reviewsList.innerHTML = `
  <div class="review-skeleton">
      <div class="skeleton-title shimmer"></div>

      <div class="skeleton-tags">
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
      </div>

      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line short shimmer"></div>
  </div>

  <div class="review-skeleton">
      <div class="skeleton-title shimmer"></div>

      <div class="skeleton-tags">
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
      </div>

      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line short shimmer"></div>
  </div>
  <div class="review-skeleton">
      <div class="skeleton-title shimmer"></div>

      <div class="skeleton-tags">
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
          <div class="skeleton-tag shimmer"></div>
      </div>

      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line shimmer"></div>
      <div class="skeleton-line short shimmer"></div>
  </div>
`;
  try {

    const res = await fetch(
      "https://portfolio-beryl-delta-52.vercel.app/api/reviews"
    );

    const reviews = await res.json();

    if (!reviews.length) {
      reviewsList.innerHTML =
        "<h3>No Reviews Yet</h3>";
      return;
    }

    reviewsList.innerHTML = "";

    reviews.forEach(review => {

      reviewsList.innerHTML += `
        <div class="review-card tilt-element" data-intensity="8">

          <h3 class="skill-category">
            ${esc(review.name)}
            ${review.verifiedClient ? `
              <span class="verified-client-badge">
                Verified Client
              </span>
            ` : ""}
          </h3>

          <div class="skill-list">
            <span class="skill-tag">${esc(review.country)}</span>
            <span class="skill-tag">${esc(review.service)}</span>
            <span class="skill-tag">⭐ ${esc(review.rating)}/5</span>
          </div>

          <p class="review-text">"${esc(review.review)}"</p>

        </div>
      `;

    });

    initTilt();

  } catch (err) {

    console.log(err);

  }

}

loadReviews();


/* =========================================================
   UI ENHANCEMENTS: neural hero, role typer, code card, magnetic buttons,
   cursor ring, theme ripple, quick search (Ctrl/Cmd+K), View all projects.
   Lives at the end of script.js. Delete everything from here down to go back to a calmer page.
   ========================================================= */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* 1 · navbar turns into frosted glass after the first scroll */
  function onScroll() {
    if (window.scrollY > 12) root.setAttribute('data-scrolled', '');
    else root.removeAttribute('data-scrolled');
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* 2 · hero light follows the cursor, with easing */
  var hero = document.querySelector('.hero');
  if (hero && finePointer && !reduced) {
    var tx = 0.5, ty = 0.38, cx = tx, cy = ty, raf = 0;
    var frame = function () {
      cx += (tx - cx) * 0.12;
      cy += (ty - cy) * 0.12;
      hero.style.setProperty('--mx', (cx * 100).toFixed(2) + '%');
      hero.style.setProperty('--my', (cy * 100).toFixed(2) + '%');
      raf = (Math.abs(tx - cx) > 0.0005 || Math.abs(ty - cy) > 0.0005) ? requestAnimationFrame(frame) : 0;
    };
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (e.clientY - r.top) / r.height;
      if (!raf) raf = requestAnimationFrame(frame);
    });
  }

  /* 3 · cards get a soft light under the cursor (event delegation, so review cards loaded later work too) */
  var CARDS = '.project-card,.skill-card,.review-card,.review-form-card,.contact-form,.contact-item,.fact-card,.freelance-card';
  if (finePointer) {
    document.addEventListener('pointermove', function (e) {
      var t = e.target;
      if (!(t instanceof Element)) return;
      var c = t.closest(CARDS);
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--cx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--cy', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  /* 4 · smooth cross-fade when the theme button is pressed (script.js still flips the theme) */
  ['themeToggle', 'mobileThemeToggle'].forEach(function (id) {
    var b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('click', function () {
      root.classList.add('theme-fade');
      clearTimeout(root.__tf);
      root.__tf = setTimeout(function () { root.classList.remove('theme-fade'); }, 500);
    });
  });
})();

/* =========================================================
   V2 INTERACTIONS (all optional: remove this block to go back to v1)
   ========================================================= */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var hero = document.querySelector('.hero');

  /* ---------- 1 · neural network canvas in the hero ---------- */
  (function network() {
    var cv = document.querySelector('.hero-net');
    if (!cv || !hero) return;
    var ctx = cv.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0, h = 0, nodes = [], raf = 0, visible = true;
    var mouse = { x: -9999, y: -9999 };
    var accent = '#7da4ff', dot = '#8993a8';

    function readColors() {
      var cs = getComputedStyle(root);
      accent = cs.getPropertyValue('--accent').trim() || accent;
      dot = cs.getPropertyValue('--text-muted').trim() || dot;
    }

    function resize() {
      var r = hero.getBoundingClientRect();
      w = r.width; h = r.height;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.max(26, Math.min(88, Math.round(w * h / 17000)));
      nodes = [];
      for (var i = 0; i < n; i++) {
        nodes.push({
          x: Math.random() * w, y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.28, vy: (Math.random() - 0.5) * 0.28,
          r: 1.2 + Math.random() * 1.6
        });
      }
    }

    function draw() {
      ctx.clearRect(0, 0, w, h);
      var LINK = Math.min(150, w / 6), MOUSE = 190, i, j, a, b, dx, dy, d;

      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        if (!reduced) {
          a.x += a.vx; a.y += a.vy;
          if (a.x < 0 || a.x > w) a.vx *= -1;
          if (a.y < 0 || a.y > h) a.vy *= -1;
          dx = a.x - mouse.x; dy = a.y - mouse.y; d = Math.sqrt(dx * dx + dy * dy);
          if (d < 140 && d > 0) { a.x += (dx / d) * (140 - d) * 0.012; a.y += (dy / d) * (140 - d) * 0.012; }
        }
      }

      ctx.lineWidth = 1;
      ctx.strokeStyle = accent;
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        for (j = i + 1; j < nodes.length; j++) {
          b = nodes[j];
          dx = a.x - b.x; dy = a.y - b.y; d = Math.sqrt(dx * dx + dy * dy);
          if (d < LINK) {
            ctx.globalAlpha = (1 - d / LINK) * 0.22;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        dx = a.x - mouse.x; dy = a.y - mouse.y; d = Math.sqrt(dx * dx + dy * dy);
        if (d < MOUSE) {
          ctx.globalAlpha = (1 - d / MOUSE) * 0.55;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
        }
      }

      ctx.fillStyle = dot;
      for (i = 0; i < nodes.length; i++) {
        ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.arc(nodes[i].x, nodes[i].y, nodes[i].r, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function loop() {
      draw();
      raf = (visible && !document.hidden && !reduced) ? requestAnimationFrame(loop) : 0;
    }
    function start() { if (!raf) raf = requestAnimationFrame(loop); }

    readColors(); resize(); draw();
    if (reduced) return;

    window.addEventListener('resize', function () { resize(); if (!raf) draw(); });
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    });
    hero.addEventListener('pointerleave', function () { mouse.x = mouse.y = -9999; });
    new MutationObserver(readColors).observe(root, { attributes: true, attributeFilter: ['class'] });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) start(); }).observe(hero);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });
    start();
  })();

  /* ---------- 2 · role typer in the greeting line ---------- */
  (function roles() {
    var el = document.querySelector('.role-word');
    if (!el || reduced) return;
    var words = ['full-stack developer', 'AI/ML learner', 'automation freelancer', 'LaTeX formatter'];
    var wi = 0, ci = words[0].length, del = true;
    setTimeout(tick, 2600);
    function tick() {
      var word = words[wi];
      if (del) {
        ci--; el.textContent = word.slice(0, ci);
        if (ci === 0) { del = false; wi = (wi + 1) % words.length; setTimeout(tick, 280); return; }
        setTimeout(tick, 32);
      } else {
        ci++; el.textContent = words[wi].slice(0, ci);
        if (ci === words[wi].length) { del = true; setTimeout(tick, 2200); return; }
        setTimeout(tick, 62);
      }
    }
  })();

  /* ---------- 3 · live code card types itself ---------- */
  (function codeCard() {
    var pre = document.querySelector('.hp-code');
    if (!pre) return;
    var L = [
      [['class ', 'hk'], ['Satyam', 'hc'], [':', 'hp']],
      [['  role = ', 'hv'], ['"Full-stack developer"', 'hs']],
      [['  stack = ', 'hv'], ['["Node.js", "Express", "MongoDB"]', 'hs']],
      [['  learning = ', 'hv'], ['["Python", "scikit-learn", "LLM APIs"]', 'hs']],
      [['  freelance = ', 'hv'], ['["Excel automation", "n8n", "LaTeX"]', 'hs']],
      [['  open_to = ', 'hv'], ['"internships"', 'hs']],
      [['', 'hv']],
      [['  def ', 'hk'], ['ship', 'hc'], ['(self, idea):', 'hp']],
      [['    return ', 'hk'], ['idea.build().test().deploy()', 'hv']]
    ];
    var caret = document.createElement('span'); caret.className = 'hp-caret';
    var tokens = [];
    L.forEach(function (line, li) {
      var row = document.createElement('div');
      line.forEach(function (t) {
        var s = document.createElement('span'); s.className = t[1];
        row.appendChild(s); tokens.push({ el: s, text: t[0], nl: false });
      });
      tokens[tokens.length - 1].nl = true;
      pre.appendChild(row);
    });
    if (reduced) { tokens.forEach(function (t) { t.el.textContent = t.text; }); return; }
    var ti = 0, pos = 0;
    setTimeout(step, 1100);
    function step() {
      if (ti >= tokens.length) { pre.lastChild.appendChild(caret); return; }
      var t = tokens[ti];
      t.el.parentNode.appendChild(caret);
      pos++; t.el.textContent = t.text.slice(0, pos);
      if (pos >= t.text.length) { var pause = t.nl ? 150 : 0; ti++; pos = 0; setTimeout(step, pause); }
      else setTimeout(step, 14);
    }
  })();

  /* ---------- 4 · hero depth: card follows the mouse, content drifts on scroll ---------- */
  (function depth() {
    if (!hero || reduced) return;
    var panel = document.querySelector('.hero-panel');
    var content = document.querySelector('.hero-content');
    var net = document.querySelector('.hero-net');
    if (panel && fine) {
      var px = 0, py = 0, tx = 0, ty = 0, pr = 0;
      var pf = function () {
        px += (tx - px) * 0.08; py += (ty - py) * 0.08;
        panel.style.translate = px.toFixed(2) + 'px ' + py.toFixed(2) + 'px';
        pr = (Math.abs(tx - px) > 0.05 || Math.abs(ty - py) > 0.05) ? requestAnimationFrame(pf) : 0;
      };
      hero.addEventListener('pointermove', function (e) {
        var r = hero.getBoundingClientRect();
        tx = ((e.clientX - r.left) / r.width - 0.5) * -22;
        ty = ((e.clientY - r.top) / r.height - 0.5) * -16;
        if (!pr) pr = requestAnimationFrame(pf);
      });
    }
    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var y = window.scrollY, hh = hero.offsetHeight;
        if (y > hh) return;
        content.style.translate = '0 ' + (y * 0.16).toFixed(1) + 'px';
        content.style.opacity = Math.max(0, 1 - (y / hh) * 1.2).toFixed(3);
        if (net) net.style.translate = '0 ' + (y * 0.3).toFixed(1) + 'px';
      });
    }, { passive: true });
  })();

  /* ---------- 5 · magnetic buttons ---------- */
  (function magnets() {
    if (!fine || reduced) return;
    var els = [].slice.call(document.querySelectorAll('.hero-buttons > .cta-button, .resume-dropdown > .cta-button, .hero-social a, .social-icon, .theme-toggle'));
    var st = els.map(function () { return { x: 0, y: 0, tx: 0, ty: 0 }; });
    var raf = 0;
    function frame() {
      var moving = false;
      els.forEach(function (el, i) {
        var s = st[i];
        s.x += (s.tx - s.x) * 0.16; s.y += (s.ty - s.y) * 0.16;
        if (Math.abs(s.tx - s.x) > 0.05 || Math.abs(s.ty - s.y) > 0.05) moving = true;
        el.style.translate = s.x.toFixed(2) + 'px ' + s.y.toFixed(2) + 'px';
      });
      raf = moving ? requestAnimationFrame(frame) : 0;
    }
    document.addEventListener('pointermove', function (e) {
      els.forEach(function (el, i) {
        var r = el.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = e.clientX - cx, dy = e.clientY - cy;
        var near = Math.abs(dx) < r.width / 2 + 26 && Math.abs(dy) < r.height / 2 + 26;
        st[i].tx = near ? dx * 0.22 : 0; st[i].ty = near ? dy * 0.22 : 0;
      });
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });
  })();

  /* ---------- 6 · cursor ring ---------- */
  (function ring() {
    if (!fine || reduced) return;
    var el = document.createElement('div'); el.className = 'cur-ring'; el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    var x = 0, y = 0, tx = 0, ty = 0, raf = 0;
    var HOT = 'a,button,[role="button"],input,select,textarea,label,.skill-tag,.project-card,.term-chip';
    function frame() {
      x += (tx - x) * 0.2; y += (ty - y) * 0.2;
      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      raf = (Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1) ? requestAnimationFrame(frame) : 0;
    }
    document.addEventListener('pointermove', function (e) {
      tx = e.clientX; ty = e.clientY;
      el.classList.add('on');
      el.classList.toggle('big', !!(e.target instanceof Element && e.target.closest(HOT)));
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });
    document.addEventListener('pointerleave', function () { el.classList.remove('on'); });
    document.documentElement.addEventListener('mouseleave', function () { el.classList.remove('on'); });
  })();

  /* ---------- 7 · theme switch as a circular reveal ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target instanceof Element && e.target.closest('#themeToggle, #mobileThemeToggle');
    if (!b || reduced || !document.startViewTransition || typeof window.toggleTheme !== 'function') return;
    e.stopImmediatePropagation(); e.preventDefault();
    var r = b.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    var t = document.startViewTransition(function () { window.toggleTheme(); });
    t.ready.then(function () {
      root.animate(
        { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + end + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(function () { });
  }, true);

  /* ---------- 8 · quick search palette ---------- */
  (function palette() {
    var mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    document.querySelectorAll('.cmdk-key').forEach(function (k) { k.textContent = mac ? '⌘ K' : 'Ctrl K'; });

    function go(sel) { var t = document.querySelector(sel); if (t) t.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }
    function open(url) { window.open(url, '_blank', 'noopener'); }
    var ITEMS = [
      ['Go to About', 'section', function () { go('#about'); }],
      ['Go to Terminal', 'section', function () { go('#terminal'); }],
      ['Go to Projects', 'section', function () { go('#projects'); }],
      ['Go to Skills', 'section', function () { go('#skills'); }],
      ['Go to Freelance', 'section', function () { go('#freelance'); }],
      ['Go to Reviews', 'section', function () { go('#Reviews'); }],
      ['Go to Contact', 'section', function () { go('#contact'); }],
      ['Open CyberShield Hub', 'project', function () { open('https://satyamtiwari23.github.io/CyberSheild_Hub/index.html'); }],
      ['Open ResumeIQ', 'project', function () { open('https://satyamtiwari23.github.io/ai-resume-screening-system/'); }],
      ['Open PDFnest', 'project', function () { open('https://satyamtiwari23.github.io/pdf_generator/'); }],
      ['Open PortfolioPro', 'project', function () { open('https://satyamtiwari23.github.io/Portfolio/'); }],
      ['Open Trace_My_Self', 'project', function () { open('https://satyamtiwari23.github.io/Trace_My_Self/'); }],
      ['Open EPHEMERA', 'project', function () { open('https://satyamtiwari23.github.io/LocalShare/'); }],
      ['Resume: Software Engineering', 'pdf', function () { open('Resume/Satyam_Tiwari_SWE.pdf'); }],
      ['Resume: AI / ML', 'pdf', function () { open('Resume/Satyam_Tiwari_AIML.pdf'); }],
      ['Toggle light / dark theme', 'action', function () { var b = document.getElementById('themeToggle'); if (b) b.click(); }],
      ['GitHub profile', 'link', function () { open('https://github.com/satyamtiwari23'); }],
      ['Fiverr profile', 'link', function () { open('https://www.fiverr.com/learnwithsatyam'); }],
      ['LinkedIn profile', 'link', function () { open('https://www.linkedin.com/in/satyam-tiwari-8s5a4t3y8a7m4104/'); }],
      ['Send an email', 'link', function () { window.location.href = 'mailto:sttiwari9211@gmail.com'; }]
    ];

    var box = null, input, list, sel = 0, shown = [], lastFocus = null;

    function build() {
      box = document.createElement('div');
      box.className = 'cmdk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Quick search');
      box.innerHTML = '<div class="cmdk-box"><input class="cmdk-input" type="text" placeholder="Search sections, projects, resumes..." autocomplete="off" spellcheck="false" aria-label="Search"><ul class="cmdk-list" role="listbox"></ul><div class="cmdk-foot"><span>↑↓ move</span><span>Enter open</span><span>Esc close</span></div></div>';
      document.body.appendChild(box);
      input = box.querySelector('.cmdk-input'); list = box.querySelector('.cmdk-list');
      input.addEventListener('input', function () { render(); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); move(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
        else if (e.key === 'Escape') { e.preventDefault(); close(); }
      });
      box.addEventListener('mousedown', function (e) { if (e.target === box) close(); });
      list.addEventListener('click', function (e) { var li = e.target.closest('.cmdk-item'); if (li) run(+li.dataset.i); });
      list.addEventListener('mousemove', function (e) { var li = e.target.closest('.cmdk-item'); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; mark(); } });
    }

    function render() {
      var q = input.value.trim().toLowerCase();
      shown = ITEMS.filter(function (it) { return !q || (it[0] + ' ' + it[1]).toLowerCase().indexOf(q) !== -1; });
      sel = 0; list.textContent = '';
      if (!shown.length) { var e = document.createElement('li'); e.className = 'cmdk-empty'; e.textContent = 'No match. Try "projects" or "resume".'; list.appendChild(e); return; }
      shown.forEach(function (it, i) {
        var li = document.createElement('li'); li.className = 'cmdk-item'; li.setAttribute('role', 'option'); li.dataset.i = i;
        var a = document.createElement('span'); a.textContent = it[0];
        var b = document.createElement('small'); b.textContent = it[1];
        li.appendChild(a); li.appendChild(b); list.appendChild(li);
      });
      mark();
    }
    function mark() {
      [].forEach.call(list.querySelectorAll('.cmdk-item'), function (li, i) {
        li.setAttribute('aria-selected', i === sel ? 'true' : 'false');
        if (i === sel) li.scrollIntoView({ block: 'nearest' });
      });
    }
    function move(d) { if (!shown.length) return; sel = (sel + d + shown.length) % shown.length; mark(); }
    function run(i) { var it = shown[i]; if (!it) return; close(); setTimeout(it[2], 120); }

    function openBox() {
      if (!box) build();
      lastFocus = document.activeElement;
      input.value = ''; render();
      box.classList.add('open');
      setTimeout(function () { input.focus(); }, 30);
    }
    function close() {
      if (!box) return;
      box.classList.remove('open');
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    document.addEventListener('click', function (e) {
      if (e.target instanceof Element && e.target.closest('.cmdk-open')) openBox();
    });
    document.addEventListener('keydown', function (e) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); box && box.classList.contains('open') ? close() : openBox(); }
      else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openBox(); }
    });
  })();
})();

/* =========================================================
   VIEW ALL PROJECTS
   Featured cards are always visible. Everything inside
   .projects-more opens with a smooth height animation.
   ========================================================= */
(function projectsMore() {
  'use strict';
  var wrap = document.querySelector('.projects-more');
  var btn = document.querySelector('.projects-toggle');
  if (!wrap || !btn) return;

  var inner = wrap.querySelector('.projects-more-inner');
  var label = btn.querySelector('.pt-label');
  var count = btn.querySelector('.pt-count');
  var extra = wrap.querySelectorAll('.project-card').length;
  var timer = 0;

  if (!extra) { wrap.hidden = true; btn.parentNode.hidden = true; return; }
  count.textContent = '+' + extra;

  function setOpen(open, instant) {
    clearTimeout(timer);
    if (instant) { wrap.style.transition = 'none'; inner.style.transition = 'none'; }

    wrap.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    label.textContent = open ? 'Show fewer' : 'View all projects';
    count.hidden = open;

    if (open) {
      if (instant) wrap.classList.add('done');
      else timer = setTimeout(function () { wrap.classList.add('done'); }, 850);
    } else {
      wrap.classList.remove('done');
      // after the collapse, bring the button back into view if it ended up off screen
      timer = setTimeout(function () {
        var r = btn.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 850);
    }

    if (instant) { void wrap.offsetHeight; wrap.style.transition = ''; inner.style.transition = ''; }
  }

  btn.addEventListener('click', function () { setOpen(!wrap.classList.contains('open'), false); });

  // other scripts (skill popovers) call this before scrolling to a card that may be hidden
  window.ProjectsMore = {
    reveal: function (card) { if (card && wrap.contains(card) && !wrap.classList.contains('open')) setOpen(true, true); }
  };
})();



/* =========================================================
   FREELANCE CARDS
   Tap a card to see what is included. "Discuss" jumps to the contact form
   with a ready message, and the form pulses once so it is easy to spot.
   ========================================================= */
(function freelanceCards() {
  var cards = document.querySelectorAll('.freelance-card[data-service]');
  var AUTO = 'Hi Satyam,';

  function setOpen(card, open) {
    card.classList.toggle('is-open', open);
    var go = card.querySelector('.freelance-go');
    if (go) {
      go.setAttribute('aria-expanded', String(open));
      go.querySelector('.fg-label').textContent = open ? 'Hide details' : "See what's included";
    }
  }

  cards.forEach(function (card) {
    card.addEventListener('click', function (e) {
      if (e.target.closest('.freelance-cta, a')) return;
      var willOpen = !card.classList.contains('is-open');
      cards.forEach(function (c) { if (c !== card) setOpen(c, false); }); // one open at a time
      setOpen(card, willOpen);
    });
  });

  document.querySelectorAll('.freelance-cta').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var card = btn.closest('.freelance-card');
      var service = card.dataset.service;
      var msg = service
        ? AUTO + ' I am interested in your "' + service + '" service. What I need: '
        : AUTO + ' I have an idea I would like to discuss: ';

      var contact = document.getElementById('contact');
      if (contact) contact.scrollIntoView({ behavior: 'smooth', block: 'start' });

      setTimeout(function () {
        var box = document.getElementById('cf-message');
        if (box) {
          // never overwrite something the visitor already typed
          if (!box.value.trim() || box.value.indexOf(AUTO) === 0) box.value = msg;
          box.focus({ preventScroll: true });
          box.setSelectionRange(box.value.length, box.value.length);
        }
        var f = document.getElementById('contact-form');
        if (f) { f.classList.remove('is-pulse'); void f.offsetWidth; f.classList.add('is-pulse'); }
      }, 700);
    });
  });
})();


/* Long tag lists: first 8 tags are shown, the rest sit behind a "+N" pill (still in the page, so skill counts keep working) */
(function collapseTags() {
  var LIMIT = 8;
  document.querySelectorAll('#projects .project-tags').forEach(function (box) {
    var tags = box.querySelectorAll('.tag');
    if (tags.length <= LIMIT + 1) return;
    for (var i = LIMIT; i < tags.length; i++) tags[i].classList.add('tag-extra');

    var extra = tags.length - LIMIT;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tag-toggle';
    b.textContent = '+' + extra;
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function (e) {
      e.preventDefault();      // the card sits inside a link
      e.stopPropagation();
      var open = box.classList.toggle('tags-open');
      b.textContent = open ? 'Show less' : '+' + extra;
      b.setAttribute('aria-expanded', String(open));
    });
    box.appendChild(b);
  });
})();

/* =========================================================
   DYNAMIC RESUME MENU
   Fills the hero "Resume" dropdown from the files managed in the admin page.
   If the API is slow, empty or offline, the static links already written in
   index.html stay exactly as they are.
   ========================================================= */
(function dynamicResumeMenu() {
  var menu = document.getElementById('resumeMenu');
  if (!menu || !window.fetch) return;

  fetch(API_BASE + '/api/resumes', { cache: 'no-store', referrerPolicy: 'no-referrer' })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (data) {
      if (!data || !Array.isArray(data.resumes) || !data.resumes.length) return; // keep static links

      menu.textContent = '';
      data.resumes.forEach(function (r) {
        if (!r || typeof r._id !== 'string' || !/^[a-f0-9]{24}$/i.test(r._id)) return;
        var a = document.createElement('a');
        a.href = API_BASE + '/api/resumes/' + r._id + '/file';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = r.label || r.filename || 'Resume';
        menu.appendChild(a);
      });
    })
    .catch(function () { /* offline: static links remain */ });
})();