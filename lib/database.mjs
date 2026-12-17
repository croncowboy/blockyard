import { neon } from '@neondatabase/serverless';
export function database(url) {
  if(!url)return null;
  const sql=neon(url);
  return {prepare(query){
    let i=0;const statement=query.replace(/\?/g,()=>'$'+(++i));
    return {bind(...params){
      const execute=()=>sql.query(statement,params);
      return {all:async()=>({results:await execute()}),first:async()=>(await execute())[0]??null,run:execute};
    }};
  }};
}
