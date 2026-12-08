/* Deterministic, interruptible direct search. An incumbent is a feasible
 * numerical trajectory in a finite C1 curve family, not a global-optimum proof. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./curves.js'), require('./mechanics.js'));
  else root.BrachistoOptimiser = factory(root.BrachistoCurves, root.BrachistoMechanics);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Curves, Mechanics) {
  'use strict';
  function clone(nodes) { return nodes.map(function (p) { return {x: p.x, y: p.y}; }); }
  function finiteOption(value, fallback, min, max, name, integer) {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new RangeError(name + ' must be ' + (integer ? 'an integer ' : '') + 'between ' + min + ' and ' + max);
    return value;
  }
  function constraintsOf(input) {
    var c = input || {}, out = {minDepth: 0, maxDepth: Infinity, maxSlope: Infinity, maxLength: Infinity};
    Object.keys(out).forEach(function (key) {
      if (c[key] === undefined || c[key] === null) return;
      if (typeof c[key] !== 'number' || Number.isNaN(c[key]) || c[key] === -Infinity || (key !== 'minDepth' && c[key] < 0)) throw new RangeError('Invalid ' + key + ' constraint');
      out[key] = c[key];
    });
    if (!Number.isFinite(out.minDepth) || out.maxDepth < out.minDepth) throw new RangeError('Depth bounds must be ordered, with finite minDepth');
    return out;
  }
  function polylineBounds(points) {
    if (points.length < 2) throw new RangeError('A polyline requires at least two points');
    var minY = Infinity, maxY = -Infinity, length = 0, slope = 0;
    points.forEach(function (p, i) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new TypeError('Finite points required');
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      if (i) {
        var dx = p.x - points[i - 1].x, dy = p.y - points[i - 1].y;
        if (dx <= 0) throw new RangeError('Constraint checks require strictly increasing x');
        length += Math.hypot(dx, dy); slope = Math.max(slope, Math.abs(dy / dx));
      }
    });
    return {minY: minY, maxY: maxY, maxSlope: slope, lengthLower: length, lengthUpper: length, certification: 'supplied polyline only'};
  }
  function checkConstraints(curve, input) {
    var c = constraintsOf(input), bounds;
    if (Array.isArray(curve)) bounds = polylineBounds(curve);
    else if (curve && curve.bounds) bounds = curve.bounds;
    else if (curve && Array.isArray(curve.points)) bounds = polylineBounds(curve.points);
    else throw new TypeError('Pass a curve geometry object or an explicit polyline');
    var violations = [], tol = 1e-10 * Math.max(1, Math.abs(bounds.minY), Math.abs(bounds.maxY));
    if (bounds.minY < c.minDepth - tol) violations.push({kind: 'minDepth', actual: bounds.minY, limit: c.minDepth});
    if (bounds.maxY > c.maxDepth + tol) violations.push({kind: 'maxDepth', actual: bounds.maxY, limit: c.maxDepth});
    if (bounds.maxSlope > c.maxSlope + 1e-10 * Math.max(1, c.maxSlope)) violations.push({kind: 'maxSlope', actual: bounds.maxSlope, limit: c.maxSlope});
    var lengthLower = bounds.lengthLower, lengthUpper = bounds.lengthUpper;
    if (Number.isFinite(c.maxLength) && lengthLower <= c.maxLength && lengthUpper > c.maxLength && curve.segments) {
      var refined = Curves.lengthBounds(curve, 1e-8 * Math.max(1, c.maxLength));
      lengthLower = refined.lower; lengthUpper = refined.upper;
    }
    // Reject a boundary case whose certified upper bound remains above its cap.
    if (lengthUpper > c.maxLength + 1e-10 * Math.max(1, c.maxLength)) violations.push({kind: lengthLower > c.maxLength ? 'maxLength' : 'length-bound-unresolved', actual: lengthUpper, lower: lengthLower, limit: c.maxLength});
    return {feasible: violations.length === 0, violations: violations, bounds: {minY: bounds.minY, maxY: bounds.maxY, maxSlope: bounds.maxSlope, lengthLower: lengthLower, lengthUpper: lengthUpper}, certification: bounds.certification, constraints: c};
  }
  function copyCheck(check) {
    return check ? {feasible:check.feasible, violations:check.violations.map(function (v) {return Object.assign({},v);}),
      bounds:Object.assign({},check.bounds),certification:check.certification,constraints:Object.assign({},check.constraints)} : null;
  }
  function createSearch(spec) {
    if (!Curves || !Mechanics || typeof Mechanics.evaluate !== 'function') throw new Error('Load curves.js and mechanics.js before optimiser.js');
    spec = spec || {};
    var options = spec.options || {}, params = Object.assign({}, spec.params || {}), constraints = constraintsOf(spec.constraints);
    var inputNodes = Curves.cloneNodes(spec.nodes || Curves.controlNodes());
    if (inputNodes.length > 65) throw new RangeError('The interactive search accepts at most 65 control nodes');
    var maxEvaluations = finiteOption(options.maxEvaluations, 6000, 1, 100000, 'maxEvaluations', true);
    var samplesPerSegment = finiteOption(options.samplesPerSegment, 16, 4, 128, 'samplesPerSegment', true);
    var maxMillis = finiteOption(options.maxMillis, 12, 1, 1000, 'maxMillis', false);
    var substeps = finiteOption(options.substeps, 1, 1, 32, 'substeps', true);
    var maxNodes = finiteOption(options.maxNodes, Math.max(33, inputNodes.length), inputNodes.length, 65, 'maxNodes', true);
    var span = inputNodes[inputNodes.length - 1].x - inputNodes[0].x;
    var scale = Math.max(1, Math.abs(inputNodes[inputNodes.length - 1].y - inputNodes[0].y), span / 3);
    var initialStep = finiteOption(options.initialStep, scale * 0.18, 1e-8, 1e6, 'initialStep', false);
    var minStep = finiteOption(options.minStep, Math.min(scale * 1e-4, initialStep / 8), 1e-10, initialStep, 'minStep', false);
    var improvementTolerance = finiteOption(options.improvementTolerance, 2e-9, 0, 1, 'improvementTolerance', false);
    var evaluations = 0, iteration = 0, accepted = 0, done = false, reason = 'searching', stage = 0;
    var history = [], meshes = [], failures = {}, initialTime = Infinity, best = null, current = null;
    var stepSize = initialStep, directions = [], directionIndex = 0, passStart = null, passImproved = false;
    var restoration = [], pendingPattern = null, pendingRefinement = null, verification = null;
    var levels = options.meshLevels;
    if (levels !== undefined) {
      if (!Array.isArray(levels) || !levels.length || levels.some(function (n) { return !Number.isInteger(n) || n < 2 || n > 65; })) throw new RangeError('meshLevels must contain node counts from 2 to 65');
      levels = Array.from(new Set(levels.filter(function (n) { return n >= inputNodes.length; }))).sort(function (a, b) { return a - b; });
      if (levels.indexOf(inputNodes.length) < 0) levels.unshift(inputNodes.length);
      maxNodes = Math.max.apply(null, levels);
    } else {
      levels = [inputNodes.length];
      while (levels[levels.length - 1] < maxNodes) levels.push(Math.min(maxNodes, 2 * levels[levels.length - 1] - 1));
    }
    function countFailure(key) { failures[key] = (failures[key] || 0) + 1; }
    function evaluateNodes(nodes, kind) {
      evaluations++;
      var curve = Curves.custom(nodes, {samplesPerSegment: samplesPerSegment}), check = checkConstraints(curve, constraints);
      if (!check.feasible) { countFailure('geometry'); return {nodes: clone(nodes), curve: curve, time: Infinity, status: 'geometry', constraints: check, kind: kind}; }
      var run = Mechanics.evaluate(curve.points, params, {record: false, substeps: substeps});
      var time = run.completed && Number.isFinite(run.time) && run.time >= 0 ? run.time : Infinity;
      if (!Number.isFinite(time)) countFailure(run.status || 'invalid');
      return {nodes: clone(nodes), curve: curve, time: time, status: run.status, result: run, constraints: check, kind: kind};
    }
    function remember(candidate) {
      if (!Number.isFinite(candidate.time)) return false;
      if (!best || candidate.time < best.time - improvementTolerance * Math.max(1, best.time)) {
        best = candidate; accepted++;
        history.push({evaluation: evaluations, iteration: iteration, mesh: candidate.nodes.length, time: candidate.time, step: stepSize, kind: candidate.kind,
          improvement: Number.isFinite(initialTime) ? initialTime - candidate.time : null});
        return true;
      }
      return false;
    }
    function project(nodes) {
      return nodes.map(function (p, i) {
        return {x: p.x, y: (i === 0 || i === nodes.length - 1) ? p.y : Math.max(constraints.minDepth, Math.min(constraints.maxDepth, p.y))};
      });
    }
    function sameNodes(a, b) {
      return a.length === b.length && a.every(function (p, i) { return p.x === b[i].x && p.y === b[i].y; });
    }
    function makeDirections(nodes) {
      var out = [], n = nodes.length;
      // Broad modes and local coordinate polls; no analytic answer is injected.
      for (var k = 1; k <= Math.min(4, n - 2); k++) {
        var v = nodes.map(function (p, i) { return (i === 0 || i === n - 1) ? 0 : Math.sin(k * Math.PI * Math.sqrt((p.x - nodes[0].x) / span)); });
        out.push(v, v.map(function (x) { return -x; }));
      }
      for (var i = 1; i < n - 1; i++) {
        var width = (nodes[i + 1].x - nodes[i - 1].x) / span;
        var magnitude = Math.max(0.06, Math.sqrt(width));
        var direction = new Array(n).fill(0); direction[i] = magnitude;
        out.push(direction, direction.map(function (x) { return -x; }));
      }
      return out;
    }
    function beginPass() {
      passStart = current ? clone(current.nodes) : clone(inputNodes);
      directions = makeDirections(passStart); directionIndex = 0; passImproved = false; pendingPattern = null;
    }
    function finishPass() {
      iteration++;
      if (passImproved) {
        var pattern = project(current.nodes.map(function (p, i) { return {x: p.x, y: p.y + (p.y - passStart[i].y)}; }));
        if (!sameNodes(pattern, current.nodes)) pendingPattern = pattern;
        else beginPass();
        return;
      }
      stepSize *= 0.5;
      if (stepSize >= minStep) { beginPass(); return; }
      meshes.push({nodes: current.nodes.length, evaluations: evaluations, time: current.time, step: stepSize, outcome: 'poll-scale-exhausted'});
      if (stage < levels.length - 1) {
        stage++;
        var nodes = clone(current.nodes);
        while (nodes.length < levels[stage]) nodes = Curves.refineNodes(nodes, levels[stage]);
        pendingRefinement = nodes;
        stepSize = initialStep * Math.pow(0.55, stage);
      } else { done = true; reason = best ? 'poll-scale-exhausted' : 'no-feasible-trajectory'; }
    }
    function initialCandidates() {
      // Only restore an infeasible drawn input. Preserve every x and endpoint.
      restoration.push(project(inputNodes));
      var y0 = inputNodes[0].y, dy = inputNodes[inputNodes.length - 1].y - y0;
      [0, 0.35, 0.7, 1.2].forEach(function (bow) {
        restoration.push(project(inputNodes.map(function (p) {
          var u = (p.x - inputNodes[0].x) / span;
          return {x: p.x, y: y0 + dy * u + scale * bow * 4 * u * (1 - u)};
        })));
      });
    }
    function initialise() {
      current = evaluateNodes(inputNodes, 'initial');
      initialTime = current.time;
      remember(current);
      var a = inputNodes[0], b = inputNodes[inputNodes.length - 1];
      if (a.y < constraints.minDepth || b.y < constraints.minDepth || a.y > constraints.maxDepth || b.y > constraints.maxDepth || Math.abs((b.y - a.y) / span) > constraints.maxSlope || Math.hypot(span, b.y - a.y) > constraints.maxLength) {
        done = true; reason = 'infeasible-fixed-endpoints'; return;
      }
      if (!best) initialCandidates();
      beginPass();
    }
    initialise();
    if (!done && evaluations >= maxEvaluations) { done = true; reason = best ? 'evaluation-budget' : 'no-feasible-trajectory'; }
    function snapshot() {
      var selected = best || current, curve = selected && selected.curve;
      return {
        nodes: selected ? clone(selected.nodes) : clone(inputNodes), points: curve ? curve.points.map(function (p) { return Object.assign({}, p); }) : [],
        time: best ? best.time : Infinity, initialTime: initialTime, feasible: !!best, status: selected ? selected.status : 'invalid',
        improvement: best && Number.isFinite(initialTime) ? initialTime - best.time : null,
        relativeImprovement: best && Number.isFinite(initialTime) && initialTime > 0 ? (initialTime - best.time) / initialTime : null,
        history: history.map(function (p) { return Object.assign({}, p); }), done: done, reason: reason, evaluations: evaluations, maxEvaluations: maxEvaluations,
        iteration: iteration, accepted: accepted, mesh: current ? current.nodes.length : inputNodes.length, incumbentMesh: best ? best.nodes.length : null,
        stepSize: stepSize, meshes: meshes.map(function (m) { return Object.assign({}, m); }), failures: Object.assign({}, failures),
        constraints: Object.assign({},constraints), constraintCheck: selected ? copyCheck(selected.constraints) : null, verification: verification ? Object.assign({},verification) : null,
        method: 'Deterministic multiscale coordinate/pattern search in a C1 x-monotone cubic family',
        guarantee: 'Best feasible sampled incumbent; finite-search local result, not proof of global optimality.'
      };
    }
    function step(budget) {
      budget = finiteOption(budget, 8, 1, 10000, 'step budget', true);
      var start = Date.now(), used = 0, transitions = 0;
      while (!done && used < budget && (used === 0 || Date.now() - start < maxMillis)) {
        if (evaluations >= maxEvaluations) { done = true; reason = best ? 'evaluation-budget' : 'no-feasible-trajectory'; break; }
        if (++transitions > budget * 30 + 100) break;
        var candidate, nodes, direction;
        if (restoration.length) {
          nodes = restoration.shift();
          candidate = evaluateNodes(nodes, 'feasibility-restoration'); used++;
          if (candidate.time < current.time) current = candidate;
          remember(candidate);
          if (!restoration.length) beginPass();
          continue;
        }
        if (pendingRefinement) {
          candidate = evaluateNodes(pendingRefinement, 'mesh-refinement'); used++;
          pendingRefinement = null;
          current = candidate; remember(candidate); beginPass(); continue;
        }
        if (pendingPattern) {
          candidate = evaluateNodes(pendingPattern, 'pattern'); used++; pendingPattern = null;
          if (candidate.time < current.time - improvementTolerance * Math.max(1, Number.isFinite(current.time) ? current.time : 1)) current = candidate;
          remember(candidate); beginPass(); continue;
        }
        if (directionIndex >= directions.length) { finishPass(); continue; }
        direction = directions[directionIndex++];
        nodes = project(current.nodes.map(function (p, i) { return {x: p.x, y: p.y + stepSize * direction[i]}; }));
        if (sameNodes(nodes, current.nodes)) continue;
        candidate = evaluateNodes(nodes, 'poll'); used++;
        if (candidate.time < current.time - improvementTolerance * Math.max(1, Number.isFinite(current.time) ? current.time : 1)) {
          current = candidate; passImproved = true;
        }
        remember(candidate);
      }
      if (!done && evaluations >= maxEvaluations) { done = true; reason = best ? 'evaluation-budget' : 'no-feasible-trajectory'; }
      return snapshot();
    }
    function cancel() { done = true; reason = 'cancelled'; return snapshot(); }
    function verify(multiplier) {
      multiplier = finiteOption(multiplier, 2, 1, 8, 'verification multiplier', true);
      if (!best) return null;
      var count = Math.min(256, samplesPerSegment * multiplier), curve = Curves.custom(best.nodes, {samplesPerSegment: count}), check = checkConstraints(curve, constraints);
      var run = Mechanics.evaluate(curve.points, params, {record: false, substeps: Math.min(32, substeps * multiplier)});
      verification = {samplesPerSegment: count, substeps: Math.min(32, substeps * multiplier), time: run.completed ? run.time : Infinity, status: run.status,
        feasible: check.feasible && !!run.completed, difference: run.completed ? run.time - best.time : null,
        relativeDifference: run.completed && best.time > 0 ? Math.abs(run.time - best.time) / best.time : null};
      return Object.assign({}, verification);
    }
    return {step: step, snapshot: snapshot, cancel: cancel, verify: verify};
  }
  return {createSearch: createSearch, checkConstraints: checkConstraints};
}));
