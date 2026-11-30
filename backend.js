/* Conexión con Supabase. Reemplaza la plataforma de Claude cuando la página está en GitHub.
   Cambia SUPABASE_URL y SUPABASE_ANON_KEY por los de tu proyecto (Project Settings > API). */
(function(){
  const SUPABASE_URL='https://knlpgedqckmazzbfxdjx.supabase.co';
  const SUPABASE_ANON_KEY='sb_publishable_8oXhMqC2lUFqW2ZZj-76LQ_yiCoR6dD';
  const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  const T='kv';
  const ready=(async()=>{
    const {data}=await sb.auth.getSession();
    if(data.session)return data.session;
    const r=await sb.auth.signInAnonymously();
    if(r.error)throw r.error;
    return r.data.session;
  })();
  const merge=(a,b)=>{const o={...a};for(const k in b){const v=b[k];o[k]=(v&&typeof v==='object'&&!Array.isArray(v)&&o[k]&&typeof o[k]==='object')?merge(o[k],v):v}return o};
  async function getRow(path){const {data,error}=await sb.from(T).select('data').eq('path',path).maybeSingle();if(error)throw error;return data}
  async function putRow(path,data){const {error}=await sb.from(T).upsert({path,data,updated_at:new Date().toISOString()});if(error)throw error}
  const snap=(path,row)=>({id:path.split('/').pop(),exists:!!row,data:()=>row?row.data:undefined});
  const db={
    doc(path){
      return{
        id:path.split('/').pop(),
        async get(){return snap(path,await getRow(path))},
        async set(d){await putRow(path,d)},
        async update(d){const cur=await getRow(path);await putRow(path,merge(cur?cur.data:{},d))},
        async delete(){const {error}=await sb.from(T).delete().eq('path',path);if(error)throw error}
      };
    },
    collection(name){
      let order=null,lim=1000;
      const list=async()=>{
        const {data,error}=await sb.from(T).select('path,data').like('path',name+'/%').limit(1000);
        if(error)throw error;
        const rows=(data||[]).filter(r=>r.path.split('/').length===2);
        if(order)rows.sort((a,b)=>{const x=a.data[order.f],y=b.data[order.f];return(x>y?1:x<y?-1:0)*(order.dir==='desc'?-1:1)});
        return{docs:rows.slice(0,lim).map(r=>({id:r.path.split('/')[1],data:()=>r.data}))};
      };
      const q={
        orderBy(f,dir='asc'){order={f,dir};return q},
        limit(n){lim=n;return q},
        where(){return q},
        get:list,
        onSnapshot(cb){
          let alive=true;
          const run=async()=>{if(alive)cb(await list())};
          run();
          const ch=sb.channel('kv-'+name+'-'+Math.random().toString(36).slice(2)).on('postgres_changes',{event:'*',schema:'public',table:T},run).subscribe();
          return()=>{alive=false;sb.removeChannel(ch)};
        }
      };
      return q;
    }
  };
  const user={async id(){return(await ready).user.id}};
  const room={
    async join(name){
      const me=(await ready).user.id;
      const mine={},others=new Map();
      const ch=sb.channel('room-'+name,{config:{broadcast:{self:false}}});
      ch.on('broadcast',{event:'state'},({payload})=>{
        if(payload&&payload.from&&payload.from!==me)others.set(payload.from,{presence:payload.state,seen:Date.now()});
      });
      await new Promise(res=>{ch.subscribe(s=>{if(s==='SUBSCRIBED')res()});setTimeout(res,5000)});
      const send=()=>{ch.send({type:'broadcast',event:'state',payload:{from:me,state:mine}}).catch(()=>{})};
      return{
        presence(patch){Object.assign(mine,patch);send();return Promise.resolve()},
        peers(){
          const now=Date.now(),out=[{isMe:true,presence:mine}];
          others.forEach((v,k)=>{if(now-v.seen<4000)out.push({isMe:false,presence:v.presence});else others.delete(k)});
          return out;
        },
        onPeers(){return()=>{}},
        connected(){return true},
        leave(){sb.removeChannel(ch);return Promise.resolve()}
      };
    }
  };
  window.claude={use:async n=>{await ready;return n==='db'?db:n==='user'?user:n==='room'?room:null}};
})();
