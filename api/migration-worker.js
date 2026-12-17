import {handleCallback} from '@vercel/queue';
import {consumeDiscovery} from '../lib/discovery-queue.mjs';

export default {fetch:handleCallback(message=>consumeDiscovery(message),{retry:()=>({afterSeconds:60})})};
