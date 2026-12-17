import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {Readable} from 'node:stream';
import {handle} from '../api/index.js';

const root=resolve('public'),port=Number(process.env.PORT||5181);
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1:'+port);
    if(url.pathname.startsWith('/api/')){
      const parts=[];let length=0;for await(const part of req){length+=part.length;if(length>4096){res.writeHead(413).end();return;}parts.push(part);}
      const abort=new AbortController();res.on('close',()=>abort.abort());
      const request=new Request(url,{method:req.method,headers:req.headers,signal:abort.signal,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(parts)}:{})});
      const response=await handle(request);res.statusCode=response.status;
      response.headers.forEach((v,k)=>{if(k!=='set-cookie')res.setHeader(k,v);});
      const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
      if(response.body)Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res);else res.end();return;
    }
    const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(root+'\\')&&!path.startsWith(root+'/')){res.writeHead(403).end();return;}
    const data=await readFile(path);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[extname(path)]||'application/octet-stream');res.end(data);
  }catch{res.writeHead(404).end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('BLOCKYARD local: http://127.0.0.1:'+port));
