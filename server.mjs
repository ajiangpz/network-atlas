import http from 'node:http';import {readFile} from 'node:fs/promises';
http.createServer(async(req,res)=>{try{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await readFile('dist/Network-Atlas-V2-Offline.html'))}catch(e){res.statusCode=500;res.end(String(e))}}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'));
