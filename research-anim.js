/* Hero background animation drawn from Prajakta Surve's research.
   Vehicles: gold quadcopters (pursuers/attackers), pale surveillance aircraft
   (sensors), a white aircraft (the evader) and gold interceptors.
   Three scenes cycle in the banner:
     1. Cooperative encirclement: pursuers close a shrinking ring around an evader.
     2. Heterogeneous sensor-attacker pursuit: sensors with limited field of view
        track the target, and attackers chase only while it is seen.
     3. Impact-angle-constrained guidance: a salvo of interceptors curves in to hit
        several targets at the same moment, each at its own approach angle.
   Plain canvas 2D, no libraries. Respects prefers-reduced-motion and pauses when
   the banner is off screen or the tab is hidden. */
(function () {
  'use strict';
  var mount = document.getElementById('hero-anim');
  if (!mount || !document.createElement('canvas').getContext) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var C = {
    bg: '#0b1526',
    gold: '#f5b700',
    pale: '#fde68a',
    cream: '#fff1b8',
    evader: '#f8fafc',
    caption: 'rgba(253, 230, 138, 0.55)'
  };

  var canvas = document.createElement('canvas');
  mount.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, DPR = 1, S = 1;           // S scales speeds/sizes to banner size

  function resize() {
    var r = mount.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    S = Math.max(0.6, Math.min(1.4, Math.min(W, H * 2) / 900));
    // Her photo is an obstacle: the action happens around it, never hidden behind it.
    var hl = document.querySelector('.hero-left');
    TX = hl ? hl.getBoundingClientRect().right - r.left : W * 0.6;
    var av = document.querySelector('.hero-avatar');
    OB = null;
    if (av) {
      var a = av.getBoundingClientRect();
      if (a.width > 0) OB = { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2, r: a.width / 2 + 26 * S };
    }
  }
  var OB = null, TX = 0;
  function avoid(e, dt, gain) {                  // turn away from the photo
    if (!OB) return;
    var dx = e.x - OB.x, dy = e.y - OB.y, d = Math.hypot(dx, dy);
    if (d < OB.r + 50 * S) e.h += angDiff(Math.atan2(dy, dx), e.h) * gain * dt;
    if (d < OB.r) { e.x = OB.x + dx / d * OB.r; e.y = OB.y + dy / d * OB.r; }
  }
  function clear(p, pad) { return !OB || Math.hypot(p.x - OB.x, p.y - OB.y) > OB.r + (pad || 0); }

  /* ---------- helpers ---------- */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  // Agents live mostly on the right, away from the name and buttons on the left.
  function region() {
    var narrow = W < 760;
    return narrow ? { x0: W * 0.08, x1: W * 0.92, y0: H * 0.1, y1: H - 26 }
                  : { x0: W * 0.3, x1: W * 0.97, y0: H * 0.08, y1: H - 26 };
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
    ctx.lineWidth = width; ctx.lineCap = 'round';
    for (var i = 1; i < t.length; i++) {
      ctx.globalAlpha = (i / t.length) * 0.55;
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(t[i - 1].x, t[i - 1].y); ctx.lineTo(t[i].x, t[i].y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  /* ---------- vehicles (top view, nose along +x before rotation) ---------- */
  function now() { return (window.performance ? performance.now() : Date.now()) / 1000; }

  // Quadcopter: X frame, four spinning rotors, small body with a heading mark.
  function drawQuad(x, y, heading, s, color) {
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

  // Fixed-wing aircraft: fuselage, swept wings, tailplane.
  function drawPlane(x, y, heading, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    ctx.fillStyle = color;
    ctx.beginPath();                                    // fuselage
    ctx.moveTo(s * 1.5, 0);
    ctx.quadraticCurveTo(s * 1.2, -s * 0.22, s * 0.6, -s * 0.2);
    ctx.lineTo(-s * 1.2, -s * 0.12); ctx.lineTo(-s * 1.2, s * 0.12);
    ctx.lineTo(s * 0.6, s * 0.2);
    ctx.quadraticCurveTo(s * 1.2, s * 0.22, s * 1.5, 0);
    ctx.fill();
    ctx.beginPath();                                    // main wings
    ctx.moveTo(s * 0.45, -s * 0.15); ctx.lineTo(-s * 0.35, -s * 1.35); ctx.lineTo(-s * 0.7, -s * 1.35); ctx.lineTo(-s * 0.25, -s * 0.15);
    ctx.lineTo(-s * 0.25, s * 0.15); ctx.lineTo(-s * 0.7, s * 1.35); ctx.lineTo(-s * 0.35, s * 1.35); ctx.lineTo(s * 0.45, s * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();                                    // tailplane
    ctx.moveTo(-s * 0.85, -s * 0.1); ctx.lineTo(-s * 1.2, -s * 0.55); ctx.lineTo(-s * 1.35, -s * 0.55); ctx.lineTo(-s * 1.2, -s * 0.1);
    ctx.lineTo(-s * 1.2, s * 0.1); ctx.lineTo(-s * 1.35, s * 0.55); ctx.lineTo(-s * 1.2, s * 0.55); ctx.lineTo(-s * 0.85, s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Interceptor: slim body, ogive nose, tail fins, flickering exhaust.
  function drawInterceptor(x, y, heading, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    var f = 0.75 + 0.25 * Math.sin(now() * 40);
    ctx.fillStyle = 'rgba(255, 179, 71, 0.85)';
    ctx.beginPath(); ctx.moveTo(-s * 1.15, -s * 0.16); ctx.lineTo(-s * (1.15 + 0.9 * f), 0); ctx.lineTo(-s * 1.15, s * 0.16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(s * 1.4, 0); ctx.quadraticCurveTo(s * 1.0, -s * 0.2, s * 0.7, -s * 0.2);
    ctx.lineTo(-s * 1.15, -s * 0.2); ctx.lineTo(-s * 1.15, s * 0.2); ctx.lineTo(s * 0.7, s * 0.2);
    ctx.quadraticCurveTo(s * 1.0, s * 0.2, s * 1.4, 0); ctx.fill();
    ctx.beginPath();                                    // fins
    ctx.moveTo(-s * 0.6, -s * 0.2); ctx.lineTo(-s * 1.1, -s * 0.6); ctx.lineTo(-s * 1.15, -s * 0.2);
    ctx.moveTo(-s * 0.6, s * 0.2); ctx.lineTo(-s * 1.1, s * 0.6); ctx.lineTo(-s * 1.15, s * 0.2);
    ctx.fill();
    ctx.restore();
  }

  // The evader: a white aircraft with a soft pulsing halo so it stands out.
  function drawEvader(e, t) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.1)';
    ctx.beginPath(); ctx.arc(e.x, e.y, 13 * S * (1 + 0.12 * Math.sin(t * 4)), 0, Math.PI * 2); ctx.fill();
    drawPlane(e.x, e.y, e.h, 7 * S, C.evader);
  }
  function burst(x, y, p, color) {             // p in [0,1]
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    for (var k = 0; k < 2; k++) {
      var q = clamp(p - k * 0.18, 0, 1); if (q <= 0) continue;
      ctx.globalAlpha = (1 - q) * 0.9;
      ctx.beginPath(); ctx.arc(x, y, (6 + 46 * q) * S, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function wander(e, dt, R, speed) {
    e.h += rnd(-1, 1) * 2.2 * dt;
    var cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2, m = 60 * S;
    if (e.x < R.x0 + m || e.x > R.x1 - m || e.y < R.y0 + m || e.y > R.y1 - m) {
      e.h += angDiff(Math.atan2(cy - e.y, cx - e.x), e.h) * 2.5 * dt;
    }
    avoid(e, dt, 4);
    e.x += Math.cos(e.h) * speed * dt; e.y += Math.sin(e.h) * speed * dt;
    e.x = clamp(e.x, R.x0, R.x1); e.y = clamp(e.y, R.y0, R.y1);
  }
  function spawnEvader(R) {                      // a start point clear of the photo, with room to encircle
    for (var k = 0; k < 40; k++) {
      var p = { x: rnd(Math.max(R.x0 + 90 * S, Math.min(TX - 60 * S, R.x1 - 200 * S)), R.x1 - 90 * S), y: rnd(R.y0 + 70 * S, R.y1 - 70 * S), h: rnd(0, 6.28), trail: [] };
      if (clear(p, 120 * S)) return p;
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

  /* ---------- scene 1: cooperative encirclement ---------- */
  function Encircle() {
    var R = region(), n = 6;
    this.caption = 'Cooperative encirclement and capture of an evader';
    this.e = spawnEvader(R);
    this.p = [];
    for (var i = 0; i < n; i++) { var q = edgePoint(R); this.p.push({ x: q.x, y: q.y, h: 0, slot: (i / n) * Math.PI * 2, trail: [] }); }
    this.t = 0; this.done = -1; this.rad = 150 * S;
  }
  Encircle.prototype.update = function (dt) {
    var R = region(); this.t += dt;
    if (this.done < 0) wander(this.e, dt, R, 34 * S);
    pushTrail(this.e, 40);
    var shrink = this.t > 3.5 ? (this.t - 3.5) * 22 * S : 0;
    this.rad = Math.max(16 * S, 150 * S - shrink);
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
    for (i = 0; i < this.p.length; i++) drawTrail(this.p[i], C.gold, 1.4 * S);
    var formed = clamp((150 * S - this.rad) / (60 * S), 0, 1);
    if (formed > 0) {                              // encirclement polygon
      var order = this.p.slice().sort(function (u, v) { return u.slot - v.slot; });
      ctx.globalAlpha = 0.35 * formed; ctx.strokeStyle = C.pale; ctx.lineWidth = 1; ctx.setLineDash([4 * S, 5 * S]);
      ctx.beginPath(); for (i = 0; i < order.length; i++) { a = order[i]; if (i) ctx.lineTo(a.x, a.y); else ctx.moveTo(a.x, a.y); } ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    drawTrail(this.e, C.evader, 1 * S);
    drawEvader(this.e, this.t);
    for (i = 0; i < this.p.length; i++) { a = this.p[i]; drawQuad(a.x, a.y, a.h, 6.5 * S, C.gold); }
    if (this.done >= 0) burst(this.e.x, this.e.y, clamp((this.t - this.done) / 1.4, 0, 1), C.cream);
  };

  /* ---------- scene 2: heterogeneous sensor-attacker pursuit ---------- */
  function SensorAttacker() {
    var R = region();
    this.caption = 'Heterogeneous sensor–attacker pursuit under sensing limits';
    this.e = spawnEvader(R);
    this.s = []; this.a = [];
    for (var i = 0; i < 2; i++) { var q = edgePoint(R); this.s.push({ x: q.x, y: q.y, h: 0, look: 0, ang: i * Math.PI + rnd(-0.5, 0.5), trail: [] }); }
    for (i = 0; i < 2; i++) { q = edgePoint(R); this.a.push({ x: q.x, y: q.y, h: 0, trail: [] }); }
    this.fov = 0.5; this.range = 190 * S; this.t = 0; this.done = -1; this.seen = false;
  }
  SensorAttacker.prototype.sees = function (s) {
    var d = dist(s, this.e); if (d > this.range) return false;
    return Math.abs(angDiff(Math.atan2(this.e.y - s.y, this.e.x - s.x), s.look)) < this.fov;
  };
  SensorAttacker.prototype.update = function (dt) {
    var R = region(), e = this.e, i; this.t += dt;
    if (this.done < 0) {
      var near = null, nd = 1e9;                  // evader turns away from the closest attacker
      for (i = 0; i < this.a.length; i++) { var d = dist(this.a[i], e); if (d < nd) { nd = d; near = this.a[i]; } }
      if (near && nd < 110 * S) e.h += angDiff(Math.atan2(e.y - near.y, e.x - near.x), e.h) * 1.8 * dt;
      wander(e, dt, R, 40 * S);
    }
    pushTrail(e, 40);
    this.seen = false;
    for (i = 0; i < this.s.length; i++) {
      var s = this.s[i]; s.ang += 0.25 * dt * (i ? -1 : 1);
      var goal = { x: e.x + 140 * S * Math.cos(s.ang), y: e.y + 140 * S * Math.sin(s.ang) };
      goal.x = clamp(goal.x, R.x0, R.x1); goal.y = clamp(goal.y, R.y0, R.y1);
      var h = stepToward(s, goal, 50 * S * dt); if (h) s.h = h;
      s.look += clamp(angDiff(Math.atan2(e.y - s.y, e.x - s.x), s.look), -1.6 * dt, 1.6 * dt);
      pushTrail(s, 50);
      if (this.sees(s)) this.seen = true;
    }
    for (i = 0; i < this.a.length; i++) {
      var a = this.a[i], target;
      if (this.seen) target = e;
      else { var home = this.s[i % this.s.length]; target = { x: home.x + 30 * S, y: home.y + 30 * S }; }
      h = stepToward(a, target, (this.seen ? 80 : 45) * S * dt); if (h) a.h = h;
      pushTrail(a, 70);
      if (this.done < 0 && dist(a, e) < 8 * S) this.done = this.t;
    }
    return this.done >= 0 ? this.t - this.done > 1.8 : this.t > 22;
  };
  SensorAttacker.prototype.draw = function () {
    var i, s, a, e = this.e;
    for (i = 0; i < this.s.length; i++) {           // field-of-view cones
      s = this.s[i]; var vis = this.sees(s);
      ctx.fillStyle = vis ? 'rgba(253, 230, 138, 0.13)' : 'rgba(253, 230, 138, 0.05)';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, this.range, s.look - this.fov, s.look + this.fov); ctx.closePath(); ctx.fill();
      if (vis) {
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.5)'; ctx.lineWidth = 1; ctx.setLineDash([3 * S, 4 * S]);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    for (i = 0; i < this.s.length; i++) drawTrail(this.s[i], C.pale, 1 * S);
    for (i = 0; i < this.a.length; i++) drawTrail(this.a[i], C.gold, 1.4 * S);
    drawTrail(e, C.evader, 1 * S);
    drawEvader(e, this.t);
    for (i = 0; i < this.s.length; i++) {           // sensors: surveillance aircraft, nose toward what they watch
      s = this.s[i];
      drawPlane(s.x, s.y, s.look, 7.5 * S, C.pale);
    }
    for (i = 0; i < this.a.length; i++) { a = this.a[i]; drawQuad(a.x, a.y, a.h, 6.5 * S, C.gold); }
    if (this.done >= 0) burst(e.x, e.y, clamp((this.t - this.done) / 1.4, 0, 1), C.cream);
  };

  /* ---------- scene 3: impact-angle-constrained simultaneous interception ---------- */
  function ImpactAngle() {
    var R = region(), n = 3, i;
    this.caption = 'Impact-angle-constrained guidance with simultaneous arrival';
    this.ground = R.y1 - 4 * S;
    this.T = 5.5; this.t = 0;
    this.m = [];
    var span = R.x1 - R.x0;
    var launch = { x: R.x0 + span * rnd(0.02, 0.15), y: R.y0 + (R.y1 - R.y0) * rnd(0.02, 0.2) };
    var used = [];
    function pathClear(p) {                       // whole flight path stays off the photo
      for (var u = 0; u <= 1; u += 0.04) if (!clear(bez(p, u), 8 * S)) return false;
      return true;
    }
    for (i = 0; i < n; i++) {
      var best = null;
      for (var k = 0; k < 60 && !best; k++) {
        var tx = R.x0 + span * rnd(0.3, 0.98);
        if (used.some(function (x) { return Math.abs(x - tx) < 60 * S; })) continue;
        // approach direction (screen coords, y down): steep dives between 60 and 130 degrees
        var gamma = rnd(60, 130) * Math.PI / 180;
        var p0 = { x: launch.x + rnd(-10, 10) * S, y: launch.y + i * 10 * S };
        var p3 = { x: tx, y: this.ground };
        var L = Math.max(80 * S, dist(p0, p3) * 0.55);
        var head0 = rnd(-0.6, 0.3);
        var p1 = { x: p0.x + Math.cos(head0) * L, y: p0.y + Math.sin(head0) * L };
        var p2 = { x: p3.x - Math.cos(gamma) * L * 0.8, y: p3.y - Math.sin(gamma) * L * 0.8 };
        var P = [p0, p1, p2, p3];
        if (pathClear(P) && clear(p3, 14 * S)) best = { p: P, gamma: gamma, trail: [], x: p0.x, y: p0.y, h: head0 };
      }
      if (best) { this.m.push(best); used.push(best.p[3].x); }
    }
    if (!this.m.length) this.T = 0;               // no room (tiny screens): skip the scene
  }
  function bez(p, u) {
    var v = 1 - u;
    return { x: v*v*v*p[0].x + 3*v*v*u*p[1].x + 3*v*u*u*p[2].x + u*u*u*p[3].x,
             y: v*v*v*p[0].y + 3*v*v*u*p[1].y + 3*v*u*u*p[2].y + u*u*u*p[3].y };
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
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(R.x0, this.ground); ctx.lineTo(R.x1, this.ground); ctx.stroke();
    for (i = 0; i < this.m.length; i++) {
      m = this.m[i]; var T = m.p[3], len = 46 * S;
      // desired approach direction at each target
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.35)'; ctx.setLineDash([3 * S, 4 * S]);
      ctx.beginPath(); ctx.moveTo(T.x, T.y); ctx.lineTo(T.x - Math.cos(m.gamma) * len, T.y - Math.sin(m.gamma) * len); ctx.stroke(); ctx.setLineDash([]);
      // angle arc between ground and approach line
      ctx.beginPath(); ctx.arc(T.x, T.y, 14 * S, Math.PI, Math.atan2(-Math.sin(m.gamma), -Math.cos(m.gamma)), false); ctx.stroke();
      // target marker
      ctx.fillStyle = arrived ? C.cream : 'rgba(255, 241, 184, 0.8)';
      ctx.save(); ctx.translate(T.x, T.y - 5 * S); ctx.rotate(Math.PI / 4); ctx.fillRect(-3.5 * S, -3.5 * S, 7 * S, 7 * S); ctx.restore();
    }
    for (i = 0; i < this.m.length; i++) drawTrail(this.m[i], C.gold, 1.6 * S);
    for (i = 0; i < this.m.length; i++) { m = this.m[i]; if (!arrived) drawInterceptor(m.x, m.y, m.h, 7 * S, C.gold); }
    if (arrived) for (i = 0; i < this.m.length; i++) burst(this.m[i].p[3].x, this.m[i].p[3].y - 4 * S, clamp((this.t - this.T) / 1.4, 0, 1), C.cream);
  };

  /* ---------- loop ---------- */
  var SCENES = [Encircle, SensorAttacker, ImpactAngle];
  var idx = 0, scene = null, fade = 0, last = 0, running = false, visible = true;

  function next() { resize(); scene = new SCENES[idx % SCENES.length](); idx++; fade = 0; }

  function frame(now) {
    if (!running) return;
    var dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (scene.update(dt)) next();
    fade = Math.min(1, fade + dt * 1.5);

    ctx.globalAlpha = 1;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = fade; scene.draw(); ctx.globalAlpha = 1;

    if (W >= 760) {                                // keep the text column calm, fade out past its edge
      var edge = Math.min(W, TX + 50 * S);
      var g = ctx.createLinearGradient(0, 0, edge, 0);
      g.addColorStop(0, 'rgba(11, 21, 38, 0.8)');
      g.addColorStop(clamp((TX - 120 * S) / edge, 0, 1), 'rgba(11, 21, 38, 0.6)');
      g.addColorStop(1, 'rgba(11, 21, 38, 0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, edge, H);
    } else {
      ctx.fillStyle = 'rgba(11, 21, 38, 0.45)'; ctx.fillRect(0, 0, W, H);
    }
    ctx.font = 500 + ' ' + Math.round(11 * Math.max(1, S)) + 'px Inter, "Segoe UI", sans-serif';
    ctx.fillStyle = C.caption; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.globalAlpha = fade; ctx.fillText(scene.caption, W - 22, 12); ctx.globalAlpha = 1;

    requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = 0; requestAnimationFrame(frame); }
  function stop() { running = false; }

  resize(); next();
  if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(mount);
  else window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; visible ? start() : stop(); }).observe(mount);
  }
  start();
})();
