import {ensureDiscovery} from '../lib/discovery-queue.mjs';
import {discoveryStatus} from '../lib/discovery.mjs';
import {database} from '../lib/database.mjs';

export default {async fetch(request) {
  if (request.method!=='GET') return new Response(null,{status:405});
  try {
    await ensureDiscovery();
    return Response.json(await discoveryStatus(database(process.env.DATABASE_URL)),{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({healthy:false,error:'Discovery delayed; retrying automatically.'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}};
