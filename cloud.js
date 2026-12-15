/* =========================================================
   云同步：Supabase REST + 本机 AES-GCM 加密
   云端只存密文；空间 ID 由同步密钥派生，密钥本身不上传。
   ========================================================= */
const SYNC_TABLE = 'honmaru_sync';        /* 旧版表，只在没升级 SQL 时回退用 */
const SPACE_TABLE = 'honmaru_spaces';     /* 新版：一个同步空间一行 */
const SYNC_SQL = [
  '-- 刀剑乱舞管家 · 云同步（v3：永久保存）',
  '-- 跑一次就够；以前用过旧版的，最后一段会把旧数据自动搬过来。',
  '-- v3 起不再有过期时间：expires_at 为空 = 永久保存，服务端不会自动删任何一行。',
  '',
  '-- 1) 存档表：一个「同步空间」一行。多设备用同一密钥 = 同一行；多个人各自一串密钥 = 各自一行。',
  'create table if not exists public.honmaru_spaces (',
  '  space_id   text primary key,',
  '  data       text not null,',
  '  proof      text not null default \'\',',
  '  bytes      int  not null default 0,',
  '  updated_at timestamptz not null default now(),',
  '  expires_at timestamptz,',
  '  last_ip    text',
  ');',
  '-- 老库升级：把 NOT NULL 去掉，并把已有的到期时间清空（等于全部改成永久）',
  'alter table public.honmaru_spaces alter column expires_at drop not null;',
  'update public.honmaru_spaces set expires_at = null where expires_at is not null;',
  'alter table public.honmaru_spaces enable row level security;',
  '',
  '-- 2) 写入流水，只用来限流，每次写入顺手清 90 天前的',
  'create table if not exists public.honmaru_writes (',
  '  id bigserial primary key,',
  '  ip text, space_id text, at timestamptz not null default now()',
  ');',
  'alter table public.honmaru_writes enable row level security;',
  'create index if not exists honmaru_writes_ip_at on public.honmaru_writes(ip, at);',
  'create index if not exists honmaru_writes_at on public.honmaru_writes(at);',
  '',
  '-- 3) 读：必须同时给出 space_id 和写凭证，表本身谁也读不到',
  'create or replace function public.honmaru_get(p_space text, p_proof text)',
  'returns json language plpgsql security definer set search_path = public as $$',
  'declare r public.honmaru_spaces%rowtype;',
  'begin',
  '  if p_space is null or length(p_space) <> 32 then',
  '    return json_build_object(\'ok\', false, \'err\', \'bad_space\');',
  '  end if;',
  '  select * into r from public.honmaru_spaces where space_id = p_space;',
  '  if r.space_id is null then return json_build_object(\'ok\', false, \'err\', \'empty\'); end if;',
  '  if r.expires_at is not null and r.expires_at < now() then',
  '    delete from public.honmaru_spaces where space_id = p_space;',
  '    return json_build_object(\'ok\', false, \'err\', \'expired\');',
  '  end if;',
  '  if coalesce(r.proof, \'\') = \'\' then',
  '    update public.honmaru_spaces set proof = coalesce(p_proof, \'\') where space_id = p_space;',
  '  elsif r.proof <> coalesce(p_proof, \'\') then',
  '    return json_build_object(\'ok\', false, \'err\', \'proof\');',
  '  end if;',
  '  return json_build_object(\'ok\', true, \'data\', r.data,',
  '                           \'updated_at\', r.updated_at, \'expires_at\', r.expires_at);',
  'end $$;',
  '',
  '-- 4) 写：新建要过全站日限额；已存在要校验写凭证，凭证不对写不进去',
  'create or replace function public.honmaru_put(p_space text, p_data text, p_proof text)',
  'returns json language plpgsql security definer set search_path = public as $$',
  'declare',
  '  v_ip text; v_n int; v_new int; v_have text; v_size int; v_exp timestamptz;',
  'begin',
  '  if p_space is null or length(p_space) <> 32 then',
  '    return json_build_object(\'ok\', false, \'err\', \'bad_space\');',
  '  end if;',
  '  v_size := coalesce(length(p_data), 0);',
  '  if v_size = 0 then return json_build_object(\'ok\', false, \'err\', \'empty_data\'); end if;',
  '  if v_size > 786432 then return json_build_object(\'ok\', false, \'err\', \'too_large\'); end if;',
  '',
  '  v_ip := coalesce(',
  '    nullif(split_part(coalesce(current_setting(\'request.headers\', true)::json ->> \'x-forwarded-for\', \'\'), \',\', 1), \'\'),',
  '    nullif(current_setting(\'request.headers\', true)::json ->> \'cf-connecting-ip\', \'\'),',
  '    nullif(current_setting(\'request.headers\', true)::json ->> \'x-real-ip\', \'\')',
  '  );',
  '  -- 万一取不到 IP（自建 PostgREST 常见），退成按空间限流，至少不会全站互相挤',
  '  if v_ip is null then v_ip := \'space:\' || p_space; end if;',
  '',
  '  select count(*) into v_n from public.honmaru_writes',
  '   where ip = v_ip and at > now() - interval \'1 minute\';',
  '  if v_n >= 20 then return json_build_object(\'ok\', false, \'err\', \'rate\'); end if;',
  '  select count(*) into v_n from public.honmaru_writes',
  '   where ip = v_ip and at > now() - interval \'1 day\';',
  '  if v_n >= 300 then return json_build_object(\'ok\', false, \'err\', \'daily\'); end if;',
  '',
  '  select proof into v_have from public.honmaru_spaces where space_id = p_space;',
  '  if not found then',
  '    select count(*) into v_new from public.honmaru_spaces',
  '     where updated_at > now() - interval \'1 day\';',
  '    if v_new >= 120 then return json_build_object(\'ok\', false, \'err\', \'full\'); end if;',
  '    v_exp := null;                     -- 永久保存',
  '    insert into public.honmaru_spaces(space_id, data, proof, bytes, expires_at, last_ip)',
  '    values (p_space, p_data, coalesce(p_proof, \'\'), v_size, v_exp, v_ip);',
  '  else',
  '    if coalesce(v_have, \'\') <> \'\' and v_have <> coalesce(p_proof, \'\') then',
  '      return json_build_object(\'ok\', false, \'err\', \'proof\');',
  '    end if;',
  '    v_exp := null;                     -- 永久保存，不再续期',
  '    update public.honmaru_spaces',
  '       set data = p_data, bytes = v_size, updated_at = now(),',
  '           expires_at = v_exp, last_ip = v_ip,',
  '           proof = coalesce(nullif(proof, \'\'), coalesce(p_proof, \'\'))',
  '     where space_id = p_space;',
  '  end if;',
  '',
  '  insert into public.honmaru_writes(ip, space_id) values (v_ip, p_space);',
  '  delete from public.honmaru_writes where at < now() - interval \'90 days\';',
  '  -- 不再清理存档：存档要永久保留，只有你自己能删（在 Supabase 后台手动删）',
  '  return json_build_object(\'ok\', true, \'expires_at\', v_exp);',
  'end $$;',
  '',
  'revoke all on function public.honmaru_get(text, text) from public;',
  'revoke all on function public.honmaru_put(text, text, text) from public;',
  '',
  '-- 表权限整个收回：外部只剩上面两个函数能调（自建 PG 没有 anon 角色就跳过）',
  'do $perm$',
  'begin',
  '  if exists (select 1 from pg_roles where rolname = \'anon\') then',
  '    execute \'revoke all on public.honmaru_spaces from anon\';',
  '    execute \'revoke all on public.honmaru_writes from anon\';',
  '    execute \'grant execute on function public.honmaru_get(text, text) to anon\';',
  '    execute \'grant execute on function public.honmaru_put(text, text, text) to anon\';',
  '  end if;',
  '  if exists (select 1 from pg_roles where rolname = \'authenticated\') then',
  '    execute \'revoke all on public.honmaru_spaces from authenticated\';',
  '    execute \'revoke all on public.honmaru_writes from authenticated\';',
  '  end if;',
  'end $perm$;',
  '',
  '-- 5) 以前用过旧版（honmaru_sync）的：把已有存档搬过来，只搬一次',
  'do $mig$',
  'begin',
  '  if exists (select 1 from information_schema.tables',
  '              where table_schema = \'public\' and table_name = \'honmaru_sync\') then',
  '    insert into public.honmaru_spaces(space_id, data, bytes, updated_at, expires_at)',
  '    select space_id, data, length(data), updated_at, null',
  '      from public.honmaru_sync',
  '    on conflict (space_id) do nothing;',
  '  end if;',
  'end $mig$;'
].join('\n');

/* 两种模式：public 用页面预设的公共库（只需密钥）；own 用自己的项目（三项全填） */
function cloudMode(){ return syncCfg.mode === 'own' ? 'own' : 'public'; }
function cloudEffUrl(){
  return cloudMode() === 'own' ? String(syncCfg.url || '') : String(DEFAULT_SYNC.url || '');
}
function cloudEffAnon(){
  return cloudMode() === 'own' ? String(syncCfg.anon || '') : String(DEFAULT_SYNC.anon || '');
}
function cloudCfgValid(){
  return !!(syncCfg.enabled && syncCfg.key && cloudEffUrl() && cloudEffAnon());
}
function cloudBase(){ return cloudEffUrl().replace(/\/+$/, ''); }
function cloudHeaders(extra){
  const ak = cloudEffAnon();
  const h = {'apikey':ak, 'Authorization':'Bearer ' + ak,
             'Content-Type':'application/json'};
  if(extra) Object.keys(extra).forEach(function(k){ h[k] = extra[k]; });
  return h;
}
/* 写凭证：由同步密钥派生，只证明「我知道这串密钥」，本身不是密钥。
   服务端只存它的哈希，不知道密钥原文也算不出它 —— 所以光看到 space_id 也写不进来。 */
async function cloudProof(key){
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('honmaru-write:' + key));
  return Array.from(new Uint8Array(h)).map(function(x){ return x.toString(16).padStart(2,'0'); }).join('');
}
/* 云端请求超时：国外线路 / Supabase 休眠唤醒可能要十几秒，绝不让页面无限干等。
   超时后主动放弃这次请求、走失败提示，本机数据在、不丢。 */
const CLOUD_TIMEOUT = 18000;
function cloudAbort(){
  if(typeof AbortController === 'undefined') return {signal:undefined, cancel:function(){}};
  const c = new AbortController();
  const t = setTimeout(function(){ try{ c.abort(); }catch(e){} }, CLOUD_TIMEOUT);
  return {signal:c.signal, cancel:function(){ clearTimeout(t); }};
}
/* 调 Supabase 的 RPC（/rest/v1/rpc/函数名），返回函数里的 json */
async function cloudRpc(fn, body){
  let r;
  const ab = cloudAbort();
  try{
    r = await fetch(cloudBase() + '/rest/v1/rpc/' + fn, {
      method:'POST', headers:cloudHeaders(), body:JSON.stringify(body || {}), signal:ab.signal
    });
  }catch(e){
    ab.cancel();
    if(e && e.name === 'AbortError') throw new Error('TIMEOUT:云端响应超时');
    throw new Error('Failed to fetch');
  }
  ab.cancel();
  let txt = '';
  try{ txt = await r.text(); }catch(e){}
  if(!r.ok){
    const err = new Error('HTTP ' + r.status + (txt ? ' · ' + txt.slice(0, 160) : ''));
    err.status = r.status; err.body = txt;
    throw err;
  }
  try{ return txt ? JSON.parse(txt) : null; }catch(e){ throw new Error('云端返回的不是 JSON'); }
}
/* 没跑新 SQL 时函数不存在：这种错要能识别出来，好退回旧表 */
function isRpcMissing(e){
  const m = String((e && (e.body || e.message)) || '');
  return (e && e.status === 404) || m.indexOf('PGRST202') >= 0 ||
         m.indexOf('Could not find the function') >= 0 ||
         m.indexOf('does not exist') >= 0;
}
function putErrorText(err){
  const m = String((err && err.message) || err);
  if(m.indexOf('PUT:too_large') >= 0) return '存档太大（超过 768 KB），先在设置里压缩每日明细再传';
  if(m.indexOf('PUT:rate') >= 0) return '传得太频繁（每分钟上限 20 次），停一会儿会自动补传';
  if(m.indexOf('PUT:daily') >= 0) return '今天上传次数到上限了，明天再试；改动都在本机，不会丢';
  if(m.indexOf('PUT:full') >= 0) return '共享库今天的配额用完了，明天再试；可以先导出 JSON 备份';
  if(m.indexOf('PUT:proof') >= 0) return '这串密钥对不上云端那一份（写凭证不符），确认用的是同一串密钥';
  if(m.indexOf('PUT:empty_data') >= 0) return '没有可上传的数据';
  if(m.indexOf('PUT:bad_space') >= 0) return '空间 ID 不对，重新生成一次密钥';
  return '';
}
function fmtClock(iso){
  const t = new Date(iso);
  if(isNaN(t.getTime())) return '';
  return String(t.getHours()).padStart(2,'0') + ':' + String(t.getMinutes()).padStart(2,'0');
}
function setSyncStatus(s, msg){
  syncState.status = s; syncState.msg = msg || '';
  saveSyncState(); renderSyncNote();
}
function renderSyncNote(){
  const el = $('#syncNote'); if(!el) return;
  const s = syncState.status;
  let txt = '☁ 云同步：', cls = 'sync-note';
  if(!cloudCfgValid()){
    txt += (cloudEffUrl() || syncCfg.key) ? '未启用（点此完成设置）' : '未开启（点此设置）';
  }else if(ownedSwordCount() === 0 && loadSnaps().length){
    txt += '⚠ 本机数据为空（点此恢复）'; cls += ' warn';
  }else if(s === 'ok'){ txt += '已同步 · ' + fmtClock(syncState.lastSyncAt); cls += ' ok'; }
  else if(s === 'pending'){ txt += '待同步（改动已存本机）'; cls += ' warn'; }
  else if(s === 'conflict'){ txt += '有冲突（点此处理）'; cls += ' warn'; }
  else if(s === 'guard'){ txt += '⚠ 云端数据比本机少（点此处理）'; cls += ' warn'; }
  else if(s === 'error'){ txt += '连接失败（点此查看）'; cls += ' warn'; }
  else if(s === 'empty'){ txt += '云端空（点此上传）'; }
  else if(s === 'syncing'){ txt += '同步中…'; }
  else { txt += '已启用'; }
  el.className = cls;
  el.textContent = txt;
  el.title = syncState.msg || '点此设置多设备同步';
}
async function cloudGenKey(){
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(24)));
}
async function cloudSpaceId(key){
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('honmaru-space:' + key));
  return Array.from(new Uint8Array(h).slice(0,16))
    .map(function(x){ return x.toString(16).padStart(2,'0'); }).join('');
}
async function cloudAesKey(key){
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('honmaru-aes:' + key));
  return crypto.subtle.importKey('raw', h, {name:'AES-GCM'}, false, ['encrypt','decrypt']);
}
async function cloudEncrypt(key, json){
  let bytes = new TextEncoder().encode(json), z = 0;
  if(typeof CompressionStream === 'function'){
    try{ bytes = await deflateRawBytes(json); z = 1; }catch(e){}
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await cloudAesKey(key);
  const ct = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv:iv}, k, bytes));
  const out = new Uint8Array(13 + ct.length);
  out[0] = z; out.set(iv, 1); out.set(ct, 13);
  return b64urlEncode(out);
}
async function cloudDecrypt(key, b64){
  const all = b64urlDecode(b64);
  if(all.length < 14) throw new Error('BAD_DATA');
  const z = all[0], iv = all.slice(1,13), ct = all.slice(13);
  const k = await cloudAesKey(key);
  const bytes = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:iv}, k, ct));
  return z ? await inflateRawText(bytes) : new TextDecoder().decode(bytes);
}
async function cloudFetch(method, query, body, prefer){
  const ab = cloudAbort();
  const opt = {method:method, headers:cloudHeaders(prefer ? {'Prefer':prefer} : null), signal:ab.signal};
  if(body !== undefined) opt.body = JSON.stringify(body);
  let r;
  try{ r = await fetch(cloudBase() + '/rest/v1/' + SYNC_TABLE + (query || ''), opt); }
  catch(e){
    ab.cancel();
    if(e && e.name === 'AbortError') throw new Error('TIMEOUT:云端响应超时');
    throw e;
  }
  ab.cancel();
  if(!r.ok){
    let t = '';
    try{ t = (await r.text()).slice(0, 200); }catch(e){}
    throw new Error('HTTP ' + r.status + (t ? ' · ' + t : ''));
  }
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}
function friendlySyncError(e){
  const m = String((e && e.message) || e);
  if(m.indexOf('TIMEOUT:') >= 0)
    return '云端响应太慢（超过 18 秒），暂时没拉到；你的数据都在本机，稍后会自动重试';
  if(m.indexOf('Failed to fetch') >= 0 || m.indexOf('NetworkError') >= 0 ||
     m.indexOf('Load failed') >= 0)
    return '连不上云端（离线，或 Supabase 免费项目闲置一周被暂停），改动已留在本机';
  if(m.indexOf('401') >= 0 || m.indexOf('403') >= 0 || m.indexOf('JWT') >= 0)
    return 'anon key 不对，或建表 SQL 没给 anon 授权';
  if(m.indexOf('404') >= 0 || m.indexOf('PGRST205') >= 0 || m.indexOf('does not exist') >= 0)
    return '没找到表 honmaru_sync，先在 Supabase 的 SQL Editor 里跑建表 SQL';
  return '同步失败：' + m.slice(0, 100);
}
async function cloudApply(obj, ts){
  syncApplying = true;
  try{
    const id = S.current[S.server];
    if(!id) throw new Error('当前没有账号');
    /* 覆盖本机前一定留一份快照：万一云端是空数据，也能一键找回 */
    try{ await saveSnapshot('云端覆盖前'); }catch(e){}
    S.data[id] = normalize(obj.data);
    save();                              /* syncApplying 期间不会再触发上传 */
    syncState.lastSyncAt = ts || new Date().toISOString();
    syncState.dirty = false;
    saveSyncState();
    renderAll();
  }finally{ syncApplying = false; }
}
/* ---------- 云端副本缓存（本机 IndexedDB）：空数据启动时先秒显上次云端数据，再后台核对最新 ----------
   只存上次成功拉取/上传的云端数据快照，按 spaceId 隔离；换密钥/换库后自动失效。 */
const CLOUD_CACHE_IDB = 'cloudcache';
function cloudCacheSave(sid, updatedAt, data){
  try{
    idbSet(CLOUD_CACHE_IDB, JSON.stringify({sid:sid, updatedAt:updatedAt || '', ts:Date.now(), data:data}))
      .catch(function(){});
  }catch(e){}
}
async function cloudCacheLoad(sid){
  try{
    const raw = await idbGet(CLOUD_CACHE_IDB);
    if(!raw) return null;
    const o = JSON.parse(raw);
    if(!o || o.sid !== sid || !o.data) return null;
    return o;
  }catch(e){ return null; }
}
/* 判断两份账号数据是不是「实质相同」：只比用户真正关心的内容，
   忽略 tplVer / savedAt / 日志时间戳这类会自然漂移或由程序改写的字段，
   用来避免「内容其实一致、却被判成两边都改过」的反复弹窗。 */
function dataFingerprint(d){
  if(!d) return '';
  try{
    const tw = (Array.isArray(d.tw) ? d.tw : []).map(function(x){
      return [String(x.no), String(x.name || ''), String(x.type || ''), Number(x.fl) || 0,
              Number(x.k) || 0, Number(x.r) || 0, Number(x.rp) || 0, Number(x.lv) || 0,
              Number(x.exp) || 0, String(x.src || ''), Number(x.own) || 0,
              Number(x.fav) || 0, String(x.note || '')];
    }).sort(function(a,b){ return cmpNo(a[0], b[0]); });
    const logs = (Array.isArray(d.logs) ? d.logs : []).length;
    const recs = (Array.isArray(d.records) ? d.records : []).length;
    const res  = (Array.isArray(d.res) ? d.res : []).length;
    const open = (Array.isArray(d.open) ? d.open.slice().map(String).sort() : []);
    const acts = (d.calc && Array.isArray(d.calc.acts)) ? d.calc.acts.length : 0;
    return JSON.stringify({tw:tw, logs:logs, recs:recs, res:res, open:open, acts:acts});
  }catch(e){ return ''; }
}
function sameSwordData(a, b){
  const fa = dataFingerprint(a), fb = dataFingerprint(b);
  return !!fa && fa === fb;
}

async function cloudPull(opts){
  opts = opts || {};
  if(!cloudCfgValid() || (syncBusy && !opts.force)) return false;
  syncBusy = true;
  setSyncStatus('syncing', '正在拉取云端…');
  try{
    const sid = await cloudSpaceId(syncCfg.key);
    const proof = await cloudProof(syncCfg.key);
    let enc = null, updatedAt = '';

    /* 新接口：一次 RPC，只按 space_id + 写凭证精确取一行，拿不到别人任何东西 */
    /* 旧接口：只在「没跑新 SQL」时兜底，两个版本都能读，不会因为没升级就断档 */
    try{
      const res = await cloudRpc('honmaru_get', {p_space:sid, p_proof:proof});
      if(res && res.ok){
        enc = res.data; updatedAt = res.updated_at || '';
        syncState.expiresAt = res.expires_at || ''; syncFlavor = '';
      }
      else if(res && res.err === 'empty'){ enc = null; }
      else if(res && res.err === 'expired')
        throw new Error('EXPIRED:云端这份被标了过期时间，已经清掉了；本机数据还在，点「⬆ 上传本机」可以重新建');
      else if(res && res.err === 'proof')
        throw new Error('PROOF:这串密钥对不上云端那一份（写凭证不符）');
      else throw new Error('云端返回异常：' + JSON.stringify(res || {}).slice(0, 80));
    }catch(e){
      if(!isRpcMissing(e)) throw e;
      const rows = await cloudFetch('GET', '?space_id=eq.' + encodeURIComponent(sid) + '&select=data,updated_at');
      if(rows && rows.length){ enc = rows[0].data; updatedAt = rows[0].updated_at || ''; }
      syncFlavor = 'legacy'; syncState.expiresAt = '';
    }

    if(!enc){
      setSyncStatus('empty', '云端还没有这个同步空间');
      return true;
    }

    let obj;
    try{ obj = JSON.parse(await cloudDecrypt(syncCfg.key, enc)); }
    catch(e){ throw new Error('DECRYPT:同步密钥不对，解不开云端数据'); }
    if(obj.app !== 'honmaru-cloud' || !obj.data) throw new Error('云端数据格式不对');
    cloudCacheSave(sid, updatedAt || '', obj.data);
    syncState.remoteAt = updatedAt || '';
    /* ---- 数据保护：云端是空的 / 明显比本机少，绝不静默覆盖 ----
       「先在空设备启用同步」会把空数据传上云端，等全量设备来拉取时
       旧逻辑会一声不响把本机覆盖掉。这里拦下来让用户明确选择。 */
    const lScale = dataScale(curData()), rScale = dataScale(obj.data);
    const lTw = curData() ? (curData().tw || []).length : 0;
    const rTw = (obj.data.tw || []).length;
    if(!opts.force && lScale > 0 && (rTw === 0 || rScale < lScale * 0.3)){
      pendingGuard = {obj:obj, ts:updatedAt, lTw:lTw, rTw:rTw,
                       lScale:lScale, rScale:rScale};
      setSyncStatus('guard', '云端数据比本机少，等你确认');
      openCloudGuard();
      return true;
    }
    const newer = !syncState.lastSyncAt ||
      new Date(updatedAt).getTime() > new Date(syncState.lastSyncAt).getTime();
    if(opts.force || newer){
      if(!opts.force && syncState.dirty && syncState.lastSyncAt){
        /* 关键：dirty 可能只是「启动时应用模板」之类的误标，本机内容其实和云端一模一样。
           这时不该弹「两边都改过」吓人——比对实际内容，一致就直接对齐，不打扰。 */
        if(sameSwordData(obj.data, curData())){
          syncState.lastSyncAt = updatedAt || new Date().toISOString();
          syncState.remoteAt = updatedAt || '';
          syncState.dirty = false;
          saveSyncState();
          setSyncStatus('ok', '已同步 · ' + fmtClock(syncState.lastSyncAt));
          return true;
        }
        pendingCloud = {obj:obj, ts:updatedAt};
        setSyncStatus('conflict', '云端和本机都有改动');
        openCloudConflict();
        return true;
      }
      await cloudApply(obj, updatedAt);
      setSyncStatus('ok', '已从云端拉取最新数据');
      if(!opts.silent) toast('☁ 已从云端同步最新数据');
    }else{
      setSyncStatus('ok', '本机已是最新');
      if(syncState.dirty && syncCfg.auto) scheduleCloudSync();
    }
    return true;
  }catch(e){
    const m = String((e && e.message) || e);
    const cut = m.indexOf('DECRYPT:') === 0 || m.indexOf('EXPIRED:') === 0 || m.indexOf('PROOF:') === 0;
    setSyncStatus('error', cut ? m.slice(m.indexOf(':') + 1) : friendlySyncError(e));
    return false;
  }finally{ syncBusy = false; }
}
async function cloudPush(force){
  if(!cloudCfgValid()) return false;
  /* 本机是空的绝不上传：会把云端已有数据清空，是顺序坑的另一半（模板铺底的 own:0 不算数据） */
  if(ownedSwordCount() <= 0){
    setSyncStatus('empty', '本机没有数据，已阻止上传');
    toast('本机还没有数据，已阻止上传，避免把云端清空', true);
    return false;
  }
  if(syncBusy && !force){
    /* 正好在拉取时，稍后补一次，别把这次改动漏在云端之外 */
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function(){ cloudPush(); }, 1500);
    return false;
  }
  syncBusy = true;
  setSyncStatus('syncing', '正在上传…');
  try{
    const sid = await cloudSpaceId(syncCfg.key);
    const proof = await cloudProof(syncCfg.key);
    const d = curData();
    if(!d) throw new Error('当前没有账号');
    const plain = JSON.stringify({app:'honmaru-cloud', v:1, data:d, ts:Date.now()});
    const enc = await cloudEncrypt(syncCfg.key, plain);
    const ts = new Date().toISOString();
    try{
      const res = await cloudRpc('honmaru_put', {p_space:sid, p_data:enc, p_proof:proof});
      if(!res || !res.ok) throw new Error('PUT:' + ((res && res.err) || 'unknown'));
      if(res.expires_at) syncState.expiresAt = res.expires_at;
      syncFlavor = '';
    }catch(e){
      if(!isRpcMissing(e)) throw e;
      /* 没跑新 SQL：退回旧表写入 */
      await cloudFetch('POST', '', [{space_id:sid, data:enc, updated_at:ts, ver:1}],
                       'resolution=merge-duplicates,return=minimal');
      syncFlavor = 'legacy'; syncState.expiresAt = '';
    }
    syncState.lastSyncAt = ts; syncState.remoteAt = ts; syncState.dirty = false;
    cloudCacheSave(sid, ts, d);
    pendingGuard = null;                 /* 用户已明确上传，差异视为处理完毕 */
    setSyncStatus('ok', '已同步 · ' + fmtClock(ts));
    if(force) toast('☁ 已上传到云端');
    return true;
  }catch(e){
    const own = putErrorText(e);
    setSyncStatus('error', own || friendlySyncError(e));
    if(force && own) toast(own, true);
    return false;
  }finally{ syncBusy = false; }
}
/* 本机是否已录入过刀（模板铺底的全是 own:0，不算数据）。空账号才需要「正在恢复」提示 */
function ownedSwordCount(){
  const d = curData();
  if(!d || !Array.isArray(d.tw)) return 0;
  let n = 0;
  for(let i=0;i<d.tw.length;i++){ if(Number(d.tw[i] && d.tw[i].own) !== 0) n++; }
  return n;
}
/* 「正在从云端恢复」提示条：只在本机空账号 + 已配置同步时显示，拉完立刻收起。
   若本机存有可用的自动快照，额外给一个「从本机缓存恢复」按钮，秒恢复、不用等慢云端。 */
let cloudLoadTimer = null;
let cloudLoadActive = false;
function cloudLoadSetText(text){
  const txt = document.getElementById('cloudLoadText');
  if(txt) txt.textContent = text;
}
function cloudLoadShow(hasLocalCache){
  const el = document.getElementById('cloudLoad'); if(!el) return;
  cloudLoadActive = true;
  const sec = document.getElementById('cloudLoadSec'); if(sec) sec.textContent = '0s';
  cloudLoadSetText(hasLocalCache
    ? '正在恢复云端… 本机有上次缓存，可秒恢复 ↓'
    : '正在从云端恢复你的刀帐数据…');
  const btn = document.getElementById('clRestore');
  if(btn) btn.style.display = hasLocalCache ? '' : 'none';
  el.classList.add('on');
  let n = 0;
  clearInterval(cloudLoadTimer);
  cloudLoadTimer = setInterval(function(){ n++; const s = document.getElementById('cloudLoadSec'); if(s) s.textContent = n + 's'; }, 1000);
  /* 空图鉴区同步显示「正在恢复」占位，避免对着「共 0 振」干等 */
  if(ui.tab === 'catalog'){ try{ renderCatalog(); }catch(e){} }
}
/* 找到本机快照后，给正在显示的提示条挂上「秒恢复」按钮 */
function cloudLoadOfferCache(best){
  if(!cloudLoadActive || !best) return;
  cloudLoadSetText('正在恢复云端… 本机有上次缓存，可秒恢复 ↓');
  const btn = document.getElementById('clRestore');
  if(btn) btn.style.display = '';
}
function cloudLoadHide(){
  clearInterval(cloudLoadTimer); cloudLoadTimer = null;
  const wasActive = cloudLoadActive;
  cloudLoadActive = false;
  const el = document.getElementById('cloudLoad'); if(el) el.classList.remove('on');
  const btn = document.getElementById('clRestore'); if(btn) btn.style.display = 'none';
  if(wasActive && ui.tab === 'catalog'){ try{ renderCatalog(); }catch(e){} }
}
async function cloudBoot(){
  renderSyncNote();
  if(!cloudCfgValid()) return;
  syncBooted = true;
  /* 本机还没刀、但开了同步 → 这次打开的数据全指望云端。国外线路慢，先明确告诉用户
     「正在恢复」，避免对着「共0振」空页面干等、误以为数据丢了。 */
  const wasEmpty = ownedSwordCount() === 0;
  if(wasEmpty){
    cloudLoadShow(false);              /* 立刻出现提示条，不等本地快照探测 */
    /* 本机有可用快照就在提示条上挂「秒恢复」按钮（并行探测，不挡云端请求） */
    findBestCache().then(function(best){
      if(best) cloudLoadOfferCache(best);
    }).catch(function(){});
  }
  /* 先秒显上次成功同步的云端副本（本机 IndexedDB），再在后台向云端核对最新。
     这样空数据启动不用干等国外线路，马上就有刀帐可看。 */
  let cacheApplied = false;
  if(wasEmpty){
    try{
      const sid = await cloudSpaceId(syncCfg.key);
      const cc = await cloudCacheLoad(sid);
      if(cc && ownedSwordCount() === 0){
        const id = S.current[S.server];
        if(id){
          syncApplying = true;
          try{
            S.data[id] = normalize(cc.data);
            save();
            if(cc.updatedAt) syncState.lastSyncAt = cc.updatedAt;
            syncState.remoteAt = cc.updatedAt || '';
            syncState.dirty = false;
            saveSyncState();
            renderAll();
            cacheApplied = true;
            cloudLoadSetText('已显示上次数据，正在核对云端最新…');
          }finally{ syncApplying = false; }
        }
      }
    }catch(e){}
  }
  const before = ownedSwordCount();
  const ok = await cloudPull({boot:true, silent:true});
  cloudLoadHide();                       /* 无论拉到没拉到，都收起提示条 */
  const after = ownedSwordCount();
  if(ok && after > before){
    toast('☁ 云端数据已恢复 · ' + after + ' 振', false, 3200);
  }else if(wasEmpty && after === 0){
    /* 拉完仍是空：明确说明现在的状态，不再让用户对着空页面猜 */
    if(syncState.status === 'empty') toast('云端还没有这个同步空间，当前显示的是空刀帐', true, 3200);
    else if(!ok) toast('暂时没连上云端，当前显示本机空刀帐；稍后会自动重试', true, 3600);
  }else if(!ok && cacheApplied){
    toast('暂时没连上云端，先显示上次同步的数据', true, 3400);
  }
  if(syncState.status === 'empty' && syncCfg.auto){
    /* 本机是空的：不上传空数据去建空间，否则会污染云端、
       等刀帐最全的设备来拉取时把它覆盖掉（顺序坑的根源）。 */
    if(ownedSwordCount() <= 0){
      setSyncStatus('empty', '本机还没有数据，未建立同步空间');
      toast('这台设备还没有数据，先别启用同步：请在刀帐最全的设备上启用，这台再来读入配置码', true);
      return;
    }
    await cloudPush(true);
    toast('☁ 同步空间已建好，另一台设备填同一密钥即可互通');
  }else if(syncState.dirty && syncCfg.auto && syncState.status !== 'guard'){
    scheduleCloudSync();
  }
}
function copyText(s){
  const legacy = function(){
    const ta = document.createElement('textarea');
    ta.value = s; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand('copy'); toast('已复制'); }
    catch(e){ toast('复制失败，请手动选中', true); }
    ta.remove();
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(s).then(function(){ toast('已复制'); }, legacy);
  }else legacy();
}
function applyCloudCfgCode(txt){
  const m = String(txt || '').trim().match(/HMC1\.[A-Za-z0-9_\-]+/);
  if(!m) throw new Error('没找到配置码');
  const o = JSON.parse(new TextDecoder().decode(b64urlDecode(m[0].slice(5))));
  if(!o.k) throw new Error('配置码不完整');
  const md = o.m === 'public' ? 'public' : 'own';
  if(md === 'own' && (!o.u || !o.a)) throw new Error('配置码不完整');
  return {u:o.u || '', a:o.a || '', k:o.k, m:md};
}
function openCloudConflict(){
  const p = pendingCloud; if(!p) return;
  openModal({
    title:'☁ 两边都改过',
    sub:'云端在 ' + (fmtClock(p.ts) || '稍早') + ' 更新过，本机在上次同步后也有改动。选一边为准，另一边会被覆盖。',
    body:'<p class="cloud-tip">拿不准就先「先不动」，用「📥 导出」各存一份再决定。</p>',
    actions:[
      {text:'用云端覆盖本机', cls:'btn', onClick:function(){
        closeModal(); pendingCloud = null;
        cloudApply(p.obj, p.ts).then(function(){
          setSyncStatus('ok', '已采用云端数据'); toast('☁ 已用云端覆盖本机');
        });
      }},
      {text:'上传本机覆盖云端', cls:'btn primary', onClick:function(){
        closeModal(); pendingCloud = null; cloudPush(true);
      }},
      {text:'先不动', cls:'btn', onClick:closeModal}
    ]
  });
}
/* 云端数据明显少于本机：让用户决定，绝不静默覆盖 */
function openCloudGuard(){
  const g = pendingGuard; if(!g) return;
  openModal({
    title:'⚠ 云端数据比本机少，先别急着拉',
    sub:'云端只有 <b>' + g.rTw + ' 振</b>，本机有 <b>' + g.lTw + ' 振</b>。' +
        '通常是「先在空设备上启用了同步」造成的，直接拉取会把本机数据覆盖掉。',
    body:'<div class="cloud-guard">建议选「<b>上传本机覆盖云端</b>」：把刀帐最全的一份推上去，' +
         '另一台设备打开页面拉到的就是正确数据，顺序坑当场填平。<br>' +
         '若云端那份才是你要的，也可以选「仍用云端覆盖本机」——覆盖前会自动留一份快照，随时能恢复。</div>' +
         '<p class="cloud-tip">拿不准就选「先不动」，先去「📥 导出」存一份再决定。</p>',
    actions:[
      {text:'上传本机覆盖云端', cls:'btn primary', onClick:function(){
        pendingGuard = null; closeModal(); cloudPush(true);
      }},
      {text:'仍用云端覆盖本机', cls:'btn', onClick:function(){
        const p = pendingGuard; pendingGuard = null; closeModal();
        cloudApply(p.obj, p.ts).then(function(){
          setSyncStatus('ok', '已采用云端数据'); toast('☁ 已用云端覆盖本机（已留快照）');
        });
      }},
      {text:'先不动', cls:'btn', onClick:function(){
        closeModal();
        setSyncStatus('guard', '已暂停拉取 · 本机数据保持不变');
        toast('已保留本机数据，未拉取云端');
      }}
    ]
  });
}
/* 从本机自动快照里挑「最新一份真的有刀」的缓存（own≠0，排除模板铺底的空账号）。
   解压是本地操作，很快；没有可用快照返回 null。供启动提示按钮和一键拉取共用。 */
async function findBestCache(){
  const arr = loadSnaps();
  for(let i=0;i<arr.length;i++){
    const s = arr[i];
    if(!s || !s.data) continue;
    let obj = null;
    try{ obj = await snapData(s); }catch(e){ continue; }
    if(!obj || !Array.isArray(obj.tw)) continue;
    let own = 0;
    for(let k=0;k<obj.tw.length;k++){ if(Number(obj.tw[k] && obj.tw[k].own) !== 0) own++; }
    if(own <= 0) continue;                 /* 模板铺底 / 空账号不算可用缓存 */
    return {obj:obj, own:own, logs:(obj.logs||[]).length, ts:s.ts, reason:s.reason || ''};
  }
  return null;
}
/* ⚡ 拉取本机缓存：秒恢复最新快照，不用等慢云端。
   恢复前二次确认（写明这份缓存的时间/振数、会覆盖当前多少振），确认后把当前有数据的状态留底再恢复。 */
async function quickRestoreCache(){
  const best = await findBestCache();
  if(!best){
    if(scanLocalArchives().length){ openRescue(); return; }   /* 快照没有，交给救援面板细选残留存档 */
    openModal({
      title:'本机暂时没有可用缓存',
      sub:'这台设备上没找到之前自动保存过的刀帐快照。',
      body:'<p class="cloud-tip">可能是第一次用、或之前清过浏览器数据。数据若还在另一台设备，请用那台「📥 导出」成 JSON 再「📂 导入」；或开启云同步从云端拉回。</p>',
      actions:[
        {text:'去云同步', cls:'btn', onClick:function(){ closeModal(); openCloudSync(); }},
        {text:'知道了', cls:'btn primary', onClick:closeModal}
      ]
    });
    return;
  }
  const id = S.current[S.server];
  if(!id){ toast('请先新建账号', true); return; }
  const curOwn = ownedSwordCount();
  const when = best.ts ? new Date(best.ts).toLocaleString('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '时间未知';
  const tip = curOwn > 0
    ? '<div class="cloud-guard">当前账号已有 <b>' + curOwn + ' 振</b>，恢复后会被这份缓存<b>覆盖</b>。覆盖前会自动留一份当前数据的快照，反悔了还能找回来。</div>'
    : '<div class="cloud-guard">当前是空刀帐，恢复后立刻显示这份缓存的数据。</div>';
  openModal({
    title:'⚡ 拉取本机缓存',
    sub:'从这台设备上次自动保存的快照里秒恢复，不用等云端。',
    body: tip +
      '<div class="snap-list"><div class="snap-item"><div class="snap-meta"><b>' + best.own + ' 振</b> · 自动快照' +
      (best.reason ? ' · ' + esc(best.reason) : '') + '<span>' + when + ' · 日志 ' + best.logs + ' 条</span></div></div></div>' +
      '<p class="cloud-tip">恢复只改本机，不会自动上传云端；确认无误后按需点「⬆ 上传本机」。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'恢复这份', cls:'btn primary', onClick:function(){
        closeModal();
        (async function(){
          try{
            if(curOwn > 0){ try{ await saveSnapshot('拉取缓存前'); }catch(e){} }
            syncApplying = true;
            try{
              S.data[id] = normalize(best.obj);
              save();
              syncState.dirty = false;
              saveSyncState();
              cloudLoadHide();
              renderAll();
            }finally{ syncApplying = false; }
            toast('⚡ 已从本机缓存恢复 ' + best.own + ' 振 · 点「⬆ 上传本机」可同步到云端');
          }catch(e){ toast('恢复失败，数据未改动', true); }
        })();
      }}
    ]
  });
}
/* 数据救援：从快照 / 本机残留存档里找回被覆盖的数据 */
async function openRescue(){
  const id = S.current[S.server];
  if(!id){ toast('请先新建账号', true); return; }
  const items = [];
  loadSnaps().forEach(function(s, i){
    items.push({kind:'snap', idx:i, label:'自动快照 · ' + esc(s.reason),
                time:s.ts, tw:s.tw, logs:s.logs, account:s.account || ''});
  });
  scanLocalArchives().forEach(function(a, i){
    items.push({kind:'arch', idx:i, label:'本机残留存档 · ' + esc(a.label),
                time:0, tw:a.tw, logs:a.logs, account:''});
  });
  const cur = curData();
  const head = '<div class="cloud-guard">当前账号：<b>' + (cur ? (cur.tw||[]).length : 0) +
               ' 振</b>。下面是从本机找回的数据，选一份恢复。<br>' +
               '恢复只改本机，不会自动覆盖云端；确认无误后请点「⬆ 上传本机」。</div>';
  let body = head;
  if(!items.length){
    body += '<p class="snap-empty">本机没有找到可用的快照或残留存档。若数据还在另一台设备上，' +
            '请在那台点「📥 导出」存成 JSON，再用「📂 导入」恢复；或查一下浏览器的下载记录里有没有以前的备份。</p>';
  }else{
    body += '<div class="snap-list">' + items.map(function(it, i){
      const t = it.time ? new Date(it.time).toLocaleString('zh-CN', {month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'}) : '—';
      return '<div class="snap-item">' +
        '<div class="snap-meta"><b>' + it.tw + ' 振</b> · ' + it.label +
        (it.account ? ' · ' + esc(it.account) : '') +
        '<span>' + t + ' · 日志 ' + it.logs + ' 条</span></div>' +
        '<button class="chip ghost" data-rescue="' + i + '">恢复</button></div>';
    }).join('') + '</div>';
  }
  body += '<p class="cloud-tip">以后只要发生云端覆盖，覆盖前都会自动留一份快照（最多 4 份），' +
          '这里就能随时找回，不需要提前手动备份。</p>';
  openModal({
    title:'🛟 恢复本机数据',
    sub:'从自动快照或本机残留存档里找回被云端覆盖的数据。',
    body:body,
    actions:[
      {text:'📂 从 JSON 导入', cls:'btn', onClick:function(){ closeModal(); $('#fileInput').click(); }},
      {text:'关闭', cls:'btn primary', onClick:closeModal}
    ]
  });
  const cache = {snaps:loadSnaps(), arch:scanLocalArchives()};
  $$('#modalRoot [data-rescue]').forEach(function(btn){
    btn.onclick = async function(){
      const it = items[Number(btn.getAttribute('data-rescue'))];
      if(!it) return;
      let obj = null;
      try{
        if(it.kind === 'snap') obj = await snapData(cache.snaps[it.idx]);
        else obj = cache.arch[it.idx].obj;
      }catch(e){ toast('这份数据读不出来', true); return; }
      if(!obj){ toast('这份数据读不出来', true); return; }
      syncApplying = true;
      try{
        S.data[id] = normalize(obj);
        save();
        syncState.dirty = false;
        saveSyncState();
        renderAll();
      }finally{ syncApplying = false; }
      closeModal();
      toast('☁ 已恢复 ' + (obj.tw || []).length + ' 振 · 点「⬆ 上传本机」同步到云端');
    };
  });
}
/* =========================================================
   GitHub 冷备：把存档提交到自己的私有仓库，一天一个文件
   云端（Supabase）、本机、文件之外的第四份，也是最抗风险的一份：
   仓库不会过期，每次提交都是一个历史版本，能回滚到任意一天。
   ========================================================= */
const GH_KEY = 'honmaru_gh_v1';
const GH_ST_KEY = 'honmaru_gh_state_v1';
var ghCfg = (function(){
  try{
    const o = JSON.parse(localStorage.getItem(GH_KEY) || '{}');
    if(o && typeof o === 'object') return {
      repo:o.repo || 'kiku-jenny/honmaru-backup', branch:o.branch || 'main',
      token:o.token || '', auto:o.auto !== false
    };
  }catch(e){}
  return {repo:'kiku-jenny/honmaru-backup', branch:'main', token:'', auto:true};
})();
var ghState = (function(){
  try{
    const o = JSON.parse(localStorage.getItem(GH_ST_KEY) || '{}');
    if(o && typeof o === 'object') return {status:o.status||'off', msg:o.msg||'', lastAt:o.lastAt||'', path:o.path||''};
  }catch(e){}
  return {status:'off', msg:'', lastAt:'', path:''};
})();
var ghTimer = null, ghBusy = false;

function saveGhCfg(){ try{ localStorage.setItem(GH_KEY, JSON.stringify(ghCfg)); }catch(e){} }
function saveGhState(){ try{ localStorage.setItem(GH_ST_KEY, JSON.stringify(ghState)); }catch(e){} }
function ghValid(){ return !!(ghCfg.repo && ghCfg.token); }
function ghRepo(){ return String(ghCfg.repo || '').replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, ''); }
function ghBranch(){ return ghCfg.branch || 'main'; }
function ghToday(){
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function b64utf8(str){
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const step = 0x8000;
  for(let i = 0; i < bytes.length; i += step){
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(bin);
}
function ghErrTxt(e){
  const m = String((e && e.message) || e);
  if(m.indexOf('NET:') === 0) return '连不上 GitHub，检查网络';
  if(m.indexOf('TOKEN:') === 0) return '令牌无效或已过期，重新建一个';
  if(m.indexOf('PERM:') === 0) return '令牌没有这个仓库的 Contents 写权限';
  if(m.indexOf('NOTFOUND:') === 0) return '找不到仓库，检查「用户名/仓库名」和令牌授权范围';
  if(m.indexOf('CONFLICT:') === 0) return '云端仓库刚被别人改过，稍后重试';
  if(m.indexOf('LARGE:') === 0) return '存档太大，GitHub 单文件写不下';
  return '备份失败：' + m.slice(0, 80);
}
async function ghApi(path, opt){
  opt = opt || {};
  const headers = {
    'Authorization':'Bearer ' + ghCfg.token,
    'Accept':opt.accept || 'application/vnd.github+json',
    'X-GitHub-Api-Version':'2022-11-28'
  };
  if(opt.body) headers['Content-Type'] = 'application/json';
  let r;
  try{
    r = await fetch('https://api.github.com' + path, {
      method:opt.method || 'GET', headers:headers,
      body:opt.body ? JSON.stringify(opt.body) : undefined
    });
  }catch(e){ throw new Error('NET:fetch failed'); }
  if(opt.accept === 'application/vnd.github.raw'){
    if(r.ok) return await r.text();
    if(r.status === 404) throw new Error('NOTFOUND:file');
    if(r.status === 401) throw new Error('TOKEN:bad');
    if(r.status === 403) throw new Error('PERM:forbidden');
    throw new Error('HTTP:' + r.status);
  }
  let j = null;
  try{ j = await r.json(); }catch(e){}
  if(!r.ok){
    const msg = (j && j.message) || ('HTTP ' + r.status);
    if(r.status === 401) throw new Error('TOKEN:' + msg);
    if(r.status === 403) throw new Error('PERM:' + msg);
    if(r.status === 404) throw new Error('NOTFOUND:' + msg);
    if(r.status === 409 || r.status === 422) throw new Error('CONFLICT:' + msg);
    if(r.status === 413) throw new Error('LARGE:' + msg);
    throw new Error('HTTP:' + msg);
  }
  return j;
}
function ghStatusTxt(){
  if(!ghValid()) return '<b>未开启</b> · 填好仓库和令牌后点「保存冷备设置」';
  if(!ghState.lastAt) return '<b>还没备份过</b> · 点一次「⬆ 立即备份」试试';
  let when = '';
  try{
    const t = new Date(ghState.lastAt);
    const d = Math.floor((Date.now() - t.getTime()) / 86400000);
    when = (d <= 0 ? '今天 ' : d + ' 天前 ') + fmtClock(ghState.lastAt);
  }catch(e){}
  return '<b>' + (ghState.status === 'error' ? '上次失败' : '已备份') + '</b> · ' + esc(when) +
    (ghState.path ? ' · ' + esc(ghState.path) : '') +
    (ghState.status === 'error' && ghState.msg ? ' · ' + esc(ghState.msg) : '');
}
async function ghBackup(force){
  if(!ghValid()){ if(force) toast('先把仓库和令牌填好并保存', true); return false; }
  if(ghBusy) return false;
  const d = curData();
  if(!d){ if(force) toast('当前没有账号', true); return false; }
  ghBusy = true;
  const path = 'backups/' + ghToday() + '.json';
  try{
    const body = JSON.stringify({app:'honmaru-gh', v:1, ts:Date.now(), data:d});
    let sha = null;
    try{
      const cur = await ghApi('/repos/' + ghRepo() + '/contents/' + path + '?ref=' + encodeURIComponent(ghBranch()));
      if(cur && cur.sha) sha = cur.sha;
    }catch(e){ if(String(e.message).indexOf('NOTFOUND') !== 0) throw e; }
    const msg = {
      message: '备份 ' + ghToday() + ' · ' + (d.tw || []).filter(function(x){ return x.own; }).length + ' 振',
      content: b64utf8(body),
      branch: ghBranch()
    };
    if(sha) msg.sha = sha;
    try{
      await ghApi('/repos/' + ghRepo() + '/contents/' + path, {method:'PUT', body:msg});
    }catch(e){
      /* 同一天第二次写、sha 变了：重取一次再写 */
      if(String(e.message).indexOf('CONFLICT') !== 0) throw e;
      const cur = await ghApi('/repos/' + ghRepo() + '/contents/' + path + '?ref=' + encodeURIComponent(ghBranch()));
      if(cur && cur.sha) msg.sha = cur.sha;
      await ghApi('/repos/' + ghRepo() + '/contents/' + path, {method:'PUT', body:msg});
    }
    ghState = {status:'ok', msg:'', lastAt:new Date().toISOString(), path:path};
    saveGhState();
    if(force) toast('已备份到 GitHub · ' + path);
    return true;
  }catch(e){
    ghState = {status:'error', msg:ghErrTxt(e), lastAt:ghState.lastAt || '', path:ghState.path || ''};
    saveGhState();
    if(force) toast(ghErrTxt(e), true);
    return false;
  }finally{ ghBusy = false; }
}
function scheduleGhBackup(){
  if(!ghCfg || !ghCfg.auto || !ghValid() || ghBusy) return;
  clearTimeout(ghTimer);
  ghTimer = setTimeout(function(){ ghBackup(false); }, 120000);   /* 停手两分钟再提交，避免一路点一路提交 */
}
async function openGhRestore(){
  if(!ghValid()){ toast('先把仓库和令牌填好并保存', true); return; }
  let files = [];
  try{
    const j = await ghApi('/repos/' + ghRepo() + '/contents/backups?ref=' + encodeURIComponent(ghBranch()));
    files = (j || []).filter(function(x){ return x.type === 'file'; });
  }catch(e){
    if(String(e.message).indexOf('NOTFOUND') === 0){ toast('仓库里还没有备份文件', true); return; }
    toast(ghErrTxt(e), true); return;
  }
  if(!files.length){ toast('仓库里还没有备份文件', true); return; }
  files.sort(function(a,b){ return b.name.localeCompare(a.name); });
  const rows = files.slice(0, 60).map(function(f, i){
    const day = f.name.replace(/\.json$/,'');
    return '<button class="snap-item" data-gh="' + i + '" style="width:100%;text-align:left;cursor:pointer;">' +
      '<span class="snap-meta"><b>' + esc(day) + '</b><span>' + Math.max(1, Math.round((f.size||0)/1024)) + ' KB</span></span>' +
      '<span class="snap-meta" style="flex:0 0 auto;color:var(--accent-deep);font-size:11.5px;">恢复</span></button>';
  }).join('');
  openModal({
    title:'⬇ 从 GitHub 仓库恢复',
    sub:'选一天，把那天的存档整份拉到本机。覆盖前会自动留一份本机快照，随时能退回。',
    body:'<div class="snap-list">' + rows + '</div>',
    actions:[{text:'关闭', cls:'btn', onClick:closeModal}]
  });
  const list = files.slice(0, 60);
  document.querySelectorAll('[data-gh]').forEach(function(btn){
    btn.onclick = async function(){
      const f = list[Number(btn.getAttribute('data-gh'))];
      if(!f) return;
      btn.disabled = true;
      try{
        const txt = await ghApi('/repos/' + ghRepo() + '/contents/' + f.path + '?ref=' + encodeURIComponent(ghBranch()),
                                {accept:'application/vnd.github.raw'});
        const obj = JSON.parse(txt);
        const data = obj && obj.app === 'honmaru-gh' ? obj.data : (obj && obj.tw ? obj : null);
        if(!data) throw new Error('文件格式不对');
        const id = S.current[S.server];
        if(!id) throw new Error('当前没有账号');
        try{ await saveSnapshot('GitHub 恢复前'); }catch(e){}
        syncApplying = true;
        try{
          S.data[id] = normalize(data);
          save();
          renderAll();
        }finally{ syncApplying = false; }
        closeModal();
        toast('已恢复 ' + f.name.replace(/\.json$/,'') + ' 的存档');
      }catch(e){
        btn.disabled = false;
        toast('恢复失败：' + String((e && e.message) || e).slice(0, 60), true);
      }
    };
  });
}
function openCloudSync(){
  const st = syncState;
  const canPub = hasDefaultSync();
  let pick = (syncCfg.mode === 'own' || !canPub) ? 'own' : 'public';
  /* 还没配过 → 先二选一；已经配过 → 直接进当前那一套，想换再点「更换」 */
  let decided = cloudCfgValid();
  const ownUrl = syncCfg.url || '';
  const ownAnon = syncCfg.anon || '';
  let expTxt = '';
  if(st.expiresAt){
    try{
      const t = new Date(st.expiresAt || '');
      if(!isNaN(t.getTime())) expTxt = ' · 云端保留到 ' + fmtDate(t);
    }catch(e){}
  }else if(cloudCfgValid()){
    expTxt = ' · 云端永久保存';
  }
  const statusTxt = !cloudCfgValid()
    ? (!decided && canPub
        ? '<b>未开启</b> · 先选一个库：公共库不用建项目，自己的库用你自己的 Supabase'
        : (canPub && pick === 'public'
            ? '<b>未开启</b> · 用的是公共库，点「🎲 生成新密钥」再「保存并启用」就能用'
            : '<b>未开启</b> · 数据目前只存在这台设备的浏览器里'))
    : '<b>' + esc(st.msg || st.status) + '</b>' +
      (st.lastSyncAt ? ' · 本机上次同步 ' + esc(fmtClock(st.lastSyncAt)) : '') +
      (st.remoteAt ? ' · 云端数据 ' + esc(fmtClock(st.remoteAt)) : '') + expTxt +
      (syncFlavor === 'legacy' ? ' · <b class="clr-y">还在用旧表</b>（跑一次下面的 SQL 就切到新版）' : '');
  openModal({
    title:'☁ 云同步 · 多设备互通',
    sub: (!decided && canPub)
      ? '先把存档放在哪儿定下来：公共库省事，自己的库自己掌握。选完只显示那一套，之后随时能换。'
      : (canPub && pick === 'public'
          ? '用页面提供的公共库：不用建项目、不用填 URL，一串同步密钥就是一份存档。'
          : '填同一个同步密钥就互通：一个人几台设备、或者几个人各自一串密钥，各存各的一份，互不影响。'),
    body:
      '<div class="cloud-status" id="csStatus">' + statusTxt + '</div>' +
      '<div id="csPickBox"' + (decided ? ' style="display:none"' : '') + '>' +
        '<p class="cloud-tip" style="margin:0 0 9px;">现在只有<b>本机</b>一份存档，换手机或清缓存就没了。先选把数据放在哪儿——选好后会再存一份到云端（永久保存），之后想换随时能改。</p>' +
        '<div class="cloud-pick">' +
          (canPub ? '<button class="cloud-opt' + (decided && pick === 'public' ? ' on' : '') + '" data-cmode="public">' +
            '<span class="opt-t">公共库 <em>推荐</em></span>' +
            '<span class="opt-s">页面作者提供的库，不用建项目、不用填 URL，一串同步密钥就能用。</span></button>' : '') +
          '<button class="cloud-opt' + (decided && pick === 'own' ? ' on' : '') + '" data-cmode="own">' +
            '<span class="opt-t">我自己的库</span>' +
            '<span class="opt-s">用你自己的 Supabase 项目，数据完全在自己手上，要填 URL 和 anon key。</span></button>' +
        '</div>' +
      '</div>' +
      '<div id="csConfigBox"' + (decided ? '' : ' style="display:none"') + '>' +
        '<div class="cloud-now">当前用：<b id="csNowTxt">' + (pick === 'public' ? '公共库' : '我自己的库') + '</b><button id="csChange">更换</button></div>' +
        '<p class="cloud-tip" style="margin:0 0 10px;">' +
          (function(){
            const ex = exportAgeTxt();
            const exTxt = ex.warn
              ? '<b style="color:var(--accent-deep)">' + esc(ex.txt) + '</b>，建议现在点一次「📥 导出」，把文件发到微信「文件传输助手」或网盘'
              : esc(ex.txt);
            if(!cloudCfgValid())
              return '开启后云端会再存一份（<b>永久保存</b>）。文件备份：' + exTxt + '。';
            return '你的数据有三份：<b>云端</b>永久保存、自动同步 · <b>本机</b>浏览器存档（另含 4 份自动快照）· <b>文件</b> ' + exTxt + '。';
          })() +
        '</p>' +
      '<div id="csPubBox"' + (pick === 'public' ? '' : ' style="display:none"') + '>' +
        '<p class="cloud-tip" style="margin:0 0 8px;">一串密钥就是一份存档：换设备填同一串，数据自己拉下来；不同密钥互相看不到，别人拿到也解不开。</p>' +
      '</div>' +
      '<div id="csOwnBox"' + (pick === 'own' ? '' : ' style="display:none"') + '>' +
        '<div class="add-grid">' +
          '<label class="fld full"><span>Project URL</span><input type="text" id="csUrl" placeholder="https://xxxx.supabase.co" value="' + esc(ownUrl) + '"></label>' +
          '<label class="fld full"><span>anon public key</span><input type="text" id="csAnon" placeholder="eyJhbGci..." value="' + esc(ownAnon) + '"></label>' +
        '</div>' +
      '</div>' +
      '<div class="add-grid">' +
        '<label class="fld full"><span>同步密钥（另一台设备填同一串）</span><input type="text" id="csKey" placeholder="点下面生成，或粘贴已有密钥" value="' + esc(syncCfg.key) + '"></label>' +
      '</div>' +
      '<div class="cloud-row">' +
        '<button class="chip ghost" id="csGen">🎲 生成新密钥</button>' +
        '<button class="chip ghost" id="csCopyKey">复制密钥</button>' +
        '<button class="chip ghost" id="csCopyCfg">📋 复制配置码</button>' +
        '<button class="chip ghost" id="csReadCode">读入配置码</button>' +
        (ownUrl && ownAnon ? '<button class="chip ghost" id="csPubCfg">📌 复制成「公共库配置」</button>' : '') +
        '<button class="chip ghost" id="csPull">⬇ 拉取云端</button>' +
        '<button class="chip ghost" id="csPush">⬆ 上传本机</button>' +
        '<button class="chip ghost" id="csRescue">🛟 恢复本机数据</button>' +
        (cloudCfgValid() ? '<button class="chip ghost" id="csOff">断开</button>' : '') +
        '<label class="cloud-check"><input type="checkbox" id="csAuto"' + (syncCfg.auto ? ' checked' : '') + '> 改动后自动上传</label>' +
      '</div>' +
      '<div class="add-grid" style="margin-top:8px;">' +
        '<label class="fld full"><span>或：粘贴另一台设备的配置码（免手工填三项）</span><input type="text" id="csCode" placeholder="HMC1.…"></label>' +
      '</div>' +
      '<div id="csPubBox2"' + (pick === 'public' ? '' : ' style="display:none"') + '>' +
        '<p class="cloud-tip">' +
          (cloudCfgValid()
            ? '<b>已开启</b>。换设备时把上面这串密钥粘进去 →「保存并启用」，数据会自动拉下来；一串密钥一份存档，别人拿到也解不开。'
            : '点「🎲 生成新密钥」→「保存并启用」就完成了。换设备时把同一串密钥粘进来，数据会自动拉下来；一串密钥一份存档，别人拿到也解不开。') +
        '</p>' +
      '</div>' +
      '<div id="csOwnBox2"' + (pick === 'own' ? '' : ' style="display:none"') + '>' +
        '<p class="cloud-tip">① 在 Supabase 建免费项目，SQL Editor 里跑下面的 SQL（<b>跑一次就够</b>）；② 项目设置 → API，复制 <b>Project URL</b> 和 <b>anon public</b> 填到上面；③ 先在「刀帐最全」的那台设备生成密钥并保存，再复制配置码到其它设备。</p>' +
        '<details class="cloud-details"><summary>建表 / 升级 SQL（点开，复制后粘到 Supabase SQL Editor）</summary>' +
          '<textarea class="cloud-sql" id="csSql" readonly>' + esc(SYNC_SQL) + '</textarea>' +
          '<div class="cloud-row"><button class="chip ghost" id="csCopySql">复制 SQL</button></div>' +
        '</details>' +
      '</div>' +
      '<div class="snap-warn">⚠ <b>顺序别反</b>：空设备先启用会把空数据传上云端，等全量设备来拉取时会被覆盖。现在已加保护——云端数据比本机少时<b>不会静默覆盖</b>，会弹窗让你选；空设备也不会再上传空数据。覆盖前会自动留快照，可在「🛟 恢复本机数据」里找回。</div>' +
      '<p class="cloud-tip">数据会先用同步密钥在<b>本机加密</b>再上传，云端只有密文；<b>密钥丢了没法找回</b>，建议复制存好。打开页面会自动拉取云端最新数据；关掉「改动后自动上传」后，本机改动要自己点「⬆ 上传本机」。</p>' +
      '<p class="cloud-tip">新版把表权限收了起来：外部只有两个函数能调，<b>一个密钥只碰得到自己那一行</b>，别人拿不到、也删不掉你的存档。云端的存档<b>永久保存</b>，没有过期时间，服务端不会自动清理任何一行（旧版 SQL 的「60 天到期」规则已取消）。</p>' +
      '<details class="cloud-details"><summary>③ GitHub 冷备（可选）· 一天一个文件，仓库不会过期</summary>' +
        '<p class="cloud-tip" style="margin:2px 0 8px;">把存档提交到自己的<b>私有仓库</b>，一天一个 <code>backups/日期.json</code>，每次提交都是一个历史版本。就算 Supabase 项目被删、手机也换了，登录 GitHub 就能把某一天整份拉回来。</p>' +
        '<div class="add-grid">' +
          '<label class="fld full"><span>仓库（用户名/仓库名）</span><input type="text" id="ghRepo" autocomplete="off" placeholder="kiku-jenny/honmaru-backup" value="' + esc(ghCfg.repo) + '"></label>' +
          '<label class="fld full"><span>访问令牌（只给这一个仓库的 Contents 读写）</span><input type="text" id="ghToken" autocomplete="off" spellcheck="false" placeholder="github_pat_…" value="' + esc(ghCfg.token) + '"></label>' +
        '</div>' +
        '<div class="cloud-row">' +
          '<button class="chip ghost" id="ghSave">保存冷备设置</button>' +
          '<button class="chip ghost" id="ghNow">⬆ 立即备份</button>' +
          '<button class="chip ghost" id="ghRestore">⬇ 从仓库恢复</button>' +
          '<label class="cloud-check"><input type="checkbox" id="ghAuto"' + (ghCfg.auto ? ' checked' : '') + '> 改动后自动备份</label>' +
        '</div>' +
        '<div class="cloud-status" id="ghStatus" style="margin-top:8px;">' + ghStatusTxt() + '</div>' +
        '<p class="cloud-tip">令牌在这里建：GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → 新建。Repository access 只勾这一个仓库；Permissions 里只把 <b>Contents</b> 设为 Read and write，其余全留 No access。令牌只存在这台设备的浏览器里，不会跟着导出文件或配置码走。</p>' +
      '</details>' +
      '</div>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存并启用', cls:'btn primary', onClick:function(){
        if(!decided){ toast('先在上面选一个：公共库，或我自己的库', true); return; }
        const key = ($('#csKey').value || '').trim();
        if(!key){ toast('点「🎲 生成新密钥」，或粘贴已有密钥', true); return; }
        const auto = $('#csAuto').checked;
        if(pick === 'public'){
          if(!hasDefaultSync()){ toast('公共库还没开通，先选「我自己的库」', true); return; }
          syncCfg = {url:'', anon:'', key:key, auto:auto, enabled:true, mode:'public'};
        }else{
          const url = ($('#csUrl').value || '').trim().replace(/\/+$/, '');
          const anon = ($('#csAnon').value || '').trim();
          if(!url || !anon){ toast('Project URL 和 anon key 都要填', true); return; }
          if(!/^https?:\/\//i.test(url)){ toast('Project URL 要以 https:// 开头', true); return; }
          syncCfg = {url:url, anon:anon, key:key, auto:auto, enabled:true, mode:'own'};
        }
        saveSyncCfg();
        closeModal();
        setSyncStatus('pending', '配置已保存，正在连接');
        cloudBoot();
      }}
    ]
  });
  /* 还没选库时先不摆主按钮 */
  if(!decided){
    const f0 = document.querySelector('.modal-foot [data-act="1"]');
    if(f0) f0.style.display = 'none';
  }
  const gen = $('#csGen');
  if(gen) gen.onclick = function(){
    cloudGenKey().then(function(k){
      const el = $('#csKey'); if(el) el.value = k;
      toast('已生成新密钥 · 换了密钥等于换了空间，另一台设备也要改');
    });
  };
  const cpKey = $('#csCopyKey');
  if(cpKey) cpKey.onclick = function(){
    const v = ($('#csKey').value || '').trim();
    if(v) copyText(v); else toast('先生成或粘贴同步密钥', true);
  };
  const cpSql = $('#csCopySql');
  if(cpSql) cpSql.onclick = function(){ copyText(SYNC_SQL); };
  const rs = $('#csRescue');
  if(rs) rs.onclick = function(){ openRescue(); };
  const cpCfg = $('#csCopyCfg');
  if(cpCfg) cpCfg.onclick = function(){
    const k = ($('#csKey').value || '').trim();
    if(!k){ toast('先生成或粘贴同步密钥，再复制配置码', true); return; }
    const u = pick === 'own' ? ($('#csUrl').value || '').trim() : '';
    const a = pick === 'own' ? ($('#csAnon').value || '').trim() : '';
    if(pick === 'own' && (!u || !a)){ toast('先把 Project URL 和 anon key 填好', true); return; }
    copyText('HMC1.' + b64urlEncode(new TextEncoder().encode(JSON.stringify({u:u, a:a, k:k, m:pick}))));
  };
  /* 公共库 / 自己的库：选完只留选中的那一套，想改点「更换」 */
  const subOf = function(v){
    return (canPub && v === 'public')
      ? '用页面提供的公共库：不用建项目、不用填 URL，一串同步密钥就是一份存档。'
      : '填同一个同步密钥就互通：一个人几台设备、或者几个人各自一串密钥，各存各的一份，互不影响。';
  };
  const applyPick = function(v, showCfg){
    if(showCfg === undefined) showCfg = true;
    pick = v;
    decided = showCfg;
    const pb = $('#csPickBox'), cb = $('#csConfigBox');
    if(pb) pb.style.display = showCfg ? 'none' : '';
    if(cb) cb.style.display = showCfg ? '' : 'none';
    const now = $('#csNowTxt');
    if(now) now.textContent = (v === 'public' ? '公共库' : '我自己的库');
    if(pb){
      Array.prototype.forEach.call(pb.querySelectorAll('[data-cmode]'), function(x){
        x.className = 'cloud-opt' + (x.getAttribute('data-cmode') === v ? ' on' : '');
      });
    }
    const map = {csPubBox:'public', csOwnBox:'own', csPubBox2:'public', csOwnBox2:'own'};
    Object.keys(map).forEach(function(id){
      const el = $('#' + id); if(!el) return;
      el.style.display = (map[id] === v) ? '' : 'none';
    });
    const s2 = $('#csStatus');
    if(s2 && !cloudCfgValid()){
      s2.innerHTML = showCfg
        ? (v === 'public'
            ? '<b>未开启</b> · 用的是公共库，点「🎲 生成新密钥」再「保存并启用」就能用'
            : '<b>未开启</b> · 数据目前只存在这台设备的浏览器里')
        : '<b>未开启</b> · 先选一个库：公共库不用建项目，自己的库用你自己的 Supabase';
    }
    const sb = document.querySelector('.modal-sub');
    if(sb) sb.textContent = showCfg ? subOf(v)
      : '先把存档放在哪儿定下来：公共库省事，自己的库自己掌握。选完只显示那一套，之后随时能换。';
    /* 没选之前不摆「保存并启用」，免得没填就点 */
    const foot = document.querySelector('.modal-foot [data-act="1"]');
    if(foot) foot.style.display = showCfg ? '' : 'none';
    const mb = document.querySelector('.modal-body');
    if(mb) mb.scrollTop = 0;
  };
  const pickBox = $('#csPickBox');
  if(pickBox){
    Array.prototype.forEach.call(pickBox.querySelectorAll('[data-cmode]'), function(b){
      b.onclick = function(){
        const v = b.getAttribute('data-cmode');
        if(v === 'public' && !hasDefaultSync()){ toast('公共库还没开通，先用「我自己的库」', true); return; }
        applyPick(v);
      };
    });
  }
  const chgBtn = $('#csChange');
  if(chgBtn) chgBtn.onclick = function(){ applyPick(pick, false); };
  const pubCfg = $('#csPubCfg');
  if(pubCfg) pubCfg.onclick = function(){
    const u = ($('#csUrl').value || '').trim(), a = ($('#csAnon').value || '').trim();
    if(!u || !a){ toast('先把 Project URL 和 anon key 填好', true); return; }
    copyText('{"url":"' + u + '","anon":"' + a + '"}');
    toast('已复制 · 发给页面作者，就能设为所有人的默认库');
  };
  const rdCfg = $('#csReadCode');
  if(rdCfg) rdCfg.onclick = function(){
    try{
      const o = applyCloudCfgCode($('#csCode').value);
      $('#csKey').value = o.k;
      if(o.u) $('#csUrl').value = o.u;
      if(o.a) $('#csAnon').value = o.a;
      applyPick(o.m === 'public' && hasDefaultSync() ? 'public' : 'own');
      toast('已读入配置，点「保存并启用」');
    }catch(e){ toast('配置码读不了：' + ((e && e.message) || e), true); }
  };
  const bPull = $('#csPull');
  if(bPull) bPull.onclick = function(){ closeModal(); cloudPull({force:true}); };
  const bPush = $('#csPush');
  if(bPush) bPush.onclick = function(){ closeModal(); cloudPush(true); };
  const bOff = $('#csOff');
  if(bOff) bOff.onclick = function(){
    syncCfg = {url:'', anon:'', key:'', auto:true, enabled:false};
    saveSyncCfg();
    syncState = {status:'off', msg:'', lastSyncAt:'', dirty:false, remoteAt:''};
    saveSyncState();
    clearTimeout(syncTimer); syncBooted = false; pendingCloud = null;
    closeModal(); renderSyncNote();
    toast('已断开云同步 · 本机数据保留');
  };
  /* ---- GitHub 冷备：保存 / 立即备份 / 恢复 ---- */
  const ghRead = function(){
    ghCfg = {
      repo: ($('#ghRepo').value || '').trim(),
      branch: 'main',
      token: ($('#ghToken').value || '').trim(),
      auto: $('#ghAuto') ? $('#ghAuto').checked : true
    };
    saveGhCfg();
    const el = $('#ghStatus'); if(el) el.innerHTML = ghStatusTxt();
  };
  const ghS = $('#ghSave');
  if(ghS) ghS.onclick = function(){
    ghRead();
    if(!ghValid()){ toast('仓库和令牌都要填', true); return; }
    toast('冷备设置已保存');
  };
  const ghN = $('#ghNow');
  if(ghN) ghN.onclick = function(){
    ghRead();
    if(!ghValid()){ toast('仓库和令牌都要填', true); return; }
    const el = $('#ghStatus'); if(el) el.innerHTML = '<b>正在备份…</b>';
    ghBackup(true).then(function(){
      const e2 = $('#ghStatus'); if(e2) e2.innerHTML = ghStatusTxt();
    });
  };
  const ghR = $('#ghRestore');
  if(ghR) ghR.onclick = function(){
    ghRead();
    if(!ghValid()){ toast('仓库和令牌都要填', true); return; }
    openGhRestore();
  };
  const ghA = $('#ghAuto');
  if(ghA) ghA.onchange = function(){ ghRead(); };
}

/* =========================================================
   导入 / 导出 / 同步码
   ========================================================= */
function payload(){
  const d = curData();
  /* v5：普刀 exp 存普刀累计（含门槛），v4 那版是折算值，导入时加回门槛 */
  return {app:'honmaru-keeper', v:5, server:S.server,
          account: acctInfo() ? acctInfo().name : '',
          exportedAt: new Date().toISOString(),
          tw: d ? d.tw : [], open: d ? d.open : [],
          res: d ? d.res : [], records: d ? d.records : [],
          calc: d ? d.calc : null,
          logs: d ? d.logs : [],
          expPolar: d ? (d.expPolar || 0) : 0};
}
/* ---------- 导出记录：只是用来提醒「别只信云端」，不参与存档 ---------- */
const EXP_KEY = 'honmaru_last_export_v1';
function markExported(){
  try{ localStorage.setItem(EXP_KEY, String(Date.now())); }catch(e){}
}
function lastExportAt(){
  try{ return Number(localStorage.getItem(EXP_KEY) || 0) || 0; }catch(e){ return 0; }
}
function exportAgeTxt(){
  const t = lastExportAt();
  if(!t) return {txt:'还没导出过文件', warn:true};
  const d = Math.floor((Date.now() - t) / 86400000);
  if(d <= 0) return {txt:'今天导出过', warn:false};
  return {txt:'上次导出 ' + d + ' 天前', warn:d > 90};
}
function exportJson(){
  if(!curData()){ toast('请先新建账号', true); return; }
  const json = JSON.stringify(payload(), null, 2);
  const name = '本丸图鉴_' + S.server + '_' + fmtDate(new Date()) + '.json';
  const blob = new Blob([json], {type:'application/json'});
  /* 手机上优先走系统分享：微信 / 应用内窗口里点下载常常没反应，分享能直接发给自己 */
  let file = null;
  try{ file = (typeof File === 'function') ? new File([blob], name, {type:'application/json'}) : null; }catch(e){}
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  if(file && mobile && navigator.share && navigator.canShare && navigator.canShare({files:[file]})){
    navigator.share({files:[file], title: name}).then(function(){
      markExported();
      toast('已交给系统分享');
    }, function(err){
      if(err && err.name === 'AbortError') return;   /* 用户自己取消 */
      saveFileBlob(blob, name);
    });
    return;
  }
  saveFileBlob(blob, name);
}
function saveFileBlob(blob, name){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1500);
  markExported();
  toast('已导出图鉴 JSON');
}
function applyPayload(obj){
  const d = curData();
  if(!d){ toast('请先新建账号', true); return false; }
  if(!obj || (!Array.isArray(obj.tw) && !Array.isArray(obj.records) && !Array.isArray(obj.res))){
    toast('文件格式不正确', true); return false;
  }
  /* v4（V2.37）导出的文件里普刀 exp 是折算值，导入时加回门槛；v3 及更早本来就是累计 */
  const legacyExp = Number(obj.v || 0) === 4 || Number(obj.expPolar || 0) === 1;
  if(Array.isArray(obj.tw)){
    obj.tw.forEach(function(o){
      const no = normNo(o.no);
      let row = d.tw.find(function(x){ return String(x.no) === String(no); });
      if(!row){
        if(!no) return;
        row = normRow(o, {no:no, name:'未命名', type:'打刀', k:0, r:1, lv:1, exp:0, src:''});
        d.tw.push(row);
        return;
      }
      if(o.name !== undefined) row.name = String(o.name || '').trim().slice(0, 20) || row.name;
      if(o.type !== undefined && TYPES.indexOf(o.type) >= 0) row.type = o.type;
      if(o.k !== undefined) row.k = Number(o.k) === 1 ? 1 : 0;
      if(o.own !== undefined) row.own = Number(o.own) === 0 ? 0 : 1;
      if(o.fav !== undefined){
        row.fav = Number(o.fav) === 1 ? 1 : 0;
        if(row.fav && Number(o.favAt) > 0) row.favAt = Number(o.favAt);
        if(!row.fav) row.favAt = 0;
      }
      if(o.r !== undefined) row.r = clampNum(o.r, 1, RB_MAX(), row.r);
      if(o.fl !== undefined) row.fl = clampNum(o.fl, 0, 6, row.fl || 0);
      if(o.rp !== undefined) row.rp = clampNum(o.rp, 0, 999, row.rp || 0);
      if(o.lv !== undefined) row.lv = clampNum(o.lv, 1, row.k === 1 ? POL_MAX() : 99, row.lv);
      if(o.exp !== undefined){
        let ev = clampFloat(o.exp, 0, RES_MAX, row.exp);
        if(legacyExp && Number(row.k) !== 1){
          const mm = expProfile(row.type, row.fl);
          ev = Math.min(RES_MAX, ev + (mm ? mm.ded : 0));
        }
        row.exp = ev;
      }
      if(o.src !== undefined) row.src = String(o.src || '').slice(0, 24);
    });
    d.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
  }
  if(Array.isArray(obj.open)){
    const valid = {};
    d.tw.forEach(function(x){ valid[x.no] = 1; });
    d.open = obj.open.map(Number).filter(function(no){ return valid[no]; });
    d.tw.forEach(function(x){ if(x.k === 1 && d.open.indexOf(x.no) < 0) d.open.push(x.no); });
  }
  if(Array.isArray(obj.res)){
    d.res = obj.res.map(function(r){
      const vals = {};
      RES_ITEMS.forEach(function(it){ vals[it.key] = clampNum(r.vals ? r.vals[it.key] : 0, 0, RES_MAX, 0); });
      return {id: r.id || uid(), date: r.date || fmtDate(new Date()), vals: vals, ts: r.ts || Date.now(),
              src: r.src || '', sesId: r.sesId || '', actName: String(r.actName || '').slice(0, 40)};
    });
  }
  if(Array.isArray(obj.records)){
    d.records = obj.records.map(function(r){
      return {id: r.id || uid(), title: r.title || '未命名', date: r.date || fmtDate(new Date()),
              type: r.type || '其他', note: r.note || '', ts: r.ts || Date.now()};
    });
  }
  if(obj.calc) d.calc = normCalc(obj.calc);
  if(Array.isArray(obj.logs)){
    d.logs = normLogs(obj.logs);
    ui.logPage = 1;
  }
  d.expPolar = 2;                                               // 已是普刀累计口径，别再换算
  save();
  return true;
}
/* ---------- 同步码：deflate 压缩 + base64url，老 TRB2 码照样能读 ---------- */
function b64urlEncode(u8){
  let s = '';
  const CH = 0x8000;
  for(let i = 0; i < u8.length; i += CH){
    s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str){
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while(s.length % 4) s += '=';
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
async function deflateRawBytes(str){
  const cs = new CompressionStream('deflate-raw');
  const stream = new Blob([new TextEncoder().encode(str)]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function inflateRawText(u8){
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([u8]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}
async function buildSyncCode(){
  const json = JSON.stringify(payload());
  const plainLen = 5 + Math.ceil(new TextEncoder().encode(json).length / 3) * 4;
  if(typeof CompressionStream === 'function'){
    try{
      const bytes = await deflateRawBytes(json);
      return {code:'TRB3.' + b64urlEncode(bytes), plainLen:plainLen, zipped:true};
    }catch(e){ /* 压缩失败就退回老格式 */ }
  }
  return {code:'TRB2.' + btoa(unescape(encodeURIComponent(json))), plainLen:plainLen, zipped:false};
}
async function parseSyncCode(input){
  let raw = String(input || '').trim().replace(/^["']|["']$/g, '');
  /* 允许连同「同步码：」前缀、换行、引号一起粘贴：先定位开头，再去掉所有空白 */
  const at = raw.search(/TRB[123]\./);
  if(at >= 0){
    const hit = raw.slice(at).replace(/\s+/g, '').match(/^TRB[123]\.[A-Za-z0-9+/_\-=]+/);
    raw = hit ? hit[0] : raw.slice(at);
  }
  const code = raw.replace(/\s+/g, '');
  if(!code) throw new Error('EMPTY');
  if(code.indexOf('TRB3.') === 0){
    if(typeof DecompressionStream !== 'function') throw new Error('NO_INFLATE');
    return JSON.parse(await inflateRawText(b64urlDecode(code.slice(5))));
  }
  let body = code;
  if(body.indexOf('TRB2.') === 0 || body.indexOf('TRB1.') === 0) body = body.slice(5);
  if(body.charAt(0) === '{') return JSON.parse(body);
  return JSON.parse(decodeURIComponent(escape(atob(body))));
}
async function openSyncGen(){
  const d = curData();
  if(!d){ toast('请先新建账号', true); return; }
  let pack;
  try{ pack = await buildSyncCode(); }
  catch(e){ toast('生成同步码失败，请重试', true); return; }
  const code = pack.code;
  const less = pack.zipped && pack.plainLen > code.length
    ? Math.round((1 - code.length / pack.plainLen) * 100) : 0;
  openModal({
    title:'生成同步码',
    sub:'把当前账号压成一段短码，复制给另一台设备，用「读码」还原图鉴、资源与记录。码里不含账号密码。',
    body:'<textarea class="code-area" id="syncBox" readonly>'+esc(code)+'</textarea>' +
         '<p style="font-size:11px;color:var(--sub);margin:8px 0 0;">长度 ' + fmtNum(code.length) + ' 字符' +
         (less ? ' · 压缩后比原来短 ' + less + '%（原 ' + fmtNum(pack.plainLen) + ' 字符）' : '') + '</p>',
    actions:[
      {text:'关闭', cls:'btn', onClick:closeModal},
      {text:'复制同步码', cls:'btn primary', onClick:function(){
        const box = $('#syncBox'); box.select(); box.setSelectionRange(0, 999999);
        if(navigator.clipboard && navigator.clipboard.writeText){
          navigator.clipboard.writeText(code).then(function(){ toast('同步码已复制'); }).catch(function(){ document.execCommand('copy'); toast('同步码已复制'); });
        }else{ document.execCommand('copy'); toast('同步码已复制'); }
      }}
    ]
  });
}
function openSyncRead(){
  openModal({
    title:'读取同步码',
    sub:'粘贴另一台设备生成的同步码（TRB3 / TRB2 都认）。读取后会覆盖当前账号的图鉴、资源与记录。',
    body:'<textarea id="syncIn" placeholder="TRB3.xxxxxxxx" style="min-height:92px;font-family:ui-monospace,Menlo,monospace;font-size:10.5px;word-break:break-all;"></textarea>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'读取并覆盖', cls:'btn primary', onClick:function(){
        const btn = this;
        const raw = ($('#syncIn').value || '').trim();
        if(!raw){ toast('请先粘贴同步码', true); return; }
        btn.disabled = true;
        parseSyncCode(raw).then(function(obj){
          if(applyPayload(obj)){
            closeModal(); renderAll(); toast('已读取同步码，数据已更新');
          }
        }).catch(function(err){
          toast(err && err.message === 'NO_INFLATE'
            ? '这段码需要解压，请用新版 Chrome / Edge / Safari 打开'
            : '同步码无法解析，确认有没有复制完整', true);
        }).then(function(){ btn.disabled = false; });
      }}
    ]
  });
}

