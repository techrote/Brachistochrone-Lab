'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
test('file-origin entrypoint resolves only local application scripts and styles',()=>{
 const html=fs.readFileSync(path.join(root,'brachistochrone-lab.html'),'utf8');
 const scripts=[...html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/g)].map(m=>m[1]);
 assert.deepEqual(scripts,['mechanics.js','curves.js','optimiser.js','app.js']);
 assert(!/<script\b[^>]*type=["']module/.test(html),'Classic scripts must support file:// without a server');
 for(const name of scripts){assert(!name.includes('://'));new vm.Script(fs.readFileSync(path.join(root,name),'utf8'),{filename:name})}
 const css=fs.readFileSync(path.join(root,'app.css'),'utf8');
 assert(!/@import|url\(\s*["']?https?:/i.test(css),'No external stylesheet/font dependencies');
});
test('standalone build embeds every runtime asset and records exact source hashes',()=>{
 execFileSync(process.execPath,['scripts/build-offline.js'],{cwd:root,stdio:'pipe'});
 const file=path.join(root,'dist/brachistochrone-lab-offline.html'),html=fs.readFileSync(file,'utf8');
 assert(!/<script\b[^>]*\bsrc=|<link\b[^>]*href=["'][^"']+\.css/i.test(html));
 assert(html.includes('BrachistoMechanics')&&html.includes('BrachistoCurves')&&html.includes('BrachistoOptimiser')&&html.includes('BrachistoLab'));
 for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'dist/MANIFEST.json'),'utf8'));
 const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
 assert.equal(manifest.sha256,hash(html));
 assert.equal(manifest.bytes,Buffer.byteLength(html));
 for(const entry of manifest.sourceFiles)assert.equal(entry.sha256,hash(fs.readFileSync(path.join(root,entry.path))));
 assert.equal(fs.readFileSync(path.join(root,'dist/LICENSE.txt'),'utf8'),fs.readFileSync(path.join(root,'LICENSE'),'utf8'));
 const first=fs.readFileSync(path.join(root,'dist/brachistochrone-lab-offline.zip'));
 execFileSync(process.execPath,['scripts/build-offline.js'],{cwd:root,stdio:'pipe'});
 assert.equal(hash(first),hash(fs.readFileSync(path.join(root,'dist/brachistochrone-lab-offline.zip'))),'Build should be reproducible from unchanged source');
});
