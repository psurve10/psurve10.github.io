/* Hero background animation drawn from Prajakta Surve's papers.
   Each scene illustrates one paper; the caption in the top-right corner names it.
   Scenes play in a shuffled order (never the same one twice in a row):
     - Encirclement guaranteed finite-time capture            (IEEE L-CSS 2026)
     - Heterogeneous pursuit of an active target              (IEEE L-CSS 2025)
     - Impact time and impact angle constrained guidance      (IFAC 2022)
     - Mutual support by a sensor-attacker team               (IEEE OJCS 2025)
     - Apollonius circle under proportional navigation        (AIAA SciTech 2027)
     - Optimal hiding with partial information                (IEEE CDC 2026)
     - Pursuit of multiple translating targets                (IEEE CCTA 2025)
       (targets move in +x; a carrier sweeps in a lawnmower pattern and releases
        its fast pursuer inside each target's ellipse, then recovers it)
     - Quaternion-based 3D impact angle guidance              (AST 2024)
     - 3D guidance with field-of-view constraints             (JAIS 2025)
   Vehicles: quadcopters (pursuers/attackers/seeker), a hexacopter carrier, surveillance aircraft
   (sensors), a white aircraft (evader/target), interceptors, a ground rover (moving target) and a
   hidden treasure (hide-and-seek).
   Colours come from CSS custom properties (--anim-*) so the animation matches
   the site theme. Plain canvas 2D, no libraries. Respects prefers-reduced-motion
   and pauses when the banner is off screen or the tab is hidden. */
(function () {
  'use strict';
  var mount = document.getElementById('hero-anim');
  if (!mount || !document.createElement('canvas').getContext) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  /* ---------- colours (from the theme) ---------- */
  var C = {};
  function readColors() {
    var cs = getComputedStyle(document.documentElement);
    function v(n, d) { var x = cs.getPropertyValue(n).trim(); return x || d; }
    C.bg = v('--anim-bg', '#0b1526');
    C.main = v('--anim-main', '#f5b700');
    C.soft = v('--anim-soft', '#fde68a');
    C.light = v('--anim-light', '#fff1b8');
    C.evader = v('--anim-evader', '#f8fafc');
    C.exhaust = v('--anim-exhaust', '#ffb347');
  }
  function A(hex, a) {                            // '#rrggbb' + alpha -> rgba()
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  var canvas = document.createElement('canvas');
  mount.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, DPR = 1, S = 1;               // S scales speeds/sizes to the banner
  var OB = null, TX = 0, TOP = 0;                 // OB: her photo (obstacle); TX: right edge of text column; TOP: header overlap

  function resize() {
    var r = mount.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    S = Math.max(0.6, Math.min(1.4, Math.min(W, H * 2) / 900));
    var hdr = document.getElementById('header-container');
    TOP = hdr ? Math.max(0, hdr.getBoundingClientRect().bottom - r.top) : 0;
    var hl = document.querySelector('.hero-left');
    TX = hl ? hl.getBoundingClientRect().right - r.left : W * 0.6;
    var av = document.querySelector('.hero-avatar');
    OB = null;
    if (av) {
      var a = av.getBoundingClientRect();
      if (a.width > 0) OB = { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2, r: a.width / 2 + 26 * S };
    }
  }

  /* ---------- helpers ---------- */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  function now() { return (window.performance ? performance.now() : Date.now()) / 1000; }
  function region() {
    return W < 760 ? { x0: W * 0.08, x1: W * 0.92, y0: H * 0.12, y1: H - 26 }
                   : { x0: W * 0.3, x1: W * 0.97, y0: H * 0.1, y1: H - 26 };
  }
  function clear(p, pad) { return !OB || Math.hypot(p.x - OB.x, p.y - OB.y) > OB.r + (pad || 0); }
  function inside(p, R, m) { m = m || 0; return p.x > R.x0 + m && p.x < R.x1 - m && p.y > R.y0 + m && p.y < R.y1 - m; }
  function avoid(e, dt, gain) {                   // turn away from the photo
    if (!OB) return;
    var dx = e.x - OB.x, dy = e.y - OB.y, d = Math.hypot(dx, dy);
    if (d < OB.r + 50 * S) e.h += angDiff(Math.atan2(dy, dx), e.h) * gain * dt;
    if (d < OB.r) { e.x = OB.x + dx / d * OB.r; e.y = OB.y + dy / d * OB.r; }
  }
  function stepToward(p, target, maxStep) {
    var dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) return 0;
    var k = Math.min(1, maxStep / d);
    p.x += dx * k; p.y += dy * k;
    return Math.atan2(dy, dx);
  }
  function pushTrail(a, max) { a.trail.push({ x: a.x, y: a.y }); if (a.trail.length > max) a.trail.shift(); }
  function drawTrail(a, color, width) {
    var t = a.trail; if (t.length < 2) return;
    ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.strokeStyle = color;
    for (var i = 1; i < t.length; i++) {
      ctx.globalAlpha = (i / t.length) * 0.55;
      ctx.beginPath(); ctx.moveTo(t[i - 1].x, t[i - 1].y); ctx.lineTo(t[i].x, t[i].y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function dashed(x0, y0, x1, y1, color, w) {
    ctx.strokeStyle = color; ctx.lineWidth = w || 1; ctx.setLineDash([3 * S, 4 * S]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
  }
  function wander(e, dt, R, speed) {
    e.h += rnd(-1, 1) * 2.2 * dt;
    var cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2;
    if (!inside(e, R, 60 * S)) e.h += angDiff(Math.atan2(cy - e.y, cx - e.x), e.h) * 2.5 * dt;
    avoid(e, dt, 4);
    e.x += Math.cos(e.h) * speed * dt; e.y += Math.sin(e.h) * speed * dt;
    e.x = clamp(e.x, R.x0, R.x1); e.y = clamp(e.y, R.y0, R.y1);
  }
  function spawn(R, pad) {                        // a point clear of the photo, biased to the open space
    for (var k = 0; k < 50; k++) {
      var p = { x: rnd(Math.max(R.x0 + 90 * S, Math.min(TX - 60 * S, R.x1 - 200 * S)), R.x1 - 90 * S),
                y: rnd(R.y0 + 60 * S, R.y1 - 60 * S), h: rnd(0, 6.28), trail: [] };
      if (clear(p, pad === undefined ? 120 * S : pad)) return p;
    }
    return { x: (R.x0 + R.x1) / 2, y: (R.y0 + R.y1) / 2, h: 0, trail: [] };
  }
  function edgePoint(R) {
    var side = Math.floor(Math.random() * 4);
    if (side === 0) return { x: rnd(R.x0, R.x1), y: R.y0 };
    if (side === 1) return { x: rnd(R.x0, R.x1), y: R.y1 };
    if (side === 2) return { x: R.x0, y: rnd(R.y0, R.y1) };
    return { x: R.x1, y: rnd(R.y0, R.y1) };
  }
  function bez(p, u) {
    var v = 1 - u;
    return { x: v*v*v*p[0].x + 3*v*v*u*p[1].x + 3*v*u*u*p[2].x + u*u*u*p[3].x,
             y: v*v*v*p[0].y + 3*v*v*u*p[1].y + 3*v*u*u*p[2].y + u*u*u*p[3].y };
  }
  function pathClear(p, pad) { for (var u = 0; u <= 1; u += 0.04) if (!clear(bez(p, u), pad)) return false; return true; }
  function burst(x, y, p, color) {                // p in [0,1]
    ctx.strokeStyle = color || C.light; ctx.lineWidth = 2;
    for (var k = 0; k < 2; k++) {
      var q = clamp(p - k * 0.18, 0, 1); if (q <= 0) continue;
      ctx.globalAlpha = (1 - q) * 0.9;
      ctx.beginPath(); ctx.arc(x, y, (6 + 46 * q) * S, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function targetMark(x, y, color) {
    ctx.fillStyle = color;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-3.5 * S, -3.5 * S, 7 * S, 7 * S); ctx.restore();
  }

  /* ---------- vehicles (top view, nose along +x before rotation) ---------- */
  function drawQuad(x, y, heading, s, color) {    // quadcopter
    var spin = now() * 28;
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.2, 1.3 * S); ctx.lineCap = 'round';
    var arm = s * 1.15;
    ctx.beginPath();
    ctx.moveTo(-arm * 0.707, -arm * 0.707); ctx.lineTo(arm * 0.707, arm * 0.707);
    ctx.moveTo(-arm * 0.707, arm * 0.707); ctx.lineTo(arm * 0.707, -arm * 0.707);
    ctx.stroke();
    for (var k = 0; k < 4; k++) {
      var a = Math.PI / 4 + k * Math.PI / 2, rx = Math.cos(a) * arm, ry = Math.sin(a) * arm, rr = s * 0.62;
      ctx.globalAlpha = 0.22; ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.lineWidth = 1;
      var b = spin * (k % 2 ? -1 : 1) + k;
      ctx.beginPath(); ctx.moveTo(rx - Math.cos(b) * rr, ry - Math.sin(b) * rr); ctx.lineTo(rx + Math.cos(b) * rr, ry + Math.sin(b) * rr); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = color;
    ctx.fillRect(-s * 0.38, -s * 0.32, s * 0.76, s * 0.64);
    ctx.beginPath(); ctx.moveTo(s * 0.62, 0); ctx.lineTo(s * 0.34, -s * 0.2); ctx.lineTo(s * 0.34, s * 0.2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawHex(x, y, heading, s, color) {    // hexacopter carrier: six arms and rotors, hovers and turns in place
    var spin = now() * 24;
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.3, 1.5 * S); ctx.lineCap = 'round';
    var arm = s * 1.25, rr = s * 0.5, k;
    for (k = 0; k < 6; k++) {
      var a = k * Math.PI / 3 + Math.PI / 6, rx = Math.cos(a) * arm, ry = Math.sin(a) * arm;
      ctx.globalAlpha = 1; ctx.lineWidth = Math.max(1.3, 1.5 * S);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(rx, ry); ctx.stroke();
      ctx.globalAlpha = 0.2; ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.85; ctx.lineWidth = 1;
      var b = spin * (k % 2 ? -1 : 1) + k;
      ctx.beginPath(); ctx.moveTo(rx - Math.cos(b) * rr, ry - Math.sin(b) * rr); ctx.lineTo(rx + Math.cos(b) * rr, ry + Math.sin(b) * rr); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2); ctx.fill();   // landing pad for the pursuer
    ctx.restore();
  }
  function drawPlane(x, y, heading, s, color) {   // fixed-wing aircraft
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(s * 1.5, 0);
    ctx.quadraticCurveTo(s * 1.2, -s * 0.22, s * 0.6, -s * 0.2);
    ctx.lineTo(-s * 1.2, -s * 0.12); ctx.lineTo(-s * 1.2, s * 0.12);
    ctx.lineTo(s * 0.6, s * 0.2);
    ctx.quadraticCurveTo(s * 1.2, s * 0.22, s * 1.5, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.45, -s * 0.15); ctx.lineTo(-s * 0.35, -s * 1.35); ctx.lineTo(-s * 0.7, -s * 1.35); ctx.lineTo(-s * 0.25, -s * 0.15);
    ctx.lineTo(-s * 0.25, s * 0.15); ctx.lineTo(-s * 0.7, s * 1.35); ctx.lineTo(-s * 0.35, s * 1.35); ctx.lineTo(s * 0.45, s * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.85, -s * 0.1); ctx.lineTo(-s * 1.2, -s * 0.55); ctx.lineTo(-s * 1.35, -s * 0.55); ctx.lineTo(-s * 1.2, -s * 0.1);
    ctx.lineTo(-s * 1.2, s * 0.1); ctx.lineTo(-s * 1.35, s * 0.55); ctx.lineTo(-s * 1.2, s * 0.55); ctx.lineTo(-s * 0.85, s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawInterceptor(x, y, heading, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    var f = 0.75 + 0.25 * Math.sin(now() * 40);
    ctx.fillStyle = A(C.exhaust, 0.85);
    ctx.beginPath(); ctx.moveTo(-s * 1.15, -s * 0.16); ctx.lineTo(-s * (1.15 + 0.9 * f), 0); ctx.lineTo(-s * 1.15, s * 0.16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(s * 1.4, 0); ctx.quadraticCurveTo(s * 1.0, -s * 0.2, s * 0.7, -s * 0.2);
    ctx.lineTo(-s * 1.15, -s * 0.2); ctx.lineTo(-s * 1.15, s * 0.2); ctx.lineTo(s * 0.7, s * 0.2);
    ctx.quadraticCurveTo(s * 1.0, s * 0.2, s * 1.4, 0); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.6, -s * 0.2); ctx.lineTo(-s * 1.1, -s * 0.6); ctx.lineTo(-s * 1.15, -s * 0.2);
    ctx.moveTo(-s * 0.6, s * 0.2); ctx.lineTo(-s * 1.1, s * 0.6); ctx.lineTo(-s * 1.15, s * 0.2);
    ctx.fill();
    ctx.restore();
  }
  function drawRover(x, y, heading, s, color) {   // ground rover: body, four wheels, sensor mast
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    ctx.fillStyle = A(color, 0.55);
    var wx = [0.55, -0.55], wy = [-0.62, 0.62];
    for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) ctx.fillRect(s * wx[i] - s * 0.28, s * wy[j] - s * 0.16, s * 0.56, s * 0.32);
    ctx.fillStyle = color;
    ctx.fillRect(-s * 0.8, -s * 0.48, s * 1.6, s * 0.96);
    ctx.fillStyle = C.bg;
    ctx.beginPath(); ctx.arc(s * 0.35, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawEvader(e, t, color) {              // white aircraft with a soft halo
    var c = color || C.evader;
    ctx.fillStyle = A(c, 0.1);
    ctx.beginPath(); ctx.arc(e.x, e.y, 13 * S * (1 + 0.12 * Math.sin(t * 4)), 0, Math.PI * 2); ctx.fill();
    drawPlane(e.x, e.y, e.h, 7 * S, c);
  }

  /* =====================================================================
     Scenes. Each has caption {title, venue}, update(dt) -> true when done, draw().
     ===================================================================== */

  /* --- Encirclement guaranteed finite-time capture (IEEE L-CSS 2026) --- */
  function Encircle() {
    var R = region(), n = 6;
    this.caption = { title: 'Encirclement guaranteed finite-time capture against unknown evader strategies', venue: 'IEEE Control Systems Letters, 2026' };
    this.e = spawn(R);
    this.p = [];
    for (var i = 0; i < n; i++) { var q = edgePoint(R); this.p.push({ x: q.x, y: q.y, h: 0, slot: (i / n) * Math.PI * 2, trail: [] }); }
    this.t = 0; this.done = -1; this.rad = 150 * S;
  }
  Encircle.prototype.update = function (dt) {
    var R = region(); this.t += dt;
    if (this.done < 0) wander(this.e, dt, R, 34 * S);
    pushTrail(this.e, 40);
    this.rad = Math.max(16 * S, 150 * S - (this.t > 3.5 ? (this.t - 3.5) * 22 * S : 0));
    var spin = this.t * 0.35, ready = 0;
    for (var i = 0; i < this.p.length; i++) {
      var a = this.p[i];
      var goal = { x: this.e.x + this.rad * Math.cos(a.slot + spin), y: this.e.y + this.rad * Math.sin(a.slot + spin) };
      var h = stepToward(a, goal, 95 * S * dt); if (h) a.h = h;
      pushTrail(a, 70);
      if (dist(a, goal) < 4 * S) ready++;
    }
    if (this.done < 0 && this.rad <= 16 * S && ready === this.p.length) this.done = this.t;
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 22;
  };
  Encircle.prototype.draw = function () {
    var i, a;
    for (i = 0; i < this.p.length; i++) drawTrail(this.p[i], C.main, 1.4 * S);
    var formed = clamp((150 * S - this.rad) / (60 * S), 0, 1);
    if (formed > 0) {
      var order = this.p.slice().sort(function (u, v) { return u.slot - v.slot; });
      ctx.globalAlpha = 0.35 * formed; ctx.strokeStyle = C.soft; ctx.lineWidth = 1; ctx.setLineDash([4 * S, 5 * S]);
      ctx.beginPath(); for (i = 0; i < order.length; i++) { a = order[i]; if (i) ctx.lineTo(a.x, a.y); else ctx.moveTo(a.x, a.y); } ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    drawTrail(this.e, C.evader, 1 * S);
    drawEvader(this.e, this.t);
    for (i = 0; i < this.p.length; i++) { a = this.p[i]; drawQuad(a.x, a.y, a.h, 6.5 * S, C.main); }
    if (this.done >= 0) burst(this.e.x, this.e.y, clamp((this.t - this.done) / 1.4, 0, 1));
  };

  /* --- Heterogeneous pursuit of an active target under sensing constraints (IEEE L-CSS 2025) --- */
  function SensorAttacker() {
    var R = region();
    this.caption = { title: 'Heterogeneous pursuit of an active target under sensing constraints', venue: 'IEEE Control Systems Letters, 2025' };
    this.e = spawn(R);
    this.s = []; this.a = [];
    var q = edgePoint(R); this.s.push({ x: q.x, y: q.y, h: 0, look: 0, ang: rnd(0, 6.28), trail: [] });   // one sensor
    q = edgePoint(R); this.a.push({ x: q.x, y: q.y, h: 0, trail: [] });                                    // one attacker
    this.fov = 0.5; this.range = 190 * S; this.t = 0; this.done = -1; this.seen = false;
  }
  SensorAttacker.prototype.sees = function (s) {
    var d = dist(s, this.e); if (d > this.range) return false;
    return Math.abs(angDiff(Math.atan2(this.e.y - s.y, this.e.x - s.x), s.look)) < this.fov;
  };
  SensorAttacker.prototype.update = function (dt) {
    var R = region(), e = this.e, i, h; this.t += dt;
    if (this.done < 0) {
      var near = null, nd = 1e9;
      for (i = 0; i < this.a.length; i++) { var d = dist(this.a[i], e); if (d < nd) { nd = d; near = this.a[i]; } }
      if (near && nd < 110 * S) e.h += angDiff(Math.atan2(e.y - near.y, e.x - near.x), e.h) * 1.8 * dt;
      wander(e, dt, R, 40 * S);
    }
    pushTrail(e, 40);
    this.seen = false;
    for (i = 0; i < this.s.length; i++) {
      var s = this.s[i]; s.ang += 0.25 * dt * (i ? -1 : 1);
      var goal = { x: clamp(e.x + 140 * S * Math.cos(s.ang), R.x0, R.x1), y: clamp(e.y + 140 * S * Math.sin(s.ang), R.y0, R.y1) };
      h = stepToward(s, goal, 50 * S * dt); if (h) s.h = h;
      s.look += clamp(angDiff(Math.atan2(e.y - s.y, e.x - s.x), s.look), -1.6 * dt, 1.6 * dt);
      pushTrail(s, 50);
      if (this.sees(s)) this.seen = true;
    }
    for (i = 0; i < this.a.length; i++) {
      var a = this.a[i], home = this.s[i % this.s.length];
      var target = this.seen ? e : { x: home.x + 30 * S, y: home.y + 30 * S };
      h = stepToward(a, target, (this.seen ? 80 : 45) * S * dt); if (h) a.h = h;
      pushTrail(a, 70);
      if (this.done < 0 && dist(a, e) < 8 * S) this.done = this.t;
    }
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 22;
  };
  SensorAttacker.prototype.draw = function () {
    var i, s, a, e = this.e;
    for (i = 0; i < this.s.length; i++) {
      s = this.s[i]; var vis = this.sees(s);
      ctx.fillStyle = A(C.soft, vis ? 0.13 : 0.05);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, this.range, s.look - this.fov, s.look + this.fov); ctx.closePath(); ctx.fill();
      if (vis) dashed(s.x, s.y, e.x, e.y, A(C.soft, 0.5));
    }
    for (i = 0; i < this.s.length; i++) drawTrail(this.s[i], C.soft, 1 * S);
    for (i = 0; i < this.a.length; i++) drawTrail(this.a[i], C.main, 1.4 * S);
    drawTrail(e, C.evader, 1 * S);
    drawEvader(e, this.t);
    for (i = 0; i < this.s.length; i++) { s = this.s[i]; drawPlane(s.x, s.y, s.look, 7.5 * S, C.soft); }
    for (i = 0; i < this.a.length; i++) { a = this.a[i]; drawQuad(a.x, a.y, a.h, 6.5 * S, C.main); }
    if (this.done >= 0) burst(e.x, e.y, clamp((this.t - this.done) / 1.4, 0, 1));
  };

  /* --- Impact time and impact angle constrained guidance (IFAC 2022) --- */
  function ImpactAngle() {
    var R = region(), n = 3, i, k;
    this.caption = { title: 'Polynomial based impact time and impact angle constrained guidance', venue: 'IFAC-PapersOnLine, 2022' };
    this.ground = R.y1 - 4 * S;
    this.T = 5.5; this.t = 0; this.m = [];
    var span = R.x1 - R.x0, used = [];
    var launch = { x: R.x0 + span * rnd(0.02, 0.15), y: R.y0 + (R.y1 - R.y0) * rnd(0.02, 0.2) };
    for (i = 0; i < n; i++) {
      var best = null;
      for (k = 0; k < 60 && !best; k++) {
        var tx = R.x0 + span * rnd(0.3, 0.98);
        if (used.some(function (x) { return Math.abs(x - tx) < 60 * S; })) continue;
        var gamma = rnd(60, 130) * Math.PI / 180;           // arrival direction, screen y down
        var p0 = { x: launch.x + rnd(-10, 10) * S, y: launch.y + i * 10 * S }, p3 = { x: tx, y: this.ground };
        var L = Math.max(80 * S, dist(p0, p3) * 0.55), head0 = rnd(-0.6, 0.3);
        var P = [p0, { x: p0.x + Math.cos(head0) * L, y: p0.y + Math.sin(head0) * L },
                 { x: p3.x - Math.cos(gamma) * L * 0.8, y: p3.y - Math.sin(gamma) * L * 0.8 }, p3];
        if (pathClear(P, 8 * S) && clear(p3, 14 * S)) best = { p: P, gamma: gamma, trail: [], x: p0.x, y: p0.y, h: head0 };
      }
      if (best) { this.m.push(best); used.push(best.p[3].x); }
    }
    if (!this.m.length) this.T = 0;
  }
  ImpactAngle.prototype.update = function (dt) {
    this.t += dt;
    var u = clamp(this.t / this.T, 0, 1);
    for (var i = 0; i < this.m.length; i++) {
      var m = this.m[i], q = bez(m.p, u), q2 = bez(m.p, Math.min(1, u + 0.01));
      if (u < 1) { m.h = Math.atan2(q2.y - q.y, q2.x - q.x); m.x = q.x; m.y = q.y; pushTrail(m, 200); }
    }
    return this.t > this.T + (this.m.length ? 2 : 0);
  };
  ImpactAngle.prototype.draw = function () {
    var R = region(), i, m, arrived = this.t >= this.T;
    ctx.strokeStyle = A(C.soft, 0.25); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(R.x0, this.ground); ctx.lineTo(R.x1, this.ground); ctx.stroke();
    for (i = 0; i < this.m.length; i++) {
      m = this.m[i]; var T = m.p[3], len = 46 * S;
      dashed(T.x, T.y, T.x - Math.cos(m.gamma) * len, T.y - Math.sin(m.gamma) * len, A(C.soft, 0.35));
      ctx.strokeStyle = A(C.soft, 0.35);
      ctx.beginPath(); ctx.arc(T.x, T.y, 14 * S, Math.PI, Math.atan2(-Math.sin(m.gamma), -Math.cos(m.gamma)), false); ctx.stroke();
      targetMark(T.x, T.y - 5 * S, arrived ? C.light : A(C.light, 0.8));
    }
    for (i = 0; i < this.m.length; i++) drawTrail(this.m[i], C.main, 1.6 * S);
    for (i = 0; i < this.m.length; i++) { m = this.m[i]; if (!arrived) drawInterceptor(m.x, m.y, m.h, 7 * S, C.main); }
    if (arrived) for (i = 0; i < this.m.length; i++) burst(this.m[i].p[3].x, this.m[i].p[3].y - 4 * S, clamp((this.t - this.T) / 1.4, 0, 1));
  };

  /* --- Mutual support by sensor-attacker team for a passive target (IEEE OJCS 2025) --- */
  function MutualSupport() {
    var R = region();
    this.caption = { title: 'Mutual support by sensor–attacker team for a passive target', venue: 'IEEE Open Journal of Control Systems, 2025' };
    this.T = spawn(R, 150 * S); this.T.trail = [];        // passive (stationary) target
    this.threat = 70 * S;                                  // target's defended zone the sensor stays outside
    var q = edgePoint(R);
    this.s = { x: q.x, y: q.y, h: 0, look: 0, orb: Math.atan2(q.y - this.T.y, q.x - this.T.x), trail: [] };
    q = edgePoint(R);
    this.a = { x: q.x, y: q.y, h: 0, trail: [] };
    this.fov = 0.42; this.range = 210 * S; this.t = 0; this.done = -1; this.seen = false;
  }
  MutualSupport.prototype.update = function (dt) {
    var R = region(), s = this.s, a = this.a, T = this.T, h; this.t += dt;
    s.orb += 0.35 * dt;                                    // sensor orbits outside the defended zone
    var rOrb = this.threat + 60 * S + 30 * S * Math.sin(this.t * 0.7);
    var goal = { x: clamp(T.x + rOrb * Math.cos(s.orb), R.x0, R.x1), y: clamp(T.y + rOrb * Math.sin(s.orb), R.y0, R.y1) };
    h = stepToward(s, goal, 60 * S * dt); if (h) s.h = h;
    s.look += clamp(angDiff(Math.atan2(T.y - s.y, T.x - s.x), s.look), -1.4 * dt, 1.4 * dt);
    pushTrail(s, 60);
    var d = dist(s, T);
    this.seen = d < this.range && Math.abs(angDiff(Math.atan2(T.y - s.y, T.x - s.x), s.look)) < this.fov;
    // attacker advances only with sensor support; otherwise it holds near the sensor
    var target = this.seen && this.t > 1.5 ? T : { x: s.x - 26 * S * Math.cos(s.h), y: s.y - 26 * S * Math.sin(s.h) };
    h = stepToward(a, target, (this.seen ? 70 : 55) * S * dt); if (h) a.h = h;
    pushTrail(a, 80);
    if (this.done < 0 && dist(a, T) < 8 * S) this.done = this.t;
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 20;
  };
  MutualSupport.prototype.draw = function () {
    var s = this.s, a = this.a, T = this.T;
    ctx.strokeStyle = A(C.soft, 0.28); ctx.lineWidth = 1; ctx.setLineDash([2 * S, 5 * S]);
    ctx.beginPath(); ctx.arc(T.x, T.y, this.threat, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = A(C.soft, this.seen ? 0.13 : 0.05);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, this.range, s.look - this.fov, s.look + this.fov); ctx.closePath(); ctx.fill();
    if (this.seen) dashed(s.x, s.y, T.x, T.y, A(C.soft, 0.5));
    dashed(s.x, s.y, a.x, a.y, A(C.main, 0.35));          // the support link between the pair
    drawTrail(s, C.soft, 1 * S); drawTrail(a, C.main, 1.4 * S);
    if (this.done < 0) {
      ctx.fillStyle = A(C.evader, 0.12);
      ctx.beginPath(); ctx.arc(T.x, T.y, 11 * S * (1 + 0.15 * Math.sin(this.t * 3)), 0, Math.PI * 2); ctx.fill();
      targetMark(T.x, T.y, C.evader);
    }
    drawPlane(s.x, s.y, s.look, 7.5 * S, C.soft);
    drawQuad(a.x, a.y, a.h, 6.5 * S, C.main);
    if (this.done >= 0) burst(T.x, T.y, clamp((this.t - this.done) / 1.4, 0, 1));
  };

  /* --- Apollonius circle for an attacker under proportional navigation (AIAA SciTech 2027) --- */
  function Apollonius() {
    var R = region(), k;
    this.caption = { title: 'Apollonius circle equivalent for a higher-order attacker under proportional navigation', venue: 'AIAA SciTech Forum, 2027' };
    this.vt = 34 * S; this.vp = 72 * S; this.N = 3.5;
    for (k = 0; k < 60; k++) {                             // target flies straight on a path clear of the photo
      var t0 = spawn(R, 40 * S), hd = rnd(0, 6.28), ok = true;
      for (var u = 0; u <= 7; u += 0.5) {
        var q = { x: t0.x + Math.cos(hd) * this.vt * u, y: t0.y + Math.sin(hd) * this.vt * u };
        if (!clear(q, 16 * S) || !inside(q, R, 10 * S)) { ok = false; break; }
      }
      if (ok) break;
    }
    this.e = { x: t0.x, y: t0.y, h: hd, trail: [] };
    var p0 = edgePoint(R);
    for (k = 0; k < 30 && dist(p0, this.e) < 180 * S; k++) p0 = edgePoint(R);
    var lam = Math.atan2(this.e.y - p0.y, this.e.x - p0.x);
    this.p = { x: p0.x, y: p0.y, h: lam + pick([-1, 1]) * rnd(0.6, 1.0), lam: lam, trail: [] };
    this.t = 0; this.done = -1;
  }
  Apollonius.prototype.update = function (dt) {
    var e = this.e, p = this.p; this.t += dt;
    if (this.done < 0) {
      e.x += Math.cos(e.h) * this.vt * dt; e.y += Math.sin(e.h) * this.vt * dt;
      var lam = Math.atan2(e.y - p.y, e.x - p.x);
      var lamDot = angDiff(lam, p.lam) / Math.max(dt, 1e-3); p.lam = lam;
      p.h += clamp(this.N * lamDot * dt, -2.2 * dt, 2.2 * dt);
      p.x += Math.cos(p.h) * this.vp * dt; p.y += Math.sin(p.h) * this.vp * dt;
      if (dist(p, e) < 8 * S) this.done = this.t;
    }
    pushTrail(e, 60); pushTrail(p, 160);
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 16;
  };
  Apollonius.prototype.draw = function () {
    var e = this.e, p = this.p, k = this.vt / this.vp, k2 = k * k;
    if (this.done < 0) {
      // Apollonius circle: points the target and attacker reach at the same time
      var cx = (e.x - k2 * p.x) / (1 - k2), cy = (e.y - k2 * p.y) / (1 - k2), rr = k * dist(e, p) / (1 - k2);
      ctx.strokeStyle = A(C.soft, 0.4); ctx.lineWidth = 1.2; ctx.setLineDash([5 * S, 5 * S]);
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = A(C.soft, 0.06); ctx.fill();
      dashed(e.x, e.y, e.x + Math.cos(e.h) * 200 * S, e.y + Math.sin(e.h) * 200 * S, A(C.evader, 0.25));
      dashed(p.x, p.y, e.x, e.y, A(C.main, 0.3));         // line of sight
    }
    drawTrail(p, C.main, 1.6 * S); drawTrail(e, C.evader, 1 * S);
    if (this.done < 0) { drawEvader(e, this.t); drawInterceptor(p.x, p.y, p.h, 7 * S, C.main); }
    else burst(e.x, e.y, clamp((this.t - this.done) / 1.4, 0, 1));
  };

  /* --- Optimal hiding with partial information of the seeker's route (IEEE CDC 2026) ---
     Follows the paper's setup: a finite set of candidate hiding locations (the six-point
     example of Fig. 4) and a seeker that starts at the origin O and visits them one by one
     along a route of straight legs. The treasure is found the moment the seeker reaches its
     location; the payoff is the seeker's cumulative travel distance. After the first visit
     the route prefix is revealed, and the hider may switch the treasure once to an unvisited
     location at a cost c if that is expected to pay off. */
  function Hiding() {
    var R = region(), i, k;
    this.caption = { title: 'Optimal hiding with partial information of the seeker’s route', venue: 'IEEE Conference on Decision and Control, 2026' };
    var P = [[0, 0], [1, 1], [2, 2], [2, 1], [5, 1], [3, 5], [5, 3]];   // O, p1..p6 (paper, Fig. 4)
    this.P = P;
    var x0 = R.x0 + 16 * S, x1 = OB ? Math.min(R.x1, OB.x - OB.r - 12 * S) : R.x1 - 16 * S;
    if (x1 - x0 < 170 * S) x1 = R.x1 - 16 * S;
    var y0 = R.y0 + 22 * S, y1 = R.y1 - 8 * S;
    var sc = Math.min((x1 - x0) / 5, (y1 - y0) / 5);
    this.sc = sc;
    this.pts = P.map(function (p) { return { x: x0 + p[0] * sc, y: y1 - p[1] * sc }; });
    function d(a, b) { return Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]); }
    function cum(route, loc) {                               // A(j,i): distance travelled until loc is visited
      var s = 0, prev = 0;
      for (var q = 0; q < route.length; q++) { s += d(prev, route[q]); prev = route[q]; if (route[q] === loc) return s; }
      return s;
    }
    var pool = [];                                           // the seeker's route support: short routes
    for (k = 0; k < 400; k++) {
      var r = [1, 2, 3, 4, 5, 6];
      for (i = r.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), tmp = r[i]; r[i] = r[j]; r[j] = tmp; }
      pool.push({ r: r, len: cum(r, r[5]) });
    }
    pool.sort(function (a, b) { return a.len - b.len; });
    pool = pool.slice(0, 40);
    this.route = pick(pool).r;
    var w = [0], tot = 0;                                    // hider's mixed strategy: favour spots found late
    for (i = 1; i <= 6; i++) {
      var m = 0; pool.forEach(function (p) { m += cum(p.r, i); }); m /= pool.length;
      w.push(m * m); tot += m * m;
    }
    var u = Math.random() * tot; this.hide = 1;
    for (i = 1; i <= 6; i++) { u -= w[i]; if (u <= 0) { this.hide = i; break; } }
    // reveal after the first visit: should the hider switch (cost c)?
    this.c = 1; this.switchTo = -1;
    var first = this.route[0], self = this;
    if (this.hide !== first) {
      var cons = pool.filter(function (p) { return p.r[0] === first; });
      if (!cons.length) cons = [{ r: this.route }];
      var best = this.hide, bestV = -1e9;
      for (i = 1; i <= 6; i++) {
        if (i === first) continue;
        var ev = 0; cons.forEach(function (p) { ev += cum(p.r, i); }); ev /= cons.length;
        var val = ev - (i === self.hide ? 0 : self.c);
        if (val > bestV + 1e-9) { bestV = val; best = i; }
      }
      if (best !== this.hide) this.switchTo = best;
    }
    this.vs = 1.5;                                           // seeker speed (units/s; the paper's payoff is distance)
    this.seeker = { x: this.pts[0].x, y: this.pts[0].y, h: 0, trail: [] };
    this.leg = 0; this.from = 0; this.dist = 0; this.visited = []; this.dwell = 0.6;
    this.revealT = -1; this.switchT = -1; this.t = 0; this.done = -1;
  }
  Hiding.prototype.update = function (dt) {
    this.t += dt;
    if (this.done >= 0) return this.t - this.done > 2.4;
    if (this.dwell > 0) { this.dwell -= dt; return false; }
    var sk = this.seeker, to = this.route[this.leg], T = this.pts[to];
    var step = this.vs * this.sc * dt, h = stepToward(sk, T, step);
    if (h) sk.h = h;
    pushTrail(sk, 2000);
    this.dist = this.travelled() + dist(this.pts[this.from], sk) / this.sc;
    if (dist(sk, T) < 0.5) {                                 // arrived at a location
      this.visited.push(to); this.from = to; this.dist = this.travelled();
      if (to === this.hide) { this.done = this.t; return false; }
      if (this.leg === 0) {                                  // prefix revealed
        this.revealT = this.t;
        if (this.switchTo > 0) { this.oldHide = this.hide; this.hide = this.switchTo; this.switchT = this.t + 0.5; }
      }
      this.leg++; this.dwell = this.leg === 1 ? 1.2 : 0.3;
      if (this.leg >= this.route.length) this.done = this.t;
    }
    return this.t > 30;
  };
  Hiding.prototype.travelled = function () {                // distance along completed legs, in paper units
    var s = 0, prev = 0, P = this.P;
    for (var q = 0; q < this.visited.length; q++) { var v = this.visited[q]; s += Math.hypot(P[prev][0] - P[v][0], P[prev][1] - P[v][1]); prev = v; }
    return s;
  };
  Hiding.prototype.draw = function () {
    var i, p, sk = this.seeker, fs = Math.round(10 * Math.max(1, S));
    ctx.font = '500 ' + fs + 'px Inter, "Segoe UI", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    // origin
    p = this.pts[0];
    ctx.strokeStyle = A(C.soft, 0.6); ctx.lineWidth = 1.2; ctx.strokeRect(p.x - 4 * S, p.y - 4 * S, 8 * S, 8 * S);
    ctx.fillStyle = A(C.soft, 0.6); ctx.fillText('O', p.x + 8 * S, p.y + 6 * S);
    // seeker's path so far
    if (sk.trail.length > 1) {
      ctx.strokeStyle = A(C.main, 0.75); ctx.lineWidth = 1.6 * S;
      ctx.beginPath(); ctx.moveTo(sk.trail[0].x, sk.trail[0].y);
      for (i = 1; i < sk.trail.length; i++) ctx.lineTo(sk.trail[i].x, sk.trail[i].y);
      ctx.stroke();
    }
    // candidate locations: open rings; visited ones filled
    for (i = 1; i < this.pts.length; i++) {
      p = this.pts[i]; var vis = this.visited.indexOf(i) >= 0;
      ctx.lineWidth = 1.3; ctx.strokeStyle = vis ? A(C.main, 0.9) : A(C.soft, 0.55);
      ctx.fillStyle = vis ? A(C.main, 0.35) : A(C.soft, 0.06);
      ctx.beginPath(); ctx.arc(p.x, p.y, 7 * S, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = A(C.soft, vis ? 0.45 : 0.7); ctx.fillText(String(i), p.x + 10 * S, p.y - 9 * S);
    }
    // reveal of the route prefix (first location visited)
    if (this.revealT >= 0) {
      var rp = this.pts[this.route[0]], ra = clamp(1 - (this.t - this.revealT) / 2.5, 0, 1);
      if (ra > 0) {
        ctx.strokeStyle = A(C.light, 0.8 * ra); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(rp.x, rp.y, (10 + 10 * (1 - ra)) * S, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = A(C.light, 0.85 * ra); ctx.fillText('prefix revealed', rp.x + 12 * S, rp.y + 10 * S);
      }
    }
    // treasure (the hider's choice), with the one-time switch
    var tp = this.pts[this.hide], ta = 1;
    if (this.switchT >= 0) {
      var op = this.pts[this.oldHide], k = clamp((this.t - (this.switchT - 0.5)) / 1.0, 0, 1);
      var sa = clamp(1 - (this.t - this.switchT - 1.5) / 1.5, 0, 1);
      if (sa > 0) {                                          // switch arrow and cost label
        dashed(op.x, op.y, op.x + (tp.x - op.x) * k, op.y + (tp.y - op.y) * k, A(C.evader, 0.55 * sa));
        ctx.fillStyle = A(C.evader, 0.8 * sa);
        ctx.fillText('switch (cost c)', (op.x + tp.x) / 2 + 8 * S, (op.y + tp.y) / 2 - 8 * S);
      }
      if (k < 1) { drawTreasure(op.x, op.y, 1 - k, this.t); ta = k; }
    }
    if (this.done < 0 || this.visited[this.visited.length - 1] !== this.hide) drawTreasure(tp.x, tp.y, ta, this.t);
    // seeker and its running distance
    drawQuad(sk.x, sk.y, sk.h, 6.5 * S, C.main);
    ctx.fillStyle = A(C.main, 0.9);
    ctx.fillText('distance ' + this.dist.toFixed(2), sk.x + 12 * S, sk.y + 12 * S);
    if (this.done >= 0) {
      burst(tp.x, tp.y, clamp((this.t - this.done) / 1.4, 0, 1));
      ctx.fillStyle = A(C.light, 0.9);
      ctx.fillText('found', tp.x + 12 * S, tp.y + 2 * S);
    }
  };
  function drawTreasure(x, y, a, t) {                        // the hidden treasure: a small glowing star
    if (a <= 0) return;
    var s = 5 * S, k;
    ctx.globalAlpha = a * 0.25; ctx.fillStyle = C.evader;
    ctx.beginPath(); ctx.arc(x, y, s * (2.2 + 0.3 * Math.sin(t * 4)), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = a; ctx.beginPath();
    for (k = 0; k < 10; k++) {
      var r = k % 2 ? s * 0.45 : s, ang = -Math.PI / 2 + k * Math.PI / 5;
      if (k) ctx.lineTo(x + r * Math.cos(ang), y + r * Math.sin(ang)); else ctx.moveTo(x + r * Math.cos(ang), y + r * Math.sin(ang));
    }
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }

  /* --- Heterogeneous pursuit of multiple translating targets (IEEE CCTA 2025) ---
     Targets all translate in the +x direction at the same constant speed. The
     heterogeneous pursuer assembly is a carrier vehicle with a faster pursuer on
     board. The carrier sweeps the area in a lawnmower (boustrophedon) pattern; each
     target has an elliptical neighbourhood, and when the carrier enters it the fast
     pursuer is released, intercepts that target and returns to dock on the carrier. */
  function MultiTarget() {
    var R = region(), k, n = 4;
    this.caption = { title: 'Heterogeneous pursuit of multiple translating targets', venue: 'IEEE Conference on Control Technology and Applications, 2025' };
    this.vt = 9 * S; this.vc = 72 * S; this.vp = 110 * S;
    this.ea = 64 * S; this.eb = 40 * S;                    // ellipse neighbourhood (semi-axes), leaning ahead of the target
    var xR = OB ? Math.max(R.x0 + 200 * S, OB.x - OB.r - 70 * S) : R.x1 - 70 * S;
    var yT = R.y0 + 10 * S, yB = R.y1 - 10 * S;
    this.tg = [];
    for (k = 0; k < 400 && this.tg.length < n; k++) {      // a spread-out formation, clear of the photo
      var c = { x: rnd(R.x0 + 10 * S, R.x0 + (xR - R.x0) * 0.55), y: rnd(yT + 10 * S, yB - 10 * S) };
      if (!clear(c, 60 * S)) continue;
      if (this.tg.every(function (o) { return dist(o, c) > 75 * S; })) this.tg.push({ x: c.x, y: c.y, h: 0, trail: [], caught: -1 });
    }
    // Lawnmower in the targets' frame (which drifts at +vt): horizontal legs across the
    // formation, rows spaced so every ellipse is crossed, then back again (ping-pong).
    var fxL = Math.min.apply(null, this.tg.map(function (g) { return g.x; })) - 24 * S;
    var fxR = Math.max.apply(null, this.tg.map(function (g) { return g.x; })) + this.ea * 0.35 + 24 * S;
    var wps = [], y = yT, right = true, step = this.eb * 1.7;
    while (y <= yB + 1) { wps.push({ x: right ? fxL : fxR, y: y }, { x: right ? fxR : fxL, y: y }); y += step; right = !right; }
    this.wps = wps.concat(wps.slice(0, -1).reverse()); this.wi = 1;
    this.carrier = { x: wps[0].x, y: wps[0].y, h: 0, trail: [] };
    this.p = { x: this.carrier.x, y: this.carrier.y, h: 0, trail: [], mode: 'docked', tgt: null };
    this.t = 0; this.done = -1;
  }
  MultiTarget.prototype.ell = function (g) { return { x: g.x + this.ea * 0.35, y: g.y }; };
  MultiTarget.prototype.inEll = function (pt, g) {
    var c = this.ell(g), u = (pt.x - c.x) / this.ea, v = (pt.y - c.y) / this.eb;
    return u * u + v * v <= 1;
  };
  MultiTarget.prototype.aim = function (p, g) {             // lead point for a target moving at +vt along x
    var rx = g.x - p.x, ry = g.y - p.y, vx = this.vt;
    var a = vx * vx - this.vp * this.vp, b = 2 * rx * vx, c = rx * rx + ry * ry;
    var disc = b * b - 4 * a * c, tt = 0;
    if (disc >= 0) { var t1 = (-b - Math.sqrt(disc)) / (2 * a), t2 = (-b + Math.sqrt(disc)) / (2 * a); tt = Math.max(0, Math.max(t1, t2)); }
    return { x: g.x + vx * tt, y: g.y };
  };
  MultiTarget.prototype.update = function (dt) {
    var i, h, c = this.carrier, p = this.p, live = 0; this.t += dt;
    for (i = 0; i < this.tg.length; i++) {                  // targets translate in +x
      var g = this.tg[i]; if (g.caught >= 0) continue;
      g.x += this.vt * dt; pushTrail(g, 70); live++;
    }
    var ox = this.vt * this.t, wp0 = this.wps[this.wi];     // carrier: lawnmower sweep in the moving frame
    var cf = { x: c.x - ox, y: c.y }, px = c.x, py = c.y;
    stepToward(cf, wp0, this.vc * dt);
    c.x = cf.x + ox; c.y = cf.y;
    if (Math.hypot(c.x - px, c.y - py) > 1e-3) c.h = Math.atan2(c.y - py, c.x - px);
    if (dist(cf, wp0) < 0.5) this.wi = (this.wi + 1) % this.wps.length;
    pushTrail(c, 900);
    if (p.mode === 'docked') {
      p.x = c.x; p.y = c.y; p.h = c.h;
      for (i = 0; i < this.tg.length; i++) {
        if (this.tg[i].caught < 0 && this.inEll(c, this.tg[i])) { p.mode = 'out'; p.tgt = this.tg[i]; p.trail = []; break; }
      }
    } else if (p.mode === 'out') {
      var ip = this.aim(p, p.tgt);
      h = stepToward(p, ip, this.vp * dt); if (h) p.h = h;
      p.ip = ip; pushTrail(p, 120);
      if (dist(p, p.tgt) < 8 * S) { p.tgt.caught = this.t; p.mode = 'back'; }
    } else {                                                 // return and dock
      h = stepToward(p, c, this.vp * dt); if (h) p.h = h;
      pushTrail(p, 120);
      if (dist(p, c) < 3 * S) { p.mode = 'docked'; p.tgt = null; }
    }
    if (live === 0 && p.mode === 'docked' && this.done < 0) this.done = this.t;
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 34;
  };
  MultiTarget.prototype.draw = function () {
    var i, g, c = this.carrier, p = this.p;
    // planned lawnmower path ahead of the carrier
    ctx.strokeStyle = A(C.soft, 0.14); ctx.lineWidth = 1; ctx.setLineDash([2 * S, 5 * S]);
    ctx.beginPath(); ctx.moveTo(c.x, c.y);
    var ox = this.vt * this.t;
    for (i = 0; i < 6; i++) { var w = this.wps[(this.wi + i) % this.wps.length]; ctx.lineTo(w.x + ox, w.y); }
    ctx.stroke(); ctx.setLineDash([]);
    drawTrail(c, C.soft, 1 * S);
    for (i = 0; i < this.tg.length; i++) {                  // ellipse neighbourhoods and direction of travel
      g = this.tg[i]; if (g.caught >= 0) continue;
      var e = this.ell(g), active = p.tgt === g;
      ctx.strokeStyle = A(C.soft, active ? 0.55 : 0.25); ctx.fillStyle = A(C.soft, active ? 0.08 : 0.03);
      ctx.setLineDash(active ? [] : [3 * S, 4 * S]);
      ctx.beginPath(); ctx.ellipse(e.x, e.y, this.ea, this.eb, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (p.mode === 'out' && p.ip) dashed(p.x, p.y, p.ip.x, p.ip.y, A(C.main, 0.35));
    for (i = 0; i < this.tg.length; i++) {
      g = this.tg[i];
      if (g.caught >= 0) { burst(g.x, g.y, clamp((this.t - g.caught) / 1.4, 0, 1)); continue; }
      drawTrail(g, C.evader, 1 * S);
      drawEvader(g, this.t);
    }
    drawHex(c.x, c.y, c.h, 10 * S, C.soft);                  // carrier: hexacopter (can make the sharp lawnmower turns)
    if (p.mode !== 'docked') { drawTrail(p, C.main, 1.5 * S); drawQuad(p.x, p.y, p.h, 6 * S, C.main); }
    else drawQuad(c.x, c.y, c.h, 4.2 * S, C.main);           // pursuer riding on the carrier
  };

  /* --- Quaternion-based 3D impact angle guidance (Aerospace Science and Technology 2024) --- */
  function Guidance3D() {
    var R = region(), i;
    this.caption = { title: 'Quaternion-based non-singular nonlinear impact angle guidance for 3D engagements', venue: 'Aerospace Science and Technology, 2024' };
    this.g = Math.min(95 * S, H * 0.2);
    var left = OB ? OB.x - OB.r - this.g * 1.05 : (R.x0 + R.x1) / 2;
    this.cx = clamp(left, R.x0 + this.g * 1.1, R.x1 - this.g * 1.1);
    this.cy = H * 0.66; this.az0 = rnd(0, 6.28);
    this.tgt = { x: rnd(-0.3, 0.3), y: rnd(-0.3, 0.3), z: 0 };
    this.T = 6; this.t = 0; this.m = [];
    for (i = 0; i < 2; i++) {
      var a0 = rnd(0, 6.28), p0 = { x: 1.1 * Math.cos(a0), y: 1.1 * Math.sin(a0), z: rnd(1.0, 1.3) };
      var az = rnd(0, 6.28), el = rnd(0.7, 1.2);           // required arrival azimuth and elevation
      var dImp = { x: Math.cos(el) * Math.cos(az), y: Math.cos(el) * Math.sin(az), z: -Math.sin(el) };
      var L = 0.9, d0 = { x: -Math.cos(a0) * 0.5, y: -Math.sin(a0) * 0.5, z: 0.6 };
      var T = this.tgt;
      this.m.push({ P: [p0, { x: p0.x + d0.x * L, y: p0.y + d0.y * L, z: p0.z + d0.z * L },
                        { x: T.x - dImp.x * L, y: T.y - dImp.y * L, z: T.z - dImp.z * L }, T],
                    dImp: dImp, trail: [], shadow: [] });
    }
  }
  Guidance3D.prototype.proj = function (p) {
    var a = this.az0 + this.t * 0.12, c = Math.cos(a), s = Math.sin(a);
    var xr = p.x * c - p.y * s, yr = p.x * s + p.y * c;
    return { x: this.cx + (xr - yr) * 0.866 * this.g, y: this.cy + (xr + yr) * 0.42 * this.g - p.z * this.g };
  };
  function bez3(P, u) {
    var v = 1 - u, b = [v*v*v, 3*v*v*u, 3*v*u*u, u*u*u];
    return { x: b[0]*P[0].x + b[1]*P[1].x + b[2]*P[2].x + b[3]*P[3].x,
             y: b[0]*P[0].y + b[1]*P[1].y + b[2]*P[2].y + b[3]*P[3].y,
             z: b[0]*P[0].z + b[1]*P[1].z + b[2]*P[2].z + b[3]*P[3].z };
  }
  Guidance3D.prototype.update = function (dt) { this.t += dt; return this.t > this.T + 2; };
  Guidance3D.prototype.draw = function () {
    var i, k, self = this, u = clamp(this.t / this.T, 0, 1), arrived = this.t >= this.T;
    ctx.strokeStyle = A(C.soft, 0.16); ctx.lineWidth = 1;   // ground grid
    for (k = -4; k <= 4; k++) {
      var a = this.proj({ x: k / 4, y: -1, z: 0 }), b = this.proj({ x: k / 4, y: 1, z: 0 });
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      a = this.proj({ x: -1, y: k / 4, z: 0 }); b = this.proj({ x: 1, y: k / 4, z: 0 });
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    var Tp = this.proj(this.tgt);
    for (i = 0; i < this.m.length; i++) {
      var m = this.m[i], d = m.dImp, q0 = this.proj({ x: this.tgt.x - d.x * 0.5, y: this.tgt.y - d.y * 0.5, z: -d.z * 0.5 });
      dashed(Tp.x, Tp.y, q0.x, q0.y, A(C.soft, 0.4));      // required 3D approach direction
      var sh = [], tr = [];
      for (k = 0; k <= 40; k++) {
        var uu = u * k / 40, p = bez3(m.P, uu);
        tr.push(this.proj(p)); sh.push(this.proj({ x: p.x, y: p.y, z: 0 }));
      }
      ctx.strokeStyle = A(C.main, 0.22); ctx.setLineDash([2 * S, 4 * S]);   // ground shadow of the path
      ctx.beginPath(); sh.forEach(function (pt, j) { if (j) ctx.lineTo(pt.x, pt.y); else ctx.moveTo(pt.x, pt.y); }); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = A(C.main, 0.7); ctx.lineWidth = 1.6 * S;
      ctx.beginPath(); tr.forEach(function (pt, j) { if (j) ctx.lineTo(pt.x, pt.y); else ctx.moveTo(pt.x, pt.y); }); ctx.stroke();
      if (!arrived) {
        var cur = tr[tr.length - 1], prev = this.proj(bez3(m.P, Math.max(0, u - 0.01))), gp = sh[sh.length - 1];
        ctx.strokeStyle = A(C.soft, 0.25); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cur.x, cur.y); ctx.lineTo(gp.x, gp.y); ctx.stroke();      // altitude line
        drawInterceptor(cur.x, cur.y, Math.atan2(cur.y - prev.y, cur.x - prev.x), 7 * S, C.main);
      }
    }
    targetMark(Tp.x, Tp.y, arrived ? C.light : C.evader);
    if (arrived) burst(Tp.x, Tp.y, clamp((this.t - this.T) / 1.4, 0, 1));
  };

  /* --- 3D guidance with terminal and field-of-view constraints (JAIS 2025) ---
     The interceptor homes on a moving ground vehicle. Its seeker can only see inside
     a cone, so the commanded look angle (heading minus line of sight) is shaped to
     shrink as range closes and is always kept inside the field of view. */
  function FieldOfView() {
    var R = region(), k;
    this.caption = { title: 'Polynomial-shaping-based 3D guidance with terminal and field-of-view constraints', venue: 'Journal of Aerospace Information Systems, 2025' };
    this.ground = R.y1 - 6 * S; this.fov = 0.7; this.vp = 70 * S; this.vt = 20 * S;
    var span = R.x1 - R.x0, g = null, dir = 1;
    for (k = 0; k < 60 && !g; k++) {                          // target start: on the ground, clear of the photo
      var c = { x: R.x0 + span * rnd(0.35, 0.85), y: this.ground };
      dir = pick([-1, 1]);
      var ok = true;
      for (var u = 0; u <= 7; u += 0.5) if (!clear({ x: c.x + dir * this.vt * u, y: c.y }, 10 * S)) { ok = false; break; }
      if (ok) g = c;
    }
    g = g || { x: R.x0 + span * 0.5, y: this.ground };
    this.tg = { x: g.x, y: g.y, h: dir > 0 ? 0 : Math.PI, dir: dir, trail: [] };
    var p0 = { x: R.x0 + span * rnd(0.02, 0.2), y: R.y0 + (R.y1 - R.y0) * rnd(0.0, 0.2) };
    var lam = Math.atan2(this.tg.y - p0.y, this.tg.x - p0.x);
    this.sig0 = pick([-1, 1]) * rnd(0.45, 0.6);              // initial look angle, inside the cone
    this.m = { x: p0.x, y: p0.y, h: lam + this.sig0, trail: [] };
    this.r0 = dist(this.m, this.tg); this.t = 0; this.done = -1;
  }
  FieldOfView.prototype.update = function (dt) {
    var R = region(), g = this.tg, m = this.m; this.t += dt;
    if (this.done < 0) {
      g.x += g.dir * this.vt * dt;
      if (g.x < R.x0 + 20 * S || g.x > R.x1 - 20 * S || !clear(g, 10 * S)) { g.dir *= -1; g.h = g.dir > 0 ? 0 : Math.PI; }
      pushTrail(g, 70);
      var r = dist(m, g), lam = Math.atan2(g.y - m.y, g.x - m.x);
      var shape = clamp(r / this.r0, 0, 1);                   // look angle shrinks smoothly with range
      var sigCmd = this.sig0 * shape * shape * (3 - 2 * shape);
      var want = lam + clamp(sigCmd, -this.fov * 0.9, this.fov * 0.9);
      m.h += clamp(angDiff(want, m.h), -2.4 * dt, 2.4 * dt);
      var look = angDiff(m.h, lam);                           // hard limit: never let the target leave the cone
      if (Math.abs(look) > this.fov * 0.95) m.h = lam + Math.sign(look) * this.fov * 0.95;
      m.x += Math.cos(m.h) * this.vp * dt; m.y += Math.sin(m.h) * this.vp * dt;
      pushTrail(m, 240);
      if (r < 8 * S) this.done = this.t;
    }
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 16;
  };
  FieldOfView.prototype.draw = function () {
    var R = region(), m = this.m, g = this.tg;
    ctx.strokeStyle = A(C.soft, 0.25); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(R.x0, this.ground + 6 * S); ctx.lineTo(R.x1, this.ground + 6 * S); ctx.stroke();
    if (this.done < 0) {
      var range = Math.max(60 * S, dist(m, g) * 1.2);
      ctx.fillStyle = A(C.soft, 0.1); ctx.strokeStyle = A(C.soft, 0.4);
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.arc(m.x, m.y, range, m.h - this.fov, m.h + this.fov); ctx.closePath(); ctx.fill(); ctx.stroke();
      dashed(m.x, m.y, g.x, g.y, A(C.light, 0.5));            // line of sight
      var los = Math.atan2(g.y - m.y, g.x - m.x), d = angDiff(los, m.h);
      ctx.strokeStyle = A(C.light, 0.7); ctx.lineWidth = 1.2;  // look angle
      ctx.beginPath(); ctx.arc(m.x, m.y, 22 * S, Math.min(m.h, m.h + d), Math.max(m.h, m.h + d)); ctx.stroke();
    }
    drawTrail(g, C.evader, 1 * S);
    drawTrail(m, C.main, 1.6 * S);
    if (this.done < 0) {
      drawRover(g.x, g.y, g.h, 7 * S, C.evader);
      drawInterceptor(m.x, m.y, m.h, 7.5 * S, C.main);
    } else burst(g.x, g.y, clamp((this.t - this.done) / 1.4, 0, 1));
  };

  /* ---------- caption: paper title and venue, top right ---------- */
  function wrap(text, maxW) {
    var words = text.split(' '), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var tryLine = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(tryLine).width > maxW && line) { lines.push(line); line = words[i]; } else line = tryLine;
    }
    if (line) lines.push(line);
    return lines;
  }
  function drawCaption(cap, alpha) {
    var fs = Math.round(11 * Math.max(1, S)), maxW = Math.min(W * 0.86, 420), x = W - 22, y = TOP + 10, i;
    ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.globalAlpha = alpha;
    ctx.font = 'italic 500 ' + fs + 'px Inter, "Segoe UI", sans-serif';
    var lines = wrap(cap.title, maxW);
    ctx.fillStyle = A(C.soft, 0.62);
    for (i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + i * (fs + 3));
    ctx.font = '500 ' + (fs - 1) + 'px Inter, "Segoe UI", sans-serif';
    ctx.fillStyle = A(C.soft, 0.4);
    ctx.fillText(cap.venue, x, y + lines.length * (fs + 3) + 1);
    ctx.globalAlpha = 1;
  }

  /* ---------- loop: shuffled playlist, never the same scene twice in a row ---------- */
  var SCENES = [Encircle, SensorAttacker, ImpactAngle, MutualSupport, Apollonius, Hiding, MultiTarget, Guidance3D, FieldOfView];
  var bag = [], lastScene = null, scene = null, fade = 0, last = 0, running = false, visible = true;

  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function next() {
    resize(); readColors();
    if (!bag.length) {
      bag = shuffle(SCENES.slice());
      if (bag.length > 1 && bag[bag.length - 1] === lastScene) bag.unshift(bag.pop());
    }
    var Scene = bag.pop(); lastScene = Scene;
    scene = new Scene(); fade = 0;
  }

  function frame(t) {
    if (!running) return;
    var dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    if (scene.update(dt)) next();
    fade = Math.min(1, fade + dt * 1.5);

    ctx.globalAlpha = 1;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = fade; scene.draw(); ctx.globalAlpha = 1;

    if (W >= 760) {                                       // keep the text column calm
      var edge = Math.min(W, TX + 50 * S), g = ctx.createLinearGradient(0, 0, edge, 0);
      g.addColorStop(0, A(C.bg, 0.8));
      g.addColorStop(clamp((TX - 120 * S) / edge, 0, 1), A(C.bg, 0.6));
      g.addColorStop(1, A(C.bg, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, edge, H);
    } else {
      ctx.fillStyle = A(C.bg, 0.45); ctx.fillRect(0, 0, W, H);
    }
    drawCaption(scene.caption, fade);
    requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = 0; requestAnimationFrame(frame); }
  function stop() { running = false; }

  readColors(); resize(); next();
  if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(mount);
  else window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; visible ? start() : stop(); }).observe(mount);
  }
  start();
})();
