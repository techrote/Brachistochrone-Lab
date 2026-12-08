#!/usr/bin/env node
'use strict';
/* Independent reference: globally shortest path on a layered (x,y) graph.
 * No application geometry or force integrator is used for its edge costs.
 * The graph minimum is not a continuum constrained-optimality certificate. */
function latticeReference(options) {
  const o = options || {};
  const span = o.span ?? 12, drop = o.drop ?? 6, gravity = o.gravity ?? 9.81;
  const beta = o.beta ?? 0, launch = o.launch ?? 0, maxDepth = o.maxDepth ?? 10;
  const xSteps = o.xSteps ?? 64, depthSteps = o.depthSteps ?? 256;
  if (![span,drop,gravity,beta,launch,maxDepth].every(Number.isFinite) || span <= 0 || gravity <= 0 || beta < 0 || launch < 0 || drop < 0 || maxDepth < drop) throw new RangeError('Invalid independent lattice parameters');
  if (!Number.isInteger(xSteps) || !Number.isInteger(depthSteps) || xSteps < 2 || depthSteps < 2 || xSteps > 1024 || depthSteps > 2048) throw new RangeError('Invalid lattice resolution');
  const ys = Array.from({length: depthSteps + 1}, (_, j) => maxDepth * (j / depthSteps) ** 2);
  ys.push(drop); ys.sort((a,b) => a-b);
  const gridY = ys.filter((y,j) => j === 0 || y !== ys[j-1]);
  const n = gridY.length, target = gridY.indexOf(drop);
  const speed = Float64Array.from(gridY, y => Math.sqrt(launch * launch + 2 * gravity * y / (1 + beta)));
  let previous = new Float64Array(n).fill(Infinity); previous[0] = 0;
  const parents = [], xs = Array.from({length: xSteps + 1}, (_, i) => span * (i / xSteps) ** 2);
  let edgeEvaluations = 0;
  for (let i = 1; i <= xSteps; i++) {
    const dx = xs[i]-xs[i-1], dx2 = dx*dx;
    const current = new Float64Array(n).fill(Infinity), parent = new Int32Array(n).fill(-1);
    const first = i === xSteps ? target : 0, last = i === xSteps ? target : n-1;
    for (let k = first; k <= last; k++) {
      let best = Infinity, bestParent = -1;
      const y = gridY[k], v = speed[k];
      for (let j = 0; j < n; j++) {
        if (!Number.isFinite(previous[j]) || previous[j] >= best) continue;
        const denom = speed[j]+v;
        if (denom === 0) continue;
        const dy = y-gridY[j], total = previous[j] + 2*Math.sqrt(dx2+dy*dy)/denom;
        edgeEvaluations++;
        if (total < best) { best=total; bestParent=j; }
      }
      current[k]=best; parent[k]=bestParent;
    }
    previous=current; parents.push(parent);
  }
  const points = new Array(xSteps+1);
  let j=target;
  for (let i=xSteps;i>0;i--) {points[i]={x:xs[i],y:gridY[j]};j=parents[i-1][j];}
  points[0]={x:0,y:0};
  let checkedTime=0;
  for(let i=1;i<points.length;i++) {
    const p=points[i-1],q=points[i],v0=Math.sqrt(launch*launch+2*gravity*p.y/(1+beta)),v1=Math.sqrt(launch*launch+2*gravity*q.y/(1+beta));
    checkedTime+=2*Math.hypot(q.x-p.x,q.y-p.y)/(v0+v1);
  }
  return {time:previous[target],checkedTime,points,xSteps,depthSteps,depthNodes:n,maxDepth,edgeEvaluations,
    method:'Dynamic programming over a layered lattice; independent exact straight-edge lossless times'};
}
function independentClassicalTime(span,drop,gravity,beta) {
  let low=0,high=2*Math.PI;
  for(let k=0;k<100;k++){
    const t=(low+high)/2;
    if((t-Math.sin(t))/(1-Math.cos(t))<span/drop)low=t;else high=t;
  }
  const theta=(low+high)/2,radius=drop/(1-Math.cos(theta));
  return theta*Math.sqrt(radius*(1+beta)/gravity);
}
function polygonReference(options) {
  const o=options||{}, n=o.segments??64, span=o.span??12, drop=o.drop??6, gravity=o.gravity??9.81, beta=o.beta??0, launch=o.launch??0;
  if(!Number.isInteger(n)||n<4||n>1024||span<=0||drop<=0||gravity<=0||beta<0||launch<0)throw new RangeError('Invalid polygon reference parameters');
  const ge=gravity/(1+beta),xs=Array.from({length:n+1},(_,i)=>span*(i/n)**3);
  let ys=xs.map(x=>drop*x/span);
  function functional(y,derivatives){
    const gradient=new Float64Array(n-1),diagonal=new Float64Array(n-1),off=new Float64Array(n-2);
    let time=0;
    for(let i=0;i<n;i++){
      const j=i+1,dx=xs[j]-xs[i],dy=y[j]-y[i],length=Math.hypot(dx,dy),slope=dy/length;
      const vi=Math.sqrt(launch*launch+2*ge*y[i]),vj=Math.sqrt(launch*launch+2*ge*y[j]),sum=vi+vj;
      if(!(sum>0)||!Number.isFinite(sum))return {time:Infinity,gradient,diagonal,off};
      time+=2*length/sum;
      if(!derivatives)continue;
      const l2=dx*dx/(length*length*length),inv=1/sum,inv2=inv*inv,inv3=inv2*inv;
      const ai=i>0?ge/vi:0,aj=j<n?ge/vj:0;
      if(i>0){
        gradient[i-1]+=-2*slope*inv-2*length*ai*inv2;
        diagonal[i-1]+=2*l2*inv+4*slope*ai*inv2+2*length*ge*ge/(vi*vi*vi)*inv2+4*length*ai*ai*inv3;
      }
      if(j<n){
        gradient[j-1]+=2*slope*inv-2*length*aj*inv2;
        diagonal[j-1]+=2*l2*inv-4*slope*aj*inv2+2*length*ge*ge/(vj*vj*vj)*inv2+4*length*aj*aj*inv3;
      }
      if(i>0&&j<n)off[i-1]+=-2*l2*inv+2*slope*(aj-ai)*inv2+4*length*ai*aj*inv3;
    }
    return {time,gradient,diagonal,off};
  }
  function direction(r,damping){
    const m=n-1,d=new Float64Array(m),z=new Float64Array(m),p=new Float64Array(m);
    d[0]=r.diagonal[0]+damping;z[0]=-r.gradient[0];
    if(!(d[0]>1e-15))return null;
    for(let i=1;i<m;i++){
      const l=r.off[i-1]/d[i-1];
      d[i]=r.diagonal[i]+damping-l*r.off[i-1];z[i]=-r.gradient[i]-l*z[i-1];
      if(!(d[i]>1e-15))return null;
    }
    p[m-1]=z[m-1]/d[m-1];
    for(let i=m-2;i>=0;i--)p[i]=(z[i]-r.off[i]*p[i+1])/d[i];
    return p;
  }
  let iterations=0,history=[],reason='iteration-budget',residual=Infinity;
  for(;iterations<100;iterations++){
    const r=functional(ys,true);
    residual=Math.max(...r.gradient.map(Math.abs));history.push({iteration:iterations,time:r.time,gradientInfinityNorm:residual});
    if(residual<1e-9){reason='stationary';break;}
    let damping=0,p=null;
    const scale=Math.max(...r.diagonal.map(Math.abs));
    for(let k=0;k<20&&!p;k++){p=direction(r,damping);if(!p)damping=damping===0?scale*1e-5:damping*10;}
    if(!p){reason='hessian-unresolved';break;}
    let gd=0,alpha=1;
    for(let i=0;i<p.length;i++){gd+=r.gradient[i]*p[i];if(p[i]<0)alpha=Math.min(alpha,-0.99*ys[i+1]/p[i]);}
    if(!(gd<0)){reason='stationary-roundoff';break;}
    let accepted=false,next;
    for(let k=0;k<55;k++){
      next=ys.slice();
      for(let i=0;i<p.length;i++)next[i+1]+=alpha*p[i];
      if(functional(next,false).time<=r.time+1e-4*alpha*gd){accepted=true;break;}
      alpha*=0.5;
    }
    if(!accepted){reason='line-search-roundoff';break;}
    let relativeStep=0;
    for(let i=0;i<p.length;i++)relativeStep=Math.max(relativeStep,Math.abs(alpha*p[i])/Math.max(1,Math.abs(ys[i+1])));
    ys=next;
    if(relativeStep<1e-11){reason='step-roundoff';break;}
  }
  const final=functional(ys,true);
  residual=Math.max(...final.gradient.map(Math.abs));
  return {segments:n,time:final.time,iterations,reason,gradientInfinityNorm:residual,points:xs.map((x,i)=>({x,y:ys[i]})),history,
    method:'Independent piecewise-linear time functional, analytic tridiagonal Hessian, damped Newton and Armijo line search'};
}
function generateReport(options) {
  options=options||{};
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
  const Curves=require('../curves.js'),Optimiser=require('../optimiser.js');
  const root=path.resolve(__dirname,'..'),exact=independentClassicalTime(12,6,9.81,0),grids=[];
  const sourceFiles=['curves.js','mechanics.js','optimiser.js','scripts/optimisation-reference.js'];
  const sourceSnapshot=()=>sourceFiles.map(file=>({path:file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')}));
  const sources=sourceSnapshot();
  const parts=path.join(root,'evidence','optimisation-parts');
  fs.mkdirSync(parts,{recursive:true});
  for(const [xSteps,depthSteps] of (options.caseId?[]:[[16,64],[32,128],[64,256],[128,512]])){
    const r=latticeReference({xSteps,depthSteps});
    assert(Math.abs(r.time-r.checkedTime)<1e-11,'Lattice recurrence and reconstructed path disagree');
    assert(r.time>=exact-1e-9,'Lattice time below analytic continuum minimum');
    grids.push({...r,relativeError:(r.time-exact)/exact});
  }
  if(!options.caseId)assert(grids.at(-1).relativeError<0.001,'Fine independent lattice not sufficiently close to analytic reference');
  const polygonRows=(options.caseId?[]:[16,32,64,128,256,512]).map(segments=>{
    const r=polygonReference({segments});
    assert(r.gradientInfinityNorm<1e-6,'Independent polygon stationarity residual is too large');
    assert(r.time>=exact-1e-9,'Independent polygon time below analytic continuum minimum');
    return {...r,relativeError:(r.time-exact)/exact};
  });
  if(!options.caseId)assert(polygonRows.at(-1).relativeError<1e-6,'Independent polygon mesh has not converged sufficiently');
  const cases=[
    {id:'classic-from-straight',params:{},constraints:{maxDepth:10}},
    {id:'floor-at-endpoint',params:{},constraints:{maxDepth:6}},
    {id:'finite-slope',params:{},constraints:{maxDepth:8,maxSlope:2}},
    {id:'sliding-friction',params:{friction:0.15},constraints:{maxDepth:10}},
    {id:'quadratic-drag',params:{drag:0.025},constraints:{maxDepth:10}},
    {id:'gravity-increases-with-depth',params:{gravityGradient:0.6},constraints:{maxDepth:10}},
    {id:'rolling-solid-sphere',params:{beta:0.4},constraints:{maxDepth:10}},
    {id:'finite-launch',params:{launch:5},constraints:{maxDepth:10}}
  ];
  if(options.caseId&&!cases.some(item=>item.id===options.caseId))throw new Error('Unknown optimisation case: '+options.caseId);
  const searches=cases.filter(item=>!options.caseId||item.id===options.caseId).map(item=>{
    const partPath=path.join(parts,item.id+'.json');
    if(options.resume&&fs.existsSync(partPath)){
      const cached=JSON.parse(fs.readFileSync(partPath,'utf8'));
      if(cached.schema===1&&cached.result&&cached.result.id===item.id&&JSON.stringify(cached.sources)===JSON.stringify(sources)){
        const result=cached.result;
        assert(Number.isFinite(result.time)&&result.time<result.initialTime&&result.verification.feasible&&result.verification.relativeDifference<0.003,'Invalid checkpoint result: '+item.id);
        assert.deepEqual(result.params,{gravity:9.81,...item.params},'Checkpoint parameters changed');
        assert.deepEqual(result.constraints,item.constraints,'Checkpoint constraints changed');
        console.log(JSON.stringify({case:item.id,status:'REUSED EXACT-SOURCE CHECKPOINT',time:result.time}));
        return result;
      }
    }
    const params={gravity:9.81,...item.params};
    const search=Optimiser.createSearch({nodes:Curves.controlNodes({span:12,drop:6,bow:0,count:9}),params,constraints:item.constraints,options:{maxEvaluations:6500}});
    let state=search.snapshot();
    while(!state.done)state=search.step(256);
    const verification=search.verify(4);
    assert(state.feasible&&verification.feasible,'Search did not retain feasible trajectory: '+item.id);
    assert(state.time<state.initialTime,'Search did not improve straight baseline: '+item.id);
    assert(state.history.every((row,i)=>i===0||row.time<=state.history[i-1].time),'Incumbent history not monotone');
    assert(verification.relativeDifference<0.003,'Final force/geometry refinement unstable: '+item.id);
    console.log(JSON.stringify({case:item.id,status:'PASS',time:state.time,evaluations:state.evaluations,refinement:verification.relativeDifference}));
    const completed={...item,params,initialTime:state.initialTime,time:state.time,improvement:state.improvement,relativeImprovement:state.relativeImprovement,
      reason:state.reason,evaluations:state.evaluations,mesh:state.incumbentMesh,meshes:state.meshes,verification,nodes:state.nodes,
      history:state.history,constraintCheck:state.constraintCheck,relativeClassicalGap:item.id==='classic-from-straight'?(state.time-exact)/exact:null};
    assert.deepEqual(sourceSnapshot(),sources,'Source changed while qualifying '+item.id+'; no checkpoint written');
    fs.writeFileSync(partPath,JSON.stringify({schema:1,sources,result:completed},null,2)+'\n');
    return completed;
  });
  if(options.caseId)return searches[0];
  const floorGrids=[[32,128],[64,256],[128,512]].map(([xSteps,depthSteps])=>latticeReference({xSteps,depthSteps,maxDepth:6}));
  assert.deepEqual(sourceSnapshot(),sources,'Source changed during optimisation qualification; rerun against a stable candidate');
  const report={schema:1,disposition:'Experimental / Draft / HOLD',
    sources:sources,
    qualifications:[
      'The independent lattice uses neither the application geometry nor its mechanics evaluator.',
      'A graph minimum is global only on the specified finite graph; refinement differences are evidence, not rigorous continuum error bounds.',
      'Independent reference corners are ideal lossless imposed-track turns; they do not model unilateral contact or rolling grip.',
      'The lattice has directional discretisation bias at a fixed depth/x resolution ratio; it is a finite-graph cross-check. The separate polygon Newton sequence supplies the converged continuum reference.',
      'The interactive optimiser is a deterministic local direct search in a finite C1 x-monotone family. No global-optimality claim is made.',
      'Geometry caps use full-cubic extrema and Bezier arc-length bounds. Contact and force admission remains numerical and is checked on a finer sample grid.'
    ],analyticTime:exact,independentLattice:grids,independentFloorLattice:floorGrids,independentPolygon:polygonRows,searches,
    summary:{status:'PASS',searches:searches.length,classicRelativeAnalyticGap:searches[0].relativeClassicalGap,
      polygonRelativeAnalyticGap:polygonRows.at(-1).relativeError,polygonLastRefinement:Math.abs(polygonRows.at(-1).time-polygonRows.at(-2).time),
      latticeRelativeAnalyticGap:grids.at(-1).relativeError,latticeLastRefinement:Math.abs(grids.at(-1).time-grids.at(-2).time),
      maxSearchRefinementDifference:Math.max(...searches.map(s=>s.verification.relativeDifference))}};
  fs.mkdirSync(path.join(root,'evidence'),{recursive:true});
  fs.writeFileSync(path.join(root,'evidence/optimisation-qualification.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report.summary,null,2));
  return report;
}
module.exports={latticeReference,polygonReference,independentClassicalTime,generateReport};
if(require.main===module){
  const index=process.argv.indexOf('--case');
  if(index>=0&&!process.argv[index+1])throw new Error('--case requires a scenario identifier');
  generateReport({caseId:index>=0?process.argv[index+1]:null,resume:process.argv.includes('--resume')});
}
