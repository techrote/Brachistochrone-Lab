/* Brachistochrone Lab: dependency-free browser interface. */
(function () {
  'use strict';

  var C = window.BrachistoCurves, M = window.BrachistoMechanics, O = window.BrachistoOptimiser;
  var $ = function (id) { return document.getElementById(id); };
  var COLORS = { gold: '#efbc75', cyan: '#73d4c7', violet: '#a5a6ed', straight: '#8095a5', red: '#ed8490', blue: '#8ba6dd', ink: '#d1d9df' };
  var SCHEMA = 'brachistochrone-lab/v1';
  var EXPERIMENTS = {
    classic: { title: 'The shortest path is not the quickest.', description: 'Compare a straight ramp, an analytic cycloid, and your own track. A steeper early descent trades distance for speed.' },
    tautochrone: { title: 'Different starting points. The same arrival time.', description: 'Three releases share one cycloidal bowl. Equal arrival is an exact result for release from rest under uniform gravity without dissipation.' },
    rolling: { title: 'The same path. Three different bodies.', description: 'A slider, a solid sphere, and a hoop follow the same centre path. Rolling stores part of the available energy in rotation.' },
    friction: { title: 'The quickest route changes when energy is lost.', description: 'Coulomb friction depends on the track reaction, which changes with curvature and speed. Search for a useful path under the selected losses.' },
    constrained: { title: 'The fastest path has to fit.', description: 'A depth floor, a finite slope, and a length budget restrict the admissible track. References outside these bounds are identified and excluded from fastest-path labels.' },
    contact: { title: 'A track can guide a body only while contact is possible.', description: 'This humped surface can push but cannot pull. Watch the normal support vanish and inspect the departure; free flight does not count as a track arrival.' },
    variable: { title: 'Gravity can be a field, not a constant.', description: 'Acceleration increases or decreases with depth. The uniform-gravity cycloid remains a comparison while numerical search uses the selected force field.' }
  };
  var state = {
    config: null, tracks: [], bowl: null, elapsed: 0, running: false, finish: 1,
    frame: 0, lastFrame: 0, repeatTimer: 0, noticeTimer: 0, editMode: 'handles',
    selectedNode: 3, pointer: null, stroke: [], arenaView: null, editQueued: false,
    search: null, searching: false, searchToken: 0, snapshot: null, seedNodes: null,
    ghostPoints: null, history: [], sweep: null, sweeping: false, sweepToken: 0,
    refinement: null, revision: 0, activeDiagnostic: 'custom'
  };
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function finite(v) { return typeof v === 'number' && Number.isFinite(v); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function escapeHtml(v) { return String(v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmt(v, digits) { return finite(v) ? v.toFixed(digits == null ? 3 : digits) : '—'; }
  function fmtTime(v) { return finite(v) ? fmt(v, 4) + ' s' : 'No feasible arrival'; }
  function metric(v) {
    if (!finite(v)) return '—';
    if (Math.abs(v) >= 10000 || (Math.abs(v) > 0 && Math.abs(v) < .001)) return v.toExponential(2);
    return String(Number(v.toPrecision(4)));
  }
  function say(message, kind, persistent) {
    var el = $('notice');
    clearTimeout(state.noticeTimer);
    el.textContent = message; el.className = 'notice' + (kind ? ' ' + kind : ''); el.hidden = !message;
    if (message && !persistent) state.noticeTimer = setTimeout(function () { el.hidden = true; }, 9000);
  }
  function fail(message) { $('fatal').textContent = message; $('fatal').hidden = false; }

  if (!C || !M || !O) {
    fail('The numerical modules could not be loaded. Keep mechanics.js, curves.js, optimiser.js, app.js and app.css beside this HTML file, or open the standalone edition.');
    return;
  }

  function defaultConfig(experiment) {
    var cfg = {
      schema: SCHEMA, version: 1, experiment: experiment || 'classic',
      geometry: { span: 12, drop: 6, radius: 3, nodes: [] },
      physics: { gravity: 9.81, gravityGradient: 0, beta: 0, friction: 0, drag: 0, linearDrag: 0, launch: 0, contact: 'rail', staticFriction: null },
      constraints: { enabled: false, maxDepth: 8, maxSlope: null, maxLength: null },
      numerics: { samplesPerSegment: 24, substeps: 2, maxEvaluations: 2400 },
      playback: { rate: 1, repeat: false },
      sweep: { parameter: 'friction', from: 0, to: .3, count: 9 }
    };
    if (cfg.experiment === 'friction') cfg.physics.friction = .16;
    if (cfg.experiment === 'constrained') {
      cfg.geometry.drop = 3;
      cfg.constraints = { enabled: true, maxDepth: 3.7, maxSlope: 3.5, maxLength: 16 };
    }
    if (cfg.experiment === 'contact') {
      cfg.physics.contact = 'surface'; cfg.physics.launch = 4;
      cfg.geometry.nodes = [{x:0,y:0},{x:.9,y:1.2},{x:2.7,y:3.6},{x:4.8,y:1.9},{x:7.2,y:4.2},{x:9.5,y:4.7},{x:12,y:6}];
      cfg.sweep = { parameter: 'launch', from: 0, to: 10, count: 11 };
    }
    if (cfg.experiment === 'variable') {
      cfg.physics.gravityGradient = .9;
      cfg.sweep = { parameter: 'gravityGradient', from: -.5, to: 1.5, count: 11 };
    }
    if (cfg.experiment === 'rolling') cfg.sweep = { parameter: 'friction', from: 0, to: .2, count: 9 };
    if (cfg.experiment === 'tautochrone') cfg.sweep = { parameter: 'gravity', from: 1.62, to: 20, count: 9 };
    if (!cfg.geometry.nodes.length) cfg.geometry.nodes = C.controlNodes({ span: cfg.geometry.span, drop: cfg.geometry.drop, bow: .35, count: 9, power: 2 });
    return cfg;
  }

  function checkObject(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(name + ' must be an object.');
    return value;
  }
  function checkedNumber(value, name, min, max, integer) {
    if (!finite(value) || value < min || value > max || (integer && value !== Math.round(value))) {
      throw new Error(name + ' must be a finite ' + (integer ? 'integer ' : 'number ') + 'between ' + min + ' and ' + max + '.');
    }
    return value;
  }
  function checkedBoolean(value, name) {
    if (typeof value !== 'boolean') throw new Error(name + ' must be true or false.');
    return value;
  }
  function nullableNumber(value, name, min, max) { return value === null || value === undefined ? null : checkedNumber(value, name, min, max); }
  function validateConfig(input) {
    if (typeof input === 'string') {
      if (input.length > 250000) throw new Error('Experiment JSON is limited to 250 kB.');
      input = JSON.parse(input);
    }
    checkObject(input, 'Experiment');
    if (input.schema !== SCHEMA || input.version !== 1) throw new Error('Unsupported experiment schema. Expected ' + SCHEMA + ', version 1.');
    if (!Object.prototype.hasOwnProperty.call(EXPERIMENTS, input.experiment)) throw new Error('Unknown experiment type.');
    var g = checkObject(input.geometry, 'Geometry'), p = checkObject(input.physics, 'Physics');
    var c = checkObject(input.constraints, 'Constraints'), n = checkObject(input.numerics, 'Numerics');
    var b = checkObject(input.playback, 'Playback'), w = checkObject(input.sweep, 'Sweep');
    var out = {
      schema: SCHEMA, version: 1, experiment: input.experiment,
      geometry: { span: checkedNumber(g.span, 'Span', 1, 50), drop: checkedNumber(g.drop, 'Drop', .5, 30), radius: checkedNumber(g.radius, 'Bowl radius', .25, 10), nodes: [] },
      physics: {
        gravity: checkedNumber(p.gravity, 'Gravity', .1, 100), gravityGradient: checkedNumber(p.gravityGradient, 'Gravity gradient', -5, 5),
        beta: checkedNumber(p.beta, 'Inertia ratio', 0, 10), friction: checkedNumber(p.friction, 'Friction', 0, 2),
        drag: checkedNumber(p.drag, 'Quadratic drag', 0, 5), linearDrag: checkedNumber(p.linearDrag, 'Linear drag', 0, 5),
        launch: checkedNumber(p.launch, 'Launch speed', 0, 50), contact: p.contact,
        staticFriction: nullableNumber(p.staticFriction, 'Static friction', 0, 10)
      },
      constraints: { enabled: checkedBoolean(c.enabled, 'Geometry limits'), maxDepth: checkedNumber(c.maxDepth, 'Maximum depth', .5, 100), maxSlope: nullableNumber(c.maxSlope, 'Maximum slope', .1, 1000), maxLength: nullableNumber(c.maxLength, 'Maximum length', 1, 250) },
      numerics: { samplesPerSegment: checkedNumber(n.samplesPerSegment, 'Samples per segment', 4, 96, true), substeps: checkedNumber(n.substeps, 'Substeps', 1, 8, true), maxEvaluations: checkedNumber(n.maxEvaluations, 'Search budget', 64, 20000, true) },
      playback: { rate: checkedNumber(b.rate, 'Playback rate', .05, 4), repeat: checkedBoolean(b.repeat, 'Repeat') },
      sweep: { parameter: w.parameter, from: checkedNumber(w.from, 'Sweep start', -5, 100), to: checkedNumber(w.to, 'Sweep end', -5, 100), count: checkedNumber(w.count, 'Sweep samples', 3, 41, true) }
    };
    if (p.contact !== 'rail' && p.contact !== 'surface') throw new Error('Contact must be rail or surface.');
    if (!['friction', 'launch', 'gravity', 'gravityGradient', 'drag', 'beta'].includes(w.parameter)) throw new Error('Unsupported sweep parameter.');
    if (!Array.isArray(g.nodes) || g.nodes.length < 2 || g.nodes.length > 65) throw new Error('A custom curve needs 2 to 65 nodes.');
    out.geometry.nodes = g.nodes.map(function (node, i) {
      checkObject(node, 'Node ' + i);
      return { x: checkedNumber(node.x, 'Node x', 0, out.geometry.span), y: checkedNumber(node.y, 'Node depth', 0, 100) };
    });
    var nodes = out.geometry.nodes, last = nodes[nodes.length - 1], eps = 1e-8;
    if (Math.abs(nodes[0].x) > eps || Math.abs(nodes[0].y) > eps || Math.abs(last.x - out.geometry.span) > eps || Math.abs(last.y - out.geometry.drop) > eps) {
      throw new Error('The custom endpoints must be (0, 0) and (span, drop).');
    }
    for (var i = 1; i < nodes.length; i++) {
      if (nodes[i].x - nodes[i - 1].x < out.geometry.span * 1e-8) throw new Error('Custom-node x coordinates must increase strictly without almost-zero intervals.');
    }
    return out;
  }

  function numericInput(id, min, max, integer) {
    var el = $(id);
    if (el.value.trim() === '') throw new Error(el.closest('label').textContent.trim() + ' cannot be empty.');
    return checkedNumber(Number(el.value), id, min, max, integer);
  }
  function optionalInput(id, min, max) { return $(id).value.trim() === '' ? null : checkedNumber(Number($(id).value), id, min, max); }
  function selectValue(id, value) {
    var select = $(id), text = String(value);
    if (!Array.from(select.options).some(function (o) { return o.value === text; })) {
      var option = document.createElement('option'); option.value = text; option.textContent = text + (id === 'rate' ? '×' : ' (imported)'); select.appendChild(option);
    }
    select.value = text;
  }
  function syncControls() {
    var cfg = state.config, g = cfg.geometry, p = cfg.physics, n = cfg.numerics, c = cfg.constraints;
    ['gravity', 'gravityGradient', 'launch', 'friction', 'drag', 'linearDrag', 'beta'].forEach(function (key) { $(key).value = p[key]; });
    $('body').value = [0, .4, .5, 1].includes(p.beta) ? String(p.beta) : 'custom';
    $('contact').value = p.contact; $('gripCheck').checked = p.staticFriction !== null; $('staticFriction').value = p.staticFriction === null ? .8 : p.staticFriction;
    $('span').value = g.span; $('drop').value = g.drop; $('radius').value = g.radius;
    $('limitsEnabled').checked = c.enabled; $('maxDepth').value = c.maxDepth; $('maxSlope').value = c.maxSlope === null ? '' : c.maxSlope; $('maxLength').value = c.maxLength === null ? '' : c.maxLength;
    selectValue('resolution', n.samplesPerSegment); selectValue('substeps', n.substeps); $('maxEvaluations').value = n.maxEvaluations;
    selectValue('rate', cfg.playback.rate); $('repeat').checked = cfg.playback.repeat;
    $('sweepParameter').value = cfg.sweep.parameter; $('sweepFrom').value = cfg.sweep.from; $('sweepTo').value = cfg.sweep.to; $('sweepCount').value = cfg.sweep.count;
    updateContext();
  }
  function editable() { return state.config.experiment !== 'tautochrone' && state.config.experiment !== 'rolling'; }
  function isIdeal(p) { return p.gravityGradient === 0 && p.friction === 0 && p.drag === 0 && p.linearDrag === 0 && (p.beta === 0 || p.staticFriction === null || p.staticFriction === undefined); }
  function updateContext() {
    var cfg = state.config, p = cfg.physics, key = cfg.experiment, info = EXPERIMENTS[key], edit = editable();
    $('experimentTitle').textContent = info.title; $('experimentDescription').textContent = info.description;
    document.querySelectorAll('[data-experiment]').forEach(function (el) { var on = el.dataset.experiment === key; el.classList.toggle('active', on); el.setAttribute('aria-pressed', on); });
    var bodyText = key === 'rolling' ? 'Slider / sphere / hoop' : p.beta === 0 ? 'Sliding' : 'Rolling · β ' + metric(p.beta);
    $('modelBadge').textContent = bodyText + ' · ' + (p.contact === 'rail' ? 'captive track' : 'supporting surface');
    $('body').disabled = key === 'rolling'; $('betaField').hidden = $('body').value !== 'custom'; $('beta').disabled = key === 'rolling';
    $('gripCheckField').hidden = p.beta === 0 && key !== 'rolling'; $('gripField').hidden = !$('gripCheck').checked || $('gripCheckField').hidden;
    $('bodyHint').textContent = key === 'rolling' ? 'This experiment fixes β = 0, 2/5 and 1 for its three racers. They share the slider reference centre path.' : p.beta === 0 ? 'A point mass slides along the prescribed path. The selected track constraint supplies its normal reaction.' : p.staticFriction === null ? 'Ideal no-slip rolling is imposed. Grip is not limited unless traction checking is enabled; the line is the centre path.' : 'No-slip rolling is valid only while the required tangential contact force stays inside the selected static-friction limit.';
    $('frictionLabel').textContent = p.beta > 0 || key === 'rolling' ? 'Resistance coefficient μ' : 'Sliding friction μ';
    $('frictionHint').textContent = p.beta > 0 || key === 'rolling' ? 'For rolling, μ sets a resisting moment M/(mr) = μ|N/m|. For sliding it sets Coulomb friction. These are distinct models.' : 'Sliding uses Coulomb friction μ|N|, including the breakaway threshold. Drag opposes forward motion; lost energy is tracked.';
    $('radiusField').hidden = key !== 'tautochrone'; $('span').disabled = key === 'tautochrone'; $('drop').disabled = key === 'tautochrone';
    $('limitFields').hidden = !cfg.constraints.enabled;
    ['seedBow', 'seedStraight', 'seedCycloid', 'addNode'].forEach(function (id) { $(id).disabled = !edit || state.searching; });
    document.querySelectorAll('[data-edit]').forEach(function (el) { el.disabled = !edit && el.dataset.edit !== 'inspect'; });
    $('optimise').disabled = !edit || state.searching || state.sweeping || state.refining; $('stopOptimise').disabled = !state.searching; $('refine').disabled = state.searching || state.sweeping || state.refining;
    $('runSweep').disabled = state.searching || state.sweeping || state.refining; $('stopSweep').disabled = !state.sweeping;
    $('restoreSeed').disabled = !state.seedNodes || state.searching;
    $('geometryHint').textContent = key === 'tautochrone' ? 'All releases share the same cycloidal bowl: bottom (πa, 2a). Span and drop controls do not alter this experiment.' : key === 'rolling' ? 'All bodies share one reference centre path. Switch to Fastest descent to draw and optimise a custom track.' : 'Endpoints are fixed. Editable curves move left to right and stay at or below the start height. The line is the body’s centre path.';
    updateEditorHint();
  }
  function readSettings() {
    var cfg = clone(state.config), oldSpan = cfg.geometry.span, oldDrop = cfg.geometry.drop, p = cfg.physics;
    cfg.geometry.span = numericInput('span', 1, 50); cfg.geometry.drop = numericInput('drop', .5, 30); cfg.geometry.radius = numericInput('radius', .25, 10);
    cfg.geometry.nodes = cfg.geometry.nodes.map(function (q) { return { x: q.x * cfg.geometry.span / oldSpan, y: q.y * cfg.geometry.drop / oldDrop }; });
    p.gravity = numericInput('gravity', .1, 100); p.gravityGradient = numericInput('gravityGradient', -5, 5); p.launch = numericInput('launch', 0, 50);
    p.friction = numericInput('friction', 0, 2); p.drag = numericInput('drag', 0, 5); p.linearDrag = numericInput('linearDrag', 0, 5);
    p.beta = $('body').value === 'custom' ? numericInput('beta', 0, 10) : Number($('body').value);
    p.contact = $('contact').value; p.staticFriction = $('gripCheck').checked ? numericInput('staticFriction', 0, 10) : null;
    cfg.constraints = { enabled: $('limitsEnabled').checked, maxDepth: numericInput('maxDepth', .5, 100), maxSlope: optionalInput('maxSlope', .1, 1000), maxLength: optionalInput('maxLength', 1, 250) };
    cfg.numerics = { samplesPerSegment: numericInput('resolution', 4, 96, true), substeps: numericInput('substeps', 1, 8, true), maxEvaluations: numericInput('maxEvaluations', 64, 20000, true) };
    state.config = validateConfig(cfg);
  }
  function constraintsFor(cfg, search) {
    var c = { minDepth: 0 };
    if (cfg.constraints.enabled) {
      c.maxDepth = cfg.constraints.maxDepth;
      if (cfg.constraints.maxSlope !== null) c.maxSlope = cfg.constraints.maxSlope;
      if (cfg.constraints.maxLength !== null) c.maxLength = cfg.constraints.maxLength;
    } else if (search) {
      c.maxDepth = Math.min(100, Math.max(cfg.geometry.span * 2, cfg.geometry.drop * 2, 8, Math.max.apply(null, cfg.geometry.nodes.map(function (q) { return q.y; })) * 1.2));
    }
    return c;
  }
  function descriptorList(cfg, factor) {
    factor = factor || 1;
    var g = cfg.geometry, p = cfg.physics, sps = cfg.numerics.samplesPerSegment * factor;
    var count = Math.min(6000, Math.max(320, sps * 24)), descriptors = [];
    if (cfg.experiment === 'tautochrone') {
      [.2, .5, .8].forEach(function (fraction, i) {
        var geo = C.tautochrone(Object.assign({}, p, { radius: g.radius, startFraction: fraction, count: count }));
        descriptors.push({ id: 'release' + i, name: ['High release', 'Middle release', 'Low release'][i], color: [COLORS.gold, COLORS.cyan, COLORS.violet][i], geometry: geo, params: Object.assign({}, p), fraction: fraction });
      });
    } else if (cfg.experiment === 'rolling') {
      var shared = C.cycloid(Object.assign({}, p, { span: g.span, drop: g.drop, beta: 0, count: count }));
      [0, .4, 1].forEach(function (beta, i) {
        descriptors.push({ id: ['slider', 'sphere', 'hoop'][i], name: ['Sliding point', 'Solid sphere', 'Rolling hoop'][i], color: [COLORS.gold, COLORS.cyan, COLORS.violet][i], geometry: shared, params: Object.assign({}, p, { beta: beta }) });
      });
    } else {
      descriptors.push({ id: 'straight', name: 'Straight ramp', color: COLORS.straight, geometry: C.straight({ span: g.span, drop: g.drop, count: Math.max(160, sps * 12) }), params: Object.assign({}, p) });
      descriptors.push({ id: 'custom', name: 'Your curve', color: COLORS.cyan, geometry: C.custom(g.nodes, { samplesPerSegment: Math.min(256, sps) }), params: Object.assign({}, p) });
      try {
        descriptors.push({ id: 'cycloid', name: p.launch > 0 ? 'Shifted cycloid' : 'Cycloid reference', color: COLORS.gold, geometry: C.cycloid(Object.assign({}, p, { span: g.span, drop: g.drop, count: count })), params: Object.assign({}, p) });
      } catch (err) {
        descriptors.push({ id: 'cycloid', name: 'Cycloid reference', color: COLORS.gold, geometry: { points: [], analytic: null }, params: Object.assign({}, p), constructionError: err.message });
      }
    }
    return descriptors;
  }
  function evaluateDescriptor(track, cfg, factor) {
    try {
      if (track.constructionError) throw new Error(track.constructionError);
      track.result = M.evaluate(track.geometry.points, track.params, { substeps: Math.min(16, cfg.numerics.substeps * (factor || 1)), record: true, ballistic: true });
      track.constraintCheck = cfg.constraints.enabled ? O.checkConstraints(track.geometry, constraintsFor(cfg, false)) : { feasible: true, violations: [] };
    } catch (error) {
      track.result = { status: 'invalid', completed: false, time: Infinity, duration: 0, length: 0, samples: [], events: [], reason: error.message, diagnostics: {} };
      track.constraintCheck = { feasible: false, violations: [] };
    }
    track.samples = track.result.samples || track.result.trajectory || track.result.points || [];
    track.valid = track.result.status === 'complete' && track.result.completed !== false && finite(track.result.time) && track.constraintCheck.feasible;
    return track;
  }

  function clearSearch() {
    stopOptimisation(false); state.search = null; state.snapshot = null; state.history = [];
    state.seedNodes = null; state.ghostPoints = null; state.refinement = null;
    $('refinementResult').hidden = true;
    renderOptimisation();
  }
  function rebuild(options) {
    options = options || {};
    pauseRace();
    if (!options.preserveSearch) clearSearch();
    if (!options.preserveSweep) stopSweep('Experiment changed; previous sweep is no longer current.', true);
    if (!options.keepTime) state.elapsed = 0;
    state.revision++;
    try {
      state.tracks = descriptorList(state.config).map(function (track) { return evaluateDescriptor(track, state.config); });
      state.bowl = state.config.experiment === 'tautochrone' ? C.tautochrone({ radius: state.config.geometry.radius, startFraction: 0, count: 500 }).points : null;
      var times = state.tracks.map(function (track) {
        var duration = finite(track.result.duration) ? track.result.duration : finite(track.result.time) ? track.result.time : 0;
        var flight = ballisticSamples(track), end = flight.length ? flight[flight.length - 1].t : 0;
        return finite(end) ? Math.max(duration, end) : duration;
      });
      state.finish = Math.max.apply(null, [.01].concat(times));
      state.elapsed = Math.min(state.elapsed, state.finish);
      $('scrub').max = state.finish;
      $('fatal').hidden = true;
      renderResults();
      updateDiagnosticSelector();
      if (!options.skipTable) renderNodeTable();
      updateContext(); updateTransport(); drawAll();
      return true;
    } catch (error) {
      fail('The current experiment could not be evaluated: ' + error.message);
      return false;
    }
  }
  function chooseExperiment(key) {
    if (!Object.prototype.hasOwnProperty.call(EXPERIMENTS, key)) throw new Error('Unknown experiment.');
    state.config = validateConfig(defaultConfig(key)); state.selectedNode = 3; state.editMode = key === 'tautochrone' || key === 'rolling' ? 'inspect' : 'handles';
    $('notice').hidden = true; syncControls(); rebuild(); setEditMode(state.editMode);
    return getConfig();
  }
  function getConfig() { return clone(state.config); }
  function loadConfig(input) {
    var candidate = validateConfig(input);
    state.config = candidate; state.selectedNode = Math.min(3, candidate.geometry.nodes.length - 2);
    state.editMode = editable() ? 'handles' : 'inspect'; syncControls(); rebuild(); setEditMode(state.editMode);
    return getConfig();
  }
  function firstEvent(result) {
    return result.events && result.events.length ? result.events[0] : result.event || null;
  }
  function eventText(result) {
    var event = firstEvent(result);
    if (result.asymptotic || (event && event.t === Infinity)) return 'Asymptotic limit · no finite arrival';
    var reason = (event && (event.reason || event.message)) || result.reason || '';
    if (result.status === 'invalid') return reason || 'The selected model is not valid on this curve.';
    var time = finite(event && event.t) ? event.t : result.duration;
    var text = { detached: 'Loss of contact', stalled: 'Forward motion stops', slipping: 'Rolling traction exceeded' }[result.status] || result.status;
    return text + (finite(time) ? ' at ' + fmt(time, 4) + ' s' : '') + (reason ? ' · ' + String(reason).replace(/-/g, ' ') : '');
  }
  function geometryText(check) {
    if (check.feasible) return '';
    var names = { maxDepth: 'depth limit', minDepth: 'start-height limit', maxSlope: 'slope limit', maxLength: 'length limit', 'length-bound-unresolved': 'length not certified' };
    return 'Outside limits: ' + check.violations.map(function (v) { return names[v.kind] || v.kind; }).join(', ');
  }
  function renderResults() {
    var admissible = state.tracks.filter(function (t) { return t.valid; }), fastest = admissible.length ? Math.min.apply(null, admissible.map(function (t) { return t.result.time; })) : Infinity;
    var tied = admissible.filter(function (t) { return Math.abs(t.result.time - fastest) < .0005; }).length > 1;
    $('raceResults').innerHTML = state.tracks.map(function (track) {
      var result = track.result, done = result.status === 'complete', win = track.valid && Math.abs(result.time - fastest) < .0005;
      var lastSample = track.samples.length ? track.samples[track.samples.length - 1] : null;
      var event = !done ? eventText(result) : !track.constraintCheck.feasible ? geometryText(track.constraintCheck) : '';
      var status = result.asymptotic ? 'Asymptotic' : { detached: 'Detached', stalled: 'Stalled', slipping: 'Slipping', invalid: 'Invalid' }[result.status] || result.status;
      var timeHTML = done ? fmt(result.time, 3) + '<span class="time-unit">s</span>' : escapeHtml(status);
      var length = finite(result.length) ? result.length : track.geometry.length;
      var speed = lastSample ? (lastSample.v === undefined ? lastSample.speed : lastSample.v) : null;
      return '<article class="race-card' + (win ? ' winner' : '') + '" style="--track:' + track.color + '"><div class="race-card-heading"><i class="race-dot"></i><span class="race-name">' + escapeHtml(track.name) + '</span>' + (win ? '<span class="race-badge">' + (tied ? 'Equal' : 'Fastest') + '</span>' : '') + '</div><div class="race-time' + (!done ? ' event-time' : '') + '">' + timeHTML + '</div><div class="race-meta">' + fmt(length, 2) + ' m track · ' + fmt(speed, 2) + ' m/s' + (done ? ' at end' : result.asymptotic ? ' at preview' : ' at event') + '</div>' + (event ? '<div class="race-event">' + escapeHtml(event) + '</div>' : '') + '</article>';
    }).join('');
    var cfg = state.config, reference = state.tracks.find(function (t) { return t.id === 'cycloid'; });
    var note = '';
    if (cfg.experiment === 'tautochrone') {
      var a = cfg.geometry.radius, expected = Math.PI * Math.sqrt(a * (1 + cfg.physics.beta) / cfg.physics.gravity);
      note = isIdeal(cfg.physics) && cfg.physics.launch === 0 ? 'Equal-time law: π√(a(1+β)/g) = ' + fmt(expected, 6) + ' s' : 'Equal-time law requires rest, uniform gravity, no losses and ideal rolling.';
      if (admissible.length === 3) note += ' · measured spread ' + metric(Math.max.apply(null, admissible.map(function (t) { return t.result.time; })) - fastest) + ' s';
    } else if (cfg.experiment === 'rolling') {
      note = 'One shared centre path · β = 0, 2/5, 1' + (isIdeal(cfg.physics) && cfg.physics.launch === 0 ? ' · ideal times scale as √(1+β)' : '');
    } else if (reference && reference.geometry.analytic) {
      var analytic = reference.geometry.analytic;
      if (isIdeal(cfg.physics) && reference.valid && !cfg.constraints.enabled) note = 'Analytic ' + (cfg.physics.launch > 0 ? 'shifted cycloid' : 'cycloid') + ': ' + fmt(analytic.time, 6) + ' s';
      else note = 'Uniform-gravity cycloid comparison; current constraints and losses determine admissibility.';
    }
    $('referenceNote').textContent = note;
    var invalid = state.tracks.filter(function (t) { return t.result.status === 'invalid'; });
    if (invalid.length === state.tracks.length) $('raceStatus').textContent = 'No valid trajectories. Check model inputs and event messages.';
  }
  function updateDiagnosticSelector() {
    var selector = $('diagnosticTrack'), old = selector.value || state.activeDiagnostic;
    selector.replaceChildren();
    state.tracks.forEach(function (t) {
      var option = document.createElement('option'); option.value = t.id; option.textContent = t.name; selector.appendChild(option);
    });
    selector.value = state.tracks.some(function (t) { return t.id === old; }) ? old : state.tracks.some(function (t) { return t.id === 'custom'; }) ? 'custom' : state.tracks[0].id;
    state.activeDiagnostic = selector.value;
  }
  function diagnosticTrack() { return state.tracks.find(function (t) { return t.id === state.activeDiagnostic; }) || state.tracks[0]; }
  function sampleAt(samples, time) {
    if (!samples || !samples.length) return null;
    if (time <= samples[0].t) return samples[0];
    var last = samples[samples.length - 1];
    if (time >= last.t) return last;
    var lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (samples[mid].t < time) lo = mid; else hi = mid; }
    var a = samples[lo], b = samples[hi], f = b.t > a.t ? clamp((time - a.t) / (b.t - a.t), 0, 1) : 0, q = {};
    ['x', 'y', 's', 't', 'v', 'speed', 'kinetic', 'potential', 'dissipated', 'normal', 'acceleration'].forEach(function (key) {
      q[key] = finite(a[key]) && finite(b[key]) ? a[key] + (b[key] - a[key]) * f : a[key];
    });
    return q;
  }
  function ballisticSamples(track) {
    var result = track.result, raw = result.ballistic || result.freeFlight || result.flight;
    return Array.isArray(raw) ? raw : raw && Array.isArray(raw.samples) ? raw.samples : [];
  }
  function positionAt(track, time) {
    var flight = ballisticSamples(track), last = track.samples[track.samples.length - 1];
    if (flight.length && last && time > last.t) {
      var flying = sampleAt(flight, time); if (flying) return Object.assign({}, flying, { flight: true });
    }
    return sampleAt(track.samples, time) || track.geometry.points[0] || null;
  }
  function pauseRace() {
    state.running = false; state.lastFrame = 0;
    if (state.frame) cancelAnimationFrame(state.frame); state.frame = 0;
    if (state.repeatTimer) clearTimeout(state.repeatTimer); state.repeatTimer = 0;
  }
  function restartRace() { pauseRace(); state.elapsed = 0; updateTransport(); drawAll(); }
  function updateTransport() {
    $('playIcon').textContent = state.running ? 'Ⅱ' : '▶';
    $('playLabel').textContent = state.running ? 'Pause race' : state.elapsed > 0 && state.elapsed < state.finish ? 'Resume race' : 'Run race';
    $('clock').textContent = fmt(state.elapsed, 3) + ' s'; $('scrub').value = state.elapsed;
    var finished = state.tracks.filter(function (t) { return finite(t.result.duration) && state.elapsed >= t.result.duration; }).length;
    $('raceStatus').textContent = state.running ? (finished ? finished + ' of ' + state.tracks.length + ' trajectories reached an endpoint or event' : 'Race in progress') : state.elapsed === 0 ? 'Ready at the gate' : state.elapsed >= state.finish ? 'Experiment complete · inspect the arrival and event results' : 'Race paused';
    $('play').disabled = state.searching || state.tracks.every(function (t) { return !t.samples.length; });
  }
  function animate(timestamp) {
    if (!state.running) return;
    if (!state.lastFrame) state.lastFrame = timestamp;
    state.elapsed = Math.min(state.finish, state.elapsed + Math.min(.1, (timestamp - state.lastFrame) / 1000) * state.config.playback.rate);
    state.lastFrame = timestamp; updateTransport(); drawArena(); drawMeasurements();
    if (state.elapsed >= state.finish) {
      pauseRace(); updateTransport();
      if (state.config.playback.repeat) state.repeatTimer = setTimeout(function () { state.elapsed = 0; toggleRace(); }, 900);
    } else state.frame = requestAnimationFrame(animate);
  }
  function toggleRace() {
    if (state.searching) return;
    if (state.running) { pauseRace(); updateTransport(); return; }
    if (state.repeatTimer) clearTimeout(state.repeatTimer); state.repeatTimer = 0;
    if (state.elapsed >= state.finish) state.elapsed = 0;
    state.running = true; state.lastFrame = 0; updateTransport(); state.frame = requestAnimationFrame(animate);
  }
  function updateEditorHint() {
    document.querySelectorAll('[data-edit]').forEach(function (button) { var on = button.dataset.edit === state.editMode; button.classList.toggle('selected', on); button.setAttribute('aria-pressed', on); });
    $('editorHint').textContent = !editable() ? 'Shared analytic track. Choose another experiment to edit a custom path.' : state.editMode === 'draw' ? 'Sketch left to right. Endpoints stay fixed; the stroke is fitted through 17 smooth nodes.' : state.editMode === 'handles' ? 'Drag cyan nodes · double-click to add · arrow keys adjust a selected node.' : 'Move over the arena to read coordinates. Scrub the clock to inspect the race.';
  }
  function setEditMode(mode) {
    if (!['inspect', 'handles', 'draw'].includes(mode)) throw new Error('Unknown editing mode.');
    state.editMode = editable() ? mode : 'inspect'; state.pointer = null; state.stroke = []; updateEditorHint(); drawArena();
  }
  function renderNodeTable() {
    var nodes = state.config.geometry.nodes, edit = editable();
    $('nodeTable').querySelector('tbody').innerHTML = nodes.map(function (node, i) {
      var fixed = i === 0 || i === nodes.length - 1 || !edit, label = i === 0 ? 'A' : i === nodes.length - 1 ? 'B' : i;
      return '<tr' + (i === state.selectedNode ? ' class="selected"' : '') + '><td>' + label + '</td><td><input type="number" step="any" value="' + Number(node.x.toPrecision(10)) + '" data-node="' + i + '" data-axis="x" aria-label="Node ' + i + ' horizontal position"' + (fixed ? ' disabled' : '') + '></td><td><input type="number" step="any" value="' + Number(node.y.toPrecision(10)) + '" data-node="' + i + '" data-axis="y" aria-label="Node ' + i + ' depth"' + (fixed ? ' disabled' : '') + '></td><td>' + (!fixed ? '<button type="button" class="node-remove" data-remove="' + i + '" aria-label="Remove node ' + i + '">×</button>' : '') + '</td></tr>';
    }).join('');
    $('addNode').disabled = !edit || nodes.length >= 65 || state.searching;
  }
  function editDepthLimit() {
    var cfg = state.config;
    return cfg.constraints.enabled ? cfg.constraints.maxDepth : Math.min(100, Math.max(cfg.geometry.span * 2, cfg.geometry.drop * 2, 8));
  }
  function mutateNode(index, x, y) {
    var nodes = state.config.geometry.nodes, span = state.config.geometry.span;
    if (index <= 0 || index >= nodes.length - 1) return;
    var eps = span * 1e-6;
    nodes[index] = { x: clamp(x, nodes[index - 1].x + eps, nodes[index + 1].x - eps), y: clamp(y, 0, editDepthLimit()) };
  }
  function queueEditRebuild() {
    if (state.editQueued) return;
    state.editQueued = true;
    requestAnimationFrame(function () { state.editQueued = false; rebuild({ preserveSearch: true, skipTable: true }); });
  }
  function pointerPoint(event) {
    var canvas = $('arena'), rect = canvas.getBoundingClientRect(), v = state.pointer && state.pointer.view ? state.pointer.view : state.arenaView;
    if (!v) return null;
    return { x: (event.clientX - rect.left - v.ox) / v.scale, y: (event.clientY - rect.top - v.oy) / v.scale, px: event.clientX - rect.left, py: event.clientY - rect.top };
  }
  function beginPointer(event) {
    if (!editable() || state.editMode === 'inspect' || event.button !== 0) return;
    var q = pointerPoint(event); if (!q) return;
    $('arena').focus({ preventScroll: true }); $('arena').setPointerCapture(event.pointerId);
    if (state.editMode === 'draw') {
      clearSearch(); pauseRace();
      state.pointer = { kind: 'draw', id: event.pointerId, view: Object.assign({}, state.arenaView), changed: true };
      state.stroke = [{ x: clamp(q.x, 0, state.config.geometry.span), y: clamp(q.y, 0, editDepthLimit()) }];
    } else {
      var best = -1, distance = 15;
      state.config.geometry.nodes.forEach(function (node, i) {
        var dx = (node.x - q.x) * state.arenaView.scale, dy = (node.y - q.y) * state.arenaView.scale, d = Math.hypot(dx, dy);
        if (d < distance) { distance = d; best = i; }
      });
      if (best < 0) return;
      state.selectedNode = best;
      state.pointer = { kind: 'node', index: best, id: event.pointerId, view: Object.assign({}, state.arenaView), changed: false };
      renderNodeTable(); drawArena();
    }
    event.preventDefault();
  }
  function movePointer(event) {
    var q = pointerPoint(event); if (!q) return;
    $('pointerReadout').textContent = 'x ' + fmt(q.x, 2) + ' m · depth ' + fmt(q.y, 2) + ' m';
    var pointer = state.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (pointer.kind === 'draw') {
      var x = clamp(q.x, 0, state.config.geometry.span), last = state.stroke[state.stroke.length - 1];
      if (x > last.x + state.config.geometry.span * .001 && state.stroke.length < 4000) state.stroke.push({ x: x, y: clamp(q.y, 0, editDepthLimit()) });
      drawArena();
    } else if (pointer.index > 0 && pointer.index < state.config.geometry.nodes.length - 1) {
      if (!pointer.changed) { clearSearch(); pointer.changed = true; }
      mutateNode(pointer.index, q.x, q.y); queueEditRebuild();
    }
    event.preventDefault();
  }
  function interpolateY(points, x) {
    if (x <= points[0].x) return points[0].y;
    if (x >= points[points.length - 1].x) return points[points.length - 1].y;
    var lo = 0, hi = points.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (points[mid].x < x) lo = mid; else hi = mid; }
    var a = points[lo], b = points[hi];
    return a.y + (b.y - a.y) * (x - a.x) / Math.max(1e-15, b.x - a.x);
  }
  function finishPointer(event, cancelled) {
    var pointer = state.pointer;
    if (!pointer || (event && event.pointerId !== pointer.id)) return;
    if (!cancelled && pointer.kind === 'draw') {
      var stroke = state.stroke, span = state.config.geometry.span, drop = state.config.geometry.drop;
      if (stroke.length >= 3 && stroke[stroke.length - 1].x - stroke[0].x > span * .2) {
        var raw = [{x:0,y:0}].concat(stroke.filter(function (q) { return q.x > span * 1e-7 && q.x < span - span * 1e-7; }), [{x:span,y:drop}]);
        state.config.geometry.nodes = Array.from({length:17}, function (_, i) { var x = span * Math.pow(i / 16, 2); return {x:x,y:i === 0 ? 0 : i === 16 ? drop : interpolateY(raw,x)}; });
        state.selectedNode = 8; state.editMode = 'handles'; say('Your stroke is now a smooth 17-node track. Drag nodes or start numerical optimisation.', 'success');
      } else say('Draw a longer stroke from left to right; at least one fifth of the horizontal span is needed.');
    }
    state.pointer = null; state.stroke = [];
    if (event && $('arena').hasPointerCapture && $('arena').hasPointerCapture(event.pointerId)) $('arena').releasePointerCapture(event.pointerId);
    rebuild({ preserveSearch: true });
  }
  function removeNode(index) {
    var nodes = state.config.geometry.nodes;
    if (!editable() || index <= 0 || index >= nodes.length - 1 || nodes.length <= 2) return;
    clearSearch(); nodes.splice(index, 1); state.selectedNode = Math.min(index, nodes.length - 2); rebuild({ preserveSearch: true });
  }
  function addNode(x, y) {
    var nodes = state.config.geometry.nodes;
    if (!editable() || nodes.length >= 65) return;
    if (!finite(x)) {
      var k = 0, width = -1;
      for (var i = 0; i < nodes.length - 1; i++) if (nodes[i + 1].x - nodes[i].x > width) { width = nodes[i + 1].x - nodes[i].x; k = i; }
      x = (nodes[k].x + nodes[k + 1].x) / 2;
      var custom = state.tracks.find(function (t) { return t.id === 'custom'; });
      y = custom ? interpolateY(custom.geometry.points, x) : (nodes[k].y + nodes[k + 1].y) / 2;
    }
    var span = state.config.geometry.span;
    if (x <= span * 1e-6 || x >= span - span * 1e-6 || nodes.some(function (q) { return Math.abs(q.x - x) < span * 1e-6; })) return;
    clearSearch(); var index = nodes.findIndex(function (q) { return q.x > x; });
    nodes.splice(index, 0, {x:x,y:clamp(y,0,editDepthLimit())}); state.selectedNode = index; rebuild({ preserveSearch: true });
  }
  function keyboardEdit(event) {
    if (!editable() || state.editMode !== 'handles') return;
    var nodes = state.config.geometry.nodes, index = state.selectedNode;
    if (event.key === '[' || event.key === ']') { state.selectedNode = clamp(index + (event.key === '[' ? -1 : 1), 1, nodes.length - 2); renderNodeTable(); drawArena(); event.preventDefault(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { removeNode(index); event.preventDefault(); return; }
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key) || index <= 0 || index >= nodes.length - 1) return;
    var dx = state.config.geometry.span / 400 * (event.shiftKey ? 10 : 1), dy = Math.max(1,state.config.geometry.drop) / 200 * (event.shiftKey ? 10 : 1), node = nodes[index];
    clearSearch(); mutateNode(index, node.x + (event.key === 'ArrowLeft' ? -dx : event.key === 'ArrowRight' ? dx : 0), node.y + (event.key === 'ArrowUp' ? -dy : event.key === 'ArrowDown' ? dy : 0));
    rebuild({ preserveSearch: true }); event.preventDefault();
  }
  function seedTrack(kind) {
    if (!editable()) return;
    var g = state.config.geometry;
    clearSearch();
    if (kind === 'cycloid') {
      var curve = C.cycloid(Object.assign({},state.config.physics,{span:g.span,drop:g.drop,count:960})), nodes = [];
      for (var i = 0; i <= 16; i++) { var x = g.span * Math.pow(i/16,2); nodes.push({x:x,y:i === 0 ? 0 : i === 16 ? g.drop : interpolateY(curve.points,x)}); }
      g.nodes = nodes;
    } else g.nodes = C.controlNodes({span:g.span,drop:g.drop,bow:kind === 'straight' ? 0 : .35,count:9,power:2});
    state.selectedNode = 3; rebuild({ preserveSearch:true });
  }

  function canvasContext(id) {
    var canvas = $(id), rect = canvas.getBoundingClientRect(), width = Math.max(1, rect.width), height = Math.max(1, rect.height), dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
    return {ctx:ctx,width:width,height:height,dpr:dpr};
  }
  function tickStep(range, target) {
    if (!finite(range) || range <= 0) return 1;
    var raw = range / (target || 5), base = Math.pow(10, Math.floor(Math.log10(raw))), factor = raw / base;
    return base * (factor > 5 ? 10 : factor > 2 ? 5 : factor > 1 ? 2 : 1);
  }
  function ticks(min, max, target) {
    var step = tickStep(max - min, target), first = Math.ceil(min / step - 1e-9) * step, result = [];
    for (var i=0; i<100; i++) { var value = first + i*step; if(value > max + step*1e-6) break; result.push(Math.abs(value) < step*1e-8 ? 0 : value); }
    return result;
  }
  function arenaView(width, height) {
    if (state.pointer && state.pointer.view) return Object.assign({},state.pointer.view,{width:width,height:height});
    var maxX=state.config.geometry.span, maxY=state.config.geometry.drop, minY=0;
    if (state.config.experiment === 'tautochrone') { maxX=Math.PI*state.config.geometry.radius; maxY=2*state.config.geometry.radius; }
    state.tracks.forEach(function(track) {
      (track.geometry.points || []).forEach(function(q){ if(finite(q.x)&&finite(q.y)){maxX=Math.max(maxX,q.x);maxY=Math.max(maxY,q.y);minY=Math.min(minY,q.y);} });
    });
    if(state.config.constraints.enabled)maxY=Math.max(maxY,state.config.constraints.maxDepth);
    var left=width<500?42:58,right=width<500?29:48,top=50,bottom=60;
    var scale=Math.min((width-left-right)/Math.max(1,maxX),(height-top-bottom)/Math.max(1,maxY-minY));
    return {width:width,height:height,scale:scale,ox:left+(width-left-right-maxX*scale)/2,oy:top-minY*scale+(height-top-bottom-(maxY-minY)*scale)*.2,maxX:maxX,maxY:maxY,minY:minY};
  }
  function screenPoint(q,v){return{x:v.ox+q.x*v.scale,y:v.oy+q.y*v.scale};}
  function path(ctx, points, view) {
    var begun=false;ctx.beginPath();
    for(var i=0;i<points.length;i++){var q=points[i];if(!finite(q.x)||!finite(q.y)){begun=false;continue;}var p=screenPoint(q,view);if(!begun){ctx.moveTo(p.x,p.y);begun=true;}else ctx.lineTo(p.x,p.y);}
  }
  function drawArena() {
    if(!state.tracks.length)return;
    var surface=canvasContext('arena');if(!surface)return;
    var ctx=surface.ctx,w=surface.width,h=surface.height,v=arenaView(w,h);state.arenaView=v;
    ctx.fillStyle='#0e171f';ctx.fillRect(0,0,w,h);
    var gradient=ctx.createLinearGradient(0,0,0,h);gradient.addColorStop(0,'rgba(40,68,87,.10)');gradient.addColorStop(1,'rgba(0,0,0,.12)');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    ctx.font='9px ui-monospace,Consolas,monospace';ctx.textBaseline='middle';ctx.lineWidth=1;
    var gridStep=tickStep(Math.max(v.maxX,v.maxY),8);
    for(var x=0;x<=v.maxX+gridStep*.1;x+=gridStep){
      var sx=v.ox+x*v.scale;ctx.strokeStyle='rgba(114,151,177,.075)';ctx.beginPath();ctx.moveTo(sx,39);ctx.lineTo(sx,h-43);ctx.stroke();
      ctx.fillStyle='#607d91';ctx.textAlign='center';ctx.fillText(metric(x),sx,h-39);
    }
    for(var y=0;y<=v.maxY+gridStep*.1;y+=gridStep){
      var sy=v.oy+y*v.scale;ctx.strokeStyle=y===0?'rgba(151,181,200,.16)':'rgba(114,151,177,.075)';ctx.beginPath();ctx.moveTo(28,sy);ctx.lineTo(w-24,sy);ctx.stroke();
      ctx.fillStyle='#607d91';ctx.textAlign='right';ctx.fillText(metric(y),v.ox-13,sy);
    }
    ctx.textAlign='right';ctx.fillStyle='#607d91';ctx.fillText('x [m]',w-18,h-39);
    if(state.config.constraints.enabled){
      var floor=screenPoint({x:0,y:state.config.constraints.maxDepth},v).y;
      ctx.fillStyle='rgba(237,132,144,.055)';ctx.fillRect(0,floor,w,Math.max(0,h-floor));
      ctx.strokeStyle='rgba(237,132,144,.45)';ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(0,floor);ctx.lineTo(w,floor);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#b4858c';ctx.textAlign='right';ctx.font='9px ui-monospace,Consolas,monospace';ctx.fillText('depth bound '+fmt(state.config.constraints.maxDepth,2)+' m',w-22,floor-10);
    }
    ctx.save();ctx.beginPath();ctx.rect(12,34,w-24,h-73);ctx.clip();
    if(state.bowl){path(ctx,state.bowl,v);ctx.strokeStyle='rgba(174,198,213,.22)';ctx.lineWidth=6;ctx.stroke();}
    if(state.ghostPoints){path(ctx,state.ghostPoints,v);ctx.strokeStyle='rgba(115,212,199,.2)';ctx.lineWidth=1.5;ctx.setLineDash([4,5]);ctx.stroke();ctx.setLineDash([]);}
    state.tracks.forEach(function(track,index){
      var points=track.geometry.points||[];if(!points.length)return;
      path(ctx,points,v);ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=track.id==='custom'?6:5;ctx.strokeStyle='rgba(6,12,17,.8)';ctx.stroke();
      ctx.strokeStyle=track.color;ctx.globalAlpha=track.constraintCheck.feasible?.82:.36;ctx.lineWidth=track.id==='custom'?2.8:2;
      if(track.id==='straight')ctx.setLineDash([4,7]);else if(!track.constraintCheck.feasible)ctx.setLineDash([3,5]);else if(state.config.experiment==='rolling'&&index>0){ctx.setLineDash([3,9]);ctx.lineDashOffset=index*4;}
      ctx.stroke();ctx.setLineDash([]);ctx.lineDashOffset=0;ctx.globalAlpha=1;
      var flight=ballisticSamples(track);
      if(flight.length){path(ctx,flight,v);ctx.strokeStyle=track.color;ctx.globalAlpha=.45;ctx.setLineDash([4,6]);ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;}
      if(track.result.status!=='complete'&&track.samples.length){
        var event=track.samples[track.samples.length-1],e=screenPoint(event,v);
        ctx.strokeStyle=COLORS.red;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(e.x-5,e.y-5);ctx.lineTo(e.x+5,e.y+5);ctx.moveTo(e.x+5,e.y-5);ctx.lineTo(e.x-5,e.y+5);ctx.stroke();
        ctx.font='9px ui-monospace,Consolas,monospace';ctx.fillStyle=COLORS.red;ctx.textAlign=e.x>w*.72?'right':'left';
        var text=track.result.asymptotic?'asymptotic preview':track.result.status==='detached'?'contact lost':track.result.status==='slipping'?'grip exceeded':track.result.status;
        ctx.fillText(text,e.x+(e.x>w*.72?-10:10),e.y-13);
      }
    });
    if(editable()&&state.editMode==='handles'){
      state.config.geometry.nodes.forEach(function(node,i){
        if(i===0||i===state.config.geometry.nodes.length-1)return;
        var p=screenPoint(node,v),selected=i===state.selectedNode;
        if(selected){ctx.beginPath();ctx.arc(p.x,p.y,9,0,Math.PI*2);ctx.fillStyle='rgba(115,212,199,.13)';ctx.fill();ctx.strokeStyle='rgba(115,212,199,.5)';ctx.lineWidth=1;ctx.stroke();}
        ctx.beginPath();ctx.arc(p.x,p.y,selected?4.7:3.6,0,Math.PI*2);ctx.fillStyle=selected?COLORS.cyan:'#0e171f';ctx.fill();ctx.strokeStyle=COLORS.cyan;ctx.lineWidth=1.4;ctx.stroke();
      });
    }
    if(state.stroke.length){path(ctx,state.stroke,v);ctx.strokeStyle=COLORS.cyan;ctx.lineWidth=3;ctx.globalAlpha=.85;ctx.stroke();ctx.globalAlpha=1;}
    state.tracks.forEach(function(track,index){
      var q=positionAt(track,state.elapsed);if(!q)return;var p=screenPoint(q,v),rolling=track.params.beta>0,r=rolling?7:5.8;
      if(state.elapsed===0&&state.config.experiment!=='tautochrone')r+=index*1.5;
      ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.shadowBlur=q.flight?0:9;ctx.shadowColor=track.color;
      ctx.fillStyle=q.flight?'#0e171f':track.color;ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle=q.flight?track.color:'#0e171f';ctx.lineWidth=q.flight?1.7:2;ctx.stroke();
      if(rolling&&!q.flight){ctx.beginPath();ctx.arc(p.x,p.y,track.params.beta===1?4.1:2.2,0,Math.PI*2);ctx.fillStyle='#0e171f';ctx.fill();}
    });
    ctx.restore();
    var end=state.config.experiment==='tautochrone'?{x:Math.PI*state.config.geometry.radius,y:2*state.config.geometry.radius}:{x:state.config.geometry.span,y:state.config.geometry.drop};
    var a=screenPoint({x:0,y:0},v),b=screenPoint(end,v);ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle='#c0ced7';ctx.font='600 9px ui-monospace,Consolas,monospace';
    ctx.fillText(state.config.experiment==='tautochrone'?'CYCLOIDAL BOWL':'A · RELEASE',a.x+4,a.y-15);
    ctx.textAlign='right';ctx.fillText('B · '+(state.config.experiment==='tautochrone'?'BOTTOM':'TARGET'),Math.min(w-17,b.x+13),b.y+25);
    ctx.strokeStyle='rgba(204,221,232,.5)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(b.x,b.y-15);ctx.lineTo(b.x,b.y+12);ctx.stroke();
    for(var row=0;row<2;row++)for(var col=0;col<3;col++){ctx.fillStyle=(row+col)%2?'#0e171f':'#b8cad7';ctx.fillRect(b.x+col*4,b.y-15+row*4,4,4);}
  }

  function drawPlot(id, series, options) {
    options=options||{};var surface=canvasContext(id);if(!surface)return null;
    var ctx=surface.ctx,w=surface.width,h=surface.height,pad={l:w<330?43:51,r:17,t:20,b:32},points=[];
    series.forEach(function(s){s.points.forEach(function(p){if(p&&finite(p[0])&&finite(p[1]))points.push(p);});});
    if(!points.length){
      ctx.fillStyle='#738fa3';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='10px system-ui,sans-serif';
      var message=options.empty||'No finite trajectory samples';
      if(w<370&&message.length>48){var mid=message.lastIndexOf(' ',Math.floor(message.length/2));ctx.fillText(message.slice(0,mid),w/2,h/2-7);ctx.fillText(message.slice(mid+1),w/2,h/2+9);}
      else ctx.fillText(message,w/2,h/2);
      return null;
    }
    var xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    points.forEach(function(p){xmin=Math.min(xmin,p[0]);xmax=Math.max(xmax,p[0]);ymin=Math.min(ymin,p[1]);ymax=Math.max(ymax,p[1]);});
    if(options.zeroX!==false)xmin=Math.min(0,xmin);
    if(options.zeroY!==false){ymin=Math.min(0,ymin);ymax=Math.max(0,ymax);}
    if(finite(options.xMin))xmin=options.xMin;if(finite(options.xMax))xmax=options.xMax;
    if(xmax===xmin){xmin-=.5;xmax+=.5;}
    var yrange=ymax-ymin;if(yrange<1e-10){var delta=Math.max(1,Math.abs(ymax)*.08);ymin-=delta;ymax+=delta;}else{ymin-=yrange*.075;ymax+=yrange*.1;}
    if(options.nonnegativeY)ymin=Math.max(0,ymin);
    var pw=Math.max(1,w-pad.l-pad.r),ph=Math.max(1,h-pad.t-pad.b);
    function X(x){return pad.l+(x-xmin)/(xmax-xmin)*pw;}
    function Y(y){return pad.t+(ymax-y)/(ymax-ymin)*ph;}
    ctx.font='8px ui-monospace,Consolas,monospace';ctx.lineWidth=1;ctx.textBaseline='middle';
    ticks(ymin,ymax,h<180?3:4).forEach(function(y){var py=Y(y);ctx.strokeStyle=y===0?'rgba(145,175,197,.22)':'rgba(114,151,177,.10)';ctx.beginPath();ctx.moveTo(pad.l,py);ctx.lineTo(w-pad.r,py);ctx.stroke();ctx.textAlign='right';ctx.fillStyle='#7893a7';ctx.fillText(metric(y),pad.l-8,py);});
    ticks(xmin,xmax,w<380?3:5).forEach(function(x){var px=X(x);ctx.strokeStyle='rgba(114,151,177,.06)';ctx.beginPath();ctx.moveTo(px,pad.t);ctx.lineTo(px,h-pad.b);ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#7893a7';ctx.fillText(metric(x),px,h-pad.b+13);});
    ctx.fillStyle='#8ea6b7';ctx.textAlign='left';ctx.fillText(options.yLabel||'',pad.l,9);ctx.textAlign='right';ctx.fillText(options.xLabel||'',w-pad.r,h-5);
    ctx.save();ctx.beginPath();ctx.rect(pad.l,pad.t,pw,ph);ctx.clip();
    if(options.negativeBand&&ymin<0){ctx.fillStyle='rgba(237,132,144,.06)';ctx.fillRect(pad.l,Y(0),pw,ph);}
    series.forEach(function(s){
      ctx.strokeStyle=s.color||COLORS.cyan;ctx.lineWidth=s.width||1.6;ctx.globalAlpha=s.alpha==null?1:s.alpha;ctx.setLineDash(s.dash||[]);ctx.beginPath();var previous=null;
      s.points.forEach(function(p){
        if(!p||!finite(p[0])||!finite(p[1])){previous=null;return;}
        var px=X(p[0]),py=Y(p[1]);if(!previous)ctx.moveTo(px,py);else{if(s.step)ctx.lineTo(px,Y(previous[1]));ctx.lineTo(px,py);}previous=p;
      });ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
      (s.markers||[]).forEach(function(p){if(!p||!finite(p[0])||!finite(p[1]))return;ctx.beginPath();ctx.arc(X(p[0]),Y(p[1]),3.2,0,Math.PI*2);ctx.fillStyle=s.color||COLORS.cyan;ctx.fill();ctx.strokeStyle='#121c25';ctx.lineWidth=1.3;ctx.stroke();});
    });
    if(finite(options.cursor)&&options.cursor>=xmin&&options.cursor<=xmax){ctx.strokeStyle='rgba(207,223,233,.3)';ctx.setLineDash([2,4]);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(X(options.cursor),pad.t);ctx.lineTo(X(options.cursor),h-pad.b);ctx.stroke();ctx.setLineDash([]);}
    ctx.restore();
    return {xmin:xmin,xmax:xmax,ymin:ymin,ymax:ymax};
  }
  function drawMeasurements() {
    var track=diagnosticTrack();if(!track)return;
    var samples=track.samples, current=sampleAt(samples,state.elapsed), baseline=samples.length?samples[0]:null, maxResidual=0;
    var keys=['kinetic','potential','dissipated'],colors=[COLORS.gold,COLORS.blue,COLORS.red];
    var series=keys.map(function(key,i){return{color:colors[i],points:samples.map(function(q){return[q.t,q[key]];}),markers:current?[[current.t,current[key]]]:[]};});
    var initial=baseline?(baseline.kinetic||0)+(baseline.potential||0)+(baseline.dissipated||0):0;
    var totals=samples.map(function(q){var total=q.kinetic+q.potential+q.dissipated;if(finite(total))maxResidual=Math.max(maxResidual,Math.abs(total-initial));return[q.t,total];});
    series.push({color:COLORS.ink,points:totals,dash:[4,4],width:1.2});
    drawPlot('energyChart',series,{xLabel:'time [s]',yLabel:'energy / mass [J/kg]',cursor:state.elapsed});
    $('energyCaption').textContent='Specific energies; U = 0 at y = 0. Maximum on-track ledger residual: '+metric(maxResidual)+' J/kg. This is algebraic bookkeeping; use resolution checks for integration stability. K includes rotation when β > 0.';
    drawPlot('phaseChart',state.tracks.map(function(t){var q=sampleAt(t.samples,state.elapsed);return{color:t.color,points:t.samples.map(function(p){return[p.s,p.v===undefined?p.speed:p.v];}),markers:q?[[q.s,q.v===undefined?q.speed:q.v]]:[]};}),{xLabel:'distance along path [m]',yLabel:'speed [m/s]',nonnegativeY:true});
    drawPlot('contactChart',[{color:track.color,points:samples.map(function(q){return[q.s,q.normal];}),markers:current?[[current.s,current.normal]]:[]}],{xLabel:'distance along path [m]',yLabel:'signed normal support / mass [m/s²]',negativeBand:true,zeroY:true});
    var text=track.params.contact==='surface'?'A surface can only push: N ≥ 0. The admissible on-track solution ends at the first loss of contact.':'A captive track may push or pull. Negative N is an imposed pull, which a supporting surface could not provide.';
    if(track.result.status!=='complete')text+=' '+eventText(track.result)+'.';
    $('contactCaption').textContent=text;
  }
  function drawHistory() {
    var points=state.history.filter(function(row){return finite(row.time);}).map(function(row){return[row.evaluation==null?row.evaluations:row.evaluation,row.time];});
    if(points.length&&state.snapshot&&state.snapshot.evaluations>points[points.length-1][0])points.push([state.snapshot.evaluations,state.snapshot.time]);
    var series=[{color:COLORS.cyan,points:points,step:true,markers:points.length?[points[points.length-1]]:[]}];
    var reference=state.tracks.find(function(t){return t.id==='cycloid';});
    if(points.length&&reference&&reference.geometry.analytic&&isIdeal(state.config.physics)&&!state.config.constraints.enabled){
      var time=reference.geometry.analytic.time;if(finite(time))series.push({color:COLORS.gold,points:[[0,time],[Math.max(1,points[points.length-1][0]),time]],dash:[3,5],alpha:.65,width:1});
    }
    drawPlot('historyChart',series,{xLabel:'objective evaluations',yLabel:'best feasible time [s]',zeroY:false,empty:'Draw a curve, then run numerical optimisation.'});
  }
  var SWEEP_LABELS={friction:'resistance coefficient μ',launch:'launch speed [m/s]',gravity:'gravity at y = 0 [m/s²]',gravityGradient:'gravity gradient [s⁻²]',drag:'quadratic drag / mass [m⁻¹]',beta:'inertia ratio β'};
  function drawSweep() {
    var sweep=state.sweep;
    if(!sweep){drawPlot('sweepChart',[],{empty:'Compare fixed tracks across a physical parameter range.'});return;}
    var series=sweep.tracks.map(function(track){return{color:track.color,points:sweep.rows.map(function(row){var cell=row.results.find(function(c){return c.id===track.id;});return cell&&cell.feasible&&finite(cell.time)?[row.value,cell.time]:null;}),markers:sweep.rows.map(function(row){var cell=row.results.find(function(c){return c.id===track.id;});return cell&&cell.feasible&&finite(cell.time)?[row.value,cell.time]:null;})};});
    drawPlot('sweepChart',series,{xLabel:SWEEP_LABELS[sweep.parameter],yLabel:'arrival time [s]',zeroX:false,zeroY:false,xMin:Math.min(sweep.from,sweep.to),xMax:Math.max(sweep.from,sweep.to),empty:'No feasible arrivals in the evaluated sweep samples.'});
  }
  function drawAll(){drawArena();drawMeasurements();drawHistory();drawSweep();}

  function renderOptimisation() {
    var snap=state.snapshot, running=state.searching;
    $('optimiserState').textContent=running?'Searching':!snap?'Ready':snap.feasible?'Best found':'No feasible path';
    $('optimiserState').classList.toggle('running',running);
    $('optimiserInitial').textContent=snap&&finite(snap.initialTime)?fmt(snap.initialTime,4)+' s':snap?'Infeasible':'—';
    $('optimiserBest').textContent=snap&&finite(snap.time)?fmt(snap.time,4)+' s':'—';
    var gain=snap&&finite(snap.initialTime)&&finite(snap.time)&&snap.initialTime>0?(snap.initialTime-snap.time)/snap.initialTime*100:null;
    $('optimiserImprovement').textContent=gain===null?'—':fmt(gain,2)+'%';
    $('optimiserEvaluations').textContent=snap?String(snap.evaluations):'0';
    $('exportHistory').disabled=!state.history.length;
    var percent=snap?clamp(snap.evaluations/state.config.numerics.maxEvaluations*100,0,100):0;
    $('optimiserProgress').setAttribute('aria-valuenow',fmt(percent,1));$('optimiserProgress').querySelector('span').style.width=percent+'%';
    var reasons={'evaluation-budget':'Evaluation budget reached.','poll-scale-exhausted':'Search steps reached the minimum scale.','no-feasible-trajectory':'No mechanically feasible curve was found in the search.','infeasible-fixed-endpoints':'The fixed endpoints violate the selected limits.','cancelled':'Search stopped; the best feasible curve is retained.','searching':'Searching the current curve family.'};
    $('optimiserNote').textContent=!editable()?'This comparison uses a fixed analytic track. Choose Fastest descent, Friction, Track limits, Free contact, or Variable gravity to optimise a custom curve.':!snap?'Local search over smooth curves with increasing x. Every accepted feasible objective improves; this does not establish a global optimum.':(reasons[snap.reason]||String(snap.reason||''))+' '+(snap.mesh?'Mesh: '+snap.mesh+' nodes. ':'')+'Objective uses '+state.config.numerics.samplesPerSegment+' samples/segment and '+state.config.numerics.substeps+' mechanics substeps. '+(!state.config.constraints.enabled?'Search depth is bounded at '+metric(constraintsFor(state.config,true).maxDepth)+' m. ':'')+'Use refinement to assess numerical stability.';
    if(state.config)updateContext();
    drawHistory();
  }
  function stopOptimisation(showMessage) {
    state.searchToken++;
    if(state.searching&&state.search){
      state.search.cancel();state.snapshot=state.search.snapshot();state.history=state.snapshot.history||state.history;
      state.searching=false;
      if(showMessage)say('Optimisation stopped. The best curve reached so far remains editable.','success');
    }
    state.searching=false;
    if(state.config){renderOptimisation();updateTransport();}
  }
  function startOptimisation() {
    if(!editable()||state.searching||state.sweeping||state.refining)return null;
    pauseRace();stopSweep('',true);clearSearch();
    state.seedNodes=clone(state.config.geometry.nodes);
    state.ghostPoints=C.custom(state.seedNodes,{samplesPerSegment:state.config.numerics.samplesPerSegment}).points;
    try {
      state.search=O.createSearch({
        nodes:clone(state.config.geometry.nodes),params:Object.assign({},state.config.physics),
        constraints:constraintsFor(state.config,true),
        options:{maxEvaluations:state.config.numerics.maxEvaluations,samplesPerSegment:state.config.numerics.samplesPerSegment,substeps:state.config.numerics.substeps,maxNodes:Math.max(33,state.config.geometry.nodes.length)}
      });
    } catch(error){say('The search could not start: '+error.message,'error',true);return null;}
    state.searching=true;state.snapshot=state.search.snapshot();state.history=state.snapshot.history||[];
    var token=++state.searchToken,lastCurve='';
    function chunk(){
      if(token!==state.searchToken||!state.searching)return;
      try{
        var snap=state.search.step(8);state.snapshot=snap;state.history=snap.history||[];
        var signature=JSON.stringify(snap.nodes);
        if(signature!==lastCurve&&Array.isArray(snap.nodes)&&snap.nodes.length>=2){
          state.config.geometry.nodes=clone(snap.nodes);lastCurve=signature;
          rebuild({preserveSearch:true,preserveSweep:true,skipTable:true});
        }
        renderOptimisation();
        if(snap.done){
          state.searching=false;renderNodeTable();updateContext();updateTransport();
          if(snap.feasible){
            var verification=state.search.verify(2);
            state.refinement={kind:'optimiser-verification',verification:verification};
            $('refinementResult').hidden=false;
            var stable=verification.feasible&&finite(verification.relativeDifference)&&Math.abs(verification.relativeDifference)<.001;
            $('refinementResult').className='refinement-result'+(stable?'':' warning');
            $('refinementResult').textContent='Final curve at finer sampling: '+fmtTime(verification.time)+' · refined status: '+(verification.status||'unknown')+(verification.feasible?'':' · not admitted')+' · relative objective change '+(finite(verification.relativeDifference)?metric(Math.abs(verification.relativeDifference)*100)+'%':'unavailable')+'. This is an empirical refinement check, not a global-optimality certificate.';
          }
          renderOptimisation();drawAll();return;
        }
        setTimeout(chunk,0);
      }catch(error){
        state.searching=false;state.searchToken++;say('Search stopped because its candidate could not be evaluated: '+error.message,'error',true);renderOptimisation();updateTransport();
      }
    }
    renderOptimisation();updateTransport();setTimeout(chunk,0);return state.snapshot;
  }
  function refinementOutcome(result) {
    var event=firstEvent(result),samples=result.samples||[],last=samples.length?samples[samples.length-1]:null;
    if(result.asymptotic||(event&&event.t===Infinity))return{kind:'asymptotic',status:result.status,time:Infinity,x:event&&finite(event.x)?event.x:null,y:event&&finite(event.y)?event.y:null};
    if(result.status==='complete'&&finite(result.time))return{kind:'arrival',status:'complete',time:result.time,x:last?last.x:null,y:last?last.y:null};
    if(event&&finite(event.t)&&['detached','stalled','slipping'].includes(result.status))return{kind:'event',status:result.status,time:event.t,x:event.x,y:event.y};
    return{kind:'unresolved',status:result.status,time:null,x:null,y:null};
  }
  function checkResolution() {
    if(state.searching||state.sweeping||state.refining)return;
    var cfg=getConfig(),revision=state.revision,base=state.tracks.slice(),rows=[],index=0;
    state.refining=true;$('refine').disabled=true;$('refine').textContent='Checking…';updateContext();
    function finish(){
      state.refining=false;$('refine').textContent='Check resolution';updateContext();
      if(revision!==state.revision)return;
      state.refinement={kind:'three-resolution',rows:rows};
      var stable=rows.every(function(r){return r.empiricalAgreement;});
      $('refinementResult').hidden=false;$('refinementResult').className='refinement-result'+(stable?'':' warning');
      $('refinementResult').innerHTML=rows.map(function(r){
        var values=(r.outcomes||[]).map(function(o){return o.kind==='asymptotic'?'∞ (asymptotic limit)':finite(o.time)?(o.kind==='arrival'?'arrival':' '+o.status+' event')+' '+fmt(o.time,6)+' s':o.status+' · unresolved';}).join(' → ');
        var changes=finite(r.timeDifference)?'finer Δt '+metric(r.timeDifference)+' s ('+metric(r.relativeDifference*100)+'%)':'no finite-time comparison';
        if(finite(r.positionDifference)&&r.outcomes[2].kind!=='arrival')changes+=' · finer Δposition '+metric(r.positionDifference)+' m';
        if(r.outcomes&&r.outcomes.some(function(o){return o.kind==='asymptotic';}))changes+=' · finite preview duration is excluded';
        return '<div><strong>'+escapeHtml(r.name)+'</strong>: '+escapeHtml(values||r.error||'Evaluation unresolved')+' · '+escapeHtml(changes)+(r.statusStable?'':' · status changed with resolution')+'</div>';
      }).join('')+'<div>Current / ×2 / ×4 spatial and integration resolution (bounded by module limits). Reported differences are empirical; agreement of event status alone does not establish convergence.</div>';
    }
    function next(){
      if(revision!==state.revision){finish();return;}
      if(index>=base.length){finish();return;}
      try{
        var id=base[index].id,coarse=base[index].result;
        var fineDescriptor=descriptorList(cfg,2).find(function(t){return t.id===id;});
        var finerDescriptor=descriptorList(cfg,4).find(function(t){return t.id===id;});
        var fine=evaluateDescriptor(fineDescriptor,cfg,2).result,finer=evaluateDescriptor(finerDescriptor,cfg,4).result;
        var outcomes=[coarse,fine,finer].map(refinementOutcome),a=outcomes[1],b=outcomes[2];
        var statusStable=outcomes.every(function(o){return o.status===outcomes[0].status&&o.kind===outcomes[0].kind;});
        var timeDifference=finite(a.time)&&finite(b.time)?Math.abs(a.time-b.time):null;
        var relativeDifference=finite(timeDifference)?timeDifference/Math.max(1e-8,Math.abs(b.time)):null;
        var positionDifference=[a.x,a.y,b.x,b.y].every(finite)?Math.hypot(a.x-b.x,a.y-b.y):null;
        var positionAgreement=finite(positionDifference)&&positionDifference/Math.max(1,cfg.geometry.span,cfg.geometry.drop)<.001;
        var measuredAgreement=finite(relativeDifference)?relativeDifference<.001&&(b.kind==='arrival'||positionAgreement):b.kind==='asymptotic'&&positionAgreement;
        rows.push({id:id,name:base[index].name,statuses:[coarse.status,fine.status,finer.status],statusStable:statusStable,times:[coarse.time,fine.time,finer.time],outcomes:outcomes,timeDifference:timeDifference,relativeDifference:relativeDifference,positionDifference:positionDifference,empiricalAgreement:statusStable&&measuredAgreement});
      }catch(error){rows.push({id:base[index].id,name:base[index].name,statuses:['invalid','invalid','invalid'],statusStable:false,times:[null,null,null],outcomes:[],relativeDifference:null,empiricalAgreement:false,error:error.message});}
      index++;setTimeout(next,0);
    }
    setTimeout(next,0);
  }
  function sweepSettings() {
    var parameter=$('sweepParameter').value,ranges={friction:[0,2],launch:[0,50],gravity:[.1,100],gravityGradient:[-5,5],drag:[0,5],beta:[0,10]},range=ranges[parameter];
    if(!range)throw new Error('Unsupported sweep parameter.');
    var from=numericInput('sweepFrom',range[0],range[1]),to=numericInput('sweepTo',range[0],range[1]),count=numericInput('sweepCount',3,41,true);
    if(from===to)throw new Error('Sweep start and end must be different.');
    return{parameter:parameter,from:from,to:to,count:count};
  }
  function stopSweep(message,invalidate) {
    var wasRunning=state.sweeping;state.sweepToken++;state.sweeping=false;
    if(invalidate){state.sweep=null;$('exportSweep').disabled=true;$('sweepTable').querySelector('thead').replaceChildren();$('sweepTable').querySelector('tbody').replaceChildren();}
    else if(state.sweep){state.sweep.cancelled=wasRunning;state.sweep.done=!wasRunning&&state.sweep.rows.length===state.sweep.count;}
    if(message&&wasRunning)$('sweepStatus').textContent=message;
    else if(invalidate)$('sweepStatus').textContent='No current sweep. Choose a parameter range to compare fixed tracks.';
    if(state.config)updateContext();
    drawSweep();
  }
  function renderSweepTable() {
    var sweep=state.sweep;if(!sweep)return;
    $('sweepTable').querySelector('thead').innerHTML='<tr><th scope="col">'+escapeHtml(SWEEP_LABELS[sweep.parameter])+'</th>'+sweep.tracks.map(function(t){return'<th scope="col" style="color:'+t.color+'">'+escapeHtml(t.name)+'</th>';}).join('')+'</tr>';
    $('sweepTable').querySelector('tbody').innerHTML=sweep.rows.map(function(row){
      return'<tr><td>'+metric(row.value)+'</td>'+row.results.map(function(cell){return'<td'+(!cell.feasible?' class="event-cell"':'')+'>'+escapeHtml(cell.feasible?fmt(cell.time,6)+' s':cell.status==='complete'?'outside geometry limits':cell.asymptotic?'asymptotic':cell.status)+'</td>';}).join('')+'</tr>';
    }).join('');
    $('exportSweep').disabled=sweep.rows.length===0;
  }
  function runSweep() {
    if(state.searching||state.refining||state.sweeping)return null;
    var settings;
    try{settings=sweepSettings();}catch(error){say(error.message,'error');return null;}
    pauseRace();updateTransport();stopSweep('',true);state.config.sweep=settings;
    var cfg=getConfig(),frozen=state.tracks.map(function(t){return{id:t.id,name:t.name,color:t.color,geometry:t.geometry,params:Object.assign({},t.params),constraintCheck:t.constraintCheck};});
    state.sweep=Object.assign({},settings,{config:cfg,tracks:frozen.map(function(t){return{id:t.id,name:t.name,color:t.color};}),rows:[],done:false,cancelled:false});
    state.sweeping=true;var token=++state.sweepToken,index=0;
    updateContext();
    function next(){
      if(token!==state.sweepToken||!state.sweeping)return;
      var value=settings.from+(settings.to-settings.from)*index/(settings.count-1),row={value:value,results:[]};
      frozen.forEach(function(track){
        var p=Object.assign({},track.params);p[settings.parameter]=value;var result;
        try{result=M.evaluate(track.geometry.points,p,{substeps:cfg.numerics.substeps,record:false,ballistic:false});}
        catch(error){result={status:'invalid',time:Infinity,duration:0,reason:error.message};}
        var event=firstEvent(result);
        row.results.push({id:track.id,status:result.status,time:result.time,duration:result.duration,eventTime:event?event.t:null,asymptotic:!!result.asymptotic,feasible:result.status==='complete'&&finite(result.time)&&track.constraintCheck.feasible,reason:result.reason||'',params:p});
      });
      state.sweep.rows.push(row);index++;renderSweepTable();drawSweep();
      $('sweepStatus').textContent=index+' / '+settings.count+' parameter samples · current track shapes held fixed'+(settings.parameter==='beta'&&cfg.experiment==='rolling'?' · the swept β overrides all three body ratios':'')+'.';
      if(index>=settings.count){state.sweeping=false;state.sweep.done=true;updateContext();$('sweepStatus').textContent+=' Sweep complete.';return;}
      setTimeout(next,0);
    }
    setTimeout(next,0);return clone(state.sweep);
  }
  function csvCell(value) {
    if(value===null||value===undefined)return'';
    var text=String(value);
    return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
  }
  function csvRows(rows){return rows.map(function(row){return row.map(csvCell).join(',');}).join('\r\n')+'\r\n';}
  function downloadFile(name,text,type) {
    var blob=new Blob([text],{type:type||'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.hidden=true;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},5000);
  }
  function exportConfig() { downloadFile('brachistochrone-'+state.config.experiment+'.json',JSON.stringify(getConfig(),null,2)+'\n','application/json'); }
  function exportHistory() {
    if(!state.history.length||!state.snapshot)return;
    var cfg=getConfig();
    if(state.seedNodes)cfg.geometry.nodes=clone(state.seedNodes);
    var rows=[['evaluation','iteration','mesh_nodes','objective_time_s','step','kind','improvement_s','final_search_reason','samples_per_segment','mechanics_substeps','starting_configuration_json_first_row','final_verification_json_first_row']];
    state.history.forEach(function(row,i){rows.push([row.evaluation,row.iteration,row.mesh,finite(row.time)?row.time:'',row.step,row.kind,row.improvement,state.snapshot.reason,cfg.numerics.samplesPerSegment,cfg.numerics.substeps,i===0?JSON.stringify(cfg):'',i===0&&state.refinement&&state.refinement.kind==='optimiser-verification'?JSON.stringify(state.refinement.verification):'']);});
    downloadFile('brachistochrone-optimisation-history.csv',csvRows(rows),'text/csv;charset=utf-8');
  }
  function exportTrajectories() {
    var rows=[['track_id','track_name','model_status','result_reason','asymptotic','event_type','event_time_s','on_track_duration_s','flight_preview_end_s','admissible_arrival','phase','time_s','x_m','depth_m','distance_m','speed_m_s','kinetic_J_kg','potential_J_kg','dissipated_J_kg','normal_per_mass_m_s2','beta','gravity_m_s2','gravity_gradient_s_2','friction','quadratic_drag_per_m','linear_drag_per_s','launch_m_s','contact','static_friction','configuration_json_first_row']];
    var config=JSON.stringify(getConfig()),first=true;
    state.tracks.forEach(function(track){
      var flight=ballisticSamples(track),samples=track.samples.concat(flight),event=firstEvent(track.result),flightEnd=flight.length?flight[flight.length-1].t:null;
      samples.forEach(function(q){
        var p=track.params;
        rows.push([track.id,track.name,track.result.status,track.result.reason||'',!!track.result.asymptotic,event?event.type:'',event?event.t:null,track.result.duration,flightEnd,track.valid,q.phase||'track',q.t,q.x,q.y,q.s,q.v===undefined?q.speed:q.v,q.kinetic,q.potential,q.dissipated,q.normal,p.beta,p.gravity,p.gravityGradient,p.friction,p.drag,p.linearDrag,p.launch,p.contact,p.staticFriction,first?config:'']);first=false;
      });
    });
    downloadFile('brachistochrone-trajectories.csv',csvRows(rows),'text/csv;charset=utf-8');
  }
  function exportSweep() {
    var sweep=state.sweep;if(!sweep||!sweep.rows.length)return;
    var rows=[['parameter','parameter_value','track_id','status','admissible_arrival','arrival_time_s','preview_or_event_duration_s','event_time_s','asymptotic','gravity_m_s2','gravity_gradient_s_2','beta','friction','drag_per_m','linear_drag_per_s','launch_m_s','contact','static_friction','sweep_complete','configuration_json_first_row']],first=true;
    sweep.rows.forEach(function(row){row.results.forEach(function(result){var p=result.params;rows.push([sweep.parameter,row.value,result.id,result.status,result.feasible,finite(result.time)?result.time:'',result.duration,result.eventTime,result.asymptotic,p.gravity,p.gravityGradient,p.beta,p.friction,p.drag,p.linearDrag,p.launch,p.contact,p.staticFriction,sweep.done,first?JSON.stringify(sweep.config):'']);first=false;});});
    downloadFile('brachistochrone-sweep-'+sweep.parameter+'.csv',csvRows(rows),'text/csv;charset=utf-8');
  }
  function getState() {
    return {
      config:getConfig(),elapsed:state.elapsed,running:state.running,duration:state.finish,editMode:state.editMode,selectedNode:state.selectedNode,
      optimising:state.searching,sweeping:state.sweeping,refining:!!state.refining,
      tracks:state.tracks.map(function(t){return{id:t.id,name:t.name,status:t.result.status,time:t.result.time,duration:t.result.duration,length:t.result.length,valid:t.valid,params:clone(t.params),sampleCount:t.samples.length,result:{status:t.result.status,completed:!!t.result.completed,time:t.result.time,duration:t.result.duration,length:t.result.length,reason:t.result.reason||'',asymptotic:!!t.result.asymptotic,events:t.result.events||[]},constraintCheck:t.constraintCheck};}),
      optimiser:state.snapshot?Object.assign({},state.snapshot,{history:state.history.slice()}):null,
      sweep:state.sweep?clone(state.sweep):null,refinement:state.refinement?clone(state.refinement):null,
      canvasView:state.arenaView?Object.assign({},state.arenaView):null
    };
  }
  function bindEvents() {
    document.querySelectorAll('[data-experiment]').forEach(function(button){button.addEventListener('click',function(){chooseExperiment(button.dataset.experiment);});});
    document.querySelectorAll('[data-edit]').forEach(function(button){button.addEventListener('click',function(){setEditMode(button.dataset.edit);});});
    $('play').addEventListener('click',toggleRace);$('restart').addEventListener('click',restartRace);
    $('scrub').addEventListener('input',function(){pauseRace();state.elapsed=clamp(Number($('scrub').value),0,state.finish);updateTransport();drawAll();});
    $('rate').addEventListener('change',function(){state.config.playback.rate=Number($('rate').value);});
    $('repeat').addEventListener('change',function(){state.config.playback.repeat=$('repeat').checked;if(!state.config.playback.repeat&&state.repeatTimer){clearTimeout(state.repeatTimer);state.repeatTimer=0;}});
    $('defaults').addEventListener('click',function(){chooseExperiment(state.config.experiment);});
    var settingsIds=['body','beta','contact','gripCheck','staticFriction','gravity','gravityGradient','launch','friction','drag','linearDrag','span','drop','radius','limitsEnabled','maxDepth','maxSlope','maxLength','resolution','substeps','maxEvaluations'];
    var editTimer=0;
    function commitSettings(showErrors){
      clearTimeout(editTimer);
      try{readSettings();$('notice').hidden=true;rebuild();}catch(error){if(showErrors)say(error.message,'error');}
    }
    settingsIds.forEach(function(id){
      $(id).addEventListener('change',function(){commitSettings(true);});
      if($(id).type==='number')$(id).addEventListener('input',function(){clearTimeout(editTimer);editTimer=setTimeout(function(){commitSettings(false);},180);});
    });
    $('diagnosticTrack').addEventListener('change',function(){state.activeDiagnostic=this.value;drawMeasurements();});
    $('nodeTable').addEventListener('change',function(event){
      var input=event.target;if(!input.matches('input[data-node]'))return;
      var index=Number(input.dataset.node),axis=input.dataset.axis,candidate=getConfig();
      try{
        if(input.value.trim()==='')throw new Error('A node coordinate cannot be empty.');
        candidate.geometry.nodes[index][axis]=checkedNumber(Number(input.value),'Node coordinate',0,axis==='x'?candidate.geometry.span:100);
        candidate=validateConfig(candidate);clearSearch();state.config=candidate;state.selectedNode=index;rebuild({preserveSearch:true});
      }catch(error){say(error.message,'error');renderNodeTable();}
    });
    $('nodeTable').addEventListener('click',function(event){var button=event.target.closest('[data-remove]');if(button)removeNode(Number(button.dataset.remove));});
    $('addNode').addEventListener('click',function(){addNode();});
    $('seedBow').addEventListener('click',function(){seedTrack('bow');});$('seedStraight').addEventListener('click',function(){seedTrack('straight');});$('seedCycloid').addEventListener('click',function(){seedTrack('cycloid');});
    var arena=$('arena');arena.addEventListener('pointerdown',beginPointer);arena.addEventListener('pointermove',movePointer);
    arena.addEventListener('pointerup',function(e){finishPointer(e,false);});arena.addEventListener('pointercancel',function(e){finishPointer(e,true);});
    arena.addEventListener('pointerleave',function(){if(!state.pointer)$('pointerReadout').textContent='x → · depth ↓ · metres';});
    arena.addEventListener('dblclick',function(e){if(state.editMode==='handles'){var q=pointerPoint(e);if(q)addNode(q.x,q.y);}});
    arena.addEventListener('keydown',keyboardEdit);
    $('optimise').addEventListener('click',startOptimisation);$('stopOptimise').addEventListener('click',function(){stopOptimisation(true);drawAll();});
    $('restoreSeed').addEventListener('click',function(){if(!state.seedNodes)return;var nodes=clone(state.seedNodes);clearSearch();state.config.geometry.nodes=nodes;rebuild({preserveSearch:true});});
    $('refine').addEventListener('click',checkResolution);
    $('runSweep').addEventListener('click',runSweep);$('stopSweep').addEventListener('click',function(){stopSweep('Sweep stopped; completed parameter samples remain available for export.',false);});
    $('sweepParameter').addEventListener('change',function(){
      var ranges={friction:[0,.3],launch:[0,12],gravity:[1.62,20],gravityGradient:[-.5,1.5],drag:[0,.4],beta:[0,1]};
      var range=ranges[this.value];$('sweepFrom').value=range[0];$('sweepTo').value=range[1];
      try{state.config.sweep=sweepSettings();stopSweep('',true);}catch(error){say(error.message,'error');}
    });
    ['sweepFrom','sweepTo','sweepCount'].forEach(function(id){$(id).addEventListener('change',function(){try{state.config.sweep=sweepSettings();stopSweep('',true);}catch(error){say(error.message,'error');}});});
    $('exportConfig').addEventListener('click',exportConfig);$('exportTrajectories').addEventListener('click',exportTrajectories);$('exportSweep').addEventListener('click',exportSweep);$('exportHistory').addEventListener('click',exportHistory);
    $('importConfig').addEventListener('click',function(){$('configFile').click();});
    $('configFile').addEventListener('change',async function(){
      var file=this.files&&this.files[0];if(!file)return;
      try{if(file.size>250000)throw new Error('Experiment JSON is limited to 250 kB.');var text=await file.text();loadConfig(text);say('Experiment loaded. Geometry, model, limits and numerical settings were restored.','success');}
      catch(error){say('Experiment was not loaded: '+error.message,'error',true);}
      this.value='';
    });
    $('helpToggle').addEventListener('click',function(){if($('guide').showModal)$('guide').showModal();else $('guide').setAttribute('open','');});
    $('closeGuide').addEventListener('click',function(){$('guide').close();});
    $('guide').addEventListener('click',function(event){if(event.target===$('guide')){var rect=$('guide').getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)$('guide').close();}});
    window.addEventListener('keydown',function(event){
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||$('guide').open)return;
      var tag=event.target.tagName;if(['INPUT','SELECT','TEXTAREA','BUTTON','SUMMARY'].includes(tag)||event.target.isContentEditable)return;
      if(event.code==='Space'){event.preventDefault();toggleRace();}else if(event.key.toLowerCase()==='r'){event.preventDefault();restartRace();}
    });
    document.addEventListener('visibilitychange',function(){if(document.hidden&&state.running){pauseRace();updateTransport();}});
    var resizeQueued=false;
    function resize(){if(resizeQueued)return;resizeQueued=true;requestAnimationFrame(function(){resizeQueued=false;drawAll();});}
    if(window.ResizeObserver){var observer=new ResizeObserver(resize);document.querySelectorAll('.arena-wrap,.chart-wrap').forEach(function(el){observer.observe(el);});}
    else window.addEventListener('resize',resize);
  }

  state.config=validateConfig(defaultConfig('classic'));
  window.BrachistoLab=Object.freeze({
    version:1,schema:SCHEMA,getConfig:getConfig,loadConfig:loadConfig,validateConfig:validateConfig,
    getDefaultConfig:function(experiment){return validateConfig(defaultConfig(experiment));},
    selectExperiment:chooseExperiment,rebuild:rebuild,getState:getState,
    startOptimisation:startOptimisation,stopOptimisation:function(){stopOptimisation(false);},
    runSweep:runSweep,stopSweep:function(){stopSweep('Sweep stopped; completed samples retained.',false);},
    checkResolution:checkResolution,setEditMode:setEditMode
  });
  bindEvents();syncControls();rebuild();renderOptimisation();
  if(window.matchMedia&&window.matchMedia('(max-width:800px)').matches)document.querySelectorAll('.controls>.control-section').forEach(function(section){section.open=false;});
}());

