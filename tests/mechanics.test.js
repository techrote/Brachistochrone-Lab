'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../mechanics.js');
(function mechanicsTests(test,assert,M){
  const near=(actual,expected,tol=1e-8)=>assert.ok(Math.abs(actual-expected)<=tol*Math.max(1,Math.abs(expected)),`${actual} differs from ${expected}`);
  function line(X=12,H=6,n=100,y0=0){
    const L=Math.hypot(X,H);return Array.from({length:n+1},(_,i)=>({x:X*i/n,y:y0+H*i/n,s:L*i/n,tx:X/L,ty:H/L,kappa:0}));
  }
  function cycloid(a,theta,n=1200,start=0,cluster=false){
    const s0=8*a*Math.sin(start/4)**2;
    return Array.from({length:n+1},(_,i)=>{const th=start+(theta-start)*(cluster?(i/n)**2:i/n),sn=Math.sin(th/2);
      return{x:a*(th-Math.sin(th)),y:2*a*sn*sn,s:8*a*Math.sin(th/4)**2-s0,tx:sn,ty:Math.cos(th/2),
        kappa:i===0&&start===0?0:1/(4*a*sn),cusp:i===0&&start===0};});
  }
  function crest(R,th0,th1,n=1600){
    return Array.from({length:n+1},(_,i)=>{const t=th0+(th1-th0)*i/n;return{x:R*Math.sin(t),y:R*(1-Math.cos(t)),s:R*(t-th0),tx:Math.cos(t),ty:Math.sin(t),kappa:-1/R};});
  }
  function integratePositive(fn,limit,n=10000){let sum=fn(0)+fn(limit);for(let i=1;i<n;i++)sum+=(i%2?4:2)*fn(limit*i/n);return sum*limit/(3*n);}
  test('uniform straight tracks match constant-acceleration analytic time for launch and rolling inertia',()=>{
    for(const beta of [0,.4,.5,1])for(const H of [1,6,20])for(const launch of [0,3,20]){
      const L=Math.hypot(12,H),v=Math.sqrt(launch*launch+2*9.81*H/(1+beta)),r=M.evaluate(line(12,H),{beta,launch});
      assert.equal(r.status,'complete');near(r.time,2*L/(launch+v),1e-11);near(r.samples.at(-1).v,v,1e-11);
    }
  });
  test('analytic cycloids agree over shallow, half-arch, deep paths and body inertias',()=>{
    for(const a of [.2,3,20])for(const theta of [.4,Math.PI,5.8])for(const beta of [0,.4,1]){
      const r=M.evaluate(cycloid(a,theta),{beta}),t=theta*Math.sqrt(a*(1+beta)/9.81);
      assert.equal(r.status,'complete');near(r.time,t,8e-7);
    }
  });
  test('tautochrone releases preserve the actual initial potential energy',()=>{
    for(const start of [.01,.4,1.5,2.8])for(const beta of [0,.4,1]){
      const r=M.evaluate(cycloid(3,Math.PI,1600,start,true),{beta});
      assert.equal(r.status,'complete');near(r.time,Math.PI*Math.sqrt(3*(1+beta)/9.81),3e-7);
      near(r.samples[0].v,0,1e-12);
    }
  });
  test('linearly varying signed gravity matches independent hyperbolic/trigonometric solution',()=>{
    const X=12,H=6,L=Math.hypot(X,H),beta=.4;
    for(const gradient of [-1,-.25,.5,3])for(const n of [20,100,4000]){
      const r=M.evaluate(line(X,H,n),{gravityGradient:gradient,beta});
      const time=gradient>0?Math.acosh(1+gradient*H/9.81)/(H/L*Math.sqrt(gradient/(1+beta))):
        Math.acos(1+gradient*H/9.81)/(H/L*Math.sqrt(-gradient/(1+beta)));
      assert.equal(r.status,'complete');near(r.time,time,2e-10);
    }
  });
  test('uniform gravity results are invariant under an absolute starting-height shift',()=>{
    const a=M.evaluate(line(),{}),b=M.evaluate(line(12,6,100,1e4),{});
    assert.equal(b.status,'complete');near(a.time,b.time,1e-12);
  });
  test('rest on a level or uphill track does not acquire artificial launch speed',()=>{
    assert.equal(M.evaluate(line(12,0),{}).reason,'cannot-start-from-rest');
    assert.equal(M.evaluate(line(12,-1),{}).reason,'cannot-start-from-rest');
  });
  test('friction can prevent breakaway from rest',()=>{
    assert.equal(M.evaluate(line(12,6),{friction:.6}).status,'stalled');
    assert.equal(M.evaluate(line(12,6),{friction:.4}).status,'complete');
  });
  test('Coulomb sliding on an incline has the expected constant acceleration',()=>{
    const L=Math.hypot(12,6),a=9.81*(6/L-.2*12/L),r=M.evaluate(line(),{friction:.2});
    assert.equal(r.status,'complete');near(r.time,Math.sqrt(2*L/a),1e-12);
  });
  test('sliding with dry friction stops at finite analytic distance and time',()=>{
    const a=.2*9.81,r=M.evaluate(line(10,0,8),{launch:2,friction:.2});
    assert.equal(r.status,'stalled');assert.ok(!r.asymptotic);
    near(r.events[0].s,4/(2*a),1e-12);near(r.events[0].t,2/a,1e-12);
  });
  test('a target exactly at the finite turning point is reached',()=>{
    const a=.2*9.81,r=M.evaluate(line(4/(2*a),0,8),{launch:2,friction:.2});
    assert.equal(r.status,'complete');near(r.time,2/a,1e-12);near(r.samples.at(-1).v,0,1e-12);
  });
  test('linear-drag horizontal arrival before the limiting range has exact logarithmic time',()=>{
    for(const beta of [0,.4,1])for(const fraction of [.1,.5,.99]){
      const alpha=1+beta,L=2*alpha*fraction,r=M.evaluate(line(L,0,4),{launch:2,linearDrag:1,beta});
      assert.equal(r.status,'complete');near(r.time,-alpha*Math.log1p(-fraction),1e-12);
    }
  });
  test('linear-drag limiting range and beyond are explicitly asymptotic, never finite stops',()=>{
    for(const length of [2,10]){
      const r=M.evaluate(line(length,0,4),{launch:2,linearDrag:1});
      assert.equal(r.status,'stalled');assert.equal(r.reason,'asymptotic-limit');assert.equal(r.asymptotic,true);
      assert.equal(r.time,Infinity);assert.equal(r.events[0].t,Infinity);near(r.events[0].s,2,1e-12);
      assert.ok(Number.isFinite(r.duration));assert.ok(r.samples.at(-1).s<2);assert.ok(r.samples.at(-1).v>0);
    }
  });
  test('mixed linear and quadratic drag has the correct horizontal range and arrival time',()=>{
    const v0=2,b=1,c=.5,maxS=Math.log1p(c*v0/b)/c;
    const r=M.evaluate(line(1,0,8),{launch:v0,linearDrag:b,drag:c});
    assert.equal(r.status,'complete');near(r.time,-Math.log(1-b*Math.expm1(c)/(c*v0))/b,1e-12);
    const blocked=M.evaluate(line(maxS*2,0,8),{launch:v0,linearDrag:b,drag:c});
    assert.equal(blocked.asymptotic,true);near(blocked.events[0].s,maxS,1e-12);
  });
  test('pure quadratic drag has no finite limiting distance',()=>{
    const L=10,c=.2,v0=3,r=M.evaluate(line(L,0,8),{launch:v0,drag:c});
    assert.equal(r.status,'complete');near(r.time,Math.expm1(c*L)/(c*v0),1e-12);near(r.samples.at(-1).v,v0*Math.exp(-c*L),1e-12);
  });
  test('driven high-drag straight motion stays admissible and independent of sample count',()=>{
    for(const coefficient of [1,10,100,1000])for(const key of ['drag','linearDrag']){
      const params={};params[key]=coefficient;
      const a=M.evaluate(line(12,6,2),params),b=M.evaluate(line(12,6,400),params);
      assert.equal(a.status,'complete');assert.equal(b.status,'complete');near(a.time,b.time,1e-12);
      assert.ok(a.samples.at(-1).v>0);
    }
  });
  test('mixed drag and a finite stopping force agree with independent velocity-domain quadrature',()=>{
    for(const beta of [0,.4])for(const drag of [0,.04,.4])for(const linearDrag of [0,.3,4]){
      const alpha=1+beta,friction=.2,v0=3,d=friction*9.81/alpha,b=linearDrag/alpha,c=drag/alpha;
      const expectedT=integratePositive(v=>1/(d+b*v+c*v*v),v0),expectedS=integratePositive(v=>v/(d+b*v+c*v*v),v0);
      const r=M.evaluate(line(20,0,3),{beta,friction,linearDrag,drag,launch:v0});
      assert.equal(r.status,'stalled');near(r.events[0].t,expectedT,2e-9);near(r.events[0].s,expectedS,2e-9);
    }
  });
  test('finite static grip admits or rejects ideal rolling with the analytic threshold',()=>{
    const low=M.evaluate(line(),{beta:.4,staticFriction:.1}),high=M.evaluate(line(),{beta:.4,staticFriction:.2});
    assert.equal(low.status,'slipping');assert.equal(high.status,'complete');near(high.diagnostics.requiredStaticFriction,.4/1.4*.5,1e-12);
  });
  test('rolling resistance is a dissipative moment and contributes to traction demand',()=>{
    const r=M.evaluate(line(),{beta:.4,friction:.05,staticFriction:.19});
    assert.equal(r.status,'complete');near(r.diagnostics.requiredStaticFriction,(.4*.5+.05)/1.4,1e-12);
    assert.equal(M.evaluate(line(),{beta:.4,friction:.05,staticFriction:.17}).status,'slipping');
  });
  test('rolling grip failure occurring after a valid launch is localized within the track',()=>{
    const r=M.evaluate(line(20,0,2),{beta:.4,friction:.2,drag:2,launch:2,staticFriction:.1});
    assert.equal(r.status,'slipping');assert.ok(r.events[0].s>0);near(r.events[0].v,Math.sqrt(.73575),2e-9);
  });
  test('an imposed rail can provide tensile reaction while a free surface cannot',()=>{
    const pts=crest(3,.1,1.5),surface=M.evaluate(pts,{contact:'surface'}),rail=M.evaluate(pts,{contact:'rail'});
    assert.equal(surface.status,'detached');assert.equal(surface.time,Infinity);assert.equal(rail.status,'complete');assert.ok(rail.diagnostics.minNormal<0);
  });
  test('loss of contact on a circular crest agrees with the analytic reaction-zero condition',()=>{
    const R=3,theta0=.1,theta=Math.acos(2*Math.cos(theta0)/3),r=M.evaluate(crest(R,theta0,1.5,4000),{contact:'surface'});
    assert.equal(r.status,'detached');near(r.events[0].x,R*Math.sin(theta),3e-7);near(r.events[0].y,R*(1-Math.cos(theta)),3e-7);
    near(r.events[0].normal,0,2e-8);
  });
  test('negative support at launch detaches immediately',()=>{
    const r=M.evaluate(crest(3,.1,1.5),{contact:'surface',launch:20});
    assert.equal(r.status,'detached');near(r.duration,0,1e-12);
  });
  test('optional flight trace preserves release state and follows a ballistic parabola',()=>{
    const r=M.evaluate(crest(3,.1,1.5),{contact:'surface'},{ballistic:true}),release=r.samples.at(-1),end=r.ballistic.at(-1),dt=end.t-release.t;
    assert.equal(r.status,'detached');assert.equal(r.completed,false);assert.equal(r.time,Infinity);assert.ok(r.ballistic.length>10);
    near(end.x,release.x+release.v*release.tx*dt,1e-10);near(end.y,release.y+release.v*release.ty*dt+.5*9.81*dt*dt,1e-10);
    near(end.energyResidual,0,1e-9);
  });
  test('singular cusp launch is rejected and a resting ideal cusp remains valid',()=>{
    const pts=cycloid(3,Math.PI,800);
    assert.equal(M.evaluate(pts,{launch:1}).reason,'singular-curvature-launch');assert.equal(M.evaluate(pts,{}).status,'complete');
  });
  test('finite rolling grip at a vertical cusp is not silently treated as infinite',()=>{
    assert.equal(M.evaluate(cycloid(3,Math.PI,800),{beta:.4,staticFriction:1}).status,'slipping');
  });
  test('one-sided curvature at a C1 knot is checked instead of averaging away contact loss',()=>{
    const pts=[];
    for(let i=0;i<=100;i++){
      const x=2*i/100,y=x<=1?x:x+5*(x-1)**2,slope=x<=1?1:1+10*(x-1),norm=Math.hypot(1,slope);
      const q={x,y,tx:1/norm,ty:slope/norm,kappa:x<=1?0:-10/norm**3};
      if(x===1){q.kappaBefore=0;q.kappaAfter=-10/(Math.sqrt(2)**3);}
      pts.push(q);
    }
    const r=M.evaluate(pts,{contact:'surface'});
    assert.equal(r.status,'detached');near(r.events[0].x,1,1e-9);
  });
  test('reversed gravity is evaluated as a signed field without clamping',()=>{
    assert.equal(M.evaluate(line(),{gravity:-9.81}).reason,'cannot-start-from-rest');
    const r=M.evaluate(line(2,1),{gravity:-9.81,launch:10});assert.equal(r.status,'complete');assert.ok(r.samples.at(-1).v<10);
  });
  test('stiff curved drag returns an unresolved budget status instead of inventing a physical stop',()=>{
    const r=M.evaluate(cycloid(3,Math.PI,10),{linearDrag:1000});
    assert.ok(r.status==='complete'||r.status==='invalid');assert.notEqual(r.reason,'insufficient-energy');
    if(r.status==='invalid')assert.ok(r.diagnostics.warnings.some(x=>/unresolved|budget|precision/.test(x)));
  });
  test('lossless and dissipative trajectory energy ledgers close, with nonnegative cumulative losses',()=>{
    for(const params of [{},{beta:.4,friction:.03,drag:.04,linearDrag:.2}]){
      const r=M.evaluate(cycloid(3,Math.PI,800,.3),params);assert.equal(r.status,'complete');
      let previous=0;
      for(const s of r.samples){near(s.kinetic+s.potential+s.dissipated,r.diagnostics.initialEnergy,2e-10);assert.ok(s.dissipated>=previous-1e-12);previous=s.dissipated;}
    }
  });
  test('record:false preserves outcome without storing a trajectory',()=>{
    const a=M.evaluate(line(),{drag:.2}),b=M.evaluate(line(),{drag:.2},{record:false});
    assert.equal(b.status,a.status);near(b.time,a.time,1e-12);assert.equal(b.samples.length,0);
  });
  test('sampleAt clamps endpoints and interpolates finite states',()=>{
    const r=M.evaluate(line(),{});assert.equal(M.sampleAt(r,-1),r.samples[0]);assert.equal(M.sampleAt(r,1e6),r.samples.at(-1));
    const s=M.sampleAt(r,r.time/2);assert.ok(Number.isFinite(s.x)&&s.s>0&&s.s<r.length);near(s.t,r.time/2,1e-12);
  });
  test('malformed parameters, geometry and explicit nonfinite derivatives fail transparently',()=>{
    assert.equal(M.evaluate([{x:0,y:0},{x:0,y:0}],{}).status,'invalid');
    for(const params of [{drag:-1},{linearDrag:-1},{beta:-1},{gravity:NaN},{contact:'magnet'},{staticFriction:-1}])assert.equal(M.evaluate(line(),params).status,'invalid');
    assert.equal(M.evaluate([{x:0,y:0,kappa:Infinity},{x:1,y:1}],{}).status,'invalid');
    assert.equal(M.evaluate([{x:0,y:0,s:0},{x:1,y:1,s:NaN}],{}).status,'invalid');
    assert.equal(M.evaluate(line(),{},{substeps:0}).status,'invalid');
  });
  test('sampled curved dynamics converge against an independently converged time-domain RK4 reference',()=>{
    const p={gravity:9.81,gravityGradient:.3,beta:.4,friction:.03,linearDrag:.2,drag:.04,launch:.7};
    const R=10,a0=.8,a1=-.2,L=R*(a0-a1);
    function g(s){const a=a0-s/R;return{x:R*(Math.sin(a0)-Math.sin(a)),y:R*(Math.cos(a)-Math.cos(a0)),s,tx:Math.cos(a),ty:Math.sin(a),kappa:1/R};}
    function derivative(sv){const q=g(sv[0]),v=sv[1],gravity=p.gravity+p.gravityGradient*q.y,N=q.kappa*v*v+gravity*q.tx;
      return[v,(gravity*q.ty-p.friction*Math.abs(N)-p.linearDrag*v-p.drag*v*v)/(1+p.beta)];}
    function step(z,h){const plus=(a,k,f)=>[a[0]+f*k[0],a[1]+f*k[1]],k1=derivative(z),k2=derivative(plus(z,k1,h/2)),
      k3=derivative(plus(z,k2,h/2)),k4=derivative(plus(z,k3,h));return[z[0]+h*(k1[0]+2*k2[0]+2*k3[0]+k4[0])/6,z[1]+h*(k1[1]+2*k2[1]+2*k3[1]+k4[1])/6];}
    function reference(dt){let z=[0,p.launch],t=0;for(let i=0;i<100000;i++){const next=step(z,dt);if(next[0]>=L){
      let lo=0,hi=dt;for(let j=0;j<45;j++){const mid=(lo+hi)/2;if(step(z,mid)[0]<L)lo=mid;else hi=mid;}
      const h=(lo+hi)/2;return{t:t+h,v:step(z,h)[1]};}z=next;t+=dt;}throw new Error('Reference budget exceeded');}
    const coarse=reference(1/800),fine=reference(1/1600);near(coarse.t,fine.t,1e-10);near(coarse.v,fine.v,1e-10);
    const errors=[];
    for(const count of [400,800,1600,3200]){
      const points=Array.from({length:count+1},(_,i)=>g(L*i/count)),r=M.evaluate(points,p);assert.equal(r.status,'complete');
      errors.push(Math.abs(r.time-fine.t));if(count===3200){near(r.time,fine.t,8e-8);near(r.samples.at(-1).v,fine.v,5e-8);}
    }
    for(let i=1;i<errors.length;i++)assert.ok(errors[i]<.3*errors[i-1],`Refinement did not converge: ${errors}`);
  });

  test('a coarse signed-field segment cannot jump across an interior forbidden-energy barrier',()=>{
    const exactY=2-Math.sqrt(3),exactT=Math.atanh(.5);
    for(const count of [1,2,10,1000])for(const substeps of [1,4]){
      const pts=Array.from({length:count+1},(_,i)=>({x:0,y:10*i/count,s:10*i/count,tx:0,ty:1,kappa:0}));
      const r=M.evaluate(pts,{gravity:-2,gravityGradient:1,launch:1},{substeps});
      assert.equal(r.status,'stalled');assert.equal(r.completed,false);assert.equal(r.time,Infinity);
      near(r.events[0].y,exactY,2e-9);near(r.events[0].t,exactT,2e-8);
    }
  });
  test('a double-root potential barrier is an infinite-time approach, including a target at the root',()=>{
    for(const H of [2,10])for(const count of [1,10,1000]){
      const pts=Array.from({length:count+1},(_,i)=>({x:0,y:H*i/count,s:H*i/count,tx:0,ty:1,kappa:0}));
      const r=M.evaluate(pts,{gravity:-2,gravityGradient:1,launch:2});
      assert.equal(r.status,'stalled');assert.equal(r.asymptotic,true);assert.equal(r.time,Infinity);
      assert.equal(r.events[0].t,Infinity);assert.equal(r.events[0].reason,'critical-potential-barrier');near(r.events[0].y,2,1e-12);
      const preview=r.samples.at(-1);assert.ok(preview.y<2&&preview.v>0);near(preview.v,2-preview.y,1e-12);
      near(r.duration,-Math.log1p(-preview.y/2),1e-6);
    }
    const short=M.evaluate([{x:0,y:0,s:0,tx:0,ty:1,kappa:0},{x:0,y:1,s:1,tx:0,ty:1,kappa:0}],{gravity:-2,gravityGradient:1,launch:2});
    assert.equal(short.status,'complete');near(short.time,Math.LN2,1e-12);
  });
  test('just below and above critical energy remain physically distinct',()=>{
    const pts=[{x:0,y:0,s:0,tx:0,ty:1,kappa:0},{x:0,y:10,s:10,tx:0,ty:1,kappa:0}];
    const below=2-1e-6,above=2+1e-6,low=M.evaluate(pts,{gravity:-2,gravityGradient:1,launch:below}),high=M.evaluate(pts,{gravity:-2,gravityGradient:1,launch:above});
    assert.equal(low.status,'stalled');assert.ok(!low.asymptotic);near(low.events[0].y,2-Math.sqrt(4-below*below),2e-9);
    assert.equal(high.status,'complete');const delta=above*above-4;
    near(high.time,Math.asinh(8/Math.sqrt(delta))+Math.asinh(2/Math.sqrt(delta)),2e-9);
  });
  test('dissipation cannot hide a signed-field barrier, and refined events match time-domain stopping references',()=>{
    const tangent=1/Math.sqrt(2);
    function reference(params,dt){
      function derivative(z){const y=z[0]*tangent,v=z[1],g=-2+y;
        return[v,g*tangent-(params.friction||0)*Math.abs(g*tangent)-(params.linearDrag||0)*v-(params.drag||0)*v*v];}
      function step(z,h){const add=(a,b,f)=>[a[0]+f*b[0],a[1]+f*b[1]],a=derivative(z),b=derivative(add(z,a,h/2)),
        c=derivative(add(z,b,h/2)),d=derivative(add(z,c,h));return[z[0]+h*(a[0]+2*b[0]+2*c[0]+d[0])/6,z[1]+h*(a[1]+2*b[1]+2*c[1]+d[1])/6];}
      let z=[0,1],time=0;
      for(let i=0;i<100000;i++){const next=step(z,dt);if(next[1]<=0){
        let lo=0,hi=dt;for(let j=0;j<45;j++){const h=(lo+hi)/2;if(step(z,h)[1]>0)lo=h;else hi=h;}
        const h=(lo+hi)/2;return{t:time+h,y:step(z,h)[0]*tangent};
      }z=next;time+=dt;}
      throw new Error('Stopping reference exceeded budget');
    }
    for(const params of [{linearDrag:.3},{drag:.3},{linearDrag:.3,drag:.3},{friction:.2,linearDrag:.3,drag:.3}]){
      const a=reference(params,1/2000),b=reference(params,1/4000);near(a.t,b.t,1e-10);near(a.y,b.y,1e-10);
      for(const count of [1,2,64,8192]){
        const pts=Array.from({length:count+1},(_,i)=>({x:10*i/count,y:10*i/count,s:10*Math.sqrt(2)*i/count,tx:tangent,ty:tangent,kappa:0}));
        const r=M.evaluate(pts,Object.assign({gravity:-2,gravityGradient:1,launch:1},params));
        assert.equal(r.status,'stalled');assert.equal(r.completed,false);assert.equal(r.time,Infinity);
        assert.ok(r.events[0].y<2-Math.sqrt(3));
        if(count===8192){near(r.events[0].y,b.y,2e-6);near(r.events[0].t,b.t,5e-6);}
      }
    }
  });

})(test,assert,M);
