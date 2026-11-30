import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = new URL('./dist/', import.meta.url);
http.createServer(async(req,res)=>{
  const path = new URL(req.url,'http://localhost').pathname;
  if(!['/','/index.html','/style.css','/app.js','/wiki.js','/app.v5.js','/wiki.v5.js','/style.v5.css','/app.v4.js','/wiki.v4.js','/style.v4.css','/app.v3.js','/wiki.v3.js','/style.v3.css'].includes(path)){res.writeHead(404);return res.end();}
  try {const file=new URL(path==='/'?'index.html':path.slice(1),root);res.setHeader('Content-Type',path.endsWith('.css')?'text/css; charset=utf-8':path.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(await readFile(fileURLToPath(file)));}catch{res.writeHead(500);res.end('Erreur serveur');}
}).listen(3000,'127.0.0.1',()=>console.log('WikiTrail : http://127.0.0.1:3000'));
