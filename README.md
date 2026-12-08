# Brachistochrone Lab

A dependency-free offline laboratory for optimal mechanical trajectories. Draw a
track, race it against a cycloidal reference, change the force law, and watch a
numerical optimiser improve the curve within geometric and physical limits.

**VARIATIONAL-MECHANICS-RENAISSANCE-001 — Experimental / Draft / HOLD.**
Numerical and browser qualification do not imply owner acceptance or a globally
certified trajectory optimum.

## Open the application

Open **brachistochrone-lab.html** with its adjacent JavaScript and CSS files.
No installation, local server, internet connection, external fonts, or assets
are needed.

The build produces **dist/brachistochrone-lab-offline.html**, with the entire
application in one file, and **dist/brachistochrone-lab-offline.zip**, containing
that file, a start guide, model documentation, editable experiment recipes,
numerical evidence, the license, and a SHA-256 source manifest. The candidate's
[qualification workflow](https://github.com/techrote/Brachistochrone-Lab/actions/workflows/qualification.yml)
publishes these as downloadable artifacts. The manifest identifies the actual
application source bytes and the commit used to build them.

The application makes no network requests. Configuration and CSV exports are
local downloads, imports remain local, and no account is required.

## Experiments

| Experiment | Explore |
| --- | --- |
| Classical brachistochrone | Why an initially steep descent beats the shorter straight ramp; compare with the analytic cycloid. |
| Tautochrone | Release bodies at different points of one cycloid and compare arrival at its bottom. |
| Sliding and rolling | Compare a slider, solid sphere, cylinder, and hoop using their rotational inertia. |
| Friction and drag | Explore losses, stalls, and friction-dependent numerical optima. |
| Track limits | Limit depth, slope, or length; the unconstrained cycloid may no longer be admissible. |
| Free contact | Compare a captive rail with an open surface and locate loss of support. |
| Variable gravity | Vary the downward force with depth and inspect speed, energy, and path changes. |

Use **Draw path**, drag curve handles, or edit coordinates in the node table.
Endpoints stay fixed. Curves can descend and climb, but increasing horizontal
position prevents loops and overhangs. The optimiser shows accepted improvements,
history, evaluation count, and a stopping reason. Cancelling retains the best
feasible result found so far.

Race controls remain beside the stage. The lab includes a time scrubber,
playback speed, energy and phase-space plots, normal-reaction inspection,
optimisation history, parameter sweeps, JSON configuration import/export, and
trajectory/sweep CSV export. **Check resolution** reevaluates at a finer mesh;
small differences should not be interpreted without this check.

## Physical model

SI units are used throughout and vertical y is positive downward. Each curve is
the path of the bead or rolling body's **centre of mass**, not the surface of a
track offset by a finite wheel radius.

For unit tangent T=(tx,ty), the supporting normal is n=(ty,-tx). Signed curvature
κ is positive in a valley and negative over a crest. The force model is

    g(y) = g0 + gradient*y
    U(y) = -g0*y - gradient*y²/2
    N/m = κ*v² + g(y)*tx
    (1+β)*dv/dt = g(y)*ty - μ*|N/m| - c1*v - c2*v²

β=I/(mr²) is 0 for sliding, 2/5 for a solid sphere, 1/2 for a solid cylinder,
and 1 for a thin hoop. Sliding μ represents kinetic Coulomb friction. For
rolling, μ represents an explicitly phenomenological resisting moment scaled
by normal load. It is distinct from the available static-grip coefficient.
Linear drag has units s⁻¹, quadratic drag m⁻¹, and the gravity gradient s⁻².
Energy plots show energy per mass (J/kg).

A **captive rail** supplies either sign of normal reaction. An **open surface**
can push but cannot pull: loss of support ends the valid track trajectory.
A finite static-grip coefficient separately tests the no-slip rolling
assumption. Unlimited grip is a labelled ideal constraint. Detachment and
slipping are failed track arrivals, never winning race times. A dashed flight
trace after detachment has no collision or recontact model.

The classical zero-launch cycloid and equal-time tautochrone require uniform
gravity without dissipation. A shifted cycloid supplies the corresponding
reference for nonzero initial **speed**, with direction tangent to the chosen
path. Fixing an independent launch direction is a different boundary-value
problem. Losses, finite grip, variable gravity, or geometry limits invalidate
unqualified ideal-optimality claims.

See [MECHANICS.md](docs/MECHANICS.md) for the force law, events, exact straight
solutions, asymptotic stopping, and numerical limitations.

## Optimisation and numerical evidence

[VALIDATION.md](docs/VALIDATION.md) records the completed qualification, measured
errors, independent convergence results, and the source identities of the evidence.

Custom tracks use shape-preserving cubic interpolation with continuous tangent.
At a curvature jump, one-sided reactions are checked. The optimiser performs
deterministic multiscale pattern and coordinate search, refines the control-node
mesh, and retains a feasible incumbent across refinement. It uses the same
mechanics as the race.

Depth and slope constraints use continuous cubic extrema. Length limits use
conservative Bézier arc-length bounds. Mechanical contact and time integration
remain numerical and require resolution checks.

**An improved incumbent is not proof of a global optimum.** Results retain the
search budget, curve family, mesh, history, stopping reason, and finer-grid
reevaluation. Geometric and integration refinements answer different questions.

Qualification includes analytic cycloid and tautochrone comparisons, force and
energy checks, static traction, contact-loss roots, finite/asymptotic stops,
reversed fields, invalid input, and deterministic constrained optimisation.
Seven independently converged time-domain references cover friction, drag,
variable gravity, and rolling. A separate discrete shortest-time calculation
checks optimisation convergence independently.

The independent Python solver integrates position and speed in time on exact
analytic curves using RK4 and endpoint root finding. The application instead
advances work/energy along sampled arc length. Four halved time steps record
reference convergence. An algebraically balanced energy ledger alone is not
evidence of a correct arrival time; independent comparisons are included.

Reproduce numerical checks with Node 18+ and Python 3, using only their standard
libraries:

~~~sh
npm test
npm run reference
npm run qualify
npm run qualify:optimisation
npm run build
~~~

Reports are in **evidence/**; actual browser tests produce per-browser JSON and
screenshots. Playwright is a development-only qualification tool and is not an
application dependency. Set PLAYWRIGHT_MODULE, BROWSER, and BROWSER_EXECUTABLE
to use an existing installation, then run:

~~~sh
npm run test:browser
~~~

The workflow runs numerical and offline Firefox/Chromium checks on Linux and
Windows. Read the actual workflow result; configuration of a check is not a
claim that it passed. [OPTIMISATION.md](docs/OPTIMISATION.md) describes search,
feasibility, discretisation, and convergence evidence.

## Boundaries

This is a planar forward-traversal model. It does not solve finite-radius
surface offsets, deformable tracks, collisions, restitution, sliding-to-rolling
transitions, or recontact. A stalled trajectory is not followed backwards.
The editable family is a graph y(x) with increasing x; its best solution need
not be the best among all planar curves.

Some tracks or constraints permit no completed trajectory. Those outcomes are
reported explicitly. Asymptotic drag stopping has no finite physical stop time;
any finite animation preview is labelled separately. Physical parameter ranges
and numerical limits are educational assumptions, not calibration to a real
machine.

## Source map

| Files | Purpose |
| --- | --- |
| brachistochrone-lab.html, app.css, app.js | Interface, experiments, editing, races, plots, sweeps, configuration files |
| mechanics.js | Forces, work/energy traversal, support/grip events, optional flight |
| curves.js | Analytic/custom curves, derivatives, arc length, geometry bounds |
| optimiser.js | Progressive constrained search and refined verification |
| tests/ | Analytic, event, geometry, search, and delivery regressions |
| scripts/ | Independent reference, numerical evidence, browser checks, standalone build |
| docs/, evidence/, examples/ | Model assumptions, reproducible records, editable experiments |

## Mathematical sources

The implementation is original. These primary teaching references support the
standard equations; numerical design choices are documented separately.

- Richard Battin, MIT OpenCourseWare,
  [Calculus of Variations and Lunar Landing Guidance, Lecture 31](https://ocw.mit.edu/courses/16-346-astrodynamics-fall-2008/cd24992ebf5a375adcaad927dbbaa5a8_lec_31.pdf):
  time functional and classical cycloidal solution.
- UCL,
  [MATH0043: Calculus of Variations](https://www.homepages.ucl.ac.uk/~ucahmto/latex_html/chapter2_hevea.html):
  admissible functions and Euler–Lagrange conditions.
- MIT OpenCourseWare,
  [Rolling without slipping down an incline](https://ocw.mit.edu/courses/8-01sc-classical-mechanics-fall-2016/pages/week-12-rotations-and-translation-rolling/37-2-worked-example-wheel-rolling-without-slipping-down-inclined-plane/):
  translational and rotational energy.
- University of Illinois,
  [Rolling motion](https://dynamicref.web.engr.illinois.edu/rko.html):
  no-slip kinematics and curved contact geometry.

## License

[GNU Affero General Public License v3.0](LICENSE).
