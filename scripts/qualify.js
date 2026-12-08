#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const M=require('../mechanics.js'),C=require('../curves.js'),root=path.resolve(__dirname,'..');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex');
const relative=(actual,exact)=>Math.abs(actual-exact)/Math.max(1e-14,Math.abs(exact));
function result(curve,params){
 const r=M.evaluate(curve.points||curve,params);
 assert(r.completed,'Expected arrival, got '+r.status+': '+r.reason);
 assert(Number.isFinite(r.time)&&r.time>0,'Arrival time must be finite and positive');
 return r;
}
const report={
 schema:1,disposition:'Experimental / Draft / HOLD',
 sources:['mechanics.js','curves.js','optimiser.js','scripts/qualify.js','scripts/independent_reference.py'].map(f=>({path:f,sha256:sha(f)})),
 tolerances:{cycloidRelative:.0001,tautochroneRelative:.0002,independentRelative:.0005},
 interpretation:'Errors and refinement differences are measured for named cases, not universal rigorous error bounds. Optimiser minima remain local to a finite admissible family.',
 cycloids:[],launchedCycloids:[],tautochrones:[],independent:[]
};
for(const span of [4,12,24])for(const drop of [2,6,16])for(const beta of [0,.4,1]){
 const params={gravity:9.81,beta};
 const levels=[200,800,3200].map(count=>{
  const c=C.cycloid({span,drop,beta,gravity:9.81,count}),r=result(c,params);
  return {segments:count,time:r.time,analytic:c.analytic.time,relativeError:relative(r.time,c.analytic.time)};
 });
 assert(levels.at(-1).relativeError<report.tolerances.cycloidRelative,'Cycloid analytic comparison failed');
 report.cycloids.push({span,drop,beta,levels});
}
for(const span of [4,12,24])for(const drop of [2,6,16])for(const launch of [.5,3,12])for(const beta of [0,.4]){
 const c=C.cycloid({span,drop,launch,beta,gravity:9.81,count:1600}),r=result(c,{gravity:9.81,beta,launch});
 const error=relative(r.time,c.analytic.time);
 assert(error<report.tolerances.cycloidRelative,'Launched-cycloid analytic comparison failed');
 assert.equal(c.points[0].cusp,false,'Nonzero launch reference must start away from cusp');
 report.launchedCycloids.push({span,drop,launch,beta,time:r.time,analytic:c.analytic.time,relativeError:error});
}
for(const beta of [0,.4,1])for(const startFraction of [0,.2,.5,.8,.95]){
 const c=C.tautochrone({radius:3,beta,gravity:9.81,startFraction,count:1600}),r=result(c,{gravity:9.81,beta});
 const error=relative(r.time,c.analytic.time);
 assert(error<report.tolerances.tautochroneRelative,'Tautochrone analytic comparison failed');
 report.tautochrones.push({beta,startFraction,time:r.time,analytic:c.analytic.time,relativeError:error});
}
const independent=JSON.parse(fs.readFileSync(path.join(root,'evidence/independent-reference.json'),'utf8'));
assert.equal(independent.sourceSHA256,sha('scripts/independent_reference.py'),'Regenerate references after changing their source');
function parabola(shape,count){
 return Array.from({length:count+1},(_,i)=>{
  const u=(i/count)**2,x=shape.span*u,y=shape.drop*(u+4*shape.bow*u*(1-u));
  const slope=shape.drop/shape.span*(1+4*shape.bow*(1-2*u));
  const second=-8*shape.drop*shape.bow/(shape.span*shape.span),norm=Math.hypot(1,slope);
  return {x,y,tx:1/norm,ty:slope/norm,kappa:-second/(norm**3)};
 });
}
for(const item of independent.cases){
 const levels=[200,400,800,1600].map(count=>{
  const r=result(parabola(item.shape,count),item.params),last=r.samples.at(-1);
  return {segments:count,time:r.time,relativeError:relative(r.time,item.referenceTime),
    finalSpeed:last.v,dissipated:last.dissipated,finalSpeedRelativeError:relative(last.v,item.levels.at(-1).speed)};
 });
 assert(levels.at(-1).relativeError<report.tolerances.independentRelative,'Independent time reference failed: '+item.id);
 assert(levels.at(-1).finalSpeedRelativeError<.0005,'Independent speed reference failed: '+item.id);
 report.independent.push({id:item.id,shape:item.shape,params:item.params,referenceTime:item.referenceTime,referenceRefinementDelta:item.refinementDelta,levels});
}
report.summary={
 analyticCycloidCases:report.cycloids.length,launchedCycloidCases:report.launchedCycloids.length,
 tautochroneCases:report.tautochrones.length,independentForceLawCases:report.independent.length,
 maxCycloidRelativeError:Math.max(...report.cycloids.map(c=>c.levels.at(-1).relativeError)),
 maxLaunchedCycloidRelativeError:Math.max(...report.launchedCycloids.map(c=>c.relativeError)),
 maxTautochroneRelativeError:Math.max(...report.tautochrones.map(c=>c.relativeError)),
 maxIndependentRelativeError:Math.max(...report.independent.map(c=>c.levels.at(-1).relativeError)),
 maxIndependentSpeedRelativeError:Math.max(...report.independent.map(c=>c.levels.at(-1).finalSpeedRelativeError)),
 status:'PASS'
};
fs.mkdirSync(path.join(root,'evidence'),{recursive:true});
fs.writeFileSync(path.join(root,'evidence/numerical-qualification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report.summary,null,2));
