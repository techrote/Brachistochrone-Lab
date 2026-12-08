/* Numerical and adversarial tests; no browser or third-party package needed. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../curves.js'),M=require('../mechanics.js'),O=require('../optimiser.js');
const R=require('../scripts/optimisation-reference.js');
const relative=(a,b)=>Math.abs(a-b)/Math.max(1e-15,Math.abs(b));
function finish(search,budget=64){
  let s=search.snapshot(),guard=0;
  while(!s.done){
    const before=s.evaluations;
    s=search.step(budget);
    assert(s.evaluations-before<=budget,'step exceeded its evaluation budget');
    assert(++guard<20000,'search did not terminate');
  }
  return s;
}

test('launch-aware cycloids agree with analytic times on both endpoint branches',()=>{
  const cases=[
    {span:12,drop:6,launch:2},{span:12,drop:6,launch:12},
    {span:24,drop:2,launch:5},{span:4,drop:16,launch:4},
    {span:12,drop:0,launch:4},{span:12,drop:6,launch:12,beta:0.4}
  ];
  let rising=0,falling=0;
  for(const options of cases){
    const c=C.cycloid({...options,count:1200});
    const r=M.evaluate(c.points,options,{record:false});
    assert.equal(r.status,'complete');
    assert(relative(r.time,c.analytic.time)<3e-6,'launch reference time discrepancy');
    assert.deepEqual({x:c.points[0].x,y:c.points[0].y},{x:0,y:0});
    assert.deepEqual({x:c.points.at(-1).x,y:c.points.at(-1).y},{x:options.span,y:options.drop});
    assert(c.points.every(p=>!p.cusp&&Number.isFinite(p.kappa)));
    assert(c.points[0].tx>0&&c.points[0].ty>0);
    if(c.analytic.theta>Math.PI)rising++;else falling++;
  }
  assert(rising>0&&falling>0,'both launch-reference branches must be exercised');
});

test('the launch reference has the rest limit without hiding a raw cusp launch',()=>{
  const rest=C.cycloid({span:12,drop:6}),tiny=C.cycloid({span:12,drop:6,launch:1e-8});
  assert(relative(rest.analytic.time,tiny.analytic.time)<1e-8);
  assert.equal(rest.points[0].cusp,true);
  assert.equal(tiny.points[0].cusp,false);
  const invalid=M.evaluate(rest.points,{launch:3});
  assert.equal(invalid.status,'invalid');
  assert.equal(invalid.reason,'singular-curvature-launch');
  assert.equal(C.cycloid({launch:3,friction:.1}).analytic.applies,false);
  assert.equal(C.cycloid({launch:3,gravityGradient:.5}).analytic.applies,false);
});

test('tautochrone geometry uses a common bottom and preserves its release energy',()=>{
  const times=[];
  for(const startFraction of [.2,.5,.8]){
    const c=C.tautochrone({radius:3,startFraction,count:1200});
    const r=M.evaluate(c.points,{gravity:9.81},{record:false});
    assert.equal(r.status,'complete');
    assert(relative(r.time,c.analytic.time)<2e-6);
    assert.deepEqual({x:c.points.at(-1).x,y:c.points.at(-1).y},{x:3*Math.PI,y:6});
    assert(c.points[0].y>0,'release is in shared bowl coordinates, not independently translated');
    times.push(r.time);
  }
  assert(Math.max(...times)-Math.min(...times)<5e-6);
  assert.throws(()=>C.tautochrone({startFraction:1}),RangeError);
});

test('C1 custom geometry preserves nodes, bounds, arc order and curvature sides',()=>{
  const nodes=[{x:0,y:0},{x:.4,y:1.2},{x:2,y:2.4},{x:3,y:1.9},{x:5,y:3}];
  const c=C.custom(nodes,{samplesPerSegment:64});
  assert.deepEqual(c.nodes,nodes);
  assert.equal(c.bounds.minY,0);assert.equal(c.bounds.maxY,3);
  for(let i=0;i<c.points.length;i++){
    const p=c.points[i];
    assert(p.y>=-1e-12&&p.y<=3+1e-12,'shape-preserving cubic overshot node range');
    assert(Math.abs(Math.hypot(p.tx,p.ty)-1)<1e-12);
    assert(Math.abs(p.ty/p.tx)<=c.bounds.maxSlope+1e-10);
    if(i){assert(p.x>c.points[i-1].x);assert(p.s>c.points[i-1].s);}
  }
  for(let i=1;i<nodes.length-1;i++){
    const p=c.points[i*64];
    assert(Number.isFinite(p.kappaBefore)&&Number.isFinite(p.kappaAfter),'both curvature sides required for contact admission');
    assert(Math.abs(p.x-nodes[i].x)<1e-12&&Math.abs(p.y-nodes[i].y)<1e-12);
  }
  assert(c.points.some(p=>p.kappaBefore!==undefined&&p.kappaBefore!==p.kappaAfter),'non-C2 knot must be visible to mechanics');
});

test('continuous slope and certified length checks reject between-node violations',()=>{
  const c=C.custom([{x:0,y:0},{x:1,y:1},{x:2,y:1}],{samplesPerSegment:64});
  assert(c.bounds.maxSlope>1.2);
  assert.equal(O.checkConstraints(c,{maxSlope:1.2}).feasible,false,'node secants alone would miss the true slope maximum');
  const b=C.lengthBounds(c,1e-8);
  assert(b.upper-b.lower<1.1e-8);
  assert(c.length>=b.lower-1e-9&&c.length<=b.upper+1e-9);
  assert.equal(O.checkConstraints(c,{maxLength:c.length-.01}).feasible,false);
  assert.equal(O.checkConstraints(c,{maxLength:c.length+.01}).feasible,true);
});

test('the same physical geometry caps also exclude an inadmissible analytic reference',()=>{
  const classic=C.cycloid({span:12,drop:6});
  const floor=O.checkConstraints(classic,{maxDepth:6});
  assert.equal(floor.feasible,false);
  assert(floor.violations.some(v=>v.kind==='maxDepth'));
  assert.equal(O.checkConstraints(classic,{maxSlope:2}).feasible,false);
  assert.equal(O.checkConstraints(C.cycloid({span:12,drop:6,launch:12}),{maxSlope:2,maxDepth:6}).feasible,true);
});

test('progressive multiresolution search improves a straight track and approaches the analytic minimum',()=>{
  const nodes=C.controlNodes({bow:0,count:9});
  const search=O.createSearch({nodes,params:{gravity:9.81},constraints:{maxDepth:10},options:{maxEvaluations:6000}});
  const state=finish(search,128),exact=C.cycloid().analytic.time;
  assert(state.feasible&&state.done);
  assert(state.relativeImprovement>.19);
  assert(state.time>=exact-1e-6&&relative(state.time,exact)<.001);
  assert.deepEqual(state.nodes[0],nodes[0]);assert.deepEqual(state.nodes.at(-1),nodes.at(-1));
  assert(state.history.every((r,i)=>!i||r.time<=state.history[i-1].time));
  assert(state.meshes.length>=2&&state.incumbentMesh>9,'mesh refinement must actually run');
  const verified=search.verify(4);
  assert(verified.feasible&&verified.relativeDifference<1e-4);
  assert.equal(O.checkConstraints(C.custom(state.nodes),{maxDepth:10}).feasible,true);
});

test('depth and slope constrained search retains a feasible improved curve',()=>{
  const constraints={maxDepth:6,maxSlope:2};
  const search=O.createSearch({nodes:C.controlNodes({bow:0}),constraints,options:{maxEvaluations:3000,maxNodes:17}});
  const s=finish(search,64),curve=C.custom(s.nodes,{samplesPerSegment:64});
  assert(s.feasible&&s.time<s.initialTime);
  assert.equal(O.checkConstraints(curve,constraints).feasible,true);
  assert.equal(M.evaluate(curve.points,{}).completed,true);
  assert(s.nodes.every(p=>p.y<=6+1e-10));
});

test('cancellation, budgets and returned snapshots cannot mutate an active search',()=>{
  const create=()=>O.createSearch({nodes:C.controlNodes({bow:0,count:5}),constraints:{maxDepth:10},options:{maxEvaluations:160,maxNodes:5}});
  const a=create(),b=create();
  const snapshot=a.snapshot();
  snapshot.nodes[1].y=1e9;snapshot.constraints.maxDepth=-100;snapshot.constraintCheck.constraints.maxDepth=-100;
  const sa=finish(a,3),sb=finish(b,17);
  assert.equal(sa.time,sb.time);assert.deepEqual(sa.nodes,sb.nodes);assert.deepEqual(sa.history,sb.history);
  const c=create();c.step(5);const cancelled=c.cancel(),after=c.step(32);
  assert.equal(cancelled.reason,'cancelled');assert.equal(after.evaluations,cancelled.evaluations);
  assert.deepEqual(after.nodes,cancelled.nodes);
  const one=O.createSearch({nodes:C.controlNodes(),options:{maxEvaluations:1}}).snapshot();
  assert.equal(one.done,true);assert.equal(one.evaluations,1);
});

test('infeasible endpoints and non-starting tracks are never presented as arrivals',()=>{
  const outside=O.createSearch({nodes:C.controlNodes({bow:0}),constraints:{maxDepth:5}}).snapshot();
  assert.equal(outside.done,true);assert.equal(outside.feasible,false);assert.equal(outside.reason,'infeasible-fixed-endpoints');
  const flat=O.createSearch({nodes:[{x:0,y:0},{x:5,y:0}],constraints:{maxDepth:0},options:{maxEvaluations:40,maxNodes:5}});
  const result=finish(flat,8);
  assert.equal(result.feasible,false);assert.equal(result.time,Infinity);
  assert.equal(result.reason,'no-feasible-trajectory');
});

test('independent polygon Newton references converge with quadratic mesh refinement',()=>{
  const exact=R.independentClassicalTime(12,6,9.81,0);
  const rows=[16,32,64,128,256].map(segments=>R.polygonReference({segments}));
  assert(rows.every(r=>r.time>=exact-1e-9&&r.gradientInfinityNorm<1e-7));
  assert(rows.every((r,i)=>!i||r.time<rows[i-1].time));
  assert(relative(rows.at(-1).time,exact)<3e-6);
  for(let i=1;i<rows.length;i++){
    const ratio=(rows[i-1].time-exact)/(rows[i].time-exact);
    assert(ratio>3.5&&ratio<4.5,'independent polygon error should show second-order refinement');
  }
});

test('independent lattice returns its reconstructed exact edge cost and an analytic upper bound',()=>{
  const result=R.latticeReference({xSteps:16,depthSteps:64});
  const exact=R.independentClassicalTime(12,6,9.81,0);
  assert(Math.abs(result.time-result.checkedTime)<1e-12);
  assert(result.time>=exact&&relative(result.time,exact)<.003);
  assert.deepEqual(result.points[0],{x:0,y:0});assert.deepEqual(result.points.at(-1),{x:12,y:6});
});

test('malformed geometry, constraints and numerical budgets fail explicitly',()=>{
  assert.throws(()=>C.custom([{x:0,y:0},{x:0,y:2}]),RangeError);
  assert.throws(()=>C.custom([{x:0,y:0},{x:1,y:NaN}]),TypeError);
  assert.throws(()=>C.cycloid({launch:-1}),RangeError);
  assert.throws(()=>C.custom(C.controlNodes(),{samplesPerSegment:0}),RangeError);
  assert.throws(()=>O.checkConstraints(C.straight(),{maxDepth:-1}),RangeError);
  assert.throws(()=>O.createSearch({options:{maxEvaluations:0}}),RangeError);
  assert.throws(()=>O.checkConstraints([]),RangeError);
});
