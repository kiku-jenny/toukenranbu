/* ---------- 云同步配置：独立于存档，不会被导出 / 同步码带走 ---------- */
const SYNC_CFG_KEY = 'honmaru_sync_cfg_v1';
const SYNC_STATE_KEY = 'honmaru_sync_state_v1';
/* 公共库：填了这两项，新用户打开就自动预填，只需生成同步密钥就能用。
   留空 = 每个人自己填自己的库。
   安全性前提：库必须跑过 v3 SQL（表权限已收回，只留两个 RPC 函数），
   否则公开 anon key 等于把整张表交给任何人。 */
const DEFAULT_SYNC = { url:'https://myhmkznpcxrgpubhqpws.supabase.co',
                       anon:'sb_publishable_SVMIopgOktohac30hBSf3Q_LnE-_MP6' };
function hasDefaultSync(){ return !!(DEFAULT_SYNC.url && DEFAULT_SYNC.anon); }
function loadSyncCfg(){
  try{
    const o = JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null');
    if(o && typeof o === 'object') return {
      url:String(o.url || '').trim(), anon:String(o.anon || '').trim(),
      key:String(o.key || '').trim(), auto:o.auto !== false, enabled:!!o.enabled,
      mode: o.mode === 'public' ? 'public'
          : (o.mode === 'own' ? 'own' : ((o.url || o.anon) ? 'own' : 'public'))
    };
  }catch(e){}
  return {url:'', anon:'', key:'', auto:true, enabled:false, mode:'public'};
}
let syncCfg = loadSyncCfg();
function saveSyncCfg(){
  try{ localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(syncCfg)); }catch(e){}
}
let syncState = (function(){
  try{
    const o = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || 'null');
    if(o && typeof o === 'object') return {
      status:o.status || 'off', msg:o.msg || '', lastSyncAt:o.lastSyncAt || '',
      dirty:!!o.dirty, remoteAt:o.remoteAt || '', expiresAt:o.expiresAt || ''
    };
  }catch(e){}
  return {status:'off', msg:'', lastSyncAt:'', dirty:false, remoteAt:'', expiresAt:''};
})();
function saveSyncState(){
  try{ localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(syncState)); }catch(e){}
}
let syncTimer = null, syncBooted = false, syncApplying = false, syncBusy = false, pendingCloud = null, pendingGuard = null;
let syncFlavor = '';   /* '' 新接口（RPC）/ 'legacy' 旧表（没跑升级 SQL 时自动退回） */

/* ---------- 本机数据快照：云端覆盖前留底，随时可恢复 ----------
   独立于主存档 KEY，不参与导出 / 同步码 / 上传，云端永远带不走。 */
const SNAP_KEY = 'honmaru_snapshots_v1';
const SNAP_MAX = 4;
function dataScale(d){
  if(!d) return 0;
  return (Array.isArray(d.tw) ? d.tw.length : 0) * 1000 +
         (Array.isArray(d.logs) ? d.logs.length : 0) +
         (Array.isArray(d.records) ? d.records.length : 0) * 5 +
         (Array.isArray(d.res) ? d.res.length : 0);
}
/* 整个存档的规模：切账号不该被误判成「数据骤减」 */
function storeScale(){
  let n = 0;
  try{ if(S && S.data) Object.keys(S.data).forEach(function(id){ n += dataScale(S.data[id]); }); }catch(e){}
  return n;
}
function loadSnaps(){
  try{ const a = JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); return Array.isArray(a) ? a : []; }
  catch(e){ return []; }
}
/* 同步版留底：save() 里调用，从「还没被覆盖的旧 localStorage 值」抓一份 */
function syncSnapFromRaw(raw, reason){
  if(!raw) return;
  let old; try{ old = JSON.parse(raw); }catch(e){ return; }
  const id = old.current && old.current[old.server];
  const d = old.data && old.data[id];
  if(!d || !Array.isArray(d.tw) || !d.tw.length) return;
  const sc = dataScale(d);
  if(sc <= 0) return;
  const arr = loadSnaps();
  if(arr.length && arr[0].scale === sc && arr[0].reason === reason) return;
  arr.unshift({ts:Date.now(), reason:reason, scale:sc, tw:d.tw.length,
               logs:(d.logs || []).length, account:'', data:'J1.' + JSON.stringify(d)});
  while(arr.length > SNAP_MAX) arr.pop();
  try{ localStorage.setItem(SNAP_KEY, JSON.stringify(arr)); }catch(e){}
}
async function saveSnapshot(reason){
  const d = curData(); if(!d) return;
  const sc = dataScale(d);
  if(sc <= 0) return;                       /* 空数据不值得留底 */
  let raw;
  try{ raw = 'Z1.' + b64urlEncode(await deflateRawBytes(JSON.stringify(d))); }
  catch(e){ raw = 'J1.' + JSON.stringify(d); }
  const arr = loadSnaps();
  arr.unshift({ts:Date.now(), reason:reason || '云端覆盖前', scale:sc,
               tw:(d.tw || []).length, logs:(d.logs || []).length,
               account:acctInfo() ? acctInfo().name : '', data:raw});
  const out = [];
  arr.forEach(function(s){
    if(out.length && out[out.length-1].scale === s.scale && out[out.length-1].reason === s.reason) return;
    out.push(s);
  });
  while(out.length > SNAP_MAX) out.pop();
  try{ localStorage.setItem(SNAP_KEY, JSON.stringify(out)); }
  catch(e){ try{ localStorage.setItem(SNAP_KEY, JSON.stringify(out.slice(0,2))); }catch(e2){} }
}
async function snapData(s){
  const t = String(s.data || '');
  if(t.indexOf('Z1.') === 0) return JSON.parse(await inflateRawText(b64urlDecode(t.slice(3))));
  return JSON.parse(t.slice(3));
}
/* 扫描本机 localStorage 里其它可能留着旧数据的存档，供数据救援 */
function scanLocalArchives(){
  const skip = {}; skip[SNAP_KEY]=1; skip[SYNC_CFG_KEY]=1; skip[SYNC_STATE_KEY]=1;
  const out = [];
  const curId = S.current ? S.current[S.server] : '';
  const collect = function(k, o){
    if(!o || typeof o !== 'object') return;
    if(Array.isArray(o.tw)){
      out.push({label:k, scale:dataScale(o), tw:o.tw.length,
                logs:(o.logs||[]).length, obj:o});
    }else if(o.data && typeof o.data === 'object'){
      Object.keys(o.data).forEach(function(id){
        const x = o.data[id];
        if(x && Array.isArray(x.tw) && id !== curId){   /* 当前账号已是空的，跳过 */
          const a = (S.accounts[S.server] || []).filter(function(z){ return z.id === id; })[0];
          out.push({label:(a ? a.name : id), scale:dataScale(x), tw:x.tw.length,
                    logs:(x.logs||[]).length, obj:x});
        }
      });
    }
  };
  try{
    for(let i=0; i<localStorage.length; i++){
      const k = localStorage.key(i); if(!k || skip[k]) continue;
      let o; try{ o = JSON.parse(localStorage.getItem(k) || ''); }catch(e){ continue; }
      collect(k, o);
    }
    /* 主存档里其它账号 / 其它服务器的数据也要能救回来 */
    if(S && S.data){
      Object.keys(S.data).forEach(function(id){
        const x = S.data[id];
        if(id !== curId && x && Array.isArray(x.tw) && x.tw.length){
          const a = (S.accounts[S.server] || []).filter(function(z){ return z.id === id; })[0];
          out.push({label:(a ? a.name : id), scale:dataScale(x), tw:x.tw.length,
                    logs:(x.logs||[]).length, obj:x});
        }
      });
    }
  }catch(e){}
  const seen = {};
  return out.filter(function(x){
    if(x.scale <= 0 || seen[x.label]) return false;
    seen[x.label] = 1; return true;
  }).sort(function(a,b){ return b.scale - a.scale; }).slice(0, 8);
}
function scheduleCloudSync(){
  if(!syncBooted || syncApplying || !cloudCfgValid()) return;
  syncState.dirty = true;
  syncState.status = 'pending';
  syncState.msg = '本地有改动，等待上传';
  saveSyncState();
  /* 手动模式 / 正在等用户确认数据差异时，只记账，不自动上传 */
  if(!syncCfg.auto || pendingGuard){ renderSyncNote(); return; }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function(){ cloudPush(); }, 1800);
  renderSyncNote();
}

/* ---------- 本地存储：写入失败要出声，用量要看得见 ---------- */
let saveWarned = '';        /* 记录上次提示过的失败原因，避免同一原因反复刷屏 */
let saveDegraded = '';      /* '' 没出问题 / 'idb' 已暂存到浏览器数据库 / 'none' 连兜底都不行 */
let saveFailReason = '';    /* '' / 'full' 配额满 / 'size' 单次写不下 / 'denied' 不让写 */
let storageWarned = false;
let STORAGE_REF_LIMIT = 5 * 1024 * 1024;   /* 浏览器 localStorage 常见上限，仅作参考 */
/* 本机存储到底是谁在占：主存档、自动快照、其它设置分开算 */
function storageBreakdown(){
  const items = [];
  let total = 0;
  try{
    for(let i = 0; i < localStorage.length; i++){
      const k = localStorage.key(i);
      if(k == null) continue;
      const v = localStorage.getItem(k) || '';
      const b = new Blob([k + v]).size;
      total += b;
      items.push({k:k, bytes:b});
    }
  }catch(e){}
  const label = function(k){
    if(k === KEY) return '主存档（图鉴 / 日志 / 每日汇总）';
    if(k === SNAP_KEY) return '自动快照';
    if(k === 'honmaru_theme_v1') return '外观设置';
    if(k === SYNC_CFG_KEY) return '云同步密钥';
    if(k === SYNC_STATE_KEY) return '云同步状态';
    return k;
  };
  items.sort(function(a, b){ return b.bytes - a.bytes; });
  return {total:total, items:items.map(function(x){ return {k:x.k, label:label(x.k), bytes:x.bytes}; })};
}
function storageUsedBytes(){
  return storageBreakdown().total;
}
/* 这个浏览器到底还能吞下多少：从小往大写临时数据试 */
function probeCapacity(){
  const sizes = [64 * 1024, 256 * 1024, 1024 * 1024, 2 * 1024 * 1024, 4 * 1024 * 1024];
  let max = 0, err = '';
  for(let i = 0; i < sizes.length; i++){
    try{
      localStorage.setItem('__hk_cap__', 'x'.repeat(sizes[i]));
      localStorage.removeItem('__hk_cap__');
      max = sizes[i];
    }catch(e){
      err = (e && (e.name || e.message)) || 'Error';
      try{ localStorage.removeItem('__hk_cap__'); }catch(e2){}
      break;
    }
  }
  return {max:max, err:err};
}
function fmtBytes(n){
  if(n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
function renderStorageNote(silent){
  try{ renderStorageNoteInner(silent); }catch(e){ noteAppErr('刷新存储提示', e); }
}
function renderStorageNoteInner(silent){
  const box = $('#storageNote'), txt = $('#storageText'), btn = $('#btnStorageBackup');
  if(!box || !txt) return;
  /* 页面顶部也提醒一句：手机上看不到侧栏，只有 toast 一闪就没了 */
  const banner = $('#storeBanner'), bTxt = $('#storeBannerText');
  const showBanner = lsDead || !!saveFailReason;
  /* 已经自动改存到浏览器数据库：数据没丢，别再用红色告警吓人 */
  const idbAlive = !!(idbPromise && !idbDead);
  const soft = !lsDead && saveFailReason !== 'full' && (saveDegraded === 'idb' || (saveFailReason === 'size' && idbAlive));
  if(banner){
    banner.hidden = !showBanner;
    banner.classList.toggle('soft', soft);
    if(showBanner && bTxt){
      bTxt.textContent =
        saveFailReason === 'full' ? '⚠ 本机存储已满，这次改动没写进去'
        : saveDegraded === 'idb' ? '这次改动没写进本机，已自动改存浏览器数据库 · 不影响使用'
        : soft ? '这次改动没写进本机 · 正在改存浏览器数据库'
        : saveFailReason === 'size' ? '⚠ 本机写不进这份存档，改动没落盘'
        : saveDegraded === 'none' ? '⚠ 存不进本机，改动关掉就没了'
        : '⚠ 浏览器不让存数据，先点「处理办法」看怎么办';
    }
  }
  if(lsDead){
    box.classList.add('warn');
    txt.textContent = saveDegraded === 'idb'
      ? '⚠ 本机存储被拦 · 已改用浏览器数据库暂存'
      : (saveDegraded === 'none'
          ? '⚠ 本机存储不可用 · 数据只在当前页面'
          : '⚠ 本机存储不可用 · 改动刷新就没了');
    box.title = '点一下检测本机存储（含错误原因与建议）';
    if(btn) btn.hidden = false;
    return;
  }
  const used = storageUsedBytes();
  const cap = fmtBytes(STORAGE_REF_LIMIT);
  if(soft){
    box.classList.add('warn');
    txt.textContent = '改动已存进浏览器数据库 · 本机存档没更新';
    box.title = '点一下看详情：为什么写不进本机';
    if(btn) btn.hidden = false;
    return;
  }
  if(saveFailReason === 'full' || saveFailReason === 'size'){
    box.classList.add('warn');
    txt.textContent = saveFailReason === 'size' ? '⚠ 本机空间不够 · 这次改动没写入' : '⚠ 本机存储已满 · 这次改动没写入';
    box.title = '点一下看详情：空间被谁占了、怎么腾出来';
    if(btn) btn.hidden = false;
    return;
  }
  const near = used / STORAGE_REF_LIMIT >= 0.8;
  box.classList.toggle('warn', near);
  box.title = '点一下检测本机存储用量';
  txt.textContent = (near ? '⚠ 本地存储快满了 · 已用 ' : '数据仅保存在本机浏览器 · 已用 ') +
                    fmtBytes(used) + ' / 约 ' + cap + (near ? '，建议导出备份' : '');
  if(btn) btn.hidden = !near;
  if(near && !silent && !storageWarned){
    storageWarned = true;
    toast('本地存储接近上限，建议导出一次 JSON 备份', true);
  }
  if(!near) storageWarned = false;
}
/* ---------- 本机存储检测：出了问题至少能看到卡在哪一步 ---------- */
function storageDiagLines(cap){
  const lines = [];
  const bd = storageBreakdown();
  lines.push('网址：' + location.href.replace(/[?#].*$/, ''));
  lines.push('浏览器：' + (navigator.userAgent || '未知'));
  const writeBlocked = !!saveFailReason;
  lines.push('本机存储：' + (lsDead ? '读不到（被浏览器挡了）' : (writeBlocked ? '读得到，但写不进' : '读写正常')));
  if(lsErrName) lines.push('  错误：' + lsErrName);
  lines.push('已用 ' + fmtBytes(bd.total) + ' / 约 ' + fmtBytes(STORAGE_REF_LIMIT));
  bd.items.slice(0, 4).forEach(function(x){ lines.push('　　' + x.label + '：' + fmtBytes(x.bytes)); });
  cap = cap || probeCapacity();
  lines.push('写入测试：' + (cap.max ? '还能写进 ' + fmtBytes(cap.max) : '连 64 KB 都写不进') + (cap.err ? '（' + cap.err + '）' : ''));
  lines.push('浏览器数据库（IndexedDB）：' +
    (idbDead ? '不可用' : (idbPromise ? '已连接' : '未检测')));
  if(appErr) lines.push('页面脚本：' + appErr);
  return lines;
}
function copyText(str, btn){
  /* 弹窗里的 toast 会被弹窗盖住，按钮上直接回一句更清楚 */
  const done = function(ok){
    if(btn){
      const old = btn.textContent;
      btn.textContent = ok ? '已复制' : '复制失败';
      setTimeout(function(){ btn.textContent = old; }, 1500);
    }else toast(ok ? '已复制，可以直接发给别人看' : '复制失败，可以手选文字', !ok);
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(str).then(function(){ done(true); }, function(){ done(fallbackCopy(str)); });
  }else done(fallbackCopy(str));
}
function fallbackCopy(str){
  const ta = document.createElement('textarea');
  ta.value = str;
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try{ ok = document.execCommand('copy'); }catch(e){ ok = false; }
  document.body.removeChild(ta);
  return ok;
}
function openStorageDiag(){
  const cap = probeCapacity();
  const lines = storageDiagLines(cap);
  const tips = [];
  const bd = storageBreakdown();
  const snapN = (function(){ try{ return loadSnaps().length; }catch(e){ return 0; } })();
  const mainIt = bd.items.filter(function(x){ return x.k === KEY; })[0];
  const mainB = mainIt ? mainIt.bytes : 0;
  const detN = dayDetailCount();
  const space = saveFailReason === 'size' || saveFailReason === 'full';
  const blocked = lsDead || saveFailReason === 'denied';
  if(space){
    if(saveFailReason === 'full'){
      tips.push('本机存储满了（浏览器一般只给 5 MB 左右），最新这次改动没写进去。');
    }else if(cap.max && mainB && cap.max >= mainB){
      tips.push('小样本能写进 ' + fmtBytes(cap.max) + '，比整份存档（' + fmtBytes(mainB) +
        '）还大，却写不进这一份——说明不是总空间不够。');
      if(appErr){
        tips.push('检测到页面脚本本身报了个错（见上面「页面脚本」那行），保存流程被它中断了，才被记成「写不进」。' +
          '这不是你清得不够干净，先「导出备份」把数据拿在手里，再把这份检测结果发给作者。');
      }else{
        tips.push('大概率是这个浏览器对「单条存档」有限制，或对这份数据做了拦截。把存档缩一缩通常就能过：先「导出备份」再压缩明细 / 清日志。');
      }
    }else{
      tips.push('不是浏览器禁止写，是余量不够：小数据还能写（见上面的写入测试），整份存档 ' + fmtBytes(mainB) + ' 却塞不进去。');
    }
    tips.push('空间主要被这些占着：' + bd.items.slice(0, 3).map(function(x){ return x.label + ' ' + fmtBytes(x.bytes); }).join('、') + '。');
    const steps = ['先「导出备份」'];
    if(snapN) steps.push('清掉 ' + snapN + ' 份自动快照');
    if(detN) steps.push('压缩每日明细（' + fmtNum(detN) + ' 条，只留每天的涨跌）');
    steps.push('去「日志」页清一清很早的日志——清空后每日统计照样有数');
    tips.push('腾空间按这个顺序（每步做完都可以回来再存一次）：' +
      steps.map(function(t, i){ return '①②③④⑤'.charAt(i) + ' ' + t; }).join('；') + '。');
  }else if(blocked){
    tips.push('这个浏览器不让网页往本机写数据，所以每次改动都存不下来。常见原因：无痕 / 隐私窗口、关掉了「网站数据 / Cookie」、开着省流 / 极速模式，或者是从微信、QQ 等聊天里直接点开的应用内窗口。');
    if(appErr) tips.push('另外页面脚本也报了个错：' + appErr + '。');
    tips.push('先把数据搬出去（哪步能成就行）：① 点「导出备份」——手机上会弹系统分享，直接发到微信「文件传输助手」或存进文件；② 换手机自带浏览器打开同一个网址，再用「📤 导入」还原；③ 也可以用「☁ 云同步」，两台设备填同一个密钥就会自动互通。');
    tips.push(saveDegraded === 'idb'
      ? '现在已退一步用浏览器数据库暂存：同一个浏览器关掉再开还在，换浏览器或清理数据会一起没了。'
      : '浏览器数据库也写不进去，改动只在这个页面里，关掉或刷新就没了——先搬数据。');
  }else{
    tips.push('读写正常，已用 ' + fmtBytes(bd.total) + ' / 约 ' + fmtBytes(STORAGE_REF_LIMIT) + '。');
    if(bd.total / STORAGE_REF_LIMIT >= 0.8) tips.push('快满了：建议先「导出备份」，再清一清很早的日志。');
    if(appErr) tips.push('页面脚本报过一次错：' + appErr + '。存档本身没受影响，把这份结果发给作者就能定位。');
  }
  tips.push('数据只存在这个浏览器里，不会自己跨设备。换手机 / 换浏览器要带走，就用「📥 导出」→「📤 导入」，或者配一次「☁ 云同步」（两台设备填同一个密钥，改动自动互通）。');
  const acts = [];
  acts.push({text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }});
  if(snapN) acts.push({text:'清理快照', cls:'btn', onClick:function(){ closeModal(); clearSnapsQuick(); }});
  if(detN) acts.push({text:'压缩每日明细', cls:'btn', onClick:function(){ closeModal(); compressDayDetail(); }});
  acts.push({text:'复制检测结果', cls:'btn', onClick:function(){ copyText(lines.join('\n') + '\n\n' + tips.join('\n'), this); }});
  acts.push({text:'关闭', cls:'btn primary', onClick:closeModal});
  openModal({
    title: '本机存储检测',
    sub: lsDead ? '读不到存档' : (space ? (appErr ? '脚本报错 · 不是空间' : '空间不够') : (blocked ? '写不进本机' : '正常')),
    body: '<div class="stg-box">' +
        '<div class="stg-lines">' + lines.map(function(l){
          return '<div class="stg-l">' + esc(l).replace(/^(\s+)/, '&nbsp;&nbsp;&nbsp;') + '</div>';
        }).join('') + '</div>' +
        '<div class="stg-tips">' + tips.map(function(t){ return '<p>' + esc(t) + '</p>'; }).join('') + '</div>' +
      '</div>',
    actions: acts
  });
}
/* 每日明细（「查看」里的逐条时间）有多少条 */
function dayDetailCount(){
  const d = curData();
  if(!d || !d.dayAgg) return 0;
  let n = 0;
  Object.keys(d.dayAgg).forEach(function(k){
    const a = d.dayAgg[k];
    if(a && Array.isArray(a.l)) n += a.l.length;
  });
  return n;
}
/* 极限瘦身：删掉每日明细，只留每天的涨跌合计 */
function compressDayDetail(){
  const n = dayDetailCount();
  if(!n){ toast('没有可压缩的明细'); return; }
  const before = storageBreakdown().total;
  openModal({
    title: '压缩每日明细',
    sub: n + ' 条 · 只留每天的涨跌',
    body: '<p class="muted" style="margin:0;font-size:12px;line-height:1.9;">' +
      '每日统计里点「查看」看到的逐条时间会被清掉，<b>每天的涨跌合计、条数、起止值全都还在</b>。' +
      '日志页不受影响；之前已经归档的日子才动，最近的日志还在。<br>建议先「导出备份」再压缩。</p>',
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }},
      {text:'压缩', cls:'btn primary', onClick:function(){
        const d = curData();
        let done = 0;
        if(d && d.dayAgg){
          Object.keys(d.dayAgg).forEach(function(k){
            const a = d.dayAgg[k];
            if(a && Array.isArray(a.l)){ done += a.l.length; delete a.l; }
          });
        }
        closeModal();
        const ok = save();
        const freed = Math.max(0, before - storageBreakdown().total);
        const said = '已压缩 ' + fmtNum(done) + ' 条明细，腾出约 ' + fmtBytes(freed);
        renderAll();
        /* 保存失败时会先弹一句「存不进」，等它过去再说压缩结果，免得互相盖掉 */
        if(ok) toast(said);
        else setTimeout(function(){ toast(said + '，但还是没写进去——再清一清日志', true); }, 2400);
      }}
    ]
  });
}
/* 清掉自动快照腾空间（只是备份，不动当前图鉴 / 日志） */
function clearSnapsQuick(){
  const n = (function(){ try{ return loadSnaps().length; }catch(e){ return 0; } })();
  if(!n){ toast('没有自动快照可清'); return; }
  const bd = storageBreakdown();
  const it = bd.items.filter(function(x){ return x.k === SNAP_KEY; })[0];
  const size = it ? fmtBytes(it.bytes) : '';
  openModal({
    title: '清理自动快照',
    sub: n + ' 份 · 约 ' + size,
    body: '<p class="muted" style="margin:0;font-size:12px;line-height:1.9;">快照是「数据骤减 / 清空日志」前自动留的备份，用来反悔。' +
      '删掉它们不会动现在的图鉴、日志、每日统计。<b>但如果之前误删过东西，就靠它们找回</b>——建议先「导出备份」再清。</p>',
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }},
      {text:'清掉 ' + n + ' 份', cls:'btn primary', onClick:function(){
        try{ localStorage.removeItem(SNAP_KEY); }catch(e){}
        closeModal();
        toast('已清掉 ' + n + ' 份快照，腾出约 ' + size);
        const ok = save();          /* 再试一次写入 */
        renderStorageNote();
        if(ok) toast('空间腾出来了，已正常保存');
      }}
    ]
  });
}
let lastSavedScale = 0;
let skipShrinkSnap = false;   /* 主动清日志时不必再留一份「数据骤减」快照（清空前已手动留过） */
function save(){
  let json = '';
  let nowScale = 0;
  /* ①② 先准备好要写的东西。这一段出岔子只影响每日汇总 / 快照，
     不能让「这次的改动到底存没存下来」跟着一起失败。 */
  try{
    const cd = curData();
    if(cd) archiveDays(cd);                     /* 今天之前的变动，顺手存成每日汇总 */
  }catch(e){ noteAppErr('归档每日汇总', e); }
  try{
    if(S) S.savedAt = Date.now();               /* 给两份存档（本机 / 浏览器数据库）比新旧用 */
    json = JSON.stringify(S);
  }catch(e){ noteAppErr('打包存档', e); }
  if(!json) return false;                       /* 连存档都拼不出来，别往下写 */

  let raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e0){}   /* 读都读不到时也别耽误下面的兜底 */
  try{ nowScale = storeScale(); }catch(e){}
  try{
    if(!syncApplying && !skipShrinkSnap && lastSavedScale > 0 && nowScale && nowScale < lastSavedScale * 0.5){
      syncSnapFromRaw(raw, '数据骤减前');        /* 云端覆盖 / 误导入空文件都能留底 */
    }
  }catch(e){ noteAppErr('留快照', e); }

  /* ③ 真正落盘。只有这一句失败，才算「本机写不进」。 */
  let werr = null;
  try{ localStorage.setItem(KEY, json); }catch(e){ werr = e; }
  if(!werr){
    if(nowScale) lastSavedScale = nowScale;
    saveWarned = '';
    saveDegraded = '';
    saveFailReason = '';
    lsErrName = '';
    try{ renderStorageNote(); }catch(e){ noteAppErr('刷新存储提示', e); }
    try{ scheduleCloudSync(); }catch(e){ noteAppErr('云同步', e); }
    try{ scheduleGhBackup(); }catch(e){ noteAppErr('GitHub 冷备', e); }
    return true;                                /* 存进去了：哪怕提示没刷新出来，也算成功 */
  }

  /* ④ 真的没写进去，才按存储问题处理 */
  const e = werr;
  const quota = !!e && (e.name === 'QuotaExceededError' ||
                        e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
                        e.code === 22 || e.code === 1014);
  const why = quota ? 'quota' : 'denied';
  lsErrName = (e && (e.name || '')) || lsErrName;
  /* 有些安卓浏览器「写不下这么大的存档」也报 SecurityError。
     小数据还能写 → 不是不让写，是空间 / 单条容量不够，别冤枉成隐私模式 */
  const smallOk = !quota && !lsDead && (function(){
    try{
      localStorage.setItem('__hk_cap__', 'x'.repeat(65536));
      localStorage.removeItem('__hk_cap__');
      return true;
    }catch(e2){ return false; }
  })();
  /* 失败原因单独记：配额满 / 单次写不下 / 根本不让写。兜底情况另记 */
  saveFailReason = quota ? 'full' : (smallOk ? 'size' : 'denied');
  /* 已经稳在「浏览器数据库」上就别来回改状态，免得每次都重弹一遍提示 */
  if(saveFailReason === 'denied' && saveDegraded !== 'idb') saveDegraded = 'local';
  try{ renderStorageNote(true); }catch(e2){ noteAppErr('刷新存储提示', e2); }
  /* 写不进本机：退一步存进浏览器数据库，至少同一个浏览器关掉再开还在 */
  if(json && !quota) mirrorToIDB(json);
  if(saveWarned !== why){
    saveWarned = why;
    toast(quota ? '存不进本机：空间满了 · 先导出备份再清理'
      : smallOk ? '存不进本机：空间放不下这次改动 · 先备份再清理'
      : '存不进本机：已临时留着，看页面顶部的提示', true);
  }
  return false;
}
/* localStorage 被拦时，从浏览器数据库里把上次的存档捞回来 */
let idbBootDone = false, pendingIDBJson = '';
function idbReadyToMirror(){
  idbBootDone = true;
  if(pendingIDBJson){ const j = pendingIDBJson; pendingIDBJson = ''; mirrorToIDB(j); }
}
function restoreFromIDB(){
  idbGet('raw').then(function(raw){
    if(!raw){ idbReadyToMirror(); return; }
    let p; try{ p = JSON.parse(raw); }catch(e){ idbReadyToMirror(); return; }
    if(!p || !p.accounts || !p.data){ idbReadyToMirror(); return; }
    const idbTs = Number(p.savedAt) || 0;
    const curTs = bootSavedAt || 0;      /* 用启动时读到的，别用刚被 save() 刷成 now 的内存值 */
    /* 只认「本机真的没有存档」；「没有日志」不等于没数据——老用户可能只是没记过变动 */
    const blank = lsBootEmpty;
    /* 只在两种情况下采用库里的：本机是空白的，或者库里的明显更新
       （写不进本机时会走后者——不然刷新后读回旧存档，新改动看着就丢了） */
    if(!blank && !(idbTs > curTs)){ idbReadyToMirror(); return; }
    Object.keys(p.data).forEach(function(k){ p.data[k] = normalize(p.data[k]); });
    S = p;
    saveDegraded = 'idb';
    idbBootDone = true;            /* 恢复的就是库里那份，不用再写回去 */
    pendingIDBJson = '';
    renderAll();
    renderStorageNote();
    toast(blank ? '本机存储被浏览器拦了，已从浏览器数据库把上次的存档捞回来'
                : '本机存不进新改动，已改用浏览器数据库里更新的那份');
  }, function(){ idbReadyToMirror(); });
}
/* localStorage 被拦时把存档镜像进 IndexedDB（同一浏览器有效，换浏览器/清数据照样没有） */
function mirrorToIDB(json){
  if(!idbBootDone){ pendingIDBJson = json; return; }   /* 还在启动恢复，别拿空账号把库覆盖了 */
  idbSet('raw', json).then(function(){
    if(saveDegraded !== 'idb'){
      saveDegraded = 'idb';
      renderStorageNote(true);
      toast('已暂存到浏览器数据库 · 记得导出备份', true);
    }
  }, function(){
    if(saveDegraded !== 'none'){
      saveDegraded = 'none';
      renderStorageNote(true);
    }
  });
}
let lsBootEmpty = false;   /* 启动时 localStorage 里没有存档（新账号 / 读不到） */
let bootSavedAt = 0;       /* 启动时读到的存档时间：跟浏览器数据库里的那份比新旧，用这个而不是刚改过的内存值 */
function load(){
  let raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e){}
  lsBootEmpty = !raw;
  if(raw){
    try{
      const p = JSON.parse(raw);
      if(p && p.accounts && p.data){
        Object.keys(p.data).forEach(function(k){ p.data[k] = normalize(p.data[k]); });
        bootSavedAt = Number(p.savedAt) || 0;
        return p;
      }
    }catch(e){}
  }
  const id = uid();
  return {
    server:'日服',
    accounts:{'日服':[{id:id, name:'本丸一号'}], '国服':[]},
    current:{'日服':id, '国服':null},
    data:{[id]: seedData()},
    feedback:[]
  };
}
/* DOM 查询工具先初始化：下面 load()/save() 会立刻执行，存储状态渲染也要用 */
const $ = function(s){ return document.querySelector(s); };
const $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
/* 注意：拆分多文件后函数声明不再跨文件提升，S = load(); save(); 移到 boot.js（全部模块加载完后）执行 */

function acctInfo(){
  const list = S.accounts[S.server] || [];
  return list.find(function(a){ return a.id === S.current[S.server]; }) || null;
}
function curData(){
  const a = acctInfo();
  if(!a) return null;
  if(!S.data[a.id]) S.data[a.id] = blankData();
  return S.data[a.id];
}

/* =========================================================
   工具
   ========================================================= */
function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function clampNum(v, min, max, dft){
  const n = parseInt(v, 10);
  if(isNaN(n)) return dft;
  return Math.max(min, Math.min(max, n));
}
function clampFloat(v, min, max, dft){
  const n = parseFloat(v);
  if(isNaN(n)) return dft;
  return Math.max(min, Math.min(max, n));
}
function fmtNum(n){
  n = Number(n) || 0;
  return n.toLocaleString('en-US');
}
function fmtDate(d){
  const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), dd = String(d.getDate()).padStart(2,'0');
  return y + '-' + m + '-' + dd;
}
function cnDate(d){
  return d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日 · ' + WEEK[(d.getDay()+6)%7];
}
function toast(msg, isErr, ms){
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast on' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ t.className = 'toast' + (isErr ? ' err' : ''); }, ms || 2200);
}

/* =========================================================
   外观：淡粉 / 浅绿 / 淡紫 × 日间 / 夜间
   ========================================================= */
const THEME_KEY = 'honmaru_theme_v1';
const THEMES = ['pink', 'green', 'purple'];
function themeState(){
  let o = {};
  try{ o = JSON.parse(localStorage.getItem(THEME_KEY) || '{}') || {}; }catch(e){}
  return {
    theme: THEMES.indexOf(o.theme) >= 0 ? o.theme : 'pink',
    dark: o.dark ? 1 : 0
  };
}
function applyTheme(t){
  const root = document.documentElement;
  root.setAttribute('data-theme', t.theme);
  if(t.dark) root.setAttribute('data-dark', '1');
  else root.removeAttribute('data-dark');
  try{ localStorage.setItem(THEME_KEY, JSON.stringify(t)); }catch(e){}
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta){
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if(bg) meta.setAttribute('content', bg);
  }
  syncThemeUI();
}
function setTheme(patch){
  const t = themeState();
  applyTheme({ theme: patch.theme || t.theme, dark: ('dark' in patch ? patch.dark : t.dark) });
}
function syncThemeUI(){
  const t = themeState();
  Array.prototype.forEach.call(document.querySelectorAll('[data-theme-set]'), function(b){
    b.classList.toggle('on', b.dataset.themeSet === t.theme);
  });
  const d = $('#btnDarkMode');
  if(d){
    d.classList.toggle('on', !!t.dark);
    d.textContent = t.dark ? '☀ 日间' : '🌙 夜间';
    d.title = t.dark ? '切回日间模式' : '切到夜间模式';
  }
}

/* =========================================================
   侧栏 / 账号
   ========================================================= */
function renderSidebar(){
  updateLockBtn();
  $$('.server-btn').forEach(function(b){ b.classList.toggle('active', b.dataset.server === S.server); });
  const list = S.accounts[S.server] || [];
  const sel = $('#acctSelect');
  if(!list.length){
    sel.innerHTML = '<option value="">暂无账号，请先新建</option>';
    sel.disabled = true;
  }else{
    sel.disabled = false;
    sel.innerHTML = list.map(function(a){
      return '<option value="'+a.id+'"'+(a.id===S.current[S.server]?' selected':'')+'>'+esc(a.name)+'</option>';
    }).join('');
  }
  const d = curData();
  const kw = d ? d.tw.filter(function(x){ return x.k === 1; }).length : 0;
  const openN = d ? d.tw.filter(function(x){ return isOpen(x.no); }).length : 0;
  $('#menuCount').textContent = kw + '/' + openN;
  const mc = $('#menuLogCount');
  if(mc) mc.textContent = String(d && Array.isArray(d.logs) ? d.logs.length : 0);
  $('#pageSub').textContent = S.server + ' · ' + (acctInfo() ? acctInfo().name : '未选择账号');
  renderFoot();
  renderSyncNote();
}
/* 底部页脚的刀帐振数跟着当前账号走，增删刀后同步更新 */
function renderFoot(){
  const el = $('#footLine');
  if(!el) return;
  const d = curData();
  const n = d ? d.tw.length : 0;
  el.textContent = '刀剑乱舞管家 · 本地离线版 · 刀帐 ' + (d ? n + ' 振' : '— 振') +
                   '（随游戏更新增补） · 数据来自你的本丸表格';
}
function switchServer(sv){
  S.server = sv;
  save(); renderSidebar(); renderAll();
}
function addAccount(){
  const name = ($('#acctName').value || '').trim();
  if(!name){ toast('请先输入账号名', true); $('#acctName').focus(); return; }
  const list = S.accounts[S.server] || (S.accounts[S.server] = []);
  if(list.some(function(a){ return a.name === name; })){ toast('该账号名已存在', true); return; }
  const id = uid();
  list.push({id:id, name:name});
  S.data[id] = blankData();
  S.current[S.server] = id;
  $('#acctName').value = '';
  save(); renderSidebar(); renderAll();
  /* 手机端侧栏会挡住新账号的空图鉴，建完就收起来 */
  $('#sidebar').classList.remove('open');
  $('#scrim').classList.remove('on');
  toast('已新建账号「' + name + '」');
}
function renameAccount(){
  const a = acctInfo();
  if(!a){ toast('当前没有可修改的账号', true); return; }
  openModal({
    title:'修改本丸名',
    sub:'只改名字，图鉴、资源、活动与变动记录都不受影响。',
    body:'<label class="fld"><span>本丸名</span>' +
         '<input class="input" id="rnName" maxlength="12" value="' + esc(a.name) + '" placeholder="例如：本丸一号"></label>' +
         '<p class="muted" style="margin:8px 0 0;font-size:11px;">最多 12 个字，同一个服务器下不能重名。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){
        const inp = $('#rnName');
        const name = (inp.value || '').trim();
        if(!name){ toast('本丸名不能为空', true); inp.focus(); return; }
        if(name === a.name){ closeModal(); return; }
        const dup = (S.accounts[S.server] || []).some(function(x){ return x.id !== a.id && x.name === name; });
        if(dup){ toast('这个本丸名已经用过了', true); inp.focus(); return; }
        a.name = name;
        save(); closeModal(); renderSidebar(); renderAll();
        toast('本丸名已改为「' + name + '」');
      }}
    ]
  });
  setTimeout(function(){
    const inp = $('#rnName');
    if(inp){ inp.focus(); inp.select(); }
    inp && inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); const ok = document.querySelector('#modalRoot .btn.primary'); if(ok) ok.click(); } });
  }, 60);
}
function delAccount(){
  const a = acctInfo();
  if(!a){ toast('当前没有可删除的账号', true); return; }
  openModal({
    title:'删除账号',
    sub:'账号「' + a.name + '」的图鉴、资源与记录都会被一并删除，且无法恢复。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;">如果只是想换一个名字，可以新建一个账号后导入之前「📥 导出」的备份文件。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确认删除', cls:'btn primary', onClick:function(){
        const list = S.accounts[S.server];
        S.accounts[S.server] = list.filter(function(x){ return x.id !== a.id; });
        delete S.data[a.id];
        S.current[S.server] = S.accounts[S.server][0] ? S.accounts[S.server][0].id : null;
        save(); closeModal(); renderSidebar(); renderAll();
        toast('账号已删除');
      }}
    ]
  });
}

