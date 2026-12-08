# Geometry, variational search and numerical references

**Disposition: Experimental / Draft / HOLD.** The application searches for fast, admissible trajectories in an explicitly bounded family of tracks. It does not claim that every displayed numerical result is the global solution of the continuous variational problem.

This document describes `curves.js`, `optimiser.js`, their independent numerical references, and the meaning of the convergence evidence. The force law and contact model are documented separately in `MECHANICS.md`.

## Coordinate and model contract

Coordinates are in metres, time is in seconds, and positive \(y\) points downward. A drawn track is a centre-of-mass path \(y(x)\) with strictly increasing \(x\). Its start and end points remain fixed during optimisation. The editable family admits hills, valleys and an approach to the endpoint from below, but does not admit loops, overhangs or reversal of horizontal travel.

The inertia parameter is

\[
\beta=\frac{I}{mr^2},\qquad \alpha=1+\beta.
\]

For ideal sliding, \(\beta=0\); ideal rolling adds rotational kinetic energy through \(\alpha\). A rolling reference assumes that the specified path is the path of the centre of mass and that the no-slip constraint can be supplied. It is not a finite-radius offset calculation for a manufactured rail.

The physics evaluator admits motion only until the first relevant event. A geometrically valid candidate can still stall, lose unilateral contact, exceed available static grip, encounter an ideal cusp at nonzero speed, or exceed a numerical work budget. Such a candidate is not an arrival and has an infinite optimisation cost.

## Classical and launch-aware analytic references

For uniform gravity, no dissipative forces, and ideal imposed motion,

\[
v(y)^2=v_0^2+\frac{2g(y-y_0)}{\alpha},
\qquad
T=\int \frac{\sqrt{1+y'(x)^2}}{v(y)}\,dx.
\]

The usual release-from-rest solution is a cycloid,

\[
x=a(\theta-\sin\theta),\qquad
y=a(1-\cos\theta).
\]

For endpoints \((0,0)\) and \((L,H)\), the application solves

\[
\frac{\theta_f-\sin\theta_f}{1-\cos\theta_f}=\frac{L}{H},
\qquad
a=\frac{L}{\theta_f-\sin\theta_f}.
\]

The travel time and arc length are

\[
T=\theta_f\sqrt{\frac{\alpha a}{g}},
\qquad
s(\theta)=4a\left(1-\cos\frac{\theta}{2}\right).
\]

The permitted branch extends through the bottom and may finish on the rising side. A reference that dips below a configured floor is excluded from admissible comparisons. A finite slope limit also excludes the initial ideal cusp.

The classical formulation and cycloidal solution are described in Daniel Liberzon's [Calculus of Variations and Optimal Control, §2.1.4](https://liberzon.csl.illinois.edu/teaching/cvoc/node24.html). The implementation evaluates the dimensional formulas above directly.

### A prescribed initial speed changes the reference curve

Launching a particle at nonzero speed into the unmodified ideal cusp requires an unbounded curvature force. The mechanics module rejects that trajectory. The `cycloid({launch: ...})` constructor instead builds a shifted cycloid when `launch > 0`.

Define

\[
h_0=\frac{\alpha v_0^2}{2g}.
\]

The energy law becomes that of a cycloid whose original cusp lies above and to the left of the actual start. The relative path is

\[
\begin{aligned}
x&=a\big[(\theta-\sin\theta)-(\theta_0-\sin\theta_0)\big],\\
y&=a(\cos\theta_0-\cos\theta),\\
a(1-\cos\theta_0)&=h_0,\\
a(1-\cos\theta_f)&=h_0+H.
\end{aligned}
\]

The radius is bracketed and bisected from \(a\ge(h_0+H)/2\). Both a descending endpoint and an endpoint beyond the bottom are handled. Their travel time is

\[
T=(\theta_f-\theta_0)\sqrt{\frac{\alpha a}{g}}.
\]

The start tangent is finite. The `launch → 0` limit agrees with the ordinary cusp reference. This is a derivation from the shifted energy functional, rather than a claim that the old rest-release curve remains optimal after changing the launch speed.

The analytic time is applicable only under its stated lossless, uniform-gravity and ideal-constraint assumptions. With friction, drag or a gravity gradient, the same generated geometry is only a comparison track; the displayed arrival is computed by the numerical force model.

## Tautochrone experiment

All releases occupy one shared cycloidal bowl:

\[
x=a(\theta-\sin\theta),\qquad y=a(1-\cos\theta),\qquad 0\le\theta\le\pi.
\]

The constructor's `startFraction` is \(\theta_0/\pi\). Zero is the cusp; a value approaching one approaches the bottom. The value one is rejected because an object already at the bottom does not have a nonzero descent to time.

Measured from the bottom, the arc coordinate is

\[
s_b=-4a\cos(\theta/2),\qquad
y=2a-\frac{s_b^2}{8a}.
\]

Ideal motion obeys

\[
\ddot{s}_b=-\frac{g}{4a\alpha}s_b.
\]

Consequently a release from rest has a quarter-period descent time

\[
T_{\rm bottom}=\pi\sqrt{\frac{\alpha a}{g}},
\]

independent of its nonzero starting amplitude. All generated releases share the same coordinates and bottom; each trajectory's energy is referenced to its actual release point.

The application samples densely near release to resolve the integrable zero-speed endpoint. Dissipation, a variable gravity field, or an arbitrary nonzero release speed generally breaks the equal-time statement. The analytic comparison is labelled accordingly. An independent derivation of the classical release-time property is available in the Auburn University [Tautochrone, Brachistochrone, Cycloid notes](https://webhome.auburn.edu/~smith01/math3010Sp25/Tautochrone.pdf).

## Editable tracks and their continuous geometry

Custom tracks use a local, shape-preserving cubic Hermite interpolant through the user's control points. The curve passes through each point without overshooting the \(y\)-range of its adjacent endpoints. This is useful for an editable laboratory: a depth cap on all nodes also bounds the whole interpolated curve.

Let \(h_i=x_{i+1}-x_i\) and \(d_i=(y_{i+1}-y_i)/h_i\). When adjacent secants have opposite signs, or either is zero, the interior derivative is zero. Otherwise it uses the weighted harmonic mean

\[
m_i=\frac{w_1+w_2}{w_1/d_{i-1}+w_2/d_i},
\quad
w_1=2h_i+h_{i-1},\quad w_2=h_i+2h_{i-1}.
\]

The endpoints use bounded one-sided slopes. The mathematical construction follows the method discussed in the official [PCHIP documentation](https://docs.scipy.org/doc/scipy/reference/generated/scipy.interpolate.PchipInterpolator.html), which cites Fritsch and Butland's [1984 paper](https://doi.org/10.1137/0905021). The lab implements the formulas in plain JavaScript; it does not load SciPy or any other library.

For each cubic interval, its first and second derivatives are evaluated analytically. With \(p=y'(x)\),

\[
(t_x,t_y)=\frac{(1,p)}{\sqrt{1+p^2}},
\qquad
\kappa=-\frac{y''(x)}{(1+p^2)^{3/2}}.
\]

The support-normal convention makes \(\kappa\) positive in a valley when \(y\) points downward. This convention agrees with the mechanics module.

The interpolant is \(C^1\), not generally \(C^2\). Curvature can jump at a control point. Samples at a knot carry both `kappaBefore` and `kappaAfter`; the mechanics evaluator tests both one-sided demands. A representative average is supplied for plotting, but it is not used to hide a negative reaction on either side.

Sampling is cosine-clustered within each cubic interval. Arc length is integrated with four-point Gaussian quadrature on each sample interval and supplied to the mechanics evaluator. The latter therefore does not replace a curved segment's arc length by its shorter chord. Analytic cycloids supply their exact arc-length coordinate.

The default editable node positions are \(x_i=L(i/(n-1))^2\), concentrating resolution near the steep initial descent. Optimisation retains existing \(x_i\) and changes interior heights. Refinement inserts points between existing controls rather than moving either endpoint.

## Geometry constraints and physical admissibility

The public `checkConstraints(curve, constraints)` returns `feasible`, an array of explicit violations, the measured bounds, and a description of the bound calculation.

| Constraint | Meaning | Admission calculation |
| --- | --- | --- |
| `minDepth` | Minimum absolute \(y\); defaults to zero | Whole cubic range, with floating-point tolerance |
| `maxDepth` | Maximum absolute \(y\), representing a floor | Whole cubic range, with floating-point tolerance |
| `maxSlope` | Maximum \(\lvert dy/dx\rvert\) | Endpoints and stationary points of the quadratic derivative |
| `maxLength` | Maximum track arc length | Certified geometric lower/upper bounds from Bézier subdivision |

An omitted, `null`, or infinite upper cap is unbounded. `minDepth` must be finite. A negative `minDepth` can intentionally allow an uphill segment when sufficient launch energy exists; the force model still decides whether the motion can reach it.

Each cubic is also represented as a Bézier segment. Its chord is a lower bound on arc length, and its control polygon is an upper bound. Recursive subdivision tightens those bounds. A candidate is admitted against a length cap only when the upper bound is below the cap within the declared floating-point tolerance. A boundary case that cannot be resolved within the subdivision limit is reported as `length-bound-unresolved`, not silently admitted.

These are geometric bounds on the specified floating-point cubics, not arbitrary-precision interval proofs. Physical reaction, grip, dissipation and event locations are numerical calculations and must be checked by refinement.

Passing an explicit point array to `checkConstraints` means checking that literal polyline only. To check the complete custom cubic, pass the geometry object returned by `Curves.custom`. The UI and optimiser use that complete object.

A bilateral rail can supply a signed reaction; a unilateral surface cannot pull the body back onto itself. This physical choice is independent of a geometric floor or slope cap. The optimiser calls the same mechanics evaluator that supplies the animated race and never turns a detached ballistic trace into a successful track arrival.

## Progressive numerical search

The objective is the completed arrival time from `BrachistoMechanics.evaluate`, subject to both geometry caps and physical admission. All other outcomes have infinite cost.

The search combines broad smooth height perturbations, individual control-height polls, and a pattern step in the direction of a successful sweep. It reduces its poll scale when a sweep finds no improvement. At the next resolution it inserts additional controls, continues searching, and retains the best admissible incumbent found on any earlier mesh.

The default sequence for nine input controls is 9 → 17 → 33 nodes. The maximum interactive family is 65 nodes. The starting drawn curve is actually evaluated and retained as the baseline. No analytic cycloid or precomputed answer is injected into the optimiser.

If the original curve has no feasible completed run, the algorithm explicitly enters a feasibility-restoration phase. It tries projected and bowed descent seeds with the same horizontal controls and fixed endpoints. It does not report a fabricated finite improvement from an infinite starting time.

Only improvements of a feasible incumbent enter the history. The working interpolation can change slightly when a mesh is refined, so the previous best curve is preserved independently. A displayed history is therefore monotone even if a new working mesh initially performs worse.

### API and budgets

```js
const search = BrachistoOptimiser.createSearch({
  nodes: [{x: 0, y: 0}, /* interior controls */, {x: 12, y: 6}],
  params: {
    gravity: 9.81, gravityGradient: 0, beta: 0,
    friction: 0, drag: 0, linearDrag: 0,
    launch: 0, contact: 'rail', staticFriction: null
  },
  constraints: {minDepth: 0, maxDepth: 10, maxSlope: 4},
  options: {
    maxEvaluations: 6000,
    samplesPerSegment: 16,
    substeps: 1,
    maxNodes: 33,
    maxMillis: 12
  }
});

let state = search.step(8);
state = search.snapshot();
const refinement = search.verify(2);
state = search.cancel();
```

The first baseline evaluation counts toward the search budget. Each call to `step` has an evaluation limit and a wall-time target checked between evaluations. One mechanics evaluation has its own finite work budget. The wall-time target is not a hard real-time guarantee.

Parameter objects and returned snapshots are isolated from the search's internal state. Separate searches can run reproducibly with different parameter sets. Changing the number of evaluations requested per UI frame changes pacing, not the candidate order.

Termination labels distinguish cancellation, exhausted evaluation budget, exhausted poll scale, an inadmissible fixed endpoint pair, and failure to find a feasible trajectory. An exhausted poll scale is a statement about this deterministic search and finite family; it is not an Euler–Lagrange residual or proof of a global optimum.

`verify(multiplier)` reevaluates the retained curve using both a denser geometry grid and more integration substeps. It reports completion/admission and the empirical change in time. It does not rewrite the optimisation history to make it appear that all earlier candidates were evaluated at the finer resolution.

## Independent numerical references

The reference programme in `scripts/optimisation-reference.js` deliberately uses different geometry and different numerical algorithms from the application.

### Converged polygonal variational problem

For a straight segment from \(i\) to \(j\) in constant gravity with no dissipation, its exact travel time is

\[
T_{ij}=\frac{2\sqrt{(x_j-x_i)^2+(y_j-y_i)^2}}{v_i+v_j},
\qquad
v_i=\sqrt{v_0^2+\frac{2gy_i}{\alpha}}.
\]

This expression handles the first release-from-rest segment without adding a small artificial velocity.

The independent solver minimises the sum of those exact edge times. It uses an analytic gradient and tridiagonal Hessian, damped Newton steps, and an Armijo line search. Every run starts from a straight ramp. Its positive interior heights are independent unknowns, and its horizontal mesh is cubic-spaced near the start.

The reference imports neither `curves.js` nor `mechanics.js`. It is a polygonal variational problem, rather than the application's \(C^1\) shape-preserving family or its coordinate/pattern search. For the classical problem it can be compared directly with the analytic optimum. The evidence includes 16, 32, 64, 128, 256 and 512 segments, the stationarity residual, and the observed refinement order.

The 512-segment reference gives \(1.973221453156\) s for \(L=12\) m, \(H=6\) m, \(g=9.81\) m/s² and sliding from rest. The analytic value is \(1.973220337558\) s. Their relative difference is approximately \(5.65\times10^{-7}\), and the maximum gradient component is approximately \(2.98\times10^{-13}\). The error decreases by approximately a factor of four whenever the segment count doubles. These are measured results of the supplied programme.

### Global search on a finite lattice

A second independent method uses dynamic programming on a layered \((x,y)\) graph. Every edge cost is the exact lossless straight-segment time above. The recurrence examines all preceding-layer states and obtains the global shortest path on that finite graph. The reconstructed path's independently summed edge cost is checked against the recurrence.

A finite graph optimum is not the continuous constrained optimum. In particular, refining horizontal and depth spacing at a fixed ratio retains directional quantisation. The reported 128-by-512 lattice remains about \(0.0931\%\) above the classical analytic time. It is a useful independent graph cross-check, not the claimed converged continuum reference. The separately converged polygonal Newton sequence provides that comparison.

The graph also supplies independent floor-constrained examples. Its polygonal corners are ideal lossless changes of direction imposed by the track. They do not model impacts, free-surface contact or finite rolling grip.

## Qualification and reproduction

Run the following from a checkout using Node 18 or later:

```sh
node --test tests/optimiser.test.js
node scripts/optimisation-reference.js
```

The first command checks analytic launch branches, the zero-launch limit, invalid raw-cusp launches, shared-bowl tautochrone releases, full-curve geometry bounds, both curvature sides at knots, progressive improvement, constrained search, cancellation, budget limits, deterministic reentrancy, snapshot isolation, infeasible tracks, independent references, and input validation.

The second command writes `evidence/optimisation-qualification.json`. It records source SHA-256 hashes; both independent reference families; node sets and full incumbent histories; and eight search scenarios:

- Lossless sliding from a straight ramp.
- A floor at the endpoint depth.
- A finite slope cap.
- Sliding friction.
- Quadratic drag.
- Gravity increasing with depth.
- Ideal solid-sphere rolling.
- A nonzero initial speed.

For each scenario the programme requires a feasible improved incumbent and a feasible finer reevaluation. It reports the empirical refinement difference rather than asserting one universal accuracy bound.

Each completed scenario is also checkpointed in `evidence/optimisation-parts/`. A short run can select one case, for example `node --max-old-space-size=64 scripts/optimisation-reference.js --case finite-launch`. The `--resume` option reuses a checkpoint only when all four numerical-source SHA-256 hashes match exactly; the console distinguishes reused checkpoints from newly computed cases. The default command recomputes every case. Every case and final report checks that the sources remained unchanged while it ran, preventing a report from associating loaded old code with newly edited source files.

The full repository qualification also includes the mechanics tests and independently integrated force-law cases. Browser/UI qualification is a separate check. Passing numerical source tests alone does not establish that a browser package was loaded, rendered and interacted with successfully.

## Practical limits

The available search space is forward-traversed and monotone in \(x\). It does not represent loops or arbitrary planar motion. The custom family has finite initial slope and only approaches the ideal vertical cusp under refinement. This is one reason its best classical time remains slightly above the analytic value.

Contact events are detected on sampled smooth geometry with one-sided knot checks. Very narrow events can still require additional resolution. A finer reevaluation can reject a coarse candidate; such a rejection must remain visible.

Frictional, drag-dependent and variable-force optimisation can have multiple local minima. A low poll scale and a stable time under reevaluation support a particular numerical candidate; they do not establish uniqueness or global optimality. Change the starting curve, constraints and resolution to explore that dependence.

The pure JavaScript runtime uses no network requests, third-party numerical packages or remotely loaded assets. The source references in this document are explanatory links only; they are not required to open or use the offline application.
