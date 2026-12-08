# Mechanics model and qualification

This laboratory evaluates the first forward passage along a specified planar **centre-of-mass path**. It is a reduced mechanical model with explicit contact and rolling validity. It does not model collisions, impacts at sharp corners, finite-radius surface offsets, reversal after a turning point, or reattachment after flight.

The application has no runtime dependencies. The same `mechanics.js` source runs as a classic browser script from `file://` and through Node's `require()`.

## Coordinates, units and forces

All coordinates are metres, time is seconds, and **positive y points downward**. Speed is nonnegative in the ordered direction of the input track. Forces are reported **per unit mass**, in m/s²; energies are **per unit mass**, in J/kg. A plotted reaction of 10 means N/m = 10 m/s², not 10 N unless mass is 1 kg.

For a unit tangent \(T=(t_x,t_y)\), the selected supporting normal is \(n=(t_y,-t_x)\). On an ordinary rightward horizontal track this normal points upward. The signed supporting curvature is

\[
\kappa=-\frac{x'y''-y'x''}{(x'^2+y'^2)^{3/2}}.
\]

A valley has positive curvature and a crest has negative curvature. The reaction needed to follow the path is

\[
R=\frac{N}{m}=\kappa v^2+g(y)t_x.
\]

This follows by resolving acceleration into tangent and normal components. The geometric normal is tied to the path orientation; it is not automatically reassigned to whichever side makes contact feasible.

The field is explicitly signed:

\[
g(y)=g_0+\gamma y,\qquad
U(y)=-g_0y-\frac{\gamma y^2}{2}.
\]

Here \(\gamma\) is in s⁻². Negative values and field reversals are evaluated as specified. Gravity is never silently clamped. Initial potential energy uses the **actual starting y**, which is essential when comparing tautochrone releases at different heights. Potential differences are evaluated in a form that avoids subtracting two unnecessarily large absolute energies.

### Sliding and rolling

The rotational inertia parameter is \(\beta=I/(mr^2)\).

| Body model | β |
| --- | ---: |
| Sliding point mass | 0 |
| Uniform solid sphere | 2/5 |
| Uniform disk or solid cylinder | 1/2 |
| Thin hoop | 1 |

For ideal no-slip rolling, translational plus rotational kinetic energy is

\[
K=\tfrac12(1+\beta)v^2.
\]

The body follows the drawn centre-of-mass path. Giving a ball a visible radius does **not** offset the physical track geometry by that radius. Consequently, comparisons between body models isolate their reduced inertia and resistance laws rather than simulating full finite-size rigid-body contact.

The coefficient named `friction` has an explicit body-dependent meaning:

- With β = 0, it is a Coulomb sliding coefficient. The same coefficient is used as the breakaway threshold at rest; a separate static/kinetic hysteresis law is not implemented.
- With β > 0, it is a rolling-resistance **moment** coefficient: resisting moment divided by \(mr\) is \(\mu|R|\). It is not kinetic sliding friction applied to an otherwise ideal rolling body.

Drag acts on the centre of mass. Its acceleration-equivalent magnitude is \(c_1v+c_2v^2\), with \(c_1\) in s⁻¹ and \(c_2\) in m⁻¹. The forward tangential acceleration is

\[
a_t=
\frac{g(y)t_y-\mu|R|-c_1v-c_2v^2}{1+\beta}.
\]

For rolling, the required tangential static-contact force per unit mass is

\[
f_{\rm required}/m=\beta a_t+\mu|R|.
\]

A finite `staticFriction` coefficient requires

\[
|f_{\rm required}/m|\leq\mu_s|R|.
\]

This check includes the contribution of the rolling-resistance moment. It can fail at launch or later in the trajectory. Setting `staticFriction: null` imposes unlimited ideal rolling grip and produces an explicit diagnostic warning. The coefficient has no effect on a β = 0 slider.

## Imposed rail, free contact and singularities

| Track interpretation | Mechanical contract |
| --- | --- |
| `contact: 'rail'` | A bilateral ideal constraint may push or pull, so signed reaction is permitted. Resistance uses its magnitude. |
| `contact: 'surface'` | The chosen surface may push only. The trajectory loses contact when the required reaction becomes negative. |
| Finite rolling grip | The no-slip trajectory is rejected at the first traction violation. Sliding after that event is not silently substituted. |

A rail trajectory with negative reaction is not evidence that a bead could remain on an ordinary open surface. Contact and grip failures invalidate track arrival even when the same geometry has a finite energy-only travel-time integral.

The classic cusp of a cycloid has singular curvature. Generated geometry marks it with `cusp: true`; its stored `kappa: 0` is solely an endpoint convention for the **zero-speed limiting reaction**, not a claim of finite curvature. A nonzero launch at the cusp is rejected as `singular-curvature-launch`. Nonzero initial velocity remains supported on regular curves, including shifted cycloids. Finite grip can correctly reject a rolling body released at a vertical cusp because the available normal load tends to zero while a finite tangential torque is needed.

For C1 custom curves, curvature may jump at a knot. The evaluator accepts `kappaBefore` and `kappaAfter` and checks the appropriate side of each segment. Averaging the two values for display does not suppress a contact failure on either side.

Starting from exact rest on a perfectly horizontal tangent does not receive an artificial nudge. A mathematically unstable equilibrium still requires a perturbation or an explicit nonzero launch.

### Optional flight

For a detached surface trajectory, `ballistic: true` produces a separate, dashed flight trace. Its time coordinate continues from the original launch time. It evolves the translational state under the same signed field and centre-of-mass drag; existing rotational energy remains constant because no airborne torque is modelled.

This trace has **no collision or recontact model**. It never restores `completed: true`, even if it crosses the finish coordinates.

## Numerical method and its limits

The general sampled-path solver advances dissipated work \(D\) using fourth-order Runge–Kutta in arc length:

\[
\frac{dD}{ds}=\mu|R|+c_1v+c_2v^2,
\qquad
v^2=v_0^2+
\frac{2[U(y_0)-U(y)-D]}{1+\beta}.
\]

The evaluator does not add a minimum speed to force an otherwise impossible arrival. Provisional negative energy during an integration stage is used only to locate a first failure; an invalid interval is never traversed.

Every input interval is split at any interior zero of the signed gravity field before evaluating midpoint and endpoint admissibility. This mandatory potential-extremum boundary prevents a coarse segment from jumping across a forbidden-energy region into a later allowed region. Endpoint and midpoint positivity alone are insufficient.

For example, a vertical track from y = 0 to 10 with \(g(y)=-2+y\) and launch speed 1 has

\[
v^2(y)=1-4y+y^2.
\]

Its first turning point is \(y=2-\sqrt3\), at \(t=\operatorname{atanh}(1/2)\); evaluating only y = 5 and y = 10 would miss the intervening barrier. This case now gives the same first event with two input points and with refined geometry, including added dissipative-force cases.

At the critical launch speed 2, the energy law becomes \(v^2=(y-2)^2\). The body approaches y = 2 only as \(t\to\infty\). An endpoint at that root is not a finite arrival. The critical energy is evaluated in factored form to avoid cancellation near the double root, and the result contains an explicit asymptotic event with a separately labelled finite preview.

Each spatial step evaluates its midpoint and endpoint. Time is obtained by analytically integrating a local quadratic fit to \(v^2(s)\), with stable limiting forms at a zero-speed endpoint. This exactly handles the quadratic energy law on a straight track in a linear gravity field. A positive segment rule is retained as a numerical fallback when a local quadratic interpolant would introduce an unsampled zero. It remains an approximation for a general curve and must be checked by refinement.

The familiar expression

\[
\Delta t=\frac{2\Delta s}{v_a+v_b}
\]

is the exact local rule when squared speed varies linearly with arc length. It handles an integrable release-from-rest singularity without a fake velocity floor.

Supplied arc lengths and derivatives are used when present. Otherwise, arc length is polygonal and tangents/curvatures are estimated from adjacent points. Those estimates represent a smooth path approximation; they do not constitute an impact law for a literal sharp-edged polygon. Geometry refinement is essential for contact and friction conclusions.

The general solver limits spatial stiffness from drag and reaction-dependent resistance. Its default work budget is 24,000 accepted spatial steps. A difficult curve that exhausts this budget returns **invalid / integration-budget-exceeded**, with an unresolved-numerics warning, rather than claiming a physical stop. The explicit `maxSteps` option can increase the budget up to 1,000,000. The flight trace has a separate bounded step budget.

Event bisection resolves a detected bracket to roughly \(10^{-11}\max(1,L)\) metres. Contact and grip comparisons include a \(10^{-10}\) scaled force tolerance. These are local numerical thresholds, not a certification that coarse sampled geometry captures every event. Reported extrema of reaction, speed and curvature are sampled diagnostics.

### Exact uniform straight-track branch

A straight path in a uniform field is evaluated through the scalar equation

\[
\dot v=a-bv-cv^2.
\]

The implementation uses its closed-form velocity/distance integrals and bounded inversion of distance. This avoids the spurious finite stopping events that an explicit spatial integrator can produce with strong drag.

Finite stopping forces and asymptotic approaches are distinguished. On a horizontal frictionless track with linear drag,

\[
v(t)=v_0e^{-bt},\quad
s(t)=\frac{v_0}{b}(1-e^{-bt}).
\]

The limiting range \(v_0/b\) is reached only as \(t\to\infty\). If the finish is at or beyond that range, the result has `reason: 'asymptotic-limit'`, `asymptotic: true`, and an event time of `Infinity`. Its finite `duration` is only a labelled animation preview ending at 99.9999% of limiting distance.

Dry friction instead produces a finite turning time. A target exactly at that finite turning point counts as reached. Pure quadratic drag without a constant opposing force has no finite limiting distance; a requested travel time that exceeds floating-point range is reported as unresolved.

### What the energy residual proves

The ledger residual is

\[
K+U+D-E_0.
\]

Because speed is reconstructed from this ledger, a small residual is largely an **algebraic consistency check**. It does not independently prove the trajectory integration is accurate. The analytic cases and the separate time-domain solver below provide independent validation.

## Qualification and reproducibility

The current mechanics test file contains **37 substantive test groups**, including parameter matrices with many individual assertions. All 37 passed as the exact Node-compatible test bodies in pure JavaScript V8. Repository-wide CI records the final Node execution and integrated application qualification.

Run:

```sh
node --test tests/mechanics.test.js
```

The tests cover:

- Straight ramps across three endpoint drops, three launch speeds, and four body inertias.
- Analytic cycloids across three scales, three terminal angles and three inertias.
- Tautochrone descent from four distinct release points and three inertias.
- Positive and negative gravity gradients against independent hyperbolic/trigonometric solutions, coarse-segment interior energy barriers, critical-potential asymptotes, and independently integrated dissipative stopping events.
- Initial-height invariance, static non-starts, finite Coulomb stops, exact turning-point arrival, and viscous asymptotic limits.
- Pure and mixed linear/quadratic drag, including coefficients up to 1,000 and identical results at coarse and fine straight-track sampling.
- Finite rolling traction at launch and a traction failure after an initially valid launch.
- Analytic loss of contact on the outside of a circle, signed rail reaction, one-sided curvature, and a separate ballistic parabola.
- Malformed inputs, unresolved stiff curves, nonnegative dissipation, and public sampling behaviour.
- A curved trajectory independently integrated in **time**, using analytical geometry and the force equation instead of the production spatial energy update.

For a circular valley of radius 10 m, tangent angle changing from 0.8 to −0.2 radians, the independent reference uses \(g_0=9.81\), \(\gamma=0.3\), \(\beta=0.4\), \(\mu=0.03\), \(c_1=0.2\), \(c_2=0.04\), and launch speed 0.7 m/s.

| Time-domain RK4 step | Reference arrival time | Reference final speed |
| --- | ---: | ---: |
| 1/800 s | 2.536413121458304 s | 3.683429525764688 m/s |
| 1/1600 s | 2.536413121458284 s | 3.683429525764633 m/s |
| 1/3200 s | 2.536413121458403 s | 3.683429525764618 m/s |

The production sampled-track solver independently converges toward that reference:

| Spatial intervals | Relative arrival-time error | Relative final-speed error |
| ---: | ---: | ---: |
| 100 | 5.2499 × 10⁻⁵ | 2.7021 × 10⁻⁵ |
| 200 | 1.3300 × 10⁻⁵ | 6.7533 × 10⁻⁶ |
| 400 | 3.3385 × 10⁻⁶ | 1.6882 × 10⁻⁶ |
| 800 | 8.3554 × 10⁻⁷ | 4.2204 × 10⁻⁷ |
| 1600 | 2.0894 × 10⁻⁷ | 1.0551 × 10⁻⁷ |
| 3200 | 5.2239 × 10⁻⁸ | 2.6377 × 10⁻⁸ |

The approximately fourfold error reduction when spatial resolution doubles demonstrates second-order convergence for this combined-force case. It is not a universal error bound for all drawn tracks.

On straight tracks with gravity gradients −1, −0.25, 0.5 and 3 s⁻², the local quadratic time integral agrees with the corresponding analytic solutions to about \(5\times10^{-15}\) relative error in the tested 20-, 100- and 4,000-interval cases.

A circular-crest contact test uses the independent condition

\[
\cos\theta_{\rm detach}=
\frac{2\cos\theta_0+v_0^2/(gR_{\rm circle})}{3}.
\]

This checks contact geometry separately from energy conservation.

Qualification source identities:

- `mechanics.js`: Git blob `902e7ccbebd883ea4f7f50ee5373240ea967fd39`.
- `tests/mechanics.test.js`: Git blob `0b86af2ce77485b894a5017fa2bf41699ac8da18`.

These identify the qualified mechanics and test sources, not a release or owner-acceptance decision. Repository-wide integration and browser evidence are recorded separately.

## API

```js
const result = BrachistoMechanics.evaluate(points, {
  gravity: 9.81,
  gravityGradient: 0,
  beta: 0.4,
  friction: 0.02,
  drag: 0.01,
  linearDrag: 0,
  launch: 0,
  contact: 'surface',
  staticFriction: 0.8
}, {
  substeps: 1,
  record: true,
  ballistic: true
});
```

`simulate` is an alias of `evaluate`. Inputs are not modified. A track object with a `points` array is also accepted.

Each point requires finite `x,y`. Recommended optional fields are `s,tx,ty,kappa`, with strictly increasing `s`. Alternatively, `dx,dy,ddx,ddy` can supply parametric derivatives. Explicit nonfinite values are rejected. Duplicate consecutive points and supplied arc lengths shorter than their chords are rejected.

| Option | Default | Meaning |
| --- | --- | --- |
| `substeps` | 1 | Spatial subdivision per supplied sample interval; integer 1–1024 |
| `maxStep` | Omitted | Optional positive maximum spatial step in metres |
| `maxSteps` | 24000 | Bounded work for the general spatial integrator |
| `record` | true | Set false to evaluate the outcome without retaining samples |
| `ballistic` | false | Request a separate flight trace after detachment |
| `ballisticDuration` | 2 | Requested flight preview in seconds, maximum 30 |
| `ballisticStep` | 1/120 | Maximum flight time step in seconds, at most 0.1 |

A result contains `status, reason, completed, time, duration, length, distance, samples, events, ballistic, diagnostics`. `points` and `trajectory` are aliases of `samples`.

| Status | Interpretation |
| --- | --- |
| `complete` | Valid first forward arrival; `time` is finite |
| `stalled` | No start or finite turning point, or explicitly marked asymptotic limit |
| `detached` | Unilateral support failed |
| `slipping` | Requested no-slip rolling exceeded finite grip |
| `invalid` | Invalid input, singular launch, or unresolved numerical computation |

Every non-complete result keeps `time: Infinity`. `duration` describes the finite recorded trace, not necessarily a physical stopping time; inspect `reason` and `events`, especially for an asymptotic result. JSON turns nonfinite numbers into null, so exported evidence must preserve the associated status/reason when interpreting them.

Samples include `x,y,s,t,v,speed,kinetic,translational,rotational,potential,dissipated,normal,acceleration,grip,requiredStaticFriction`. Flight samples have `phase: 'flight'`, `s: null`, and absolute elapsed time. `sampleAt(result,t)` provides display interpolation only; it does not integrate new dynamics.

## Sources and derivation notes

The implementation is original. Equations above are derived by force balance, no-slip kinematics and mechanical work. These primary educational references support the underlying mechanics and classical comparison problems:

- [University of Illinois Mechanical Engineering Reference — Tangential and normal basis](https://mechref.engr.illinois.edu/dyn/rkt.html): tangent/normal acceleration and curvature.
- [University of Illinois Mechanical Engineering Reference — Rolling motion](https://mechref.engr.illinois.edu/dyn/rko.html): no-slip kinematics on flat and curved surfaces.
- [MIT OpenCourseWare, 18.354 Nonlinear Dynamics II, Spring 2015, section 8.4](https://ocw.mit.edu/courses/18-354j-nonlinear-dynamics-ii-continuum-systems-spring-2015/6163837c5efa5d6ed969e535ec8f890c_MIT18_354JS15_lectureNotes.pdf): the brachistochrone time functional and cycloid solution.
- [MIT OpenCourseWare, 18.034 Honors Differential Equations, Spring 2009, Lecture 22](https://ocw.mit.edu/courses/18-034-honors-differential-equations-spring-2009/50bf1a3beffcdde84a991e0c73c0542d_MIT18_034s09_lec22.pdf): the tautochrone formulation.

The chosen rolling-resistance moment, signed linear gravity field, contact termination policy and numerical work budget are explicit modelling decisions of this laboratory; the references are not claims that those choices describe every real rolling object.
