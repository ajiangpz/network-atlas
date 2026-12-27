import { build } from 'esbuild';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await build({entryPoints:['src/main.ts'],bundle:true,minify:true,format:'iife',outfile:'dist/app.js',legalComments:'inline'});
const notices=(await Promise.all(['THREE-MIT.txt','ECHARTS-APACHE-2.0.txt','ECHARTS-NOTICE.txt','ZRENDER-LICENSE.txt'].map(f=>readFile('licenses/'+f,'utf8')))).join('\n\n');
const html=await readFile('src/index.html','utf8'),css=await readFile('src/style.css','utf8'),js=await readFile('dist/app.js','utf8');
await writeFile('dist/Network-Atlas-V2-Offline.html',html.replace('</head>',()=> '<!-- Third-party notices\n'+notices.replaceAll('-->','-- >')+'\n-->\n</head>').replace('/* STYLES */',()=>css).replace('/* SCRIPT */',()=>js.replaceAll('</script','\\x3c/script')));
