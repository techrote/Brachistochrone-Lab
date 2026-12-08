/* Brachistochrone Lab: deterministic geometry, SI units, positive y downward.
 * No runtime dependencies. The cubic interpolant is shape-preserving and C1;
 * curvature has finite one-sided values at its knots. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrachistoCurves = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var PI = Math.PI, TAU = 2 * PI;
  var GX = [0.06943184420297371, 0.33000947820757187, 0.6699905217924281, 0.9305681557970262];
  var GW = [0.17392742256872693, 0.32607257743127307, 0.32607257743127307, 0.17392742256872693];

  function finite(value, name, fallback) {
    if (value === undefined && fallback !== undefined) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be finite');
    return value;
  }
  function positive(value, name, fallback) {
    value = finite(value, name, fallback);
    if (value <= 0) throw new RangeError(name + ' must be positive');
    return value;
  }
  function countValue(value, fallback, max) {
    value = finite(value, 'sample count', fallback);
    if (!Number.isInteger(value) || value < 2 || value > max) throw new RangeError('sample count must be an integer from 2 to ' + max);
    return value;
  }
  function cloneNodes(nodes) {
    if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > 257) throw new RangeError('Use 2 to 257 control nodes');
    return nodes.map(function (p, i) {
      if (!p || typeof p !== 'object') throw new TypeError('Each control node must be an {x,y} object');
      var q = {x: finite(p.x, 'node x'), y: finite(p.y, 'node y')};
      if (i && q.x <= nodes[i - 1].x) throw new RangeError('Control nodes must have strictly increasing x');
      return q;
    });
  }
  function restTimeApplies(o) {
    return !(o.launch || o.friction || o.drag || o.linearDrag || o.gravityGradient);
  }
  function thetaMinusSin(theta) {
    if (Math.abs(theta) < 0.01) {
      var z = theta * theta;
      return theta * z * (1 / 6 - z / 120 + z * z / 5040 - z * z * z / 362880);
    }
    return theta - Math.sin(theta);
  }
  function thetaFor(span, drop) {
    positive(span, 'span');
    drop = finite(drop, 'drop');
    if (drop < 0) throw new RangeError('The reference cycloid requires a non-negative drop');
    if (drop === 0) return TAU;
    var ratio = drop / span, lo = 0, hi = TAU;
    for (var i = 0; i < 90; i++) {
      var m = (lo + hi) / 2;
      var r = 2 * Math.sin(m / 2) * Math.sin(m / 2) / thetaMinusSin(m);
      if (r > ratio) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  }
  function cycloidPoint(radius, theta, cusp) {
    var h = theta / 2, sn = Math.sin(h), cs = Math.cos(h);
    return {
      x: radius * thetaMinusSin(theta), y: 2 * radius * sn * sn,
      tx: Math.max(0, sn), ty: cs,
      // At the ideal cusp the curvature is singular. kappa=0 is ONLY an
      // endpoint convention together with cusp:true, never a finite-curvature
      // approximation. The mechanics evaluator rejects nonzero cusp launch.
      kappa: cusp ? 0 : 1 / (4 * radius * sn), cusp: !!cusp,
      s: 8 * radius * Math.sin(theta / 4) * Math.sin(theta / 4)
    };
  }
  function straight(options) {
    var o = options || {}, span = positive(o.span, 'span', 12), drop = finite(o.drop, 'drop', 6);
    var n = countValue(o.count, 400, 32768), x0 = finite(o.startX, 'startX', 0), y0 = finite(o.startY, 'startY', 0);
    var length = Math.hypot(span, drop), tx = span / length, ty = drop / length, points = [];
    for (var i = 0; i <= n; i++) points.push({x: x0 + span * i / n, y: y0 + drop * i / n, tx: tx, ty: ty, kappa: 0, s: length * i / n});
    return {kind: 'straight', points: points, nodes: [{x: x0, y: y0}, {x: x0 + span, y: y0 + drop}], length: length,
      bounds: {minY: Math.min(y0, y0 + drop), maxY: Math.max(y0, y0 + drop), maxSlope: Math.abs(drop / span), lengthLower: length, lengthUpper: length, certification: 'exact'}};
  }
  function cycloid(options) {
    var o = options || {}, span = positive(o.span, 'span', 12), drop = finite(o.drop, 'drop', 6);
    var launch = finite(o.launch, 'launch', 0);
    if (launch < 0) throw new RangeError('launch must be non-negative');
    if (launch > 0) return launchedCycloid(o);
    var n = countValue(o.count, 800, 32768), theta = thetaFor(span, drop), radius = span / thetaMinusSin(theta);
    var g = positive(o.gravity, 'gravity', 9.81), beta = finite(o.beta, 'beta', 0);
    if (beta < 0) throw new RangeError('beta must be non-negative');
    var points = [];
    for (var i = 0; i <= n; i++) points.push(cycloidPoint(radius, theta * i / n, i === 0 || (i === n && drop === 0)));
    points[n].x = span; points[n].y = drop;
    var length = 8 * radius * Math.sin(theta / 4) * Math.sin(theta / 4);
    return {kind: 'cycloid', points: points, length: length,
      analytic: {radius: radius, theta: theta, time: theta * Math.sqrt(radius * (1 + beta) / g), applies: restTimeApplies(o), conditions: 'Rest, uniform positive gravity, no dissipation, imposed centre-of-mass path'},
      bounds: {minY: 0, maxY: theta > PI ? 2 * radius : drop, maxSlope: Infinity, lengthLower: length, lengthUpper: length, certification: 'exact'},
      warnings: ['The initial ideal cusp has singular curvature; nonzero launch is not an admissible finite-reaction trajectory.']};
  }
  function launchedCycloid(options) {
    var o = options || {}, span = positive(o.span, 'span', 12), drop = finite(o.drop, 'drop', 6), launch = finite(o.launch, 'launch', 0);
    if (drop < 0 || launch < 0) throw new RangeError('The launch-aware reference requires non-negative drop and launch');
    if (launch === 0) return cycloid(o);
    var n = countValue(o.count, 800, 32768), g = positive(o.gravity, 'gravity', 9.81), beta = finite(o.beta, 'beta', 0);
    if (beta < 0) throw new RangeError('beta must be non-negative');
    var h0 = (1 + beta) * launch * launch / (2 * g), h1 = h0 + drop, minimumRadius = h1 / 2;
    if (!(h0 > 0) || !Number.isFinite(h1)) throw new RangeError('Launch energy is outside the supported finite range');
    function angles(radius, rising) {
      var t0 = 2 * Math.asin(Math.sqrt(Math.min(1, h0 / (2 * radius))));
      var t1 = 2 * Math.asin(Math.sqrt(Math.min(1, h1 / (2 * radius))));
      if (rising) t1 = TAU - t1;
      return {t0: t0, t1: t1, x: radius * (thetaMinusSin(t1) - thetaMinusSin(t0))};
    }
    var atMinimum = angles(minimumRadius, false), rising = span > atMinimum.x;
    var lo = minimumRadius, hi = Math.max(minimumRadius * 2, span), bracket = angles(hi, rising), guard = 0;
    while ((rising ? bracket.x < span : bracket.x > span) && guard++ < 100) {
      hi *= 2; bracket = angles(hi, rising);
    }
    if (guard >= 100 || !Number.isFinite(hi)) throw new RangeError('Unable to bracket the launch-aware reference');
    for (var k = 0; k < 90; k++) {
      var mid = (lo + hi) / 2, a = angles(mid, rising);
      if (rising ? a.x < span : a.x > span) lo = mid;
      else hi = mid;
    }
    var radius = (lo + hi) / 2, solution = angles(radius, rising), t0 = solution.t0, t1 = solution.t1;
    var x0 = radius * thetaMinusSin(t0), s0 = 8 * radius * Math.sin(t0 / 4) * Math.sin(t0 / 4), points = [];
    for (var i = 0; i <= n; i++) {
      var p = cycloidPoint(radius, t0 + (t1 - t0) * i / n, false);
      p.x -= x0; p.y -= h0; p.s -= s0;
      points.push(p);
    }
    points[0].x = 0; points[0].y = 0; points[0].s = 0;
    points[n].x = span; points[n].y = drop;
    var length = 4 * radius * (Math.cos(t0 / 2) - Math.cos(t1 / 2));
    var maxSlope = Math.max(Math.abs(Math.cos(t0 / 2) / Math.sin(t0 / 2)), Math.abs(Math.cos(t1 / 2) / Math.sin(t1 / 2)));
    return {kind: 'launched-cycloid', points: points, length: length,
      analytic: {radius: radius, theta: t1, startTheta: t0, launchHeight: h0, time: (t1 - t0) * Math.sqrt(radius * (1 + beta) / g), applies: !(o.friction || o.drag || o.linearDrag || o.gravityGradient), conditions: 'Prescribed initial speed, uniform positive gravity, no dissipation, imposed centre-of-mass path, no slip'},
      bounds: {minY: 0, maxY: t1 > PI ? 2 * radius - h0 : drop, maxSlope: maxSlope, lengthLower: length, lengthUpper: length, certification: 'exact'},
      warnings: []};
  }
  function tautochrone(options) {
    var o = options || {}, radius = positive(o.radius, 'radius', 3), fraction = finite(o.startFraction, 'startFraction', 0);
    if (fraction < 0 || fraction >= 1) throw new RangeError('startFraction must be in [0,1); 0 is cusp and 1 is the already-reached bottom');
    var n = countValue(o.count, 800, 32768), g = positive(o.gravity, 'gravity', 9.81), beta = finite(o.beta, 'beta', 0);
    if (beta < 0) throw new RangeError('beta must be non-negative');
    var theta0 = fraction * PI, points = [], s0 = 8 * radius * Math.sin(theta0 / 4) * Math.sin(theta0 / 4);
    for (var i = 0; i <= n; i++) {
      // Quadratic spacing resolves the integrable release-from-rest singularity.
      var theta = theta0 + (PI - theta0) * (i / n) * (i / n);
      var p = cycloidPoint(radius, theta, fraction === 0 && i === 0);
      p.s -= s0;
      points.push(p);
    }
    points[n].x = radius * PI; points[n].y = 2 * radius;
    var length = 4 * radius * Math.cos(theta0 / 2);
    return {kind: 'tautochrone', points: points, length: length,
      analytic: {radius: radius, theta: PI, startTheta: theta0, startFraction: fraction, time: PI * Math.sqrt(radius * (1 + beta) / g), applies: restTimeApplies(o), conditions: 'Released from rest before bottom, uniform gravity, no dissipation, imposed centre-of-mass path'},
      bounds: {minY: points[0].y, maxY: 2 * radius, maxSlope: fraction === 0 ? Infinity : Math.cos(theta0 / 2) / Math.sin(theta0 / 2), lengthLower: length, lengthUpper: length, certification: 'exact'}};
  }
  function endpointSlope(h0, h1, d0, d1) {
    var m = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (m * d0 <= 0) return 0;
    if (d0 * d1 <= 0 && Math.abs(m) > Math.abs(3 * d0)) return 3 * d0;
    return m;
  }
  function interpolant(nodes) {
    var p = cloneNodes(nodes), n = p.length, h = [], d = [], m = new Array(n), segments = [];
    for (var i = 0; i < n - 1; i++) { h.push(p[i + 1].x - p[i].x); d.push((p[i + 1].y - p[i].y) / h[i]); }
    if (n === 2) { m[0] = d[0]; m[1] = d[0]; }
    else {
      m[0] = endpointSlope(h[0], h[1], d[0], d[1]);
      m[n - 1] = endpointSlope(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
      for (var j = 1; j < n - 1; j++) {
        if (d[j - 1] * d[j] <= 0) m[j] = 0;
        else {
          var w1 = 2 * h[j] + h[j - 1], w2 = h[j] + 2 * h[j - 1];
          m[j] = (w1 + w2) / (w1 / d[j - 1] + w2 / d[j]);
        }
      }
    }
    for (var k = 0; k < n - 1; k++) {
      var y0 = p[k].y, y1 = p[k + 1].y, width = h[k];
      segments.push({x: p[k].x, h: width, a: 2 * y0 - 2 * y1 + width * (m[k] + m[k + 1]), b: -3 * y0 + 3 * y1 - width * (2 * m[k] + m[k + 1]), c: width * m[k], d: y0,
        bezier: [p[k], {x: p[k].x + width / 3, y: y0 + width * m[k] / 3}, {x: p[k + 1].x - width / 3, y: y1 - width * m[k + 1] / 3}, p[k + 1]]});
    }
    return {nodes: p, segments: segments, slopes: m};
  }
  function valueAt(seg, u) { return ((seg.a * u + seg.b) * u + seg.c) * u + seg.d; }
  function slopeAt(seg, u) { return ((3 * seg.a * u + 2 * seg.b) * u + seg.c) / seg.h; }
  function pointAt(seg, u) {
    var slope = slopeAt(seg, u), second = (6 * seg.a * u + 2 * seg.b) / (seg.h * seg.h), norm = Math.hypot(1, slope);
    return {x: seg.x + seg.h * u, y: valueAt(seg, u), tx: 1 / norm, ty: slope / norm, kappa: -second / (norm * norm * norm)};
  }
  function arcSegment(seg, u0, u1) {
    var sum = 0, du = u1 - u0;
    for (var k = 0; k < GX.length; k++) sum += GW[k] * Math.hypot(1, slopeAt(seg, u0 + du * GX[k]));
    return seg.h * du * sum;
  }
  function distance(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function midpoint(a, b) { return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; }
  function splitBezier(b) {
    var a = midpoint(b[0], b[1]), c = midpoint(b[1], b[2]), d = midpoint(b[2], b[3]), e = midpoint(a, c), f = midpoint(c, d), g = midpoint(e, f);
    return [[b[0], a, e, g], [g, f, d, b[3]]];
  }
  function bezierLengthBounds(bezier, tolerance, depth) {
    var lower = distance(bezier[0], bezier[3]);
    var upper = distance(bezier[0], bezier[1]) + distance(bezier[1], bezier[2]) + distance(bezier[2], bezier[3]);
    if (upper - lower <= tolerance || depth >= 18) return {lower: lower, upper: upper};
    var halves = splitBezier(bezier), left = bezierLengthBounds(halves[0], tolerance / 2, depth + 1), right = bezierLengthBounds(halves[1], tolerance / 2, depth + 1);
    return {lower: left.lower + right.lower, upper: left.upper + right.upper};
  }
  function lengthBounds(curve, tolerance) {
    if (!curve || !curve.segments) return {lower: curve.bounds.lengthLower, upper: curve.bounds.lengthUpper};
    var tol = positive(tolerance, 'length tolerance', 1e-7 * Math.max(1, curve.length)), lower = 0, upper = 0;
    curve.segments.forEach(function (seg) {
      var b = bezierLengthBounds(seg.bezier, tol / curve.segments.length, 0);
      lower += b.lower; upper += b.upper;
    });
    return {lower: lower, upper: upper};
  }
  function custom(nodes, options) {
    var o = options || {}, n = countValue(o.samplesPerSegment, 16, 256), it = interpolant(nodes), points = [], s = 0;
    var minY = Infinity, maxY = -Infinity, maxSlope = 0, lower = 0, upper = 0;
    it.nodes.forEach(function (p) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    it.segments.forEach(function (seg, i) {
      maxSlope = Math.max(maxSlope, Math.abs(slopeAt(seg, 0)), Math.abs(slopeAt(seg, 1)));
      if (seg.a !== 0) {
        var root = -seg.b / (3 * seg.a);
        if (root > 0 && root < 1) maxSlope = Math.max(maxSlope, Math.abs(slopeAt(seg, root)));
      }
      lower += distance(seg.bezier[0], seg.bezier[3]);
      upper += distance(seg.bezier[0], seg.bezier[1]) + distance(seg.bezier[1], seg.bezier[2]) + distance(seg.bezier[2], seg.bezier[3]);
      var prevU = 0;
      for (var j = 0; j <= n; j++) {
        var u = (1 - Math.cos(PI * j / n)) / 2;
        if (i && j === 0) continue;
        var p = pointAt(seg, u);
        if (j) s += arcSegment(seg, prevU, u);
        p.s = s;
        if (j === n && i < it.segments.length - 1) {
          p.kappaBefore = p.kappa;
          p.kappaAfter = pointAt(it.segments[i + 1], 0).kappa;
          p.kappa = (p.kappaBefore + p.kappaAfter) / 2;
        }
        points.push(p); prevU = u;
      }
    });
    // Preserve the exact user endpoints through configuration round trips.
    points[0].x = it.nodes[0].x; points[0].y = it.nodes[0].y;
    points[points.length - 1].x = it.nodes[it.nodes.length - 1].x; points[points.length - 1].y = it.nodes[it.nodes.length - 1].y;
    return {kind: 'custom', points: points, nodes: it.nodes, segments: it.segments, length: s, samplesPerSegment: n,
      bounds: {minY: minY, maxY: maxY, maxSlope: maxSlope, lengthLower: lower, lengthUpper: upper, certification: 'exact cubic extrema; certified Bezier arc-length bounds'},
      continuity: 'C1; curvature has one-sided limits at knots'};
  }
  function evaluateY(curveOrNodes, x) {
    var curve = Array.isArray(curveOrNodes) ? interpolant(curveOrNodes) : curveOrNodes;
    var segs = curve.segments;
    if (!segs || !segs.length) throw new TypeError('evaluateY requires custom geometry or control nodes');
    x = finite(x, 'x');
    var lo = 0, hi = segs.length - 1;
    if (x < segs[0].x || x > segs[hi].x + segs[hi].h) throw new RangeError('x is outside the custom track');
    while (lo < hi) {
      var m = Math.floor((lo + hi) / 2);
      if (segs[m].x + segs[m].h < x) lo = m + 1;
      else hi = m;
    }
    var seg = segs[lo];
    return valueAt(seg, Math.max(0, Math.min(1, (x - seg.x) / seg.h)));
  }
  function controlNodes(options) {
    var o = options || {}, span = positive(o.span, 'span', 12), drop = finite(o.drop, 'drop', 6), n = countValue(o.count, 9, 129);
    var bow = finite(o.bow, 'bow', 0.55), power = positive(o.power, 'power', 2), out = [];
    for (var i = 0; i < n; i++) {
      var u = Math.pow(i / (n - 1), power);
      out.push({x: span * u, y: drop * (u + 4 * bow * u * (1 - u))});
    }
    return out;
  }
  function refineNodes(nodes, maxNodes) {
    var curve = custom(nodes, {samplesPerSegment: 2}), out = [], limit = Math.min(257, maxNodes || 257);
    if (nodes.length >= limit) return cloneNodes(nodes);
    var insertions = Math.min(nodes.length - 1, limit - nodes.length);
    var chosen = new Set();
    for (var k = 0; k < insertions; k++) chosen.add(Math.floor(k * (nodes.length - 1) / insertions));
    for (var i = 0; i < nodes.length - 1; i++) {
      out.push({x: nodes[i].x, y: nodes[i].y});
      if (chosen.has(i)) {
        var x = (nodes[i].x + nodes[i + 1].x) / 2;
        out.push({x: x, y: evaluateY(curve, x)});
      }
    }
    out.push({x: nodes[nodes.length - 1].x, y: nodes[nodes.length - 1].y});
    return out;
  }
  return {straight: straight, cycloid: cycloid, launchedCycloid: launchedCycloid, tautochrone: tautochrone, custom: custom, controlNodes: controlNodes,
    thetaFor: thetaFor, evaluateY: evaluateY, refineNodes: refineNodes, lengthBounds: lengthBounds, cloneNodes: cloneNodes};
}));
