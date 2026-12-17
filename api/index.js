import {api} from '../lib/api.mjs';
import {auth,walletSession} from '../lib/auth.mjs';
import {database} from '../lib/database.mjs';
import discovery from './discovery.js';
import {activityResponse} from '../lib/activity-stream.mjs';

export async function handle(request,env=process.env){
  const url=new URL(request.url);
  const route=url.searchParams.get('route');
  if(route){url.pathname='/api/'+route;url.searchParams.delete('route');request=new Request(url,request);}
  const context={...env,DB:env.DB||database(env.DATABASE_URL)};
  try{
    if(new URL(request.url).pathname==='/api/activity')return activityResponse(request,{env});
    if(new URL(request.url).pathname==='/api/discovery')return await discovery.fetch(request);
    if(new URL(request.url).pathname.startsWith('/api/auth/'))return await auth(request,context);
    const wallet=walletSession(request,env.SESSION_SECRET);
    return await api(request,context,wallet?'wallet:'+wallet:null);
  }catch(error){
    console.error('BLOCKYARD request failed:',error.name);
    return Response.json({error:'The service is temporarily unavailable. Please retry.'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
export default {fetch:request=>handle(request)};
