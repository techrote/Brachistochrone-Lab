/* Brachistochrone Lab: SI mechanics, y positive down; dependency-free UMD. */
(function(root,factory){'use strict';var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BrachistoMechanics=api;}(typeof globalThis!=='undefined'?globalThis:this,function mechanicsFactory() {
  'use strict';
  var DEFAULTS = Object.freeze({gravity: 9.81, gravityGradient: 0, beta: 0, friction: 0,
    drag: 0, linearDrag: 0, launch: 0, contact: 'rail', staticFriction: null});
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be a finite number');
    return value;
  }
  function parameters(input) {
    var o = input || {}, p = {};
    Object.keys(DEFAULTS).forEach(function (key) { p[key] = o[key] === undefined ? DEFAULTS[key] : o[key]; });
    ['gravity', 'gravityGradient', 'beta', 'friction', 'drag', 'linearDrag', 'launch'].forEach(function (key) {
      finite(p[key], key);
      if (key !== 'gravity' && key !== 'gravityGradient' && p[key] < 0) throw new RangeError(key + ' must be non-negative');
    });
    if (p.contact !== 'rail' && p.contact !== 'surface') throw new RangeError('contact must be rail or surface');
    if (p.staticFriction === Infinity) p.staticFriction = null;
    if (p.staticFriction !== null && finite(p.staticFriction, 'staticFriction') < 0) throw new RangeError('staticFriction must be non-negative or null for ideal unlimited grip');
    return p;
  }
  function gravityAt(y, p) { return p.gravity + p.gravityGradient * y; }
  function potentialAt(y, p) { return -p.gravity * y - 0.5 * p.gravityGradient * y * y; }
  function lerp(a, b, f) { return a + (b - a) * f; }
  function unit(x, y) {
    var norm = Math.hypot(x, y);
    if (!(norm > 0) || !Number.isFinite(norm)) throw new RangeError('Track tangent must have finite nonzero length');
    return {x: x / norm, y: y / norm};
  }
  // Supplied derivatives describe a smooth centre-of-mass path. Finite
  // differences are an explicitly resolution-dependent fallback, not an impact
  // law for a literal polygonal track.
  function geometry(input) {
    if (input && !Array.isArray(input) && Array.isArray(input.points)) input = input.points;
    if (!Array.isArray(input) || input.length < 2 || input.length > 131073) throw new RangeError('Track must contain 2 to 131073 points');
    var n = input.length, pts = [], lengths = [], allS = input.every(function (p) { return p && Number.isFinite(p.s); });
    var suppliedT = true, suppliedK = true, length = 0;
    input.forEach(function (p, i) {
      if (!p || typeof p !== 'object') throw new TypeError('Track points must be objects');
      ['s','tx','ty','kappa','dx','dy','ddx','ddy'].forEach(function (key) {
        if (p[key] !== undefined) finite(p[key], 'point ' + key);
      });
      var q = {x: finite(p.x, 'point x'), y: finite(p.y, 'point y'), cusp: p.cusp === true};
      if (i) {
        var chord = Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y);
        if (!(chord > 0)) throw new RangeError('Consecutive track points must be distinct');
        var ds = allS ? p.s - input[i - 1].s : chord;
        if (!(ds > 0) || !Number.isFinite(ds)) throw new RangeError('Track arc length must be strictly increasing');
        if (ds + 2e-9 * Math.max(1, chord) < chord) throw new RangeError('Supplied arc length cannot be shorter than its chord');
        lengths.push(ds); length += ds;
      }
      q.s = length; pts.push(q);
    });
    input.forEach(function (p, i) {
      var q = pts[i], t;
      if (Number.isFinite(p.tx) && Number.isFinite(p.ty)) t = unit(p.tx, p.ty);
      else if (Number.isFinite(p.dx) && Number.isFinite(p.dy) && Math.hypot(p.dx, p.dy) > 0) t = unit(p.dx, p.dy);
      else {
        suppliedT = false;
        if (n === 2) t = unit(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        else if (i === 0) {
          var a0 = lengths[0], b0 = lengths[1];
          t = unit((2 * a0 + b0) * (pts[1].x - q.x) / a0 - a0 * (pts[2].x - pts[1].x) / b0,
            (2 * a0 + b0) * (pts[1].y - q.y) / a0 - a0 * (pts[2].y - pts[1].y) / b0);
        } else if (i === n - 1) {
          var a1 = lengths[n - 2], b1 = lengths[n - 3];
          t = unit((2 * a1 + b1) * (q.x - pts[i - 1].x) / a1 - a1 * (pts[i - 1].x - pts[i - 2].x) / b1,
            (2 * a1 + b1) * (q.y - pts[i - 1].y) / a1 - a1 * (pts[i - 1].y - pts[i - 2].y) / b1);
        } else {
          var a = lengths[i - 1], b = lengths[i];
          t = unit(b * (q.x - pts[i - 1].x) / a + a * (pts[i + 1].x - q.x) / b,
            b * (q.y - pts[i - 1].y) / a + a * (pts[i + 1].y - q.y) / b);
        }
      }
      q.tx = t.x; q.ty = t.y;
      var k;
      if (Number.isFinite(p.kappa)) k = p.kappa;
      else if (Number.isFinite(p.dx) && Number.isFinite(p.dy) && Number.isFinite(p.ddx) && Number.isFinite(p.ddy) && Math.hypot(p.dx, p.dy) > 0) {
        k = -(p.dx * p.ddy - p.dy * p.ddx) / Math.pow(Math.hypot(p.dx, p.dy), 3);
      } else {
        suppliedK = false;
        if (n === 2) k = 0;
        else {
          var j = Math.max(1, Math.min(n - 2, i)), left = pts[j - 1], mid = pts[j], right = pts[j + 1];
          var ux = mid.x - left.x, uy = mid.y - left.y, vx = right.x - mid.x, vy = right.y - mid.y;
          var denom = Math.hypot(ux, uy) * Math.hypot(vx, vy) * Math.hypot(right.x - left.x, right.y - left.y);
          if (!(denom > 0)) throw new RangeError('A doubled-back corner has no well-defined smooth tangent');
          k = -2 * (ux * vy - uy * vx) / denom;
        }
      }
      q.kappa = k;
      q.kappaBefore = p.kappaBefore === undefined ? k : finite(p.kappaBefore, 'kappaBefore');
      q.kappaAfter = p.kappaAfter === undefined ? k : finite(p.kappaAfter, 'kappaAfter');
    });
    return {points: pts, length: length, suppliedT: suppliedT, suppliedK: suppliedK, suppliedS: allS};
  }
  function between(a, b, f) {
    var tx = lerp(a.tx, b.tx, f), ty = lerp(a.ty, b.ty, f), norm = Math.hypot(tx, ty);
    if (norm < 1e-12) throw new RangeError('Track has opposing adjacent tangents; refine or smooth it');
    return {x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), s: lerp(a.s, b.s, f),
      tx: tx / norm, ty: ty / norm, kappa: lerp(a.kappaAfter, b.kappaBefore, f),
      cusp: (f === 0 && a.cusp) || (f === 1 && b.cusp)};
  }
  function atNode(p, side) {
    return {x: p.x, y: p.y, s: p.s, tx: p.tx, ty: p.ty,
      kappa: side === 'before' ? p.kappaBefore : p.kappaAfter, cusp: p.cusp};
  }
  function stateAt(g, dissipated, p, e0, time) {
    var potential = potentialAt(g.y, p), dy = g.y - p.referenceY;
    var q = p.launch * p.launch + 2 * (dy * (p.gravity + 0.5 * p.gravityGradient * (g.y + p.referenceY)) - dissipated) / (1 + p.beta);
    if (p.criticalPotential && dissipated === 0) q = p.gravityGradient * Math.pow(g.y - p.criticalY, 2) / (1 + p.beta);
    var v = Math.sqrt(Math.max(0, q)), gravity = gravityAt(g.y, p), normal = g.kappa * Math.max(0, q) + gravity * g.tx;
    var load = Math.abs(normal), resistance = p.friction * load, drag = p.linearDrag * v + p.drag * Math.max(0, q);
    var acceleration = (gravity * g.ty - resistance - drag) / (1 + p.beta);
    var grip = p.beta > 0 ? Math.abs(p.beta * acceleration + resistance) : 0;
    return {x: g.x, y: g.y, s: g.s, t: time || 0, tx: g.tx, ty: g.ty, kappa: g.kappa,
      q: q, v: v, speed: v, kinetic: 0.5 * (1 + p.beta) * Math.max(0, q),
      translational: 0.5 * Math.max(0, q), rotational: 0.5 * p.beta * Math.max(0, q),
      potential: potential, dissipated: dissipated, normal: normal, acceleration: acceleration,
      gravity: gravity, resistance: resistance, drag: drag, grip: grip,
      requiredStaticFriction: load > 1e-14 ? grip / load : (grip > 1e-14 ? Infinity : 0),
      phase: 'track', cusp: g.cusp};
  }
  function invalidState(s, p, allowZero) {
    if (![s.q, s.normal, s.acceleration, s.dissipated].every(Number.isFinite)) return {status: 'invalid', reason: 'nonfinite-state'};
    if (s.q < 0 || (!allowZero && s.q === 0)) return {status: 'stalled', reason: 'insufficient-energy'};
    var scale = Math.max(1, Math.abs(s.gravity), Math.abs(s.kappa * s.q));
    if (p.contact === 'surface' && s.normal < -1e-10 * scale) return {status: 'detached', reason: 'negative-support-reaction'};
    if (p.beta > 0 && p.staticFriction !== null && s.grip > p.staticFriction * Math.abs(s.normal) + 1e-10 * scale) return {status: 'slipping', reason: 'insufficient-static-grip'};
    return null;
  }
  // RK4 advances dissipated work. Negative provisional q is an extension for
  // finding the FIRST event; no negative-energy interval is traversed.
  function advance(a, b, f0, f1, d0, p, e0) {
    var h = (b.s - a.s) * (f1 - f0);
    if (p.friction === 0 && p.drag === 0 && p.linearDrag === 0) return d0;
    function rate(f, d) {
      var s = stateAt(between(a, b, f), d, p, e0, 0);
      return s.resistance + s.drag;
    }
    var fm = (f0 + f1) / 2, k1 = rate(f0, d0), k2 = rate(fm, d0 + h * k1 / 2),
      k3 = rate(fm, d0 + h * k2 / 2), k4 = rate(f1, d0 + h * k3);
    return d0 + h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  }
  function segmentTime(length,v0,vm,v1){
 if(!(length>0))return 0;
 if(v0+vm<=0||vm+v1<=0)return Infinity;
 var C=v0*v0,A=2*(v1*v1-2*vm*vm+C),B=v1*v1-C-A,scale=Math.max(C,vm*vm,v1*v1,1e-300);
 var fallback=length/(v0+vm)+length/(vm+v1);
 if(Math.abs(A)<1e-9*scale)return 2*length/(v0+v1);
 var u=-B/(2*A);
 if(A>0&&u>0&&u<1&&C-B*B/(4*A)<=0)return fallback;
 var I;
 if(A<0){
  var root=Math.sqrt(-A),num=2*root*(B*v1-(B+2*A)*v0),den=B*(B+2*A)+4*(-A)*v0*v1;
  var angle=Math.atan2(num,den);
  if(angle<0)angle+=2*Math.PI;
  I=angle/root;
 }else{
  var root=Math.sqrt(A),disc=4*A*C-B*B;
  if(disc>1e-12*scale*scale){
   var d=Math.sqrt(disc);I=(Math.asinh((2*A+B)/d)-Math.asinh(B/d))/root;
  }else if(B+A>=0){
   var z0=2*root*v0+B,diff=2*root*(v1-v0)+2*A;
   I=Math.log1p(diff/z0)/root;
  }else{
   var z0=2*root*v0-B,diff=2*root*(v1-v0)-2*A;
   I=-Math.log1p(diff/z0)/root;
  }
 }
 return Number.isFinite(I)&&I>0?length*I:fallback;
}
  function isUniformStraight(path, p) {
    if (p.gravityGradient !== 0) return false;
    var a = path.points[0], end = path.points[path.points.length - 1], dx = end.x - a.x, dy = end.y - a.y,
      norm = Math.hypot(dx, dy), tx = dx / norm, ty = dy / norm, tol = 2e-10 * Math.max(1, norm);
    return path.points.every(function (q) {
      return !q.cusp && Math.abs(q.kappaBefore) < 1e-12 && Math.abs(q.kappaAfter) < 1e-12 &&
        Math.abs(q.tx - tx) < 1e-10 && Math.abs(q.ty - ty) < 1e-10 &&
        Math.abs((q.x - a.x) * ty - (q.y - a.y) * tx) < tol &&
        Math.abs((q.x - a.x) * tx + (q.y - a.y) * ty - q.s) < tol;
    });
  }
  // Closed-form scalar dynamics dv/dt=a-bv-cv^2 on a uniform straight track.
  // Spatial inversion uses a bounded bisection; it cannot invent finite stops
  // for a viscous exponential approach to its limiting range.
  function uniformMotion(a, b, c, v0) {
    var stopDistance = Infinity, stopTime = Infinity, atDistance, asymptotic = false;
    function fallingIntegrals(v) {
      var d = -a, jt, js;
      if (c === 0) {
        if (b === 0) return {t: v / d, s: v * v / (2 * d)};
        var z = b * v / d;
        jt = Math.log1p(z) / b;
        var zMinusLog = Math.abs(z) < 0.001 ? z * z * (0.5 - z / 3 + z * z / 4 - z * z * z / 5 + z * z * z * z / 6) : z - Math.log1p(z);
        return {t: jt, s: d * zMinusLog / (b * b)};
      }
      var delta = 4 * c * d - b * b, scale = 4 * c * d + b * b;
      if (Math.abs(delta) < 1e-12 * Math.max(1, scale)) jt = 2 * v / (2 * d + b * v);
      else if (delta > 0) jt = 2 * Math.atan2(v * Math.sqrt(delta), 2 * d + b * v) / Math.sqrt(delta);
      else {
        var root = Math.sqrt(-delta), minus = 2 * d + v * (4 * c * d / (b + root)), ratio = 2 * v * root / minus;
        jt = (Number.isFinite(ratio) ? Math.log1p(ratio) : Math.log(2 * d + v * (b + root)) - Math.log(minus)) / root;
      }
      js = (Math.log1p(v * (b + c * v) / d) - b * jt) / (2 * c);
      if (c * v * v < 1e-6 * (d + b * v) || !(js >= 0)) {
        // Stable positive quadrature for the cancellation-prone c->0 limit.
        var gx = [0.005299532504175031,0.0277124884633837,0.06718439880608412,0.1222977958224985,
          0.1910618777986781,0.2709916111713863,0.3591982246103705,0.4524937450811813,
          0.5475062549188188,0.6408017753896295,0.7290083888286136,0.8089381222013219,
          0.8777022041775016,0.9328156011939159,0.9722875115366163,0.994700467495825];
        var gw = [0.013576229705877047,0.031126761969323946,0.047579255841246394,0.06231448562776694,
          0.07479799440828837,0.08457825969750131,0.09130170752246179,0.09472530522753425,
          0.09472530522753425,0.09130170752246179,0.08457825969750131,0.07479799440828837,
          0.06231448562776694,0.047579255841246394,0.031126761969323946,0.013576229705877047];
        var pieces = Math.max(1, Math.ceil(Math.log1p(b * v / d + c * v * v / d) / 2));
        jt = 0; js = 0;
        for (var j = 0; j < pieces; j++) for (var i = 0; i < gx.length; i++) {
          var u = (j + gx[i]) / pieces, x = v * u, weight = gw[i] * v / pieces / (d + b * x + c * x * x);
          jt += weight; js += weight * x;
        }
      }
      return {t: jt, s: js};
    }
    if (a < 0) {
      var total = fallingIntegrals(v0); stopDistance = total.s; stopTime = total.t;
      atDistance = function (s) {
        if (s >= stopDistance) return {v: 0, t: stopTime};
        if (s <= 0) return {v: v0, t: 0};
        if (b === 0 && c === 0) { var speed = Math.sqrt(v0 * v0 + 2 * a * s); return {v: speed, t: 2 * s / (v0 + speed)}; }
        var lo = 0, hi = v0;
        for (var k = 0; k < 64; k++) {
          var v = (lo + hi) / 2, remaining = fallingIntegrals(v);
          if (total.s - remaining.s > s) lo = v; else hi = v;
        }
        var answer = (lo + hi) / 2;
        return {v: answer, t: total.t - fallingIntegrals(answer).t};
      };
    } else if (a === 0) {
      if (b > 0) { asymptotic = true; stopDistance = c > 0 ? Math.log1p(c * v0 / b) / c : v0 / b; }
      atDistance = function (s) {
        if (s <= 0) return {v: v0, t: 0};
        if (s >= stopDistance) return {v: 0, t: Infinity};
        if (c === 0 && b === 0) return {v: v0, t: s / v0};
        if (c === 0) return {v: v0 - b * s, t: -Math.log1p(-b * s / v0) / b};
        if (b === 0) return {v: v0 * Math.exp(-c * s), t: Math.expm1(c * s) / (c * v0)};
        var residual = c * (stopDistance - s), speed = (b / c) * Math.expm1(residual);
        var logExp = c * s + Math.log(Math.expm1(residual)) - Math.log(c * v0 / b);
        return {v: speed, t: -logExp / b};
      };
    } else {
      var lambda = Math.sqrt(b * b + 4 * a * c), terminal = c > 0 ? 2 * a / (b + lambda) : (b > 0 ? a / b : Infinity);
      function atTime(t) {
        if (t === 0) return {s: 0, v: v0};
        if (b === 0 && c === 0) return {s: v0 * t + 0.5 * a * t * t, v: v0 + a * t};
        var v, s;
        if (c === 0) {
          var z = b * t, change = -Math.expm1(-z), zMinusChange = z < 0.001 ? z * z * (0.5 - z / 6 + z * z / 24 - z * z * z / 120) : z - change;
          v = v0 + (terminal - v0) * change;
          s = v0 * t + (terminal - v0) * zMinusChange / b;
        } else {
          var negativeRoot = -(b + lambda) / (2 * c), coefficient = (v0 - terminal) / (v0 - negativeRoot), exponent = Math.exp(-lambda * t);
          v = (terminal - negativeRoot * coefficient * exponent) / (1 - coefficient * exponent);
          s = terminal * t + Math.log1p(coefficient * (-Math.expm1(-lambda * t)) / (1 - coefficient)) / c;
          if ((b + c * v0 + lambda) * t < 0.001) {
            var acceleration = a - b * v0 - c * v0 * v0, jerk = -(b + 2 * c * v0) * acceleration,
              snap = -(b + 2 * c * v0) * jerk - 2 * c * acceleration * acceleration;
            s = v0 * t + acceleration * t * t / 2 + jerk * t * t * t / 6 + snap * Math.pow(t, 4) / 24;
          }
        }
        return {s: s, v: v};
      }
      atDistance = function (s) {
        if (s <= 0) return {v: v0, t: 0};
        if (b === 0 && c === 0) { var speed = Math.sqrt(v0 * v0 + 2 * a * s); return {v: speed, t: 2 * s / (v0 + speed)}; }
        var lo = 0, hi = Math.max(s / Math.max(v0, Number.isFinite(terminal) ? terminal : 1, 1e-20), Math.sqrt(2 * s / a));
        var guard = 0;
        while (atTime(hi).s < s && guard++ < 100) hi *= 2;
        for (var k = 0; k < 60; k++) { var mid = (lo + hi) / 2; if (atTime(mid).s < s) lo = mid; else hi = mid; }
        var t = (lo + hi) / 2;
        return {v: atTime(t).v, t: t};
      };
    }
    return {at: atDistance, stopDistance: stopDistance, stopTime: stopTime, asymptotic: asymptotic};
  }
  function flight(release, p, options, e0) {
    var duration = options.ballisticDuration === undefined ? 2 : finite(options.ballisticDuration, 'ballisticDuration');
    var step = options.ballisticStep === undefined ? 1 / 120 : finite(options.ballisticStep, 'ballisticStep');
    if (duration < 0 || duration > 30 || step <= 0 || step > 0.1) throw new RangeError('Ballistic duration must be 0–30 s and step 0–0.1 s');
    var state = [release.x, release.y, release.v * release.tx, release.v * release.ty, release.dissipated];
    var spinEnergy = release.rotational, elapsed = 0, points = [];
    function derivative(z) { var v = Math.hypot(z[2], z[3]), c = p.linearDrag + p.drag * v; return [z[2], z[3], -c * z[2], gravityAt(z[1], p) - c * z[3], c * v * v]; }
    function plus(z, k, factor) { return z.map(function (x, i) { return x + factor * k[i]; }); }
    function record() {
      var v = Math.hypot(state[2], state[3]), kinetic = 0.5 * v * v + spinEnergy, potential = potentialAt(state[1], p);
      points.push({x: state[0], y: state[1], vx: state[2], vy: state[3], v: v, speed: v,
        t: release.t + elapsed, s: null, kinetic: kinetic, translational: 0.5 * v * v, rotational: spinEnergy,
        potential: potential, dissipated: state[4], normal: 0, phase: 'flight', energyResidual: kinetic + potential + state[4] - e0});
    }
    record();
    var steps = 0;
    while (elapsed < duration - 1e-12 && steps++ < 12000) {
      var speed = Math.hypot(state[2], state[3]), stable = 0.2 / Math.max(p.linearDrag + 2 * p.drag * speed, 1e-12);
      var h = Math.min(step, stable, duration - elapsed), k1 = derivative(state), k2 = derivative(plus(state, k1, h / 2)),
        k3 = derivative(plus(state, k2, h / 2)), k4 = derivative(plus(state, k3, h));
      state = state.map(function (x, i) { return x + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6; });
      if (!state.every(Number.isFinite)) break;
      elapsed += h; record();
    }
    return points;
  }
  function evaluate(input, inputParameters, options) {
    options = options || {};
    var result = {status: 'invalid', reason: '', completed: false, time: Infinity, duration: 0,
      length: 0, distance: 0, samples: [], events: [], ballistic: [], diagnostics: {warnings: []}};
    result.trajectory = result.samples; result.points = result.samples;
    try {
      var p = parameters(inputParameters), path = geometry(input), pts = path.points, n = pts.length;
      Object.defineProperty(p, 'referenceY', {value: pts[0].y, enumerable: false});
      var criticalY = p.gravityGradient !== 0 ? -p.gravity / p.gravityGradient : null;
      var startGravity = gravityAt(pts[0].y, p);
      var criticalPotential = p.gravityGradient > 0 && p.friction === 0 && p.drag === 0 && p.linearDrag === 0 &&
        p.launch * p.launch - startGravity * startGravity / (p.gravityGradient * (1 + p.beta)) === 0;
      Object.defineProperty(p, 'criticalY', {value: criticalY, enumerable: false});
      Object.defineProperty(p, 'criticalPotential', {value: criticalPotential, enumerable: false});
      result.params = p; result.length = path.length;
      var substeps = options.substeps === undefined ? 1 : finite(options.substeps, 'substeps');
      if (!Number.isInteger(substeps) || substeps < 1 || substeps > 1024) throw new RangeError('substeps must be an integer from 1 to 1024');
      var maxStep = options.maxStep === undefined ? Infinity : finite(options.maxStep, 'maxStep');
      if (!(maxStep > 0)) throw new RangeError('maxStep must be positive');
      var maxSteps = options.maxSteps === undefined ? 24000 : finite(options.maxSteps, 'maxSteps');
      if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 1000000) throw new RangeError('maxSteps must be 1–1000000');
      var record = options.record !== false, e0 = 0.5 * (1 + p.beta) * p.launch * p.launch + potentialAt(pts[0].y, p);
      var diag = result.diagnostics;
      Object.assign(diag, {initialEnergy: e0, energyResidual: 0, minNormal: Infinity, maxNormal: -Infinity,
        maxAbsNormal: 0, peakSpeed: 0, requiredStaticFriction: 0, maxAbsCurvature: 0, quadratureSteps: 0,
        inputPoints: n, geometry: path.suppliedK && path.suppliedT ? 'supplied derivatives' : 'estimated derivatives',
        arcLength: path.suppliedS ? 'supplied arc length' : 'polygonal chord length', integrator: 'spatial work RK4'});
      if (!path.suppliedK || !path.suppliedT) diag.warnings.push('Tangent and/or curvature estimated from samples; refine geometry before interpreting contact forces.');
      if (p.beta > 0) diag.warnings.push('Ideal rolling follows the specified centre-of-mass path; finite-radius track offsets are not modelled.');
      if (p.beta > 0 && p.staticFriction === null) diag.warnings.push('Unlimited static grip is an imposed ideal rolling constraint. Set a finite coefficient to test no-slip validity.');
      if (pts.some(function (q) { return q.cusp; })) diag.warnings.push('Ideal cusp: singular curvature; zero-speed endpoint reaction is evaluated by its limit.');
      function observe(s, push) {
        diag.energyResidual = Math.max(diag.energyResidual, Math.abs(s.kinetic + s.potential + s.dissipated - e0));
        diag.minNormal = Math.min(diag.minNormal, s.normal); diag.maxNormal = Math.max(diag.maxNormal, s.normal);
        diag.maxAbsNormal = Math.max(diag.maxAbsNormal, Math.abs(s.normal)); diag.peakSpeed = Math.max(diag.peakSpeed, s.v);
        diag.requiredStaticFriction = Math.max(diag.requiredStaticFriction, s.requiredStaticFriction);
        diag.maxAbsCurvature = Math.max(diag.maxAbsCurvature, Math.abs(s.kappa));
        if (push && record) result.samples.push(s);
      }
      function stop(s, failure) {
        result.status = failure.status; result.reason = failure.reason; result.duration = s.t; result.distance = s.s;
        result.events.push({type: failure.status, reason: failure.reason, s: s.s, t: s.t, x: s.x, y: s.y, v: s.v, normal: s.normal,
          requiredStaticFriction: s.requiredStaticFriction});
        if (record && (result.samples.length === 0 || result.samples[result.samples.length - 1] !== s)) result.samples.push(s);
        if (failure.status === 'detached' && options.ballistic) {
          result.ballistic = flight(s, p, options, e0);
          diag.warnings.push('Dashed flight trace has no collision or recontact model and is not a valid track arrival.');
        }
        return result;
      }
      var initial = stateAt(atNode(pts[0], 'after'), 0, p, e0, 0), time = 0, dissipated = 0;
      observe(initial, true);
      if (pts[0].cusp && p.launch > 0) return stop(initial, {status: 'invalid', reason: 'singular-curvature-launch'});
      var failure = invalidState(initial, p, true);
      if (failure) return stop(initial, failure);
      if (p.launch === 0 && initial.acceleration <= 0) return stop(initial, {status: 'stalled', reason: 'cannot-start-from-rest'});
      if (isUniformStraight(path, p)) {
        diag.integrator = 'closed-form uniform straight-track dynamics';
        var first = pts[0], alpha = 1 + p.beta, support = p.gravity * first.tx;
        var drive = (p.gravity * first.ty - p.friction * Math.abs(support)) / alpha;
        var motion = uniformMotion(drive, p.linearDrag / alpha, p.drag / alpha, p.launch);
        var blockedAsymptotic = motion.asymptotic && path.length >= motion.stopDistance;
        var blockedFinite = !motion.asymptotic && path.length > motion.stopDistance + 1e-12 * Math.max(1, path.length);
        var endDistance = blockedAsymptotic ? motion.stopDistance * (1 - 1e-6) : (blockedFinite ? motion.stopDistance : path.length);
        function uniformState(s) {
          var dyn = motion.at(s), g = {x: first.x + first.tx * s, y: first.y + first.ty * s, s: s,
            tx: first.tx, ty: first.ty, kappa: 0, cusp: false};
          var work = p.gravity * (g.y - first.y) + 0.5 * alpha * (p.launch * p.launch - dyn.v * dyn.v);
          var st = stateAt(g, work, p, e0, dyn.t);
          // Preserve the analytic velocity at near-zero energy, where subtracting
          // potential and dissipation would lose relative precision.
          st.q = dyn.v * dyn.v; st.v = dyn.v; st.speed = dyn.v;
          st.kinetic = 0.5 * alpha * st.q; st.translational = 0.5 * st.q; st.rotational = 0.5 * p.beta * st.q;
          st.normal = support; st.drag = p.linearDrag * dyn.v + p.drag * st.q;
          st.acceleration = drive - st.drag / alpha;
          st.grip = p.beta > 0 ? Math.abs(p.beta * st.acceleration + st.resistance) : 0;
          st.requiredStaticFriction = Math.abs(support) > 1e-14 ? st.grip / Math.abs(support) : (st.grip > 1e-14 ? Infinity : 0);
          return st;
        }
        var distances = pts.slice(1).map(function (q) { return q.s; }).filter(function (s) { return s < endDistance; });
        distances.push(endDistance);
        var previous = initial, lastState = initial;
        for (var ui = 0; ui < distances.length; ui++) {
          var us = uniformState(distances[ui]);
          if (!Number.isFinite(us.t)) return stop(previous, {status: 'invalid', reason: 'time-exceeds-numerical-range'});
          var uf = invalidState(us, p, ui === distances.length - 1);
          if (uf) {
            var low = previous.s, high = us.s;
            for (var bi = 0; bi < 55; bi++) {
              var bm = (low + high) / 2;
              if (invalidState(uniformState(bm), p, false)) high = bm; else low = bm;
            }
            var boundary = uniformState((low + high) / 2);
            observe(boundary, false); return stop(boundary, uf);
          }
          observe(us, true); previous = us; lastState = us; diag.quadratureSteps++;
        }
        if (blockedAsymptotic) {
          var limit = motion.stopDistance;
          result.status = 'stalled'; result.reason = 'asymptotic-limit'; result.asymptotic = true;
          result.stopTime = Infinity; result.duration = lastState.t; result.distance = lastState.s;
          result.events.push({type: 'asymptotic', reason: 'asymptotic-limit', s: limit, t: Infinity,
            x: first.x + first.tx * limit, y: first.y + first.ty * limit, v: 0, normal: support});
          diag.limitingDistance = limit; diag.previewFraction = 1 - 1e-6;
          diag.warnings.push('No finite stopping event: the body approaches its limiting distance only as time tends to infinity. Duration is a 99.9999% distance preview.');
          return result;
        }
        if (blockedFinite) return stop(lastState, {status: 'stalled', reason: 'insufficient-energy'});
        result.status = 'complete'; result.reason = 'arrived'; result.completed = true; result.time = lastState.t;
        result.duration = lastState.t; result.distance = path.length; diag.finalEnergy = e0 - lastState.dissipated;
        diag.dissipated = lastState.dissipated;
        return result;
      }
      for (var i = 0; i < n - 1; i++) {
        var a = pts[i], b = pts[i + 1], span = b.s - a.s, baseStep = Math.min(span / substeps, maxStep), f0 = 0;
        // Potential extrema are mandatory step boundaries. Endpoints and a
        // midpoint alone can miss an allowed-forbidden-allowed energy interval.
        var fieldZeroFraction = p.gravityGradient !== 0 && b.y !== a.y ? (criticalY - a.y) / (b.y - a.y) : -1;
        if (!(fieldZeroFraction > 0 && fieldZeroFraction <= 1)) fieldZeroFraction = -1;
        while (f0 < 1 - 1e-14) {
          var g0 = between(a, b, f0), start = stateAt(g0, dissipated, p, e0, time), atBeginning = i === 0 && f0 === 0;
          failure = invalidState(start, p, atBeginning);
          if (failure) return stop(start, failure);
          if (!atBeginning && g0.cusp && start.v > 1e-10) return stop(start, {status: 'invalid', reason: 'singular-curvature-crossing'});
          if (diag.quadratureSteps >= maxSteps) {
            diag.warnings.push('Integration work budget exceeded; this is an unresolved numerical trajectory, not a physical stop.');
            return stop(start, {status: 'invalid', reason: 'integration-budget-exceeded'});
          }
          var qstiff = 2 * (p.drag + p.friction * Math.max(Math.abs(a.kappaAfter), Math.abs(b.kappaBefore))) / (1 + p.beta);
          var h = Math.min(baseStep, qstiff > 0 ? 0.4 / qstiff : Infinity, span * (1 - f0));
          if (p.linearDrag > 0) {
            var drive0 = Math.abs(start.gravity * start.ty - start.resistance);
            var linearBound = start.v > 1e-12 ? 0.25 * (1 + p.beta) * start.v / p.linearDrag :
              0.08 * Math.max(drive0, 1e-14) * (1 + p.beta) / (p.linearDrag * p.linearDrag);
            h = Math.min(h, linearBound);
          }
          if (!(h > 0) || f0 + h / span <= f0) {
            diag.warnings.push('The zero-speed approach is unresolved at available precision; no finite physical stop is asserted.');
            return stop(start, {status: 'invalid', reason: 'unresolved-zero-speed-approach'});
          }
          var f1 = Math.min(1, f0 + h / span);
          if (fieldZeroFraction > f0 && fieldZeroFraction < f1) f1 = fieldZeroFraction;
          var fm = (f0 + f1) / 2;
          var dmid = advance(a, b, f0, fm, dissipated, p, e0), dend = advance(a, b, fm, f1, dmid, p, e0);
          var endpointGeometry = between(a, b, f1);
          if (f1 === fieldZeroFraction) endpointGeometry.y = criticalY;
          var middle = stateAt(between(a, b, fm), dmid, p, e0, time), end = stateAt(endpointGeometry, dend, p, e0, time);
          var lastEndpoint = i === n - 2 && f1 >= 1 - 1e-14;
          var midFailure = invalidState(middle, p, false), endFailure = invalidState(end, p, lastEndpoint);
          if (p.criticalPotential && f1 === fieldZeroFraction && !midFailure &&
              (!endFailure || endFailure.status === 'stalled')) {
            // E equals the maximum potential: this is an infinite-time
            // separatrix, including when the requested target is at the root.
            var gap = Math.min((f1 - f0) / 2, Math.max((f1 - f0) * 1e-6,
              32 * Number.EPSILON * Math.max(1, Math.abs(criticalY)) / Math.abs(b.y - a.y)));
            var fp = f1 - gap, preview = stateAt(between(a, b, fp), 0, p, e0, time);
            var previewHalf = stateAt(between(a, b, (f0 + fp) / 2), 0, p, e0, time);
            preview.t = time + segmentTime(span * (fp - f0), start.v, previewHalf.v, preview.v);
            if (!Number.isFinite(preview.t)) return stop(start, {status: 'invalid', reason: 'unresolved-zero-speed-approach'});
            observe(preview, true); diag.quadratureSteps++;
            result.status = 'stalled'; result.reason = 'asymptotic-limit'; result.asymptotic = true;
            result.stopTime = Infinity; result.duration = preview.t; result.distance = preview.s;
            result.events.push({type: 'asymptotic', reason: 'critical-potential-barrier', s: endpointGeometry.s, t: Infinity,
              x: endpointGeometry.x, y: criticalY, v: 0, normal: 0});
            diag.limitingDistance = endpointGeometry.s;
            diag.warnings.push('Initial energy equals an interior maximum of potential. The body approaches that level only as time tends to infinity; duration is a finite preview.');
            return result;
          }
          if (midFailure || endFailure) {
            var lo = f0, hi = midFailure ? fm : f1, which = midFailure || endFailure;
            if (!midFailure) lo = fm;
            var baseF = lo, baseD = lo === f0 ? dissipated : dmid, baseState = lo === f0 ? start : middle;
            if (lo !== f0) {
              var quarter = (f0 + fm) / 2, dq = advance(a, b, f0, quarter, dissipated, p, e0), qs = stateAt(between(a, b, quarter), dq, p, e0, time);
              time += segmentTime(span * (fm - f0), start.v, qs.v, middle.v); baseState.t = time;
            }
            for (var k = 0; k < 48 && (hi - lo) * span > 1e-11 * Math.max(1, path.length); k++) {
              var f = (lo + hi) / 2, d = advance(a, b, baseF, f, baseD, p, e0), st = stateAt(between(a, b, f), d, p, e0, time);
              var bad = invalidState(st, p, false);
              if (bad) { hi = f; which = bad; } else lo = f;
            }
            var fe = (lo + hi) / 2, de = advance(a, b, baseF, fe, baseD, p, e0), eventState = stateAt(between(a, b, fe), de, p, e0, time);
            if (which.status === 'stalled') {
              var zeroDrive = (eventState.gravity * eventState.ty - p.friction * Math.abs(eventState.gravity * eventState.tx)) / (1 + p.beta);
              if (zeroDrive >= -1e-9 * Math.max(1, Math.abs(eventState.gravity))) {
                diag.warnings.push('A spatial step approached zero speed without a finite stopping force; refine geometry/resolution. No finite physical stop is asserted.');
                return stop(baseState, {status: 'invalid', reason: 'unresolved-zero-speed-approach'});
              }
              eventState.q = 0; eventState.v = 0; eventState.speed = 0; eventState.kinetic = 0; eventState.translational = 0; eventState.rotational = 0;
            }
            var fhalf = (baseF + fe) / 2, dh = advance(a, b, baseF, fhalf, baseD, p, e0), halfState = stateAt(between(a, b, fhalf), dh, p, e0, time);
            eventState.t = time + segmentTime(span * (fe - baseF), baseState.v, halfState.v, eventState.v);
            if (!Number.isFinite(eventState.t)) return stop(baseState, {status: 'invalid', reason: 'unresolved-zero-speed-approach'});
            observe(eventState, false); diag.quadratureSteps++;
            return stop(eventState, which);
          }
          var dt = segmentTime(span * (f1 - f0), start.v, middle.v, end.v);
          if (!Number.isFinite(dt)) return stop(start, {status: 'invalid', reason: 'unresolved-zero-speed-interval'});
          middle.t = time + span * (fm - f0) * 2 / (start.v + middle.v);
          time += dt; end.t = time;
          observe(start, false); observe(middle, false); observe(end, true);
          dissipated = dend; diag.quadratureSteps++;
          if (end.cusp && end.v > 1e-10) return stop(end, {status: 'invalid', reason: 'singular-curvature-arrival'});
          f0 = f1;
        }
      }
      result.status = 'complete'; result.reason = 'arrived'; result.completed = true; result.time = time;
      result.duration = time; result.distance = path.length; diag.finalEnergy = e0 - dissipated; diag.dissipated = dissipated;
      return result;
    } catch (error) {
      result.status = 'invalid'; result.reason = error && error.message ? error.message : String(error);
      result.diagnostics.error = result.reason; return result;
    }
  }
  function sampleAt(samplesOrResult, time) {
    var samples = Array.isArray(samplesOrResult) ? samplesOrResult : samplesOrResult.samples;
    if (!samples || !samples.length) return null;
    if (time <= samples[0].t) return samples[0];
    if (time >= samples[samples.length - 1].t) return samples[samples.length - 1];
    var lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (samples[m].t < time) lo = m; else hi = m; }
    var a = samples[lo], b = samples[hi], f = (time - a.t) / (b.t - a.t), out = {};
    Object.keys(a).forEach(function (key) { out[key] = typeof a[key] === 'number' && Number.isFinite(a[key]) && Number.isFinite(b[key]) ? lerp(a[key], b[key], f) : a[key]; });
    out.t = time; return out;
  }
  return {defaults: DEFAULTS, parameters: parameters, gravityAt: gravityAt, potentialAt: potentialAt,
    evaluate: evaluate, simulate: evaluate, sampleAt: sampleAt, prepareGeometry: geometry};
}));
