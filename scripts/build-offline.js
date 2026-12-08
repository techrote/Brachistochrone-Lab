#!/usr/bin/env node
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'), out=path.join(root,'dist');
fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
let html=fs.readFileSync(path.join(root,'brachistochrone-lab.html'),'utf8');
const used=['brachistochrone-lab.html'];
function localFile(name){
  if(!/^[a-zA-Z0-9._/-]+$/.test(name)||name.includes('..')||path.isAbsolute(name))throw new Error('Not a local application asset: '+name);
  used.push(name);return fs.readFileSync(path.join(root,name),'utf8');
}
html=html.replace(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,(_,f)=>'<style>\n/* '+f+' */\n'+localFile(f).replace(/<\/style/gi,'<\\/style')+'\n</style>');
html=html.replace(/<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,(_,f)=>'<script>\n/* '+f+' */\n'+localFile(f).replace(/<\/script/gi,'<\\/script')+'\n</script>');
if(/<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet/i.test(html))throw new Error('External application asset remains.');
const target=path.join(out,'brachistochrone-lab-offline.html');
fs.writeFileSync(target,html);
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const support=['README.md','LICENSE','docs/MECHANICS.md','docs/OPTIMISATION.md','docs/VALIDATION.md'];
if(fs.existsSync(path.join(root,'evidence')))for(const name of fs.readdirSync(path.join(root,'evidence')).sort())if(name.endsWith('.json'))support.push('evidence/'+name);
if(fs.existsSync(path.join(root,'evidence/browser')))for(const name of fs.readdirSync(path.join(root,'evidence/browser')).sort())if(/^(firefox|chromium|webkit)-(linux|win32|darwin)\.json$/.test(name))support.push('evidence/browser/'+name);
if(fs.existsSync(path.join(root,'examples')))for(const name of fs.readdirSync(path.join(root,'examples')).sort())if(name.endsWith('.json'))support.push('examples/'+name);
for(const name of support){const dest=path.join(out,name==='LICENSE'?'LICENSE.txt':name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,name),dest);used.push(name)}
let commit='uncommitted';
try{commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()}catch(_){}
const manifest={
 application:'Brachistochrone Lab',disposition:'Experimental / Draft / HOLD',
 sourceCommit:commit,
 note:'sourceCommit records HEAD at build time; sourceFiles hashes identify actual input bytes, including any working changes.',
 entrypoint:path.basename(target),sha256:hash(html),bytes:Buffer.byteLength(html),
 sourceFiles:[...new Set(used)].sort().map(f=>({path:f,sha256:hash(fs.readFileSync(path.join(root,f)))}))
};
fs.writeFileSync(path.join(out,'MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(out,'START-HERE.txt'),
 'BRACHISTOCHRONE LAB — VARIATIONAL MECHANICS\n\n'+
 'Open brachistochrone-lab-offline.html directly in your browser.\n'+
 'No installation, internet connection, local server, or build step is needed.\n'+
 'Edit, export, and import experiment JSON inside the application.\n'+
 'Open experiment can load the editable recipes in the examples folder.\n'+
 'README.md and docs/ contain model assumptions and numerical methods.\n'+
 'The evidence folder contains source-identified numerical qualification reports.\n\n'+
 'Experimental / Draft / HOLD. Read the model assumptions and convergence notes.\n'+
 'Curves describe the bead or rolling centre-of-mass path, without radius offsets.\n'+
 'An open-surface run ends at loss of contact; the optional flight trace has no recontact model.\n\n'+
 'Source: https://github.com/techrote/Brachistochrone-Lab/tree/'+commit+'\n'+
 'License: GNU AGPL v3. See LICENSE.txt.\n');
const zipScript=[
 'import pathlib,zipfile',
 'p=pathlib.Path('+JSON.stringify(out)+')',
 "with zipfile.ZipFile(p/'brachistochrone-lab-offline.zip','w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:",
 " names=['START-HERE.txt','brachistochrone-lab-offline.html','MANIFEST.json','LICENSE.txt','README.md']",
 " names+=sorted(str(f.relative_to(p).as_posix()) for folder in ['docs','examples','evidence'] for f in (p/folder).rglob('*') if f.is_file())",
 ' for n in names:',
 '  info=zipfile.ZipInfo(n,date_time=(2026,12,8,0,0,0)); info.compress_type=zipfile.ZIP_DEFLATED; info.external_attr=0o644 << 16',
 '  z.writestr(info,(p/n).read_bytes())'
].join('\n');
execFileSync(process.env.PYTHON||'python',['-c',zipScript],{cwd:root});
console.log(JSON.stringify({file:target,bytes:manifest.bytes,sha256:manifest.sha256,assets:manifest.sourceFiles.length},null,2));
