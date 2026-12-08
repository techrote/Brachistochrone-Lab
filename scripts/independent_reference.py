#!/usr/bin/env python3
"""Independent time-domain references: exact analytic curves, standard-library RK4.
No browser/JavaScript implementation or sampled-track time integration is used.
Repeated fixed time steps and endpoint bisection establish numerical convergence.
"""
import hashlib
import json
import math
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
DEFAULTS=dict(gravity=9.81,gravityGradient=0.,beta=0.,friction=0.,drag=0.,linearDrag=0.,launch=0.,contact="rail")
CASES=[
 dict(id="ramp-coulomb",shape=dict(span=12.,drop=6.,bow=0.),params=dict(friction=.15)),
 dict(id="ramp-mixed-drag",shape=dict(span=12.,drop=6.,bow=0.),params=dict(drag=.08,linearDrag=.25,launch=1.5)),
 dict(id="curved-coulomb",shape=dict(span=12.,drop=6.,bow=.65),params=dict(friction=.08)),
 dict(id="curved-quadratic-drag",shape=dict(span=12.,drop=6.,bow=.4),params=dict(drag=.045)),
 dict(id="curved-variable-gravity",shape=dict(span=12.,drop=6.,bow=.3),params=dict(gravityGradient=.4,launch=.75)),
 dict(id="rolling-combined",shape=dict(span=12.,drop=6.,bow=.55),params=dict(beta=.4,friction=.02,gravityGradient=.35,drag=.015,linearDrag=.1,launch=.5)),
 dict(id="weaker-field-at-depth",shape=dict(span=12.,drop=6.,bow=.45),params=dict(gravityGradient=-.4,linearDrag=.15)),
]
def geometry(x,shape):
    length,height,bow=shape["span"],shape["drop"],shape["bow"]
    u=x/length
    y=height*(u+4*bow*u*(1-u))
    slope=height/length*(1+4*bow*(1-2*u))
    second=-8*height*bow/length**2
    norm=math.hypot(1,slope)
    return y,1/norm,slope/norm,-second/norm**3
def derivatives(state,shape,p):
    x,v,_s,_loss=state
    y,tx,ty,curvature=geometry(x,shape)
    gravity=p["gravity"]+p["gravityGradient"]*y
    if gravity<=0: raise ValueError("Reference family requires downward field")
    normal=curvature*v*v+gravity*tx
    resistance=p["friction"]*abs(normal)+p["linearDrag"]*v+p["drag"]*v*v
    return v*tx,(gravity*ty-resistance)/(1+p["beta"]),v,resistance*v
def rk4(state,dt,shape,p):
    k1=derivatives(state,shape,p)
    k2=derivatives(tuple(a+.5*dt*b for a,b in zip(state,k1)),shape,p)
    k3=derivatives(tuple(a+.5*dt*b for a,b in zip(state,k2)),shape,p)
    k4=derivatives(tuple(a+dt*b for a,b in zip(state,k3)),shape,p)
    return tuple(a+dt*(b+2*c+2*d+e)/6 for a,b,c,d,e in zip(state,k1,k2,k3,k4))
def solve(case,dt):
    shape,p=case["shape"],{**DEFAULTS,**case["params"]}
    state=(0.,p["launch"],0.,0.)
    elapsed=0.
    for _ in range(int(60/dt)):
        future=rk4(state,dt,shape,p)
        if future[1]<-1e-10: raise ArithmeticError("Reference stalled")
        if future[0]>=shape["span"]:
            low,high=0.,dt
            for _ in range(46):
                middle=(low+high)*.5
                if rk4(state,middle,shape,p)[0]<shape["span"]: low=middle
                else: high=middle
            partial=(low+high)*.5
            state=rk4(state,partial,shape,p)
            elapsed+=partial
            y=geometry(state[0],shape)[0]
            kinetic=.5*(1+p["beta"])*state[1]**2
            potential=-p["gravity"]*y-.5*p["gravityGradient"]*y*y
            initial=.5*(1+p["beta"])*p["launch"]**2
            return dict(dt=dt,time=elapsed,speed=state[1],length=state[2],dissipated=state[3],energyResidual=kinetic+potential+state[3]-initial)
        state=future
        elapsed+=dt
    raise ArithmeticError("Reference did not arrive within 60 seconds")
def main():
    cases=[]
    for case in CASES:
        levels=[solve(case,dt) for dt in (.008,.004,.002,.001)]
        delta=abs(levels[-1]["time"]-levels[-2]["time"])
        if delta>1e-8: raise ArithmeticError("Reference did not converge: "+case["id"])
        cases.append({**case,"params":{**DEFAULTS,**case["params"]},"levels":levels,"referenceTime":levels[-1]["time"],"refinementDelta":delta})
    report=dict(schema=1,method="Independent time-domain fixed-step RK4 on analytic parabolic tracks",
      integrator="Python standard library; exact shape derivatives; endpoint root bisection",
      model="y down; g(y)=g0+gradient*y; kappa positive in valleys; centre-of-mass paths",
      sourceSHA256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
      meaning="Refinement differences are measured evidence, not rigorous error bounds or global-optimality proofs.",
      cases=cases)
    target=ROOT/"evidence"/"independent-reference.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n",encoding="utf-8")
    print(str(len(cases))+" independent references converged; maximum final delta "+str(max(c["refinementDelta"] for c in cases))+" s")
if __name__=="__main__": main()
