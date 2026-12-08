# Numerical qualification and evidence

## Qualified baseline and source identity

The complete scientific and interactive baseline was qualified on commit
`68641a2eac874d557a5435b4f77f0c31d0242edc` in
[GitHub Actions run 48189297243](https://github.com/techrote/Brachistochrone-Lab/actions/runs/48189297243).
Both the Linux and Windows jobs passed, including actual Firefox and Chromium
interaction with local files and the standalone application.

This is a versioned evidence record. Numerical reports identify the exact
mechanics, geometry, optimiser, and reference-script bytes by SHA-256. Later
layout and packaging changes are checked again by the workflow associated with
their commit; the numerical source identities remain the authority for reusing
these scientific results. Distribution manifests identify every bundled input.
Browser reports in a qualified workflow artifact record that run's actual
application source hashes.

The baseline checks were:

| Qualification | Result |
| --- | --- |
| Node regression groups | 52 passed, zero failed: 37 mechanics, 13 geometry/search, 2 delivery |
| Analytic and independent mechanical cases | 103 passed |
| Optimisation scenarios | 8 passed with finer-grid feasible incumbents |
| Linux Firefox 159.0 | 13 interaction groups passed |
| Linux Chromium 159.0.8154.6 | 13 interaction groups passed |
| Windows Firefox 159.0 | 13 interaction groups passed |
| Windows Chromium 159.0.8154.6 | 13 interaction groups passed |
| Browser runtime errors | Zero in each of the four browser/platform combinations |
| Application HTTP requests | Zero in each of the four combinations |

Linux and Windows produced **byte-identical standalone HTML, numerical
qualification JSON, and optimisation qualification JSON** for this baseline.
These checks establish the stated model and tested cases; they do not establish
owner acceptance, a universal error bound, or a global optimum.

## Mechanical accuracy

[evidence/numerical-qualification.json](../evidence/numerical-qualification.json)
contains the parameters, mesh sequences, individual outcomes, tolerances,
source hashes, and the following maxima:

| Comparison | Cases | Largest relative error at the reported finest resolution |
| --- | ---: | ---: |
| Rest-release analytic cycloid | 27 | 5.558 × 10⁻⁸ in arrival time |
| Launch-aware analytic shifted cycloid | 54 | 2.152 × 10⁻⁷ in arrival time |
| Analytic tautochrone | 15 | 1.606 × 10⁻⁷ in arrival time |
| Independent force-law references | 7 | 4.513 × 10⁻⁸ in arrival time |
| Independent force-law references | same 7 | 2.256 × 10⁻⁷ in final speed |

The cycloid matrix varies horizontal span, vertical drop, and rotational
inertia. The launch matrix additionally varies initial speed. Tautochrone runs
release from different positions of a common bowl.

The seven force-law references cover a Coulomb-friction ramp, a ramp with
mixed drag and launch speed, curved friction, curved quadratic drag, increasing
gravity, combined rolling/friction/drag/gradient, and weakening gravity.
[The independent report](../evidence/independent-reference.json) records four
time steps, 0.008, 0.004, 0.002, and 0.001 seconds.

The reference solver integrates position and speed **in time** on analytically
specified parabolas, using RK4 and endpoint root finding. It imports no
application module. The application instead advances dissipated work and energy
**along arc length**, with its own time quadrature and event detection. Their
different independent variables and geometry representations make this a useful
cross-check. Exact energy bookkeeping alone would not provide that evidence.

## Independent variational convergence

For horizontal span 12 m, vertical drop 6 m, uniform gravity 9.81 m/s², zero
launch speed and no dissipation, the analytic cycloid time is
**1.973220337557556 seconds**.

The independent polygonal solver starts with a straight path, uses exact
lossless segment travel times, and solves its discrete stationarity equations
with a damped Newton method and an analytic tridiagonal Hessian. It imports
neither application geometry nor mechanics.

| Polygon segments | Independently optimised time [s] |
| ---: | ---: |
| 16 | 1.974363206495 |
| 32 | 1.973506026392 |
| 64 | 1.973291749360 |
| 128 | 1.973238188709 |
| 256 | 1.973224800088 |
| 512 | 1.973221453156 |
| Analytic cycloid | 1.973220337558 |

The error decreases by approximately fourfold when the mesh doubles. The finest
relative discrepancy is **5.654 × 10⁻⁷**, the last change is
**3.347 × 10⁻⁶ s**, and the finest gradient infinity norm is approximately
**2.98 × 10⁻¹³**.

A second independent method uses dynamic programming on a layered finite graph.
It finds that graph's global minimum, but its tested direction quantisation
leaves a **0.0931%** gap from the analytic classical time. That graph result is
retained as a discrete cross-check; it is not presented as a converged
continuum solution.

Full mesh paths and iteration histories are preserved in
[the independent variational record](../evidence/independent-variational-reference.json)
and [the final optimisation qualification](../evidence/optimisation-qualification.json).
The earlier independent record explicitly predates assembly of the full
eight-scenario report; the latter report completes that qualification.

## Progressive search results

Every scenario below starts with the straight ramp, uses the application's
actual mechanics, and retains a feasible incumbent. The analytic solution is
not injected into the search. All scenarios use 12 m span and 6 m drop.

| Scenario | Straight time [s] | Best search time [s] | Finer reevaluation [s] |
| --- | ---: | ---: | ---: |
| Classical, depth cap 10 m | 2.473096834 | 1.973596520 | 1.973592728 |
| Floor at endpoint, maximum depth 6 m | 2.473096834 | 1.975036230 | 1.975032737 |
| Maximum slope 2, depth cap 8 m | 2.473096834 | 1.994060109 | 1.994052143 |
| Sliding friction μ = 0.15 | 2.955916090 | 2.238334496 | 2.238333449 |
| Quadratic drag c₂ = 0.025 m⁻¹ | 2.613384094 | 2.144155021 | 2.144150131 |
| Gravity gradient 0.6 s⁻² | 2.403104687 | 1.879466335 | 1.879462570 |
| Ideal rolling solid sphere, β = 0.4 | 2.926207636 | 2.335190895 | 2.335186408 |
| Initial speed 5 m/s | 1.583379478 | 1.466493355 | 1.466492160 |

Unless otherwise stated, gravity at the origin is 9.81 m/s², the depth cap is
10 m, contact is a captive rail, and losses and launch speed are zero.

The classical search used 4,787 evaluations and improved the time by
**20.197%**. Its remaining gap above the analytic result is **0.01906%**.
The search normally refines its control mesh from 9 to 17 to 33 nodes.
The final verification uses 64 samples per control interval and four mechanics
substeps. The largest relative change across these eight finer reevaluations
is **3.995 × 10⁻⁶**.

The slope-limited run exhausted its 6,500-evaluation budget. The other recorded
runs exhausted their poll scale. These are stopping reasons for a finite local
search. Small integration changes do not prove that all better shapes have
been excluded.

Depth and slope limits are checked over whole cubic intervals. Length caps use
conservative Bézier bounds. Contact, grip and force integration remain
numerical; refinement checks are needed for mechanical feasibility.

## Contact, stopping and signed fields

Mechanics regressions distinguish captive rails, which can impose either sign
of normal reaction, from open surfaces, which cannot pull the body. They also
check finite rolling grip, one-sided curvature at interpolation knots, invalid
cusp launch, dry-friction stalls, drag asymptotes, and unresolved integration.

A cross-review found and corrected an interior energy-barrier defect. On the
two-point vertical track from y = 0 to y = 10, with g(y) = −2 + y and initial
speed 1 m/s, squared speed is

    v²(y) = 1 − 4y + y².

Checking only a coarse interval's midpoint and endpoint could skip its first
forbidden-energy region. Integration now splits at interior potential extrema,
then locates the first admissibility event. The correct first turning depth
is 2 − √3; the correct turning time is atanh(1/2).

| Quantity | Computed | Analytic |
| --- | ---: | ---: |
| First stopping depth [m] | 0.267949192406 | 0.267949192431 |
| First stopping time [s] | 0.549306144247 | 0.549306144334 |

With initial speed 2 m/s, v² = (y − 2)² and arrival at the barrier takes infinite
time. The model reports an explicit asymptote, including when the target is
exactly at that barrier. A target at y = 1 instead completes in ln(2) seconds.
Launches 2 ± 10⁻¹² retain their distinct physical outcomes.

[Independent barrier review](../evidence/independent-barrier-review.json) records
10 analytic cases and four independently integrated dissipative/rolling cases.
At 8,192 spatial segments, the largest dissipative discrepancies were
1.93 × 10⁻⁶ s in stopping time and 6.19 × 10⁻⁸ m in stopping position.
Coarse dissipative time errors can still be milliseconds, so the report retains
the refinement sequence.

A failed track arrival never receives a finite winning time. The finite
animation preview of an asymptote is separate from its infinite physical event
time. Flight after surface detachment is an illustrative continuation without
collision or recontact.

## Browser and delivery checks

The browser suite opens the actual modular file directly with `file://`,
exercises pointer, keyboard and form events, and saves and reimports real
downloads. It covers every preset, race playback and scrubbing, freehand input,
progressive optimisation, cancellation, finite-event refinement, transactional
configuration failures, trajectory/history/sweep CSVs, failed sweep runs,
responsive layouts, and the guide.

It then opens the built single-file application with the browser context
offline, verifies the same mechanics, and exercises playback and editing again.
All four qualified combinations recorded zero page errors and zero HTTP
requests. Reports and screenshots are retained in workflow artifacts.
The later mobile layout pass moves the arena before expanded settings and
asserts that actual rendered order.

The build embeds all application CSS and JavaScript, includes the license and
editable configurations, and writes a SHA-256 manifest. It packages numerical
reports and, after browser qualification, the completed browser JSON reports.
A repeated build with the same inputs must produce the same ZIP bytes.

Reproduce the scientific programme with Node 18+ and Python 3:

~~~sh
npm test
npm run reference
npm run qualify
npm run qualify:optimisation
npm run build
~~~

Browser testing is a development task and additionally uses Playwright:

~~~sh
npm run test:browser
~~~

The distributed application has no runtime dependencies and needs no server,
installation, or network connection. Consult [MECHANICS.md](MECHANICS.md) and
[OPTIMISATION.md](OPTIMISATION.md) for derivations, event semantics, search
assumptions, and the model's limits.
