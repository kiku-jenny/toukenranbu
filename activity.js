/* =========================================================
   修改一条日志
   改的是「这条记录的结果值（to）」。如果该字段后面没有更新的记录，
   说明它就是当前值的来源，保存时顺手写回图鉴 / 资源记录；
   后面还有更新的记录时只改这一段历史，当前数据不动。
   图鉴、每日统计、资源统计都按改后的数据 / 日志重算。
   ========================================================= */
function logIsLatestField(l, c){
  const d = curData();
  if(!d) return false;
  return !(d.logs || []).some(function(x){
    if(x.id === l.id || x.ts <= l.ts) return false;
    if(l.kind === 'res'){
      if(x.kind !== 'res') return false;
      return (x.changes || []).some(function(y){ return y.f === 'res' && y.key === c.key; });
    }
    if(String(x.no) !== String(l.no)) return false;
    return (x.changes || []).some(function(y){
      if(y.f === c.f) return true;
      /* 乱舞的两种写法（合成一条的 ranbu / 老日志的 r + rp）算同一个字段 */
      if(c.f === 'ranbu' && (y.f === 'r' || y.f === 'rp')) return true;
      if((c.f === 'r' || c.f === 'rp') && y.f === 'ranbu') return true;
      return false;
    });
  });
}
function logEditMeta(c){
  if(c.f === 'res') return {label: resItemOf(c.key).name, kind:'num', min:0, max:RES_MAX};
  if(c.f === 'lv') return {label:'等级', kind:'num', min:1, max:199};
  if(c.f === 'exp') return {label:'经验', kind:'num', min:0, max:RES_MAX};
  if(c.f === 'r') return {label:'乱舞等级', kind:'num', min:1, max:10};
  if(c.f === 'rp') return {label:'乱舞进度', kind:'num', min:0, max:999};
  if(c.f === 'fl') return {label:'花数', kind:'num', min:0, max:6};
  if(c.f === 'own') return {label:'拥有状态', kind:'select', opts:[{v:0,t:'未拥有'},{v:1,t:'已拥有'}]};
  if(c.f === 'k') return {label:'极化', kind:'select', opts:[{v:0,t:'普'},{v:1,t:'极'}]};
  if(c.f === 'type') return {label:'刀种', kind:'select', opts:TYPES.map(function(t){ return {v:t, t:t}; })};
  if(c.f === 'name') return {label:'名称', kind:'text'};
  if(c.f === 'src') return {label:'获取方式', kind:'text'};
  return null;
}
function logEditForm(l){
  const chs = l.changes || [];
  const oldTxt = function(c){
    if(c.f === 'ranbu'){
      const r = Number(c.r) || 1, r2 = Number(c.r2) || r;
      const rp = Number(c.rp) || 0, rp2 = Number(c.rp2) || 0;
      return '原 乱舞 ' + r + ' ' + (r >= RB_MAX() ? 'MAX' : rp) + ' → ' + r2 + ' ' + (r2 >= RB_MAX() ? 'MAX' : rp2);
    }
    if(c.f === 'res') return '原 ' + fmtNum(c.from) + ' → ' + fmtNum(c.to);
    return '原 ' + logVal(c.f, c.from) + ' → ' + logVal(c.f, c.to);
  };
  return chs.map(function(c, i){
    if(c.f === 'roster'){
      return '<div class="le-row"><span class="le-k">刀帐</span><span class="le-old">' +
        c.from + ' → ' + c.to + ' · 随新增 / 删除变动，不能改</span></div>';
    }
    if(c.f === 'plv'){
      return '<div class="le-row"><span class="le-k">极化等级</span><span class="le-old">Lv ' +
        (Number(c.from) || 0) + ' → Lv ' + (Number(c.to) || 0) + ' · 由经验换算，改经验即可</span></div>';
    }
    if(c.f === 'ranbu'){
      const r2 = Number(c.r2) || Number(c.r) || 1;
      const rp2 = (c.rp2 === undefined || c.rp2 === null) ? 0 : Number(c.rp2);
      return '<div class="le-row">' +
        '<span class="le-k">乱舞</span>' +
        '<label class="le-in2"><span>等级</span><input class="input" type="number" inputmode="numeric" min="1" max="'+RB_MAX()+'" id="le_' + i + '_r" value="' + r2 + '"></label>' +
        '<label class="le-in2"><span>进度</span><input class="input" type="number" inputmode="numeric" min="0" max="999" id="le_' + i + '_rp" value="' + rp2 + '"></label>' +
        '<span class="le-old">' + esc(oldTxt(c)) + '</span>' +
      '</div>';
    }
    const meta = logEditMeta(c);
    if(!meta) return '';
    if(meta.kind === 'select'){
      return '<div class="le-row">' +
        '<span class="le-k">' + meta.label + '</span>' +
        '<select class="input le-in" id="le_' + i + '">' +
          meta.opts.map(function(o){
            return '<option value="' + esc(o.v) + '"' + (String(o.v) === String(c.to) ? ' selected' : '') + '>' + esc(o.t) + '</option>';
          }).join('') +
        '</select>' +
        '<span class="le-old">' + esc(oldTxt(c)) + '</span>' +
      '</div>';
    }
    if(meta.kind === 'text'){
      return '<div class="le-row">' +
        '<span class="le-k">' + meta.label + '</span>' +
        '<input class="input le-in" type="text" id="le_' + i + '" value="' + esc(String(c.to === undefined ? '' : c.to)) + '">' +
        '<span class="le-old">' + esc(oldTxt(c)) + '</span>' +
      '</div>';
    }
    return '<div class="le-row">' +
      '<span class="le-k">' + meta.label + '</span>' +
      '<input class="input le-in" type="number" inputmode="numeric" min="' + meta.min + '" max="' + meta.max + '" id="le_' + i + '" value="' + esc(String(c.to)) + '">' +
      '<span class="le-old">' + esc(oldTxt(c)) + '</span>' +
    '</div>';
  }).join('');
}
function openLogEdit(id){
  const d = curData();
  const l = (d && d.logs || []).filter(function(x){ return x.id === id; })[0];
  if(!d || !l){ toast('这条日志已经不在了', true); return; }
  if(l.kind === 'new' || l.kind === 'del'){ toast('新增 / 删除记录没有可改的数值', true); return; }
  if(l.kind !== 'res' && !rowOf(l.no)){ toast('这一振已经不在图鉴里了', true); return; }
  const chs = (l.changes || []).filter(function(c){ return c.f !== 'roster' && c.f !== 'plv'; });
  /* 资源日志每天对应一条记录，改哪天就写哪天，一律算「会同步」 */
  const syncN = l.kind === 'res' ? chs.length : chs.filter(function(c){ return logIsLatestField(l, c); }).length;
  const sub = l.kind === 'res'
    ? '资源记录 · ' + (l.date || fmtDate(new Date(l.ts)))
    : '「' + (l.name || ('No.' + l.no)) + '」· ' + fmtTime(l.ts);
  const tip = syncN
    ? '<p class="le-tip">保存后：' +
      (syncN === chs.length
        ? '这是<b>该字段最新的一条记录</b>，图鉴 / 资源里的当前值会改成新值。'
        : '其中 ' + syncN + ' 项是最新记录，图鉴 / 资源里的当前值会一起改；其余字段后面还有更新的记录，只改这一段。') +
      '下一条同类记录的起点跟着接上，每日统计与各处合计按新值重算。</p>'
    : '<p class="le-tip">后面还有更新的记录，保存后<b>只改这一段历史</b>，当前值不动；下一条同类记录的起点接到新值上，统计按新值重算。</p>';
  openModal({
    title: '修改这条日志',
    sub: esc(sub),
    body: '<div class="le-form">' + logEditForm(l) + '</div>' + tip,
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存修改', cls:'btn primary', onClick:function(){ saveLogEdit(id); }}
    ]
  });
}
function applyLogFieldToRow(row, c){
  if(!row) return;
  if(c.f === 'lv') row.lv = clampNum(c.to, 1, 199, row.lv);
  else if(c.f === 'exp') row.exp = clampFloat(c.to, 0, RES_MAX, row.exp);
  else if(c.f === 'ranbu'){ row.r = clampNum(c.r2, 1, RB_MAX(), row.r); row.rp = clampNum(c.rp2, 0, 999, row.rp || 0); }
  else if(c.f === 'r') row.r = clampNum(c.to, 1, RB_MAX(), row.r);
  else if(c.f === 'rp') row.rp = clampNum(c.to, 0, 999, row.rp || 0);
  else if(c.f === 'own') row.own = Number(c.to) === 0 ? 0 : 1;
  else if(c.f === 'k') row.k = Number(c.to) === 1 ? 1 : 0;
  else if(c.f === 'type') row.type = TYPES.indexOf(c.to) >= 0 ? c.to : row.type;
  else if(c.f === 'name') row.name = String(c.to || '').slice(0, 20) || row.name;
  else if(c.f === 'src') row.src = String(c.to || '').slice(0, 24);
  else if(c.f === 'fl') row.fl = clampNum(c.to, 0, 6, row.fl || 0);
}
/* 改完一条的终点，紧随其后的下一条同字段记录起点要接上，
   不然链条会断，统计里「起始 → 现在」会和涨跌合计数对不上 */
function logRelinkNext(l, c){
  const d = curData();
  if(!d) return;
  let nx = null;
  (d.logs || []).forEach(function(x){
    if(x.id === l.id || x.ts <= l.ts) return;
    if(l.kind !== 'res' && String(x.no) !== String(l.no)) return;
    let hit = false;
    (x.changes || []).forEach(function(y){
      if(l.kind === 'res'){ if(y.f === 'res' && y.key === c.key) hit = true; return; }
      if(y.f === c.f) hit = true;
      else if(c.f === 'ranbu' && (y.f === 'r' || y.f === 'rp')) hit = true;
      else if((c.f === 'r' || c.f === 'rp') && y.f === 'ranbu') hit = true;
    });
    if(hit && (!nx || x.ts < nx.ts)) nx = x;
  });
  if(!nx) return;
  if(l.kind === 'res'){
    (nx.changes || []).forEach(function(y){
      if(y.f === 'res' && y.key === c.key) y.from = c.to;
    });
    return;
  }
  const fl = clampNum((rowOf(normNo(nx.no)) || {}).fl, 0, 6, 0);
  (nx.changes || []).forEach(function(y){
    if(c.f === 'ranbu'){
      if(y.f === 'r'){ y.from = Number(c.r2) || Number(y.from) || 1; return; }
      if(y.f === 'rp'){ y.from = Number(c.rp2) || 0; return; }
      if(y.f === 'ranbu'){
        const r = Number(c.r2) || Number(y.r) || 1;
        let rp = (c.rp2 === undefined || c.rp2 === null) ? (Number(y.rp) || 0) : Number(c.rp2);
        if(r >= RB_MAX()) rp = 0;
        y.r = r; y.rp = rp;
        y.n = r >= RB_MAX() ? 0 : (ranbuNeed(fl, r) || 0);
        y.gain = ranbuGainBetween(fl, r, rp, Number(y.r2) || r, Number(y.r2) >= RB_MAX() ? 0 : (Number(y.rp2) || 0));
      }
      return;
    }
    if(y.f === c.f) y.from = c.to;
  });
}
function saveLogEdit(id){
  const d = curData();
  if(!d) return;
  const l = (d.logs || []).filter(function(x){ return x.id === id; })[0];
  if(!l){ closeModal(); toast('这条日志已经不在了', true); return; }
  const row = l.kind === 'res' ? null : rowOf(l.no);
  const fl = row ? clampNum(row.fl, 0, 6, 0) : 0;
  const next = (l.changes || []).map(function(c, i){
    const o = Object.assign({}, c);
    if(c.f === 'roster' || c.f === 'plv') return o;
    if(c.f === 'ranbu'){
      const er = $('#le_' + i + '_r'), ep = $('#le_' + i + '_rp');
      const r2 = clampNum(er ? er.value : c.r2, 1, RB_MAX(), Number(c.r2) || 1);
      let rp2 = clampNum(ep ? ep.value : c.rp2, 0, 999, Number(c.rp2) || 0);
      if(r2 >= RB_MAX()) rp2 = 0;
      o.r2 = r2;
      o.rp2 = rp2;
      o.n2 = r2 >= RB_MAX() ? 0 : (ranbuNeed(fl, r2) || 0);
      o.gain = ranbuGainBetween(fl, clampNum(c.r, 1, RB_MAX(), 1), clampNum(c.rp, 0, 999, 0), r2, rp2);
      return o;
    }
    const el = $('#le_' + i);
    if(!el) return o;
    if(c.f === 'own') o.to = Number(el.value) === 0 ? 0 : 1;
    else if(c.f === 'k') o.to = Number(el.value) === 1 ? 1 : 0;
    else if(c.f === 'type') o.to = TYPES.indexOf(el.value) >= 0 ? el.value : c.to;
    else if(c.f === 'name') o.to = String(el.value || '').trim().slice(0, 20) || c.to;
    else if(c.f === 'src') o.to = String(el.value || '').trim().slice(0, 24);
    else if(c.f === 'exp') o.to = clampFloat(el.value, 0, RES_MAX, Number(c.to) || 0);
    else if(c.f === 'lv') o.to = clampNum(el.value, 1, 199, Number(c.to) || 1);
    else if(c.f === 'r') o.to = clampNum(el.value, 1, RB_MAX(), Number(c.to) || 1);
    else if(c.f === 'rp') o.to = clampNum(el.value, 0, 999, Number(c.to) || 0);
    else if(c.f === 'fl') o.to = clampNum(el.value, 0, 6, Number(c.to) || 0);
    else if(c.f === 'res') o.to = clampNum(el.value, 0, RES_MAX, Number(c.to) || 0);
    return o;
  });

  /* 只把「该字段最新一条」的结果写回数据，老日志回写会把当前值改退 */
  let synced = 0, missing = 0;
  next.forEach(function(c){
    if(c.f === 'roster' || c.f === 'plv') return;
    logRelinkNext(l, c);
    /* 资源按日期对号入座：每天一条记录，改哪天的日志就改哪天那条（不是「最新一条」） */
    if(l.kind === 'res'){
      const day = l.date || fmtDate(new Date(l.ts));
      const rec = (d.res || []).filter(function(x){ return x.date === day; })[0];
      if(rec && rec.vals){ rec.vals[c.key] = clampNum(c.to, 0, RES_MAX, 0); synced++; }
      else missing++;
      return;
    }
    if(!logIsLatestField(l, c)) return;
    if(!row) return;
    applyLogFieldToRow(row, c);
    synced++;
  });

  /* 列出这次真正改了什么：拿改前的 l.changes 和改后的 next 逐项比 */
  const logEdits = [];
  next.forEach(function(c, i){
    const o = (l.changes || [])[i] || {};
    if(c.f === 'ranbu'){
      if(Number(c.r2) !== Number(o.r2) || Number(c.rp2) !== Number(o.rp2)){
        logEdits.push('乱舞 ' + (Number(o.r2) || 1) + '→' + (Number(c.r2) || 1));
      }
    }else if(String(c.to) !== String(o.to)){
      logEdits.push((LOG_FIELDS[c.f] || c.f) + ' ' + logVal(c.f, o.to) + '→' + logVal(c.f, c.to));
    }
  });
  l.changes = next;
  refreshDayAgg(d, fmtDate(new Date(l.ts)));   /* 那天的每日汇总按改后的日志重算 */
  save(); closeModal();
  renderLogs(); renderCatalog(); renderStats(); renderFilters(); renderDaily(); renderResources(); renderSidebar();
  const logDetail = logEdits.length ? '\n' + logEdits.join('\n') : '';
  if(missing) toast('日志已改；有 ' + missing + ' 项没找到对应的资源记录，只改了日志' + logDetail, true, 4600);
  else if(synced) toast('日志已改，数据已同步（' + synced + ' 项）' + logDetail, false, 4600);
  else toast('日志已改（历史记录，当前数据不变）' + logDetail, false, 4600);
}

/* 单条日志删除：只删记录，不动图鉴 / 活动 / 资源数据 */
function deleteLog(id){
  const d = curData();
  if(!d) return;
  const l = (d.logs || []).filter(function(x){ return x.id === id; })[0];
  if(!l){ toast('这条日志已经不在了'); return; }
  const who = l.kind === 'res'
    ? '资源记录（' + (l.date || fmtDate(new Date(l.ts))) + '）'
    : (l.name || '这条日志');
  openModal({
    title:'删除这条日志',
    sub:'「' + who + '」的这条日志会被移除；图鉴、活动记录和资源数据都不会变动。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;line-height:1.9;">' +
      esc(logFlat(l)) + '<br><span class="muted">' + fmtTime(l.ts) + '</span></p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'删除日志', cls:'btn primary', onClick:function(){
        const before = (d.logs || []).length;
        const day = fmtDate(new Date(l.ts));
        d.logs = (d.logs || []).filter(function(x){ return x.id !== id; });
        refreshDayAgg(d, day);          /* 那天的汇总跟着少这一条 */
        save(); closeModal(); renderLogs(); renderSidebar();
        toast(before > d.logs.length ? '日志已删除' : '这条日志已不存在');
      }}
    ]
  });
}

function clearLogs(){
  const d = curData();
  if(!d) return;
  const n = (d.logs || []).length;
  if(!n){ toast('还没有日志可清空'); return; }
  const canSnap = typeof saveSnapshot === 'function';
  openModal({
    title:'清空变动记录',
    sub:'当前账号下的 ' + n + ' 条日志会被全部删掉，不能撤销。',
    body: '<div class="clr-box">' +
        '<p><b class="clr-y">保留</b>图鉴里每振的等级 / 经验 / 拥有状态 / 极化 / 乱舞，资源记录、活动记录；' +
        '每日统计的历史也另存一份：<b>每天的汇总</b>，还有每振在这天<b>逐条改了什么</b>——清完点「查看」照样看得到明细时间。</p>' +
        '<p><b class="clr-r">清掉</b>的只是变动记录页里这 ' + n + ' 条。明细会占一点本机存储，攒得太多时从最旧的日子开始只留汇总，涨跌一直保留。</p>' +
        (canSnap ? '<p class="clr-t">清空前会在本机自动留一份快照（最多 4 份，只存这台设备）。反悔了，可在「云同步 → 恢复本机数据」里找回。</p>' : '') +
      '</div>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'清空 ' + n + ' 条', cls:'btn primary', onClick:function(){
        const go = function(){
          skipShrinkSnap = true;
          archiveDays(d, {includeToday:true, force:true});   /* 连今天的汇总和明细一起留档，清完统计和「查看」都还有 */
          d.logs = [];
          d.logsClearedAt = Date.now();
          ui.logPage = 1;
          save();
          skipShrinkSnap = false;
          closeModal(); renderLogs(); renderSidebar();
          toast('变动记录已清空，图鉴与资源数据都还在');
        };
        /* 先留底再清，留底失败也照常清空（只是少了后悔药） */
        if(canSnap) Promise.resolve(saveSnapshot('清空日志前')).then(go, go);
        else go();
      }}
    ]
  });
}

/* =========================================================
   活动记录 · 掉刀计算器
   ========================================================= */
/* 花数：按 No.1 → No.130 顺序（取自公开刀帐数据），No.131 及之后由模板 fl 提供 */

let calcPickNo = 0;
/* 掉落明细排序：数量 / 时间 / 刀账 三维度 × 正反两向 = 6 档，点同一维度切方向 */
const SORT_MODES = [
  {dim:'count', dir:'desc', label:'数量多→少'},
  {dim:'count', dir:'asc',  label:'数量少→多'},
  {dim:'time',  dir:'asc',  label:'时间先→后'},
  {dim:'time',  dir:'desc', label:'时间后→先'},
  {dim:'no',    dir:'asc',  label:'编号前→后'},
  {dim:'no',    dir:'desc', label:'编号后→前'}
];
let calcSortMode = 0;      /* SORT_MODES 索引，0 = 数量多→少 */
let statDropSort = 'desc'; /* 统计弹窗「每把刀合计」排序：desc=多→少, asc=少→多（独立于主页面掉落明细） */
/* 统计弹窗：每把刀本次活动的合计振数，可按数量多→少 / 少→多切换 */
function statSwordListHTML(ses, st){
  const rows = Object.keys(st.drops).map(Number).filter(function(n){ return st.drops[n] > 0; });
  rows.sort(function(a, b){
    const d = st.drops[a] - st.drops[b];
    return statDropSort === 'desc' ? (-d || a - b) : (d || a - b);
  });
  const btnDesc = '<button class="calc-sort-btn' + (statDropSort === 'desc' ? ' active' : '') +
    '" data-statsort="desc" title="按获得振数多→少">数量多→少</button>';
  const btnAsc = '<button class="calc-sort-btn' + (statDropSort === 'asc' ? ' active' : '') +
    '" data-statsort="asc" title="按获得振数少→多">数量少→多</button>';
  let h = '<div class="st-sec"><div class="st-sec-t">🗡 每把刀本次合计 <span class="calc-sort">' +
    btnDesc + btnAsc + '</span></div>';
  if(!rows.length){
    return h + '<div class="muted" style="padding:8px 0;">还没有登记掉落</div></div>';
  }
  h += rows.map(function(no){
    return '<div class="st-sword"><span class="st-sword-no">No.' + padNo(no) + '</span>' +
      '<span class="st-sword-name">' + esc(swordName(no)) + '</span>' +
      '<span class="st-sword-cnt"><b>' + st.drops[no] + '</b> 振</span></div>';
  }).join('') + '</div>';
  return h;
}
let statActName = '';      /* 统计弹窗当前选中的活动类型名（空=跟随当前活动） */
/* 统计弹窗可选的活动类型（活动名去重，来自活动记录里的 act.name） */
function statActNames(){
  const c = calcStateOf();
  const names = [];
  (c && Array.isArray(c.acts) ? c.acts : []).forEach(function(a){
    if(a && a.name && names.indexOf(a.name) < 0) names.push(a.name);
  });
  return names;
}
/* 按活动类型汇总：同名活动下所有记录的掉落、买券合并成一个统计口径 */
function statAggregate(name){
  const c = calcStateOf();
  const daily = {}, buys = [];
  let nSes = 0;
  (c && Array.isArray(c.acts) ? c.acts : []).forEach(function(a){
    if(!a || a.name !== name) return;
    (Array.isArray(a.sessions) ? a.sessions : []).forEach(function(s){
      nSes++;
      Object.keys(s.daily || {}).forEach(function(day){
        if(!daily[day]) daily[day] = {};
        Object.keys(s.daily[day] || {}).forEach(function(no){
          const k = normNo(no), v = Number(s.daily[day][no]) || 0;
          if(k && v > 0) daily[day][k] = (daily[day][k] || 0) + v;
        });
      });
      const bs = (s.ticket && Array.isArray(s.ticket.buys)) ? s.ticket.buys : [];
      bs.forEach(function(b){ buys.push(b); });
    });
  });
  const fake = {daily:daily, ticket:{buys:buys}};
  return {
    ses: fake, st: sesStats(fake), buys: buys, nSes: nSes,
    spend: buys.reduce(function(s, b){ return s + (Number(b.cost) || 0); }, 0),
    qty: buys.reduce(function(s, b){ return s + (Number(b.q) || 0); }, 0)
  };
}
let calcFocus = false;     /* 聚焦模式：只显示当前这一条活动记录（新建后自动进入，返回回总览） */
let calcNewOpen = false;   /* 新建模式：整页表单（顶部返回 → 回总览），类型下拉选 */
let calcOpsOpen = false;   /* 已结束记录：管理操作是否展开（默认收起，防误触） */
let calcStatusTimer = null;
let calcSuggestIdx = -1;
let calcActQ = '';         /* 活动名搜索词 */
let calcActState = 'all';  /* 活动状态筛选：all | live | closed（切换面板内用） */
let calcOvState = 'live';  /* 总览状态分段：live | closed | all（默认进行中） */
let calcOvAct = '';        /* 总览活动类型筛选：空=全部，否则按活动名（act.name）过滤 */
let calcOvFilterOpen = false; /* 总览活动类型筛选面板：默认收起，点「筛选」才展开 */
let statViewAct = null, statViewSes = null; /* 统计弹窗当前查看的记录（从总览卡片点进来时指定这条） */
let calcActShowAll = false;/* 活动列表：是否展开更早的活动（默认只显最近几条） */
let recDelUnlocked = false; /* 总览卡片删除锁：默认锁定，解锁后卡片上的删除才可点；离开/切换页面自动锁回 */
const CALC_ACT_FOLD = 6;   /* 默认显示最近几条活动，其余折叠 */

/* 活动设置编辑锁：默认锁定只读，输密码才解锁编辑（密码只存本机，不随存档同步） */
let asUnlocked = false;
const AS_PW_KEY = 'honmaru_actset_pw';
function asGetPw(){ try{ return localStorage.getItem(AS_PW_KEY) || ''; }catch(e){ return ''; } }
function asSetPw(v){ try{ localStorage.setItem(AS_PW_KEY, v); }catch(e){} }
function asEnc(s){ try{ return btoa(unescape(encodeURIComponent(String(s)))); }catch(e){ return String(s); } }

function flowerOf(no){
  const x = rowOf(no);
  if(x && Number(x.fl) > 0) return Number(x.fl);
  return FLOWER[baseOf(no) - 1] || 0;
}
function flowerLabel(no){
  const f = flowerOf(no);
  return f ? f + '花' : '未知';
}
function seedCalc(){
  const acts = CALC_ACTS.map(function(n){ return {id:uid(), name:n, created:Date.now(), sessions:[]}; });
  return {acts:acts, cur:(acts[0] ? acts[0].id : ''), curS:'', boost:true, lvlSync:true};
}
function calcDayKey(dt){
  const t = dt || new Date();
  return t.getFullYear() + '-' + String(t.getMonth()+1).padStart(2,'0') + '-' + String(t.getDate()).padStart(2,'0');
}
function normCalc(c){
  if(!c || typeof c !== 'object') c = seedCalc();
  if(!Array.isArray(c.acts)) c.acts = seedCalc().acts;
  const acts = [];
  c.acts.forEach(function(a){
    if(!a || typeof a !== 'object') return;
    const act = {
      id: a.id || uid(),
      name: String(a.name || '未命名活动').slice(0, 30),
      created: Number(a.created) || Date.now(),
      sessions: []
    };
    (Array.isArray(a.sessions) ? a.sessions : []).forEach(function(s){
      if(!s || typeof s !== 'object') return;
      const daily = {};
      if(s.daily && typeof s.daily === 'object'){
        Object.keys(s.daily).forEach(function(day){
          if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
          const m = s.daily[day];
          if(!m || typeof m !== 'object') return;
          const row = {};
          Object.keys(m).forEach(function(k){
            const n = normNo(k);
            const v = clampNum(m[k], 0, 99999, 0);
            if(n && v > 0) row[String(n)] = v;
          });
          if(Object.keys(row).length) daily[day] = row;
        });
      }
      const firsts = {};
      if(s.firsts && typeof s.firsts === 'object'){
        Object.keys(s.firsts).forEach(function(k){
          const n = normNo(k);
          if(n && /^\d{4}-\d{2}-\d{2}$/.test(String(s.firsts[k]))) firsts[String(n)] = String(s.firsts[k]);
        });
      }
      act.sessions.push({
        id: s.id || uid(),
        name: String(s.name || '未命名记录').slice(0, 30),
        created: Number(s.created) || Date.now(),
        closed: Number(s.closed) || 0,
        start: /^\d{4}-\d{2}-\d{2}$/.test(String(s.start || '')) ? String(s.start) : '',
        startT: validHour(String(s.startT || '')),
        end: /^\d{4}-\d{2}-\d{2}$/.test(String(s.end || '')) ? String(s.end) : '',
        endT: validHour(String(s.endT || '')),
        koban: clampNum(s.koban, 0, RES_MAX, 0),
        resId: s.resId ? String(s.resId) : '',
        daily: daily,
        firsts: firsts,
        /* 每把刀的全部登记时间：{no: [ts1, ts2, ...]}；兼容老的单数字（转成单元素数组） */
        dtimes: (function(m){
          const o = {};
          if(m && typeof m === 'object') Object.keys(m).forEach(function(k){
            const n = normNo(k);
            if(!n) return;
            const arr = (Array.isArray(m[k]) ? m[k] : [m[k]])
              .map(function(x){ return Number(x); })
              .filter(function(x){ return x > 0; })
              .sort(function(a,b){ return a - b; });
            if(arr.length) o[String(n)] = arr;
          });
          return o;
        })(s.dtimes),
        /* 门票小判：need 是否需要门票；price 每张小判；buys 购买明细 [{q,cost,date,ts}]；ticketResId 当日合并的资源快照 */
        ticket: (function(t){
          t = (t && typeof t === 'object') ? t : {};
          return {
            need: t.need ? 1 : 0,
            price: clampNum(t.price, 0, RES_MAX, 0),
            buys: Array.isArray(t.buys) ? t.buys.filter(function(b){
              return b && Number(b.q) > 0 && Number(b.cost) >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''));
            }).map(function(b){
              return {q:clampNum(b.q,1,RES_MAX,1), cost:clampNum(b.cost,0,RES_MAX,0), date:String(b.date), ts:Number(b.ts)||Date.now(),
                      logId: b.logId ? String(b.logId) : ''};
            }) : [],
            /* 小判计算器参数：target 目标 PT / cur 当前 PT / perPt 每局 PT / daily 每日免费门票；
               没有记录过（null）时目标与当前自动带入活动 PT 的值 */
            calc: (function(c){
              if(!c || typeof c !== 'object') return null;
              return {
                target: clampNum(c.target, 0, RES_MAX, 0),
                cur: clampNum(c.cur, 0, RES_MAX, 0),
                perPt: clampNum(c.perPt, 0, RES_MAX, 0),
                daily: clampNum(c.daily, 0, 999, 3)
              };
            })(t.calc),
            ticketResId: t.ticketResId ? String(t.ticketResId) : ''
          };
        })(s.ticket),
        /* 活动 PT：target = 目标总 PT（0 回落到活动设置的总 PT）；recs = 每次记录的 {id, ts, date, pt} */
        pt: (function(p){
          p = (p && typeof p === 'object') ? p : {};
          const recs = (Array.isArray(p.recs) ? p.recs : []).map(function(r){
            if(!r || typeof r !== 'object') return null;
            const ts = Number(r.ts) || 0;
            if(!ts) return null;
            const ds = String(r.date || '');
            const date = /^\d{4}-\d{2}-\d{2}$/.test(ds) ? ds : calcDayKey(new Date(ts));
            return {id: r.id ? String(r.id) : uid(), ts: ts, date: date, pt: clampNum(r.pt, 0, RES_MAX, 0)};
          }).filter(Boolean).sort(function(a,b){ return a.ts - b.ts; });
          return {target: clampNum(p.target, 0, RES_MAX, 0), recs: recs};
        })(s.pt),
        /* 撤销快照：记录最近一次登记的 no/day 和副作用，供完整回退 */
        lastOp: (s.lastOp && typeof s.lastOp === 'object') ? {
          no: clampNum(s.lastOp.no, 0, 99999, 0),
          day: /^\d{4}-\d{2}-\d{2}$/.test(String(s.lastOp.day || '')) ? String(s.lastOp.day) : '',
          ts: Number(s.lastOp.ts) || 0,
          prevDts: (Array.isArray(s.lastOp.prevDts) ? s.lastOp.prevDts : [s.lastOp.prevDts])
            .map(function(x){ return Number(x); }).filter(function(x){ return x > 0; }),  /* 登记前的全部登记时间，撤销时恢复 */
          rb: !!s.lastOp.rb,          /* 这次是否喂了乱舞 */
          fromR: clampNum(s.lastOp.fromR, 1, RB_MAX(), 1),
          fromRp: clampNum(s.lastOp.fromRp, 0, 999, 0),
          wasFirst: !!s.lastOp.wasFirst,
          logIds: Array.isArray(s.lastOp.logIds) ? s.lastOp.logIds.map(String) : [],
          newSword: !!s.lastOp.newSword  /* 是否补录的新刀（撤销时移除） */
        } : null
      });
    });
    acts.push(act);
  });
  c.acts = acts;
  c.lvlSync = (typeof c.lvlSync === 'boolean') ? c.lvlSync : true;
  c.boost = c.lvlSync;
  if(!c.acts.some(function(a){ return a.id === c.cur; })) c.cur = c.acts.length ? c.acts[0].id : '';
  const act = c.acts.find(function(a){ return a.id === c.cur; });
  if(!act || !act.sessions.some(function(s){ return s.id === c.curS; })){
    c.curS = (act && act.sessions.length) ? act.sessions[act.sessions.length-1].id : '';
  }
  return c;
}

function calcStateOf(){
  const d = curData();
  if(!d) return null;
  if(!d.calc || !Array.isArray(d.calc.acts)) d.calc = seedCalc();
  const c = d.calc;
  if(!c.acts.some(function(a){ return a.id === c.cur; })) c.cur = c.acts.length ? c.acts[0].id : '';
  const a = c.acts.find(function(x){ return x.id === c.cur; });
  if(!a || !a.sessions.some(function(s){ return s.id === c.curS; })){
    c.curS = (a && a.sessions.length) ? a.sessions[a.sessions.length-1].id : '';
  }
  return c;
}
function curAct(){
  const c = calcStateOf();
  if(!c) return null;
  return c.acts.find(function(a){ return a.id === c.cur; }) || null;
}
function curSes(){
  const c = calcStateOf();
  const a = curAct();
  if(!c || !a) return null;
  return a.sessions.find(function(s){ return s.id === c.curS; }) || null;
}
/* 按天记录汇总成「编号 → 振数」 */
function sesDrops(ses){
  const out = {};
  const daily = (ses && ses.daily) || {};
  Object.keys(daily).forEach(function(day){
    const m = daily[day] || {};
    Object.keys(m).forEach(function(k){
      const n = normNo(k), v = Number(m[k]) || 0;
      if(n && v > 0) out[String(n)] = (out[String(n)] || 0) + v;
    });
  });
  return out;
}
function sesStats(ses){
  const drops = sesDrops(ses);
  let total = 0, kinds = 0, rare = 0;
  const byFlower = {};
  Object.keys(drops).forEach(function(k){
    const n = normNo(k), c = drops[k];
    if(c <= 0) return;
    kinds++; total += c;
    const f = flowerOf(n);
    byFlower[f || 0] = (byFlower[f || 0] || 0) + c;
    if(f >= 5) rare += c;
  });
  const daily = (ses && ses.daily) || {};
  const days = Object.keys(daily).filter(function(d){ return Object.keys(daily[d] || {}).length > 0; });
  return {total:total, kinds:kinds, rare:rare, byFlower:byFlower, drops:drops, days:days.length, dayList:days.sort()};
}
function sesTotal(ses){ return sesStats(ses).total; }
/* 登记时间：优先用本次存的精确时间 dtimes；老记录没有则从变动日志 / 登记日期兜底反推。
   返回 {ts, precise}：precise=false 表示只有日期、没有精确时分。 */
/* 把 dtimes[no] 统一成时间数组（兼容老的单数字） */
function dtsArr(v){
  return (Array.isArray(v) ? v : (v ? [v] : [])).map(function(x){
    return Number(x);
  }).filter(function(x){ return x > 0; }).sort(function(a,b){ return a - b; });
}
/* 登记时间：优先用本次存的精确时间 dtimes（可能多次），老记录则从变动日志 / 登记日期兜底。
   返回 {ts:最近, times:全部, precise}：precise=false 表示只有日期、没有精确时分。 */
function dropTimeOf(ses, no){
  if(!ses) return null;
  const dm = dtsArr(ses.dtimes && ses.dtimes[no]);
  if(dm.length){
    /* 登记几振就几条：多于振数时只取最近的 N 条 */
    const n = (((sesStats(ses) || {}).drops || {})[no]) || 0;
    const times = n > 0 && dm.length > n ? dm.slice(-n) : dm;
    return {ts:times[times.length-1], times:times, precise:true};
  }
  /* 兜底 1：从变动日志反推登记时间——只认「本次活动 + 这条记录」的登记操作。
     刀账/图鉴里改乱舞、补花数、普图获取等日志没有活动归属（act/ses 为空），
     或属于 ranbu/res/new/del 类型，都不是活动登记，必须排除，
     否则「登记几振」就会混入乱舞等操作的时间。 */
  const d = curData();
  const act = curAct();
  const dropCnt = (((sesStats(ses) || {}).drops || {})[no]) || 0;
  const fromLogs = [];
  if(d && Array.isArray(d.logs) && act && act.name && ses.name){
    d.logs.forEach(function(l){
      if(!l || String(l.no) !== String(no)) return;
      const k = l.kind || 'sword';
      if(k === 'ranbu' || k === 'res' || k === 'new' || k === 'del') return;
      if(l.act !== act.name || l.ses !== ses.name) return;   /* 严格归属：无活动/记录归属的一律不算 */
      if(Number(l.ts) > 0) fromLogs.push(Number(l.ts));
    });
  }
  if(fromLogs.length){
    fromLogs.sort(function(a,b){ return a - b; });
    /* 登记几振就几条：日志多于振数时只取最近 N 条（含登记附带的 own/fl 日志） */
    const times = dropCnt > 0 && fromLogs.length > dropCnt ? fromLogs.slice(-dropCnt) : fromLogs;
    return {ts:times[times.length-1], times:times, precise:true};
  }
  /* 兜底 2：从 daily 里找这把刀登记的日期（只有日期，无时分） */
  const days = Object.keys((ses.daily || {})).filter(function(dk){
    return (ses.daily[dk] || {})[no] > 0;
  }).sort();
  if(days.length){
    const arr = days.map(function(dk){ return new Date(dk + 'T12:00:00').getTime(); })
      .filter(function(x){ return x > 0; });
    if(arr.length) return {ts:arr[arr.length-1], times:arr, precise:false};
  }
  return null;
}
/* 登记时间显示：跨天显示「M/D HH:MM」，同一天只显示「HH:MM」，省地方 */
function dropTimeLabel(ts, precise){
  if(!ts) return '';
  const d = new Date(ts);
  if(!precise) return (d.getMonth() + 1) + '/' + d.getDate();   /* 老记录只有日期 */
  const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? (hh + ':' + mm) : ((d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm);
}
/* 排序按钮：点当前维度切到反方向，点别的维度切到该维度默认档 */
function cycleSort(dim){
  const idxs = SORT_MODES.map(function(m,i){ return m.dim === dim ? i : -1; })
    .filter(function(i){ return i >= 0; });
  if(!idxs.length) return;
  const cur = SORT_MODES[calcSortMode];
  calcSortMode = (cur && cur.dim === dim)
    ? idxs.filter(function(i){ return i !== calcSortMode; })[0]
    : idxs[0];
  renderCalc();
}
/* 点明细行的时间：弹窗列出这把刀的全部登记时间（手机没法悬停，改为点按） */
function openDropTimesModal(no){
  const ses = curSes();
  const dt = ses && dropTimeOf(ses, no);
  if(!dt){ toast('这把刀本次还没有登记时间', true); return; }
  const times = dt.times || [dt.ts];
  const cnt = ((sesStats(ses) || {}).drops || {})[no] || 0;
  const head = '🕐 ' + (dt.precise
    ? '共 ' + times.length + ' 次登记 · 最近 ' + fmtTime(dt.ts)
    : '早期记录未记具体时间，仅显示登记日期');
  const body = '<div class="dt-list">' + times.map(function(ts, i){
      return '<div class="dt-row"><span class="dt-i">' + (i + 1) + '</span>' +
        '<span class="dt-t">' + esc(dt.precise ? fmtTime(ts) : fmtDate(new Date(ts))) + '</span></div>';
    }).join('') + '</div>' +
    (dt.precise && cnt > times.length
      ? '<p class="dt-note">另有 ' + (cnt - times.length) + ' 次登记没有具体时间（早期记录）</p>' : '');
  openModal({
    title: 'No.' + padNo(no) + ' ' + swordName(no),
    sub: head, body: body,
    actions: [{text:'关闭', cls:'btn', onClick:closeModal}]
  });
}
function swordName(no){
  const x = rowOf(no);
  return x ? x.name : 'No.' + no + '（已删除）';
}
function swordType(no){
  const x = rowOf(no);
  return x ? x.type : '';
}

/* ---------- 渲染 ---------- */
function calcStatus(msg){
  const el = $('#calcStatus');
  if(!el) return;
  el.textContent = msg || '';
  clearTimeout(calcStatusTimer);
  if(msg) calcStatusTimer = setTimeout(function(){ el.textContent = ''; }, 4200);
}

/* 总览列表：把所有活动下的记录摊平，按状态分段展示，点卡片进入该记录聚焦页 */
function renderOverview(){
  const c = calcStateOf();
  if(!c) return;
  const items = [];
  c.acts.forEach(function(a){
    (a.sessions || []).forEach(function(s){
      items.push({act:a, ses:s, closed:!!s.closed, created:Number(s.created) || 0, closedAt:Number(s.closed) || 0});
    });
  });
  const nLive = items.filter(function(x){ return !x.closed; }).length;
  const nClosed = items.filter(function(x){ return x.closed; }).length;
  const setN = function(id, n){ const el = $(id); if(el) el.textContent = n; };
  setN('#ovNLive', nLive); setN('#ovNClosed', nClosed); setN('#ovNAll', items.length);
  /* 没有进行中时，若还停在 live 分段则自动落到「全部」，避免打开总览一片空白 */
  if(calcOvState === 'live' && nLive === 0 && nClosed > 0) calcOvState = 'all';
  const tabs = $('#ovTabs');
  if(tabs) tabs.querySelectorAll('[data-ovs]').forEach(function(b){ b.classList.toggle('on', b.dataset.ovs === calcOvState); });

  /* 活动类型筛选 chips：按活动名去重；选中的类型若已不存在则回落到「全部」 */
  const actNames = [];
  c.acts.forEach(function(a){ if(a && a.name && actNames.indexOf(a.name) < 0) actNames.push(a.name); });
  if(calcOvAct && actNames.indexOf(calcOvAct) < 0) calcOvAct = '';
  const af = $('#ovActFilter');
  if(af){
    af.hidden = !calcOvFilterOpen;
    af.innerHTML = '<button data-ovact=""' + (calcOvAct === '' ? ' class="on"' : '') + '>全部活动</button>' +
      actNames.map(function(n){
        return '<button data-ovact="' + esc(n) + '"' + (n === calcOvAct ? ' class="on"' : '') + '>' + esc(n) + '</button>';
      }).join('');
  }
  const ft = $('#ovFilterToggle');
  if(ft){
    ft.classList.toggle('on', calcOvFilterOpen || !!calcOvAct);
    ft.textContent = (calcOvFilterOpen ? '▴ 收起筛选' : '▾ 筛选') + (calcOvAct ? ' · ' + calcOvAct : '');
  }

  let list = items.filter(function(x){
    if(calcOvAct && x.act.name !== calcOvAct) return false;   /* 按活动类型筛选 */
    if(calcOvState === 'live') return !x.closed;
    if(calcOvState === 'closed') return x.closed;
    return true;
  });
  list.sort(function(x, y){
    if(x.closed !== y.closed) return x.closed ? 1 : -1;         /* 进行中优先 */
    return (y.closed ? y.closedAt : y.created) - (x.closed ? x.closedAt : x.created);
  });
  const dl = $('#ovDelLock');
  if(dl){
    dl.classList.toggle('on', recDelUnlocked);
    dl.textContent = recDelUnlocked ? '🔓 删除已解锁 · 点击锁定' : '🔒 删除已锁定 · 点击解锁';
    dl.title = recDelUnlocked ? '删除已解锁，点这里重新锁定' : '删除默认锁定，解锁后才能删除活动记录';
  }
  const box = $('#ovList');
  if(!box) return;
  if(!list.length){
    box.innerHTML = '<div class="ov-empty">' +
      (calcOvState === 'live' ? '当前没有进行中的活动记录。<br>点上面「＋ 新建活动记录」开一条，或切到「已结束 / 全部」查看。'
        : calcOvState === 'closed' ? '还没有已结束的记录。<br>活动结束后会归到这里。'
        : '还没有活动记录 🌸<br>点上面「＋ 新建活动记录」开一条试试。') + '</div>';
    return;
  }
  box.innerHTML = list.map(function(x){
    const st = sesStats(x.ses);
    const sp = sesSpan(x.ses);
    const range = sp[0].slice(5).replace('-', '/') + (x.ses.startT ? ' ' + x.ses.startT : '') +
      '–' + (x.ses.end ? sp[1].slice(5).replace('-', '/') + (x.ses.endT ? ' ' + x.ses.endT : '') : '今');
    /* 进行中：天数按活动跨度（开始–今）；已结束：仍按登记掉落的天数 */
    const days = x.closed ? st.days : sesLiveDays(x.ses);
    return '<div class="ov-card" data-ov="' + x.act.id + '|' + x.ses.id + '" title="点击进入这一条的详情页">' +
      '<div class="ov-flow">' +
        '<span class="ov-act">' + esc(x.act.name) + '</span>' +
        '<span class="ov-sep">›</span>' +
        '<span class="ov-ses">' + esc(x.ses.name) + '</span>' +
        '<span class="ov-badge ' + (x.closed ? 'closed' : 'live') + '">' + (x.closed ? '已结束' : '● 进行中') + '</span>' +
      '</div>' +
      '<div class="ov-meta"><span>' + range + '</span>' +
        (days ? '<span>' + days + ' 天</span>' : '') +
        '<span><b>' + st.total + '</b> 振</span>' +
        '<button class="ov-stat" data-ovstat="' + x.act.id + '|' + x.ses.id + '" title="只看这一条记录的统计">📊 统计</button>' +
        '<button class="ov-stat ov-del' + (recDelUnlocked ? '' : ' locked') + '" data-ovdel="' + x.act.id + '|' + x.ses.id + '" title="' + (recDelUnlocked ? '删除这条活动记录' : '删除已锁定，先点右上方「解锁删除」') + '">' + (recDelUnlocked ? '🗑 删除' : '🔒 删除') + '</button></div>' +
      '<span class="ov-go">进入 ›</span>' +
    '</div>';
  }).join('');
}

function renderCalc(){
  const d = curData();
  if(!d) return;
  const c = calcStateOf();
  const act = curAct();
  const ses = curSes();

  /* 视图模式：新建整页 / 聚焦单条 / 总览列表，三者互斥 */
  if(calcFocus && (!act || !ses)) calcFocus = false;
  const recView = $('#viewRecords');
  if(recView){
    recView.classList.toggle('new-on', calcNewOpen);
    recView.classList.toggle('focus-on', calcFocus && !calcNewOpen);
    recView.classList.toggle('list-on', !calcNewOpen && !calcFocus);
  }
  /* 总览列表：状态分段计数 + 记录卡片 */
  if(!calcNewOpen && !calcFocus) renderOverview();
  const np = $('#calcNewPage');
  if(np) np.hidden = !calcNewOpen;
  const fbar = $('#calcFocusBar');
  if(fbar){
    fbar.hidden = !calcFocus;
    if(calcFocus){
      const ft = $('#cfTitle');
      if(ft) ft.textContent = (act ? act.name : '') + ' › ' + (ses ? ses.name : '');
      const fu = $('#cfUndo');
      if(fu) fu.hidden = !(ses && !ses.closed && ses.lastOp && ses.lastOp.no);
      /* 聚焦栏的结束/重新打开按钮：跟随当前记录状态，始终可见（.calc-acts 在聚焦页被隐藏） */
      const fc = $('#cfClose');
      if(fc){
        fc.hidden = !ses;
        fc.classList.toggle('reopen', !!(ses && ses.closed));
        fc.textContent = ses && ses.closed ? '🔓 重新打开' : '🔒 结束';
        fc.title = ses && ses.closed ? '重新打开这条记录，继续登记和修改' : '结束并锁定本次记录';
      }
    }
  }

  /* ⓪ 当前记录卡：置顶显示「活动 › 记录 · 状态 · 本次振数 · 起止」，点它展开切换区 */
  const curBox = $('#calcCurrent');
  if(curBox){
    if(!act || !ses){
      curBox.className = 'calc-current cur-empty';
      curBox.innerHTML = '<div class="cur-flow">' +
        '<span class="cur-act">' + (act ? esc(act.name) : '还没有活动') + '</span>' +
        '<span class="cur-sep">›</span>' +
        '<span class="cur-ses">' + (act ? '还没有记录' : '先建个活动') + '</span></div>' +
        '<div class="cur-sub">' + (act ? '点这张卡搜索切换活动 / 记录，或新建一条记录开始登记' : '点这张卡新建活动，比如「秘宝之里」') + '</div>';
    }else{
      const sp = sesSpan(ses);
      const st = sesStats(ses);
      const days = Object.keys(ses.daily || {}).length;
      const live = !ses.closed;
      curBox.className = 'calc-current';
      curBox.innerHTML =
        '<div class="cur-flow">' +
          '<span class="cur-act">' + esc(act.name) + '</span>' +
          '<span class="cur-sep">›</span>' +
          '<span class="cur-ses">' + esc(ses.name) + '</span>' +
          '<span class="cur-badge ' + (live ? 'live' : 'closed') + '">' + (live ? '● 进行中' : '🔒 已结束') + '</span>' +
        '</div>' +
        '<div class="cur-sub">' +
          '<span>本次 <b>' + st.total + '</b> 振</span>' +
          '<span>' + days + ' 天</span>' +
          '<span>' + esc(sesSpanText(ses, sp)) + '</span>' +
          '<span class="cur-go">🔍 点此搜索切换</span>' +
        '</div>';
    }
    const pickHint = $('#calcPickHint');
    if(pickHint) pickHint.textContent = (act && ses) ? (act.name + ' · ' + ses.name) : '';
  }

  /* ① 活动：搜索 + 状态筛选 + 折叠（当前选中的活动始终显示，避免误切到看不见的活动） */
  const actBox = $('#calcActs');
  if(actBox){
    const q = calcActQ.trim().toLowerCase();
    const list = c.acts.filter(function(a){
      if(q && String(a.name).toLowerCase().indexOf(q) < 0) return false;
      if(calcActState === 'live' && actIsLive(a) === false) return false;
      if(calcActState === 'closed' && actIsLive(a) !== false) return false;
      return true;
    });
    let shown = list, hiddenN = 0;
    const canFold = !q && calcActState === 'all' && list.length > CALC_ACT_FOLD && !calcActShowAll;
    if(canFold){
      const head = list.slice(0, CALC_ACT_FOLD);
      const curAct = list.find(function(a){ return a.id === c.cur; });
      shown = (curAct && !head.some(function(a){ return a.id === curAct.id; }))
        ? head.slice(0, CALC_ACT_FOLD - 1).concat([curAct]) : head;
      hiddenN = list.length - shown.length;
    }
    let actHTML = shown.map(function(a){
      const n = a.sessions.length;   /* 一个活动对应几条记录（不是振数，后续记录会很多） */
      return '<button class="chip' + (a.id === c.cur ? ' active' : '') + '" data-cact="' + a.id + '"' +
        ' title="' + n + ' 条记录">' +
        esc(a.name) + (n ? '<span class="cnt">' + n + '</span>' : '') + '</button>';
    }).join('');
    if(canFold && hiddenN > 0){
      actHTML += '<button class="chip chip-more" data-actmore>更早的活动 ' + hiddenN + ' 条 ▾</button>';
    }else if(!q && calcActState === 'all' && calcActShowAll && list.length > CALC_ACT_FOLD){
      actHTML += '<button class="chip chip-more" data-actmore>收起 ▲</button>';
    }
    actBox.innerHTML = actHTML + '<button class="chip ghost" data-cact="new">＋ 新建活动</button>';
  }

  /* ② 记录存档 */
  const sesBox = $('#calcSes');
  if(sesBox){
    if(!act){
      sesBox.innerHTML = '<span class="muted">先新建一个活动</span>';
    }else{
      sesBox.innerHTML = (act.sessions.length
        ? act.sessions.map(function(s){
            const t = sesTotal(s);
            return '<button class="chip' + (s.id === c.curS ? ' active' : '') + '" data-cses="' + s.id + '">' +
              esc(s.name) + (s.closed ? ' 🔒' : '') + (t ? '<span class="cnt">' + t + ' 振</span>' : '') + '</button>';
          }).join('')
        : '') + '<button class="chip ghost" data-cses="new">＋ 新建记录</button>';
    }
  }

  /* ③ 登记区可用性 */
  const closed = !!(ses && ses.closed);
  const inp = $('#calcInput');
  if(inp){
    inp.disabled = !ses || closed;
    inp.placeholder = !ses ? '先新建一条记录' : (closed ? '这次活动已结束' : '搜刀名或编号，回车直接登记…');
  }
  const addBtn = $('#btnAddDrop');
  if(addBtn){
    addBtn.disabled = !ses || closed;
    addBtn.style.opacity = addBtn.disabled ? .45 : '';
  }
  $('#calcBoost').checked = !!c.boost;
  $('#calcBoost').disabled = !ses || closed;
  /* 撤销按钮：仅在有可撤销登记且记录未结束时显示 */
  const undoBtn = $('#btnUndoDrop');
  if(undoBtn){
    const hasUndo = !!(ses && !closed && ses.lastOp && ses.lastOp.no);
    undoBtn.hidden = !hasUndo;
  }

  /* ④ 统计 / 明细 / 历史 */
  $('#calcStats').innerHTML = calcStatsHTML(act, ses);
  $('#calcDrops').innerHTML = calcDropsHTML(ses);
  $('#calcHistory').innerHTML = calcHistHTML();

  /* ⑤ 操作按钮：记录已结束时，修改/删除类默认收起，点「⚙ 管理操作」才展开，防误触 */
  const closeBtn = $('#btnCloseSes');
  closeBtn.textContent = closed ? '🔓 重新打开' : '🔒 结束本次活动';
  closeBtn.disabled = !ses;
  const opsToggle = $('#btnOpsToggle');
  const mgmt = ['btnCloseSes','btnClearSes','btnDelSes','btnDelAct'];
  /* closed 时：收起状态隐藏所有修改/删除，只留开关；展开时全显示 */
  if(opsToggle){
    opsToggle.hidden = !closed;
    opsToggle.textContent = calcOpsOpen ? '✕ 收起管理操作' : '⚙ 管理操作';
    opsToggle.disabled = !ses;
    opsToggle.style.opacity = !ses ? .45 : '';
  }
  mgmt.forEach(function(id){
    const b = document.getElementById(id);
    if(!b) return;
    b.hidden = !!(closed && !calcOpsOpen);
    b.disabled = (id === 'btnDelAct' ? !act : !ses);
    b.style.opacity = b.disabled ? .45 : '';
  });
  /* 「✎ 记录资料」同属编辑类入口：结束后一并收进「⚙ 管理操作」，避免误触 */
  const editSesBtn = $('#calcStats [data-sesact="edit"]');
  if(editSesBtn) editSesBtn.hidden = !!(closed && !calcOpsOpen);
  const shareBtn = $('#btnShare');
  if(shareBtn){ shareBtn.disabled = !ses; shareBtn.style.opacity = !ses ? .45 : ''; }
}

/* 活动的时间区间（优先用户填的日期，其次掉落日期） */
function sesSpan(s){
  const days = Object.keys((s && s.daily) || {}).filter(function(k){
    return Object.keys(s.daily[k] || {}).length > 0;
  }).sort();
  const start = (s && s.start) || days[0] || fmtDate(new Date((s && s.created) || Date.now()));
  let end = (s && s.end) || days[days.length-1] || (s && s.closed ? fmtDate(new Date(s.closed)) : '');
  if(!end) end = start;
  if(end < start) end = start;
  return [start, end];
}
/* 整点下拉：空 + 00:00 ~ 23:00，活动开始多为 15:00/16:00，结束多为 12:00 */
function hourOptsHTML(cur){
  const v = cur || '';
  let h = '<option value=""' + (v ? '' : ' selected') + '>—</option>';
  for(let i = 0; i < 24; i++){
    const t = (i < 10 ? '0' : '') + i + ':00';
    h += '<option value="' + t + '"' + (t === v ? ' selected' : '') + '>' + t + '</option>';
  }
  return h;
}
function validHour(v){ return /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : ''; }

/* 有起止整点时按「X 天 Y 小时」算时长，没有就退回按自然日算 */
function sesSpanText(ses, sp){
  if(ses.end && ses.startT && ses.endT){
    const a = new Date(sp[0] + 'T' + ses.startT + ':00');
    const b = new Date(ses.end + 'T' + ses.endT + ':00');
    const mins = Math.round((b - a) / 60000);
    if(mins >= 0){
      const d = Math.floor(mins / 1440), h = Math.round((mins % 1440) / 60);
      if(!h) return '共 ' + d + ' 天';
      if(!d) return '共 ' + h + ' 小时';
      return '共 ' + d + ' 天 ' + h + ' 小时';
    }
  }
  const days = Math.round((new Date(sp[1] + 'T00:00:00') - new Date(sp[0] + 'T00:00:00')) / 86400000) + 1;
  return '共 ' + days + ' 天';
}
/* 进行中活动的「活动天数」：从开始日到结束日（没填结束日就到今天），自然日含首尾，
   与总览日期范围「开始–今 / 开始–结束日」一致。
   不按「登记过掉落的天数」算（那样进行中的活动会显示成 2 天，跟「–今」矛盾）。 */
function sesLiveDays(ses){
  if(!ses) return 0;
  const sp = sesSpan(ses);                 /* sp[0] 已处理 start / created 兜底 */
  let end = (ses.end && ses.end >= sp[0]) ? ses.end : fmtDate(new Date());
  if(end < sp[0]) end = sp[0];
  const a = new Date(sp[0] + 'T00:00:00'), b = new Date(end + 'T00:00:00');
  if(isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}
function isDungeonAct(act){
  return /大阪城|千两箱|地下城/.test(String((act && act.name) || ''));
}
/* 活动是否进行中：有任意一条记录未结束即视为进行中（纯展示口径，不改数据） */
function actIsLive(act){
  const ss = (act && Array.isArray(act.sessions)) ? act.sessions : [];
  return ss.some(function(s){ return !s.closed; });
}
function calcSesMetaHTML(act, ses){
  const sp = sesSpan(ses);
  const closed = !!ses.closed;
  const dis = closed ? ' disabled' : '';
  let h = '<div class="calc-meta">' +
    '<label class="calc-mf"><span>开始</span><input type="date" data-sesf="start" value="' + sp[0] + '">' +
      '<select data-sesf="startT" title="开始整点（常见 15:00 / 16:00）">' + hourOptsHTML(ses.startT) + '</select></label>' +
    '<label class="calc-mf"><span>结束</span><input type="date" data-sesf="end" value="' + (ses.end || '') + '">' +
      '<select data-sesf="endT" title="结束整点（常见 12:00）">' + hourOptsHTML(ses.endT) + '</select></label>' +
    '<span class="calc-mdays">' + sesSpanText(ses, sp) + (ses.end ? '' : ' · 进行中') + '</span>' +
    '<button class="calc-edit-btn" data-sesact="edit" title="改记录名称与起止日期">✎ 记录资料</button>';
  if(isDungeonAct(act)){
    const d = curData();
    const rec = ses.resId ? (d.res || []).find(function(x){ return x.id === ses.resId; }) : null;
    h += '<div class="calc-koban">' +
      '<label class="calc-mf"><span>本次小判增长</span><input type="number" min="0" max="999999999" step="1" ' +
        'data-sesf="koban" value="' + (ses.koban || 0) + '"' + dis + '></label>' +
      '<button class="btn" data-sesact="koban"' + dis + '>' + (rec ? '↻ 更新资源记录' : '↗ 写入资源记录') + '</button>' +
      '<span class="calc-koban-tip">' + (rec ? ('已写入 ' + esc(rec.date) + ' 的资源记录，日志里也有') : '写入后资源页会多一条「小判 +N」，并记一条资源日志') + '</span>' +
      '</div>';
  }
  return h + '</div>';
}

/* 门票小判区：单价从「活动设置」按活动类型读取（只读），这里只填买几张。
   配置单价 > 0 = 该活动需要门票；单价 0 且没买过 = 不显示门票区（普通活动）。
   买 N 张（可多次、张数不限）；按天合并写一条资源快照（小判减少），每笔写一条资源日志。 */
function calcTicketHTML(act, ses){
  const t = (ses && ses.ticket) || {need:0, price:0, buys:[], ticketResId:''};
  const closed = !!(ses && ses.closed);
  const dis = closed ? ' disabled' : '';
  const price = ticketPriceOf((act && act.name) || '');   /* 单价统一读活动设置 */
  const buys = Array.isArray(t.buys) ? t.buys : [];
  /* 活动设置没配门票单价、也没买过 → 普通活动，不显示门票区 */
  if(!price && !buys.length) return '';
  const totalQ = buys.reduce(function(s,b){ return s + (Number(b.q)||0); }, 0);
  const totalCost = buys.reduce(function(s,b){ return s + (Number(b.cost)||0); }, 0);
  let h = '<div class="calc-ticket">' +
    '<div class="calc-tk-head">🎫 门票小判 <span class="tk-price-tag">' +
      (price ? ('单价 ' + fmtNum(price) + ' 小判/张') : '门票单价已在活动设置中关闭') + '</span></div>';
  if(price){
    h += '<div class="calc-tk-note">门票单价来自「⚙️ 活动设置 → ' + esc((act && act.name) || '活动') +
      '」，在活动记录里不能改；要改价格去活动设置页。</div>' +
      '<div class="calc-tk-set">' +
        '<label class="calc-mf"><span>买几张</span><input type="number" min="1" step="1" id="tkQty" value="1"' + dis + '></label>' +
        (closed ? '' : '<button class="btn calc-tk-buy" data-tkact="buy">🪙 购买</button>') +
      '</div>';
  }
  if(buys.length){
    h += '<div class="calc-tk-list">' + buys.map(function(b, i){
      const dt = new Date(b.ts || Date.now());
      const tm = ('0'+dt.getHours()).slice(-2) + ':' + ('0'+dt.getMinutes()).slice(-2);
      return '<div class="calc-tk-row"><span class="tk-q">× ' + b.q + ' 张</span>' +
        '<span class="tk-time">' + esc(b.date) + ' ' + tm + '</span>' +
        '<span class="tk-cost">-' + fmtNum(b.cost) + '</span>' +
        (closed ? '' : '<button class="tk-del" data-tkdel="' + i + '" title="删除这笔并回退小判">✕</button>') +
        '</div>';
    }).join('') + '</div>';
    h += '<div class="calc-tk-sum"><span>共买 <b>' + totalQ + '</b> 张</span><span>花费 <b>' + fmtNum(totalCost) + '</b> 小判</span></div>';
  }else if(price){
    h += '<div class="calc-tk-tip">填张数，点「购买」记一笔；可买多次，同一天合并记一条资源。</div>';
  }
  if(price) h += '<div class="calc-tk-tip">每次花费 = 张数 × 单价，并在资源记录里扣掉对应小判、写一条资源日志（按时间归到本活动）。</div>';
  return h + '</div>';
}

/* 买门票：按天合并写资源快照（小判减少），每笔写一条资源日志 */
function calcBuyTicket(){
  const d = curData();
  const act = curAct();
  const ses = curSes();
  if(!d || !ses || ses.closed) return;
  const t = ses.ticket || (ses.ticket = {need:0, price:0, buys:[], ticketResId:''});
  /* 门票单价统一从活动设置读取，记录里不再填写 */
  const price = ticketPriceOf((act && act.name) || '');
  if(!price){ toast('这个活动没有配置门票单价，去「活动设置」里填', true); return; }
  const qtyEl = $('#tkQty');
  const q = clampNum(qtyEl ? qtyEl.value : 1, 1, RES_MAX, 1);
  const cost = price * q;
  const now = new Date();
  const date = calcDayKey(now);
  if(!Array.isArray(d.res)) d.res = [];
  /* 按 (sesId, date, src='ticket') 找当天这条快照；没有就基于当天前最新一条复制 */
  let dayRec = d.res.find(function(r){ return r && r.src === 'ticket' && r.sesId === ses.id && r.date === date; });
  if(!dayRec){
    const base = resAsc(d).filter(function(r){ return r.date <= date; }).pop() || null;
    const vals = base ? Object.assign({}, base.vals)
                      : {charcoal:0, steel:0, coolant:0, whetstone:0, koban:0};
    dayRec = {id:uid(), date:date, vals:vals, ts:Date.now(), src:'ticket', sesId:ses.id, actName:(act && act.name) || ''};
    d.res.push(dayRec);
    t.ticketResId = dayRec.id;
  }
  const from = clampNum(dayRec.vals.koban, 0, RES_MAX, 0);
  const to = clampNum(from - cost, 0, RES_MAX, 0);
  dayRec.vals.koban = to;
  dayRec.ts = Date.now();
  const buyLog = pushLog({kind:'res', name:'门票', date:date, src:'门票', act:(act && act.name) || '', ses:ses.name,
           changes:[{f:'res', key:'koban', from:from, to:to, note:'买门票 ' + q + ' 张 × ' + fmtNum(price)}]});
  t.buys.push({q:q, cost:cost, date:date, ts:dayRec.ts, logId: buyLog ? String(buyLog.id) : ''});
  save();
  renderCalc(); renderResources();
  toast('🪙 已买 ' + q + ' 张门票 · 花 ' + fmtNum(cost) + ' 小判（资源与日志已同步）');
}

/* 删除某笔门票购买：回退资源快照里的对应小判、删那条日志 */
function calcDelTicket(idx){
  const d = curData();
  const ses = curSes();
  if(!d || !ses || ses.closed) return;
  const t = ses.ticket;
  if(!t || !t.buys || !t.buys[idx]) return;
  const b = t.buys[idx];
  const dayRec = d.res.find(function(r){ return r && r.src === 'ticket' && r.sesId === ses.id && r.date === b.date; });
  if(dayRec){
    const from = clampNum(dayRec.vals.koban, 0, RES_MAX, 0);
    dayRec.vals.koban = clampNum(from + (Number(b.cost)||0), 0, RES_MAX, 0);
    dayRec.ts = Date.now();
  }
  /* 删掉这笔购买对应的资源日志 */
  if(b.logId && Array.isArray(d.logs)){
    d.logs = d.logs.filter(function(l){ return String(l.id) !== String(b.logId); });
  }
  t.buys.splice(idx, 1);
  if(!t.buys.length && dayRec){
    /* 当天没有门票记录了，撤掉这条资源快照 */
    d.res = d.res.filter(function(r){ return r !== dayRec; });
    t.ticketResId = '';
  }
  save();
  renderCalc(); renderResources();
  toast('已删除这笔门票购买并回退小判');
}

/* =========================================================
   活动小判计算器：按活动剩余天数算免费门票（已过去的日期不计），
   再用（目标 PT − 当前 PT）÷ 每局 PT 算还需买多少张门票、花多少小判
   ========================================================= */
function kcState(act, ses){
  const t = (ses && ses.ticket) || {};
  const cv = (t.calc && typeof t.calc === 'object') ? t.calc : null;
  return {
    target: cv ? (Number(cv.target) || 0) : sesPtTarget(act, ses),
    cur: cv ? (Number(cv.cur) || 0) : sesPtCurrent(ses),
    perPt: cv ? (Number(cv.perPt) || 0) : 0,
    daily: cv ? (cv.daily == null ? 3 : (Number(cv.daily) || 0)) : 3
  };
}
/* 免费门票：今天（含）到结束日，已经过去的日期不计；活动未开始则从开始日算 */
function kcFreeInfo(ses, daily){
  const today = calcDayKey();
  const sp = sesSpan(ses);
  const start = (ses && ses.start) || sp[0];
  const end = (ses && ses.end) || '';
  const out = {today:today, start:start, end:end, hasEnd:!!end, total:0, passed:0, days:0, ended:false, free:0, daily:(Number(daily) || 0)};
  if(end && end >= start){
    out.total = ptDayDiff(start, end) + 1;
    const from = today > start ? today : start;
    out.days = end >= from ? (ptDayDiff(from, end) + 1) : 0;
    out.passed = Math.max(0, out.total - out.days);
    out.ended = today > end;
  }
  out.free = out.days * (Number(daily) || 0);
  return out;
}
function kcCalc(act, ses, v){
  const s = v || kcState(act, ses);
  const price = ticketPriceOf((act && act.name) || '');
  const fi = kcFreeInfo(ses, s.daily);
  const gap = Math.max(0, s.target - s.cur);
  const need = (s.target > 0 && s.perPt > 0 && gap > 0) ? Math.ceil(gap / s.perPt) : 0;
  const buy = Math.max(0, need - fi.free);
  const cost = buy * price;
  return {price:price, target:s.target, cur:s.cur, perPt:s.perPt, daily:s.daily,
          gap:gap, need:need, buy:buy, cost:cost, free:fi, done:(s.target > 0 && gap <= 0)};
}
function kcOutHTML(r){
  const fi = r.free;
  if(!fi.hasEnd){
    return '<div class="kc-tip">⚠ 这条记录还没填「结束」日期：先在「记录资料」里补上活动结束日期，才能按剩余天数算免费门票。</div>';
  }
  const canCalc = r.target > 0 && r.perPt > 0;
  const daysTxt = fi.ended
    ? '活动已结束 · 剩余 0 天'
    : '剩 ' + fi.days + ' 天 × 每日 ' + fi.daily + ' 张' + (fi.passed > 0 ? '（已过 ' + fi.passed + ' 天不计）' : '');
  let metrics =
    '<div class="kc-metrics">' +
      '<div class="kc-metric"><span>剩余免费门票</span><b>' + fmtNum(fi.free) + ' <small>张</small></b><i>' + daysTxt + '</i></div>';
  if(r.done){
    metrics +=
      '<div class="kc-metric"><span>还需打局数</span><b>0 <small>局</small></b><i>目标已达成</i></div>' +
      '<div class="kc-metric"><span>还需购买门票</span><b>0 <small>张</small></b><i>无需购买</i></div>' +
      '<div class="kc-metric kc-cost"><span>预计花费小判</span><b>0 <small>小判</small></b><i>无需购买</i></div></div>';
  }else if(!canCalc){
    metrics +=
      '<div class="kc-metric"><span>还需打局数</span><b>—</b><i>填目标 PT 和每局 PT</i></div>' +
      '<div class="kc-metric"><span>还需购买门票</span><b>—</b><i>免费票 ' + fmtNum(fi.free) + ' 张</i></div>' +
      '<div class="kc-metric kc-cost"><span>预计花费小判</span><b>—</b><i>单价 ' + fmtNum(r.price) + ' 小判/张</i></div></div>';
  }else{
    const used = Math.min(r.need, fi.free);
    metrics +=
      '<div class="kc-metric"><span>还需打局数</span><b>' + fmtNum(r.need) + ' <small>局</small></b><i>还差 ' + fmtNum(r.gap) + ' PT ÷ 每局 ' + fmtNum(r.perPt) + '</i></div>' +
      '<div class="kc-metric"><span>还需购买门票</span><b>' + fmtNum(r.buy) + ' <small>张</small></b><i>' + (r.buy > 0 ? '免费票可抵 ' + fmtNum(used) + ' 局' : '免费门票足够') + '</i></div>' +
      '<div class="kc-metric kc-cost"><span>预计花费小判</span><b>' + fmtNum(r.cost) + ' <small>小判</small></b><i>' + fmtNum(r.buy) + ' 张 × ' + fmtNum(r.price) + '</i></div></div>';
  }
  let lines = '';
  if(canCalc && !r.done){
    const used = Math.min(r.need, fi.free);
    lines =
      '<div class="kc-lines">' +
        '<div class="kc-line">① 缺口：目标 <b>' + fmtNum(r.target) + '</b> − 当前 <b>' + fmtNum(r.cur) + '</b> = <b>' + fmtNum(r.gap) + ' PT</b>；每局 <b>' + fmtNum(r.perPt) + ' PT</b> → 需打 <b>' + fmtNum(r.need) + ' 局</b>。</div>' +
        '<div class="kc-line">② 免费门票：' + (fi.ended
          ? '活动已结束，剩余免费门票 <b>0 张</b>'
          : ('活动共 <b>' + fi.total + ' 天</b>，剩下 <b>' + fi.days + ' 天</b>（含今天，过去 ' + fi.passed + ' 天不计）× 每日 <b>' + fi.daily + ' 张</b> = <b>' + fmtNum(fi.free) + ' 张</b>')) +
          '，可抵 <b>' + fmtNum(used) + ' 局</b>。</div>' +
        (r.buy > 0
          ? '<div class="kc-line">③ 还需购买：<b>' + fmtNum(r.need) + ' 局 − ' + fmtNum(used) + ' 张免费 = ' + fmtNum(r.buy) + ' 张</b> × ' + fmtNum(r.price) + ' 小判 → 约 <b>' + fmtNum(r.cost) + ' 小判</b>。</div>'
          : '<div class="kc-line">③ <span class="kc-ok">免费门票足够覆盖剩余 ' + fmtNum(r.need) + ' 局，无需再花小判买票。</span></div>') +
      '</div>';
  }else if(r.done){
    lines = '<div class="kc-lines"><div class="kc-line"><span class="kc-ok">✓ 目标 PT 已达成（当前 ' + fmtNum(r.cur) + ' / 目标 ' + fmtNum(r.target) + '），无需再买门票。</span></div></div>';
  }else if(!canCalc){
    lines = '<div class="kc-lines"><div class="kc-line">填好「目标 PT」和「每局 PT」后，自动算出还需打多少局、买多少张门票、花多少小判。</div></div>';
  }
  return metrics + lines;
}
function calcKcHTML(act, ses){
  if(!act || !ses) return '';
  const price = ticketPriceOf(act.name || '');
  if(!price) return '';   /* 没配门票单价的活动不需要买票，不显示计算器 */
  const s = kcState(act, ses);
  const r = kcCalc(act, ses, s);
  return '<div class="calc-kc" id="calcKc">' +
    '<div class="calc-kc-head">🪙 小判计算器 <span class="kc-tag">门票 ' + fmtNum(price) + ' 小判/张</span></div>' +
    '<div class="calc-kc-note">按活动剩余天数算免费门票（已经过去的日期不计，含今天）；再用（目标 PT − 当前 PT）÷ 每局 PT 算还需买多少张门票、花多少小判。</div>' +
    '<div class="calc-kc-set">' +
      '<label class="calc-mf"><span>目标 PT</span><input type="number" min="0" max="999999999" step="1" data-kcf="target" value="' + (s.target || '') + '" placeholder="目标总PT"></label>' +
      '<label class="calc-mf"><span>当前 PT</span><input type="number" min="0" max="999999999" step="1" data-kcf="cur" value="' + (s.cur || '') + '" placeholder="当前累计"></label>' +
      '<label class="calc-mf"><span>每局 PT</span><input type="number" min="0" max="999999999" step="1" data-kcf="perPt" value="' + (s.perPt || '') + '" placeholder="每局获得"></label>' +
      '<label class="calc-mf"><span>每日免费门票</span><input type="number" min="0" max="999" step="1" data-kcf="daily" value="' + s.daily + '" title="每天送的免费门票张数，默认 3"></label>' +
    '</div>' +
    '<div class="calc-kc-out" id="calcKcOut">' + kcOutHTML(r) + '</div>' +
    '</div>';
}
/* 读计算器四个输入框，存进 ses.ticket.calc 并局部刷新结果（不重绘输入框，避免打断输入） */
function kcRefresh(){
  const act = curAct(), ses = curSes();
  if(!act || !ses) return;
  const box = document.getElementById('calcKc');
  if(!box) return;
  const v = {target:0, cur:0, perPt:0, daily:3};
  box.querySelectorAll('[data-kcf]').forEach(function(el){
    const k = el.dataset.kcf;
    const raw = String(el.value == null ? '' : el.value).trim();
    if(k === 'daily'){
      v.daily = raw === '' ? 3 : clampNum(raw, 0, 999, 3);
    }else{
      v[k] = raw === '' ? 0 : clampNum(raw, 0, RES_MAX, 0);
    }
  });
  if(!ses.ticket || typeof ses.ticket !== 'object') ses.ticket = {need:0, price:0, buys:[], ticketResId:'', calc:null};
  ses.ticket.calc = v;
  save();
  const out = document.getElementById('calcKcOut');
  if(out) out.innerHTML = kcOutHTML(kcCalc(act, ses, v));
}

/* 把小判增长写进资源记录（同一条会更新，不会重复累加） */
function syncKobanRes(){
  const d = curData();
  const act = curAct();
  const ses = curSes();
  if(!d || !act || !ses) return;
  const gain = clampNum(ses.koban, 0, RES_MAX, 0);
  if(!gain){ toast('先填「本次小判增长」再写入', true); return; }
  const asc = resAsc(d).filter(function(r){ return r.id !== ses.resId; });
  const base = asc.length ? asc[asc.length-1] : null;
  const vals = base ? Object.assign({}, base.vals)
                    : {charcoal:0, steel:0, coolant:0, whetstone:0, koban:0};
  vals.koban = clampNum((base ? (base.vals.koban || 0) : 0) + gain, 0, RES_MAX, 0);
  const date = ses.end || ses.start || fmtDate(new Date());
  let rec = ses.resId ? (d.res || []).find(function(x){ return x.id === ses.resId; }) : null;
  const prevKoban = rec ? clampNum(rec.vals.koban, 0, RES_MAX, 0)
                        : (base ? clampNum(base.vals.koban, 0, RES_MAX, 0) : 0);
  if(rec){
    rec.date = date; rec.vals = vals; rec.ts = Date.now(); rec.actName = act.name;
  }else{
    rec = {id:uid(), date:date, vals:vals, ts:Date.now(), src:'ses', sesId:ses.id, actName:act.name};
    d.res.push(rec);
    ses.resId = rec.id;
  }
  if(vals.koban !== prevKoban){
    pushLog({kind:'res', name:'资源记录', date:date, src:'活动', act:act.name, ses:ses.name,
             changes:[{f:'res', key:'koban', from:prevKoban, to:vals.koban}]});
  }
  save();
  setTimeout(function(){ renderCalc(); renderResources(); }, 0);
  toast('已写入资源记录 · 小判 ' + fmtNum(vals.koban) + '（+' + fmtNum(gain) + '）');
}

/* 记录日期改了，已写入的那条资源快照也跟着挪 */
function syncSesResDate(ses){
  const d = curData();
  if(!d || !ses || !ses.resId) return;
  const rec = (d.res || []).find(function(x){ return x.id === ses.resId; });
  if(!rec) return;
  const date = ses.end || ses.start;
  if(date && rec.date !== date){ rec.date = date; rec.ts = Date.now(); }
}

/* =========================================================
   活动总 PT：记录当前 PT / 时间、每日记录弹窗、目标与每日计划
   ========================================================= */
function sesPtRecs(ses){
  const p = ses && ses.pt;
  if(!p || !Array.isArray(p.recs)) return [];
  return p.recs.slice().sort(function(a, b){ return (Number(a.ts) || 0) - (Number(b.ts) || 0); });
}
function sesPtCurrent(ses){
  const a = sesPtRecs(ses);
  return a.length ? (Number(a[a.length - 1].pt) || 0) : 0;
}
function sesPtTarget(act, ses){
  const own = (ses && ses.pt) ? (Number(ses.pt.target) || 0) : 0;
  if(own > 0) return own;
  return actTypePtOf((act && act.name) || '');
}
function sesPtEnabled(act, ses){
  if(actTypePtOf((act && act.name) || '') > 0) return true;
  const p = ses && ses.pt;
  return !!(p && ((Number(p.target) || 0) > 0 || (Array.isArray(p.recs) && p.recs.length)));
}
function ptAddDays(ds, n){
  const d = new Date(ds + 'T00:00:00');
  if(isNaN(d.getTime())) return ds;
  d.setDate(d.getDate() + n);
  return calcDayKey(d);
}
function ptDayDiff(a, b){
  const da = new Date(a + 'T00:00:00'), db = new Date(b + 'T00:00:00');
  if(isNaN(da.getTime()) || isNaN(db.getTime())) return 0;
  return Math.round((db - da) / 86400000);
}
/* 参考每日进度：总天数含首尾；配额 quota 只作为整段活动的日均参考。
   接下来的每日计划按「今天起剩余缺口 ÷ 剩余可打天数」动态重算——
   今日记录了当前 PT 后，后续每日需打和累计目标会自动重排，不再沿用初始固定配额。
   todayNeed = 今天还差多少（按最新当前 PT 重算）；todayTarget = 今晚应达到的累计目标。 */
function ptPlan(act, ses, targetArg){
  const target = Math.max(0, Number(targetArg) || 0);
  const sp = sesSpan(ses);
  const start = sp[0];
  const end = (ses && ses.end && ses.end >= start) ? ses.end : (sp[1] || start);
  const totalDays = Math.max(1, ptDayDiff(start, end) + 1);
  const normDays = Math.max(1, totalDays - 1);
  const todayKey = calcDayKey();
  const rawIdx = ptDayDiff(start, todayKey) + 1;
  const dayIdx = Math.max(0, Math.min(totalDays, rawIdx));
  const current = sesPtCurrent(ses);
  const remaining = Math.max(0, target - current);
  const quota = target > 0 ? Math.ceil(target / normDays) : 0;
  const daysLeft = Math.max(1, ptDayDiff(todayKey, end));
  const recovery = remaining > 0 ? Math.ceil(remaining / daysLeft) : 0;
  const ended = rawIdx > totalDays;
  const todayNeed = (rawIdx >= 1 && !ended && target > 0 && remaining > 0) ? recovery : 0;
  const todayTarget = target > 0 ? Math.min(target, current + todayNeed) : 0;
  const pct = target > 0 ? Math.min(100, Math.max(0, current / target * 100)) : 0;
  return {
    target:target, start:start, end:end, totalDays:totalDays, normDays:normDays,
    todayKey:todayKey, rawIdx:rawIdx, dayIdx:dayIdx, current:current, remaining:remaining,
    quota:quota, daysLeft:daysLeft, recovery:recovery, todayNeed:todayNeed, todayTarget:todayTarget,
    pct:pct, started:rawIdx >= 1, ended:ended
  };
}
function ptPlanRows(plan){
  const out = [];
  if(!plan || plan.target <= 0) return out;
  if(plan.ended) return out;
  if(!plan.started){
    /* 活动还没开始：按整段活动的日均配额排出整期计划 */
    let prev = 0;
    for(let i = 1; i <= plan.totalDays; i++){
      const cumulative = Math.min(plan.target, plan.quota * i);
      out.push({date:ptAddDays(plan.start, i - 1), day:i, need:Math.max(0, cumulative - prev), cumulative:cumulative, isToday:false});
      prev = cumulative;
    }
    return out;
  }
  /* 活动进行中：从今天起，以最新当前 PT 为起点，剩余缺口平摊到今天到结束前一天的可打日；
     每天按「剩余缺口 ÷ 剩余可打天数」向上取整，越往后不足按余量补；累计目标逐日从当前 PT 累加。
     结束当天不再安排配额（最后一天保持累计达到目标）。 */
  const from = Math.max(1, Math.min(plan.totalDays, plan.dayIdx || 1));
  const lastPlay = Math.max(from, plan.totalDays - 1);
  let cum = Math.max(0, Math.min(plan.target, plan.current));
  for(let i = from; i <= plan.totalDays; i++){
    let need = 0;
    const remain = Math.max(0, plan.target - cum);
    if(remain > 0){
      if(i <= lastPlay){
        const n = lastPlay - i + 1;
        need = n <= 1 ? remain : Math.ceil(remain / n);
        if(need > remain) need = remain;
      }else if(from === plan.totalDays){
        need = remain;   /* 今天就是结束日：今天补完 */
      }
    }
    cum = Math.min(plan.target, cum + need);
    out.push({date:ptAddDays(plan.start, i - 1), day:i, need:need, cumulative:cum, isToday:i === from});
  }
  return out;
}
function fmtPtTime(ts){
  const d = new Date(ts);
  return calcDayKey(d) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
function calcPtHTML(act, ses){
  if(!ses || !sesPtEnabled(act, ses)) return '';
  const closed = !!ses.closed;
  const recs = sesPtRecs(ses);
  const latest = recs.length ? recs[recs.length - 1] : null;
  const target = sesPtTarget(act, ses);
  const plan = ptPlan(act, ses, target);
  const pct = plan.pct;
  const aheadTxt = plan.target > 0 && plan.started && !plan.ended
    ? (plan.todayNeed > 0
        ? '<span class="pt-ahead">今日还需打 ' + fmtNum(plan.todayNeed) + ' PT</span>'
        : '<span class="pt-ahead ok">今日目标已完成</span>')
    : '';
  return '<div class="calc-pt">' +
    '<div class="calc-pt-head"><span>🎯 活动总 PT</span>' +
      '<span class="pt-tag">目标 ' + (target ? fmtNum(target) + ' PT' : '未设置') + '</span></div>' +
    '<div class="calc-pt-now"><span class="pt-now-l">当前累计</span>' +
      '<b class="pt-now-val">' + fmtNum(plan.current) + '</b>' +
      '<span class="pt-now-t">/ ' + (target ? fmtNum(target) + ' PT' : '—') + '</span>' +
      (plan.started ? aheadTxt : '') +
    '</div>' +
    '<div class="pt-progress"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
    '<div class="calc-pt-set">' +
      '<label class="calc-mf"><span>当前 PT</span>' +
        '<input type="number" id="ptInput" min="0" max="999999999" step="1" ' +
          'value="' + (latest ? latest.pt : '') + '" placeholder="输入当前总PT"' + (closed ? ' disabled' : '') + '></label>' +
      (closed ? '' : '<button class="btn primary calc-pt-save" id="btnPtSave">记录 PT</button>') +
      '<button class="btn calc-pt-log" id="btnPtLog">📅 每日记录 <span class="cnt">' + recs.length + '</span></button>' +
    '</div>' +
    '<div class="calc-pt-meta">' +
      (latest ? '最近记录：' + fmtPtTime(latest.ts) : '还没有记录 PT，填好当前 PT 点「记录 PT」') +
      (target > 0 && plan.started && !plan.ended ? ' · 今日目标 ' + fmtNum(plan.todayTarget) + ' PT' : '') +
    '</div>' +
    '</div>';
}
function savePtRecord(){
  const act = curAct(), ses = curSes();
  if(!ses || ses.closed) return;
  const inp = $('#ptInput');
  const raw = inp ? String(inp.value || '').trim() : '';
  if(raw === '' || !/^\d+$/.test(raw)){ toast('请填写当前 PT 数（非负整数）', true); if(inp) inp.focus(); return; }
  const pt = clampNum(raw, 0, RES_MAX, 0);
  if(!ses.pt || typeof ses.pt !== 'object') ses.pt = {target:actTypePtOf((act && act.name) || ''), recs:[]};
  if(!Array.isArray(ses.pt.recs)) ses.pt.recs = [];
  const now = new Date();
  ses.pt.recs.push({id:uid(), ts:now.getTime(), date:calcDayKey(now), pt:pt});
  ses.pt.recs.sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
  save(); renderCalc();
  toast('已记录当前 PT：' + fmtNum(pt) + ' · ' + fmtPtTime(now.getTime()));
}
function openPtLogModal(actArg, sesArg, editId){
  const act = actArg || curAct();
  const ses = sesArg || curSes();
  if(!ses) return;
  const recs = sesPtRecs(ses);
  const target = sesPtTarget(act, ses);
  const plan = ptPlan(act, ses, target);
  const closed = !!ses.closed;
  const rows = ptPlanRows(plan);
  const editKey = editId ? String(editId) : '';
  const todayTxt = plan.target <= 0
    ? '先填目标 PT'
    : (plan.ended ? '活动已结束'
      : (!plan.started ? '活动尚未开始'
        : (plan.todayNeed > 0 ? '今日还需打 ' + fmtNum(plan.todayNeed) + ' PT' : '今日目标已完成')));
  const recRows = recs.slice().reverse().map(function(r, idx){
    const i = recs.length - 1 - idx;
    const prev = i > 0 ? recs[i - 1] : null;
    const delta = prev ? (Number(r.pt) - Number(prev.pt)) : null;
    const dd = new Date(r.ts);
    const tm = ('0' + dd.getHours()).slice(-2) + ':' + ('0' + dd.getMinutes()).slice(-2);
    if(editKey && String(r.id) === editKey){
      /* 行内修改：日期 + 时间 + PT */
      return '<div class="pt-rec-row editing" data-ptrow="' + esc(r.id) + '">' +
        '<label class="pt-ed-f"><span>日期</span><input type="date" data-ptef="date" value="' + esc(r.date) + '"></label>' +
        '<label class="pt-ed-f"><span>时间</span><input type="time" data-ptef="time" value="' + tm + '"></label>' +
        '<label class="pt-ed-f"><span>PT</span><input type="number" min="0" max="999999999" step="1" data-ptef="pt" value="' + (Number(r.pt) || 0) + '" inputmode="numeric"></label>' +
        '<span class="pt-ed-ops">' +
          '<button class="btn primary" data-ptsave="' + esc(r.id) + '">保存</button>' +
          '<button class="btn" data-ptcancel="1">取消</button>' +
        '</span>' +
        '</div>';
    }
    return '<div class="pt-rec-row">' +
      '<span class="pt-rec-date">' + esc(r.date) + '<i>' + tm + '</i></span>' +
      '<span class="pt-rec-pt">' + fmtNum(r.pt) + ' PT</span>' +
      (delta !== null ? '<span class="pt-rec-delta' + (delta < 0 ? ' down' : '') + '">' + (delta >= 0 ? '+' : '') + fmtNum(delta) + '</span>' : '<span class="pt-rec-delta muted">首条</span>') +
      (closed ? '' :
        '<button class="pt-rec-edit" data-ptedit="' + esc(r.id) + '" title="修改这条记录">✎</button>' +
        '<button class="pt-rec-del" data-ptdel="' + esc(r.id) + '" title="删除这条记录">✕</button>') +
      '</div>';
  }).join('');
  const planHTML = rows.length
    ? '<div class="pt-plan-wrap"><table class="pt-plan-table"><thead><tr><th>日期</th><th>当日需打</th><th>累计目标</th></tr></thead><tbody>' +
      rows.map(function(r){
        return '<tr' + (r.isToday ? ' class="today"' : '') + '><td>' + esc(r.date.slice(5).replace('-', '/')) +
          (r.isToday ? ' <em>今天</em>' : '') + '</td><td>' + fmtNum(r.need) + '</td><td>' + fmtNum(r.cumulative) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="pt-plan-tip">' + (plan.started
        ? '今日起按最新当前 PT（' + fmtNum(plan.current) + ' PT）和剩余天数重排：每天的「当日需打」和「累计目标」都会跟着当前 PT 调整，记一条新的当前 PT 就自动重算。'
        : '活动还没开始，先按整期日均配额排；开始后记了当前 PT 会自动重排。') + '</p>'
    : '<div class="pt-empty">' + (plan.ended ? '活动已结束，没有后续每日计划。' : '先填写目标 PT 数，才能生成接下来每日计划。') + '</div>';
  const body =
    '<div class="pt-modal">' +
      '<div class="pt-card">' +
        '<div class="pt-range">' + esc(plan.start.replace(/-/g, '/')) + ' ~ ' + esc(plan.end.replace(/-/g, '/')) +
          ' <span>（共 ' + plan.totalDays + ' 天 · 每日计划按当前 PT 与剩余天数动态重排）</span>' +
          (plan.started && !plan.ended ? '<em>今天第 ' + plan.dayIdx + ' 天 · 剩 ' + Math.max(0, plan.totalDays - plan.dayIdx) + ' 天</em>' : '') +
        '</div>' +
        '<div class="pt-target-edit">' +
          '<label class="calc-mf"><span>目标 PT 数</span><input type="number" id="ptTargetIn" min="0" max="999999999" step="1" value="' + (target || '') + '" placeholder="输入目标总PT"></label>' +
          '<button class="btn primary" id="ptTargetSave">保存目标</button>' +
        '</div>' +
        '<div class="pt-metrics">' +
          '<div class="pt-metric"><span>累计 / 目标</span><b>' + fmtNum(plan.current) + ' <small>/ ' + (target ? fmtNum(target) : '—') + '</small></b><i>' + plan.pct.toFixed(1) + '%</i></div>' +
          '<div class="pt-metric"><span>整期日均配额</span><b>' + fmtNum(plan.quota) + ' <small>/ 日</small></b><i>共 ' + plan.totalDays + ' 天</i></div>' +
          '<div class="pt-metric"><span>缺口每日需补</span><b class="' + (plan.recovery > plan.quota && plan.quota ? 'lag' : '') + '">' + fmtNum(plan.recovery) + ' <small>/ 日</small></b><i>还差 ' + fmtNum(plan.remaining) + ' · 剩 ' + plan.daysLeft + ' 天</i></div>' +
          '<div class="pt-metric"><span>今日目标（今晚累计）</span><b>' + fmtNum(plan.todayTarget) + '</b><i class="' + (plan.target > 0 && plan.started && !plan.ended && plan.todayNeed <= 0 ? 'ok' : '') + '">' + esc(todayTxt) + '</i></div>' +
        '</div>' +
        '<div class="pt-progress"><i style="width:' + plan.pct.toFixed(1) + '%"></i></div>' +
        '<div class="pt-progress-labels"><span>' + esc(plan.start.slice(5).replace('-', '/')) + ' 开始</span><span>今日</span><span>' + esc(plan.end.slice(5).replace('-', '/')) + ' 结束</span></div>' +
      '</div>' +
      '<div class="pt-sec-t">📅 接下来每日计划</div>' + planHTML +
      '<div class="pt-sec-t">🕘 本次活动每日 PT 记录 <span class="cnt">' + recs.length + '</span></div>' +
      (recRows ? '<div class="pt-rec-list' + (editKey ? ' editing' : '') + '">' + recRows + '</div>' : '<div class="pt-empty">还没有 PT 记录。关闭弹窗后，在活动记录页填当前 PT 点「记录 PT」。</div>') +
    '</div>';
  openModal({
    title: '📅 每日 PT 记录 · ' + ((act && act.name) || '活动'),
    sub: esc(ses.name) + '　记录每次当前 PT 与时间；可自填目标 PT，按目标计算进度和接下来每日计划。',
    body: body,
    actions: [{text:'关闭', cls:'btn', onClick:closeModal}]
  });
  const mbody = document.querySelector('#modalRoot .modal-body');
  if(!mbody) return;
  const doSaveTarget = function(){
    const el = mbody.querySelector('#ptTargetIn');
    const raw = el ? String(el.value || '').trim() : '';
    if(raw && !/^\d+$/.test(raw)){ toast('目标 PT 请填非负整数', true); if(el) el.focus(); return; }
    const v = raw === '' ? 0 : clampNum(raw, 0, RES_MAX, 0);
    if(!ses.pt || typeof ses.pt !== 'object') ses.pt = {target:0, recs:[]};
    ses.pt.target = v;
    save(); renderCalc(); closeModal();
    if(v > 0) openPtLogModal(act, ses);
    const defPt = actTypePtOf((act && act.name) || '');
    toast(v > 0 ? '目标 PT 已设为 ' + fmtNum(v)
      : (defPt > 0 ? '已恢复为活动设置默认目标 ' + fmtNum(defPt) + ' PT' : '已清除目标 PT'));
  };
  const saveBtn = mbody.querySelector('#ptTargetSave');
  if(saveBtn) saveBtn.onclick = doSaveTarget;
  const tIn = mbody.querySelector('#ptTargetIn');
  if(tIn) tIn.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); doSaveTarget(); } });
  if(editKey){
    setTimeout(function(){
      const row = mbody.querySelector('.pt-rec-row.editing');
      if(row && row.scrollIntoView) try{ row.scrollIntoView({block:'center'}); }catch(e){ row.scrollIntoView(); }
    }, 80);
  }
  const doSavePtEdit = function(id){
    const row = mbody.querySelector('.pt-rec-row.editing');
    if(!row) return;
    const dateEl = row.querySelector('[data-ptef="date"]');
    const timeEl = row.querySelector('[data-ptef="time"]');
    const ptEl = row.querySelector('[data-ptef="pt"]');
    const date = dateEl ? String(dateEl.value || '') : '';
    const time = timeEl ? String(timeEl.value || '') : '';
    const raw = ptEl ? String(ptEl.value || '').trim() : '';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ toast('请选择日期', true); if(dateEl) dateEl.focus(); return; }
    if(!/^\d{2}:\d{2}$/.test(time)){ toast('请选择时间', true); if(timeEl) timeEl.focus(); return; }
    if(raw === '' || !/^\d+$/.test(raw)){ toast('PT 请填非负整数', true); if(ptEl) ptEl.focus(); return; }
    const ts = new Date(date + 'T' + time + ':00').getTime();
    if(!isFinite(ts)){ toast('日期或时间不对', true); return; }
    const list = (ses.pt && Array.isArray(ses.pt.recs)) ? ses.pt.recs : [];
    const rec = list.find(function(x){ return String(x.id) === String(id); });
    if(!rec){ toast('找不到这条 PT 记录', true); return; }
    rec.date = date;
    rec.ts = ts;
    rec.pt = clampNum(raw, 0, RES_MAX, 0);
    list.sort(function(a, b){ return (a.ts || 0) - (b.ts || 0); });
    save(); renderCalc(); closeModal(); openPtLogModal(act, ses);
    toast('已修改 PT 记录：' + fmtNum(rec.pt) + ' PT · ' + date + ' ' + time);
  };
  mbody.addEventListener('keydown', function(e){
    if(e.key !== 'Enter' || !e.target || !e.target.closest) return;
    const row = e.target.closest('.pt-rec-row.editing');
    if(!row) return;
    const sv = row.querySelector('[data-ptsave]');
    if(sv){ e.preventDefault(); doSavePtEdit(sv.getAttribute('data-ptsave')); }
  });
  mbody.addEventListener('click', function(e){
    /* 修改：切成行内编辑表单（日期 / 时间 / PT） */
    const ed = e.target.closest('[data-ptedit]');
    if(ed){
      closeModal();
      openPtLogModal(act, ses, ed.getAttribute('data-ptedit'));
      return;
    }
    if(e.target.closest('[data-ptcancel]')){
      closeModal();
      openPtLogModal(act, ses);
      return;
    }
    const sv = e.target.closest('[data-ptsave]');
    if(sv){ doSavePtEdit(sv.getAttribute('data-ptsave')); return; }
    const del = e.target.closest('[data-ptdel]');
    if(del){
      const id = del.getAttribute('data-ptdel');
      const rec = ((ses.pt && Array.isArray(ses.pt.recs)) ? ses.pt.recs : []).find(function(x){ return String(x.id) === String(id); });
      if(!rec) return;
      closeModal();
      /* 删除确认（应用内确认框，避免移动端 confirm 被拦） */
      openModal({
        title:'🗑 删除 PT 记录',
        sub:'删除后这条记录无法恢复，后续每日计划会按剩余记录重新计算。',
        body:'<p style="margin:0 0 6px;">确定删除【' + esc(fmtPtTime(rec.ts)) + ' · ' + fmtNum(rec.pt) + ' PT】这条记录吗？</p>' +
          '<p style="margin:0;font-size:11.5px;color:var(--muted);">删除后若它是最新一条，当前 PT 会回到上一条记录（没有则按 0 算）。</p>',
        actions:[
          {text:'取消', cls:'btn', onClick:function(){ closeModal(); openPtLogModal(act, ses); }},
          {text:'确认删除', cls:'btn primary', onClick:function(){
            if(ses.pt && Array.isArray(ses.pt.recs)){
              ses.pt.recs = ses.pt.recs.filter(function(x){ return String(x.id) !== String(id); });
            }
            save(); renderCalc(); closeModal(); openPtLogModal(act, ses);
            toast('已删除这条 PT 记录');
          }}
        ]
      });
    }
  });
}

function calcStatsHTML(act, ses){
  if(!act){
    return '<div class="calc-empty">还没有活动 🌸<br>点上面「＋ 新建活动」起一个，比如「秘宝之里」。</div>';
  }
  if(!ses){
    return '<div class="calc-empty">「' + esc(act.name) + '」下面还没有记录。<br>' +
      '点「＋ 新建记录」起个名字（比如「' + esc(calcDefaultSesName(act)) + '」）就能开始记了 🌸</div>';
  }
  const st = sesStats(ses);
  const closed = !!ses.closed;
  let h = '<div class="calc-stats">';
  h += calcSesMetaHTML(act, ses);
  h += calcTicketHTML(act, ses);
  h += calcPtHTML(act, ses);
  h += calcKcHTML(act, ses);
  if(closed){
    h += '<div class="calc-closed-bar">🔒 这次活动已于 ' + esc(fmtDate(new Date(ses.closed))) + ' 结束，记录已锁定</div>';
  }
  /* 统计入口已移到顶部工具栏，主页面不再放中间大按钮 */
  h += '</div>';
  return h;
}

/* 查看统计弹窗：只统计当前这一条活动记录，只显示合计（振数 / 小判 / 每把刀 / 花数），不列逐笔明细 */
function openCalcStats(actArg, sesArg){
  /* 从总览卡片点进来会指定这条记录；聚焦页/顶部按钮不传则跟随当前记录 */
  const act = actArg || curAct();
  const ses = sesArg || curSes();
  statViewAct = act; statViewSes = ses;   /* 记住当前看的这条，排序重绘时复用 */
  if(!ses){ toast('先新建一条活动记录再看统计', true); return; }
  const st = sesStats(ses);
  const t = ses.ticket || {buys:[]};
  const buys = Array.isArray(t.buys) ? t.buys : [];
  const spend = buys.reduce(function(s, b){ return s + (Number(b.cost) || 0); }, 0);
  const qty = buys.reduce(function(s, b){ return s + (Number(b.q) || 0); }, 0);

  /* 汇总四格：振数 / 小判合计（带张数）/ 登记天数 / 刀种 */
  let body = '<div class="st-sum">' +
    '<div class="st-sum-i"><b>' + st.total + '</b><span>振数</span></div>' +
    '<div class="st-sum-i"><b>' + fmtNum(spend) + '</b><span>花费小判</span></div>' +
    '<div class="st-sum-i"><b>' + st.days + '</b><span>登记天数</span></div>' +
    '<div class="st-sum-i"><b>' + st.kinds + '</b><span>刀种</span></div>' +
    '</div>';
  /* 小判合计一行：本次买券共几张 / 合计多少，不逐笔列 */
  if(buys.length){
    body += '<div class="st-sec"><div class="st-sec-t">🎫 花费小判合计 · 共 ' + qty + ' 张 / <b>' + fmtNum(spend) + '</b> 小判</div></div>';
  }

  /* 每把刀本次合计：可按数量多→少 / 少→多排序 */
  body += statSwordListHTML(ses, st);

  /* 花数分布 */
  const keys = Object.keys(st.byFlower).map(Number).sort(function(a, b){
    if(a === 0) return 1;
    if(b === 0) return -1;
    return b - a;
  });
  if(keys.length){
    body += '<div class="st-sec"><div class="st-sec-t">🌸 花数分布</div>';
    keys.forEach(function(k){
      const c = st.byFlower[k];
      const pct = st.total > 0 ? (c / st.total * 100) : 0;
      body += '<div class="calc-bar-row">' +
        '<div class="calc-bar-label">' + (k ? k + '花' : '未知') + '</div>' +
        '<div class="calc-bar-track"><div class="calc-bar-fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
        '<div class="calc-bar-val">' + c + ' 振 · ' + pct.toFixed(1) + '%</div>' +
        '</div>';
    });
    body += '</div>';
  }

  if(!st.total && !buys.length){
    body += '<div class="muted" style="text-align:center;padding:18px 0;">这条记录还没有登记掉落或买门票～</div>';
  }

  openModal({
    title: '📊 本次统计 · ' + ((act && act.name) || '活动'),
    sub: esc(ses.name) + (ses.closed ? '（已结束）' : '') + '　只看这一条记录的振数 / 小判 / 每把刀合计。',
    body: body,
    actions: [{text:'关闭', cls:'btn', onClick:closeModal}]
  });
  /* 排序：重绘弹窗内容，保持弹窗打开 */
  const mbody = document.querySelector('#modalRoot .modal-body');
  if(mbody){
    mbody.addEventListener('click', function(e){
      const sb = e.target.closest('[data-statsort]');
      if(sb){ statDropSort = sb.dataset.statsort === 'asc' ? 'asc' : 'desc'; openCalcStats(statViewAct, statViewSes); return; }
    });
  }
}

function calcDropsHTML(ses){
  if(!ses) return '';
  const st = sesStats(ses);
  const closed = !!ses.closed;
  const rows = Object.keys(st.drops).map(Number).filter(function(n){ return st.drops[n] > 0; });
  if(!rows.length) return '';
  const mode = SORT_MODES[calcSortMode] || SORT_MODES[0];
  /* 每把刀的最早 / 最近登记时间，供「时间先→后」「时间后→先」排序 */
  const firstT = {}, lastT = {};
  rows.forEach(function(n){
    const dt = dropTimeOf(ses, n);
    const arr = dt ? (dt.times || [dt.ts]) : [];
    firstT[n] = arr.length ? arr[0] : 0;
    lastT[n] = arr.length ? arr[arr.length - 1] : 0;
  });
  rows.sort(function(a, b){
    let d = 0;
    if(mode.dim === 'count') d = st.drops[a] - st.drops[b];   /* 统一按升序基准，desc 时在下面翻转 */
    else if(mode.dim === 'no') d = a - b;
    else {
      const map = mode.dir === 'desc' ? lastT : firstT;
      if(!map[a] && map[b]) return 1;       /* 没时间的排最后 */
      if(map[a] && !map[b]) return -1;
      d = map[a] - map[b];
    }
    if(mode.dir === 'desc') d = -d;
    return d || (a - b);                    /* 同值时按编号，保证顺序稳定 */
  });
  function sortBtn(dim, txt){
    return '<button class="calc-sort-btn' + (mode.dim === dim ? ' active' : '') +
      '" data-csort="' + dim + '" title="点击切换正反方向">' + txt + '</button>';
  }
  const btnCount = mode.dim === 'count' ? (mode.dir === 'desc' ? '数量多→少' : '数量少→多') : '数量';
  const btnTime  = mode.dim === 'time'  ? (mode.dir === 'asc' ? '时间先→后' : '时间后→先') : '时间';
  const btnNo    = mode.dim === 'no'    ? (mode.dir === 'asc' ? '编号前→后' : '编号后→前') : '刀账';
  return '<div class="calc-drops">' +
    '<div class="calc-drops-title"><span>掉落明细（' + rows.length + ' 种 · ' + st.total + ' 振）</span>' +
      '<span class="calc-drops-tools">' +
        (closed ? '' : '<button class="calc-undo-last" data-undolast="1" title="撤回最近登记的一把，乱舞/日志/统计一并回退">↩ 撤回上一把</button>') +
        '<span class="calc-sort">' +
          sortBtn('count', btnCount) + sortBtn('time', btnTime) + sortBtn('no', btnNo) +
        '</span>' +
      '</span></div>' +
    rows.map(function(no){
      const t = swordType(no);
      /* 标亮：账号里未拥有 / 自己补录的新刀（模板里没有），一眼看出哪些还没拿到 */
      const row = rowOf(no);
      const isNew = !isTplSword(no);
      const unowned = row && Number(row.own) === 0;
      const hi = isNew ? ' hi-new' : (unowned ? ' hi-unowned' : '');
      const badge = isNew
        ? '<span class="calc-drop-badge new">新刀</span>'
        : (unowned ? '<span class="calc-drop-badge unowned">未拥有</span>' : '');
      /* 掉落明细只登记数量，不再提供改编号 / 花数 / 名称的入口（那些到图鉴页改） */
      const dt = dropTimeOf(ses, no);
      const multi = dt && dt.times && dt.times.length > 1 ? '<span class="dt-multi">×' + dt.times.length + '</span>' : '';
      /* 时间排序时，行内显示的时间要与排序键一致（先→后显示最早，后→先显示最近），否则看着像没排对 */
      const shownTs = (mode.dim === 'time' && mode.dir === 'asc' && dt && dt.times && dt.times.length)
        ? dt.times[0] : (dt ? dt.ts : 0);
      const timeTip = dt ? ' title="点看全部登记时间" data-dtime="' + no + '" role="button" tabindex="0"' : '';
      return '<div class="calc-drop-item' + hi + '">' +
        '<span class="calc-drop-no">No.' + padNo(no) + '</span>' +
        '<span class="calc-drop-name">' + esc(swordName(no)) + '</span>' + badge +
        (t ? '<span class="calc-drop-type">' + esc(t) + '</span>' : '') +
        (dt ? '<span class="calc-drop-time"' + timeTip + '>🕐 ' + dropTimeLabel(shownTs, dt.precise) + multi + '</span>' : '') +
        '<span class="calc-drop-flower">' + flowerLabel(no) + '</span>' +
        '<span class="calc-drop-ctrl">' +
          (closed ? '' : '<button class="calc-drop-undo" data-cminus="' + no + '">－</button>') +
          '<span class="calc-drop-count">× ' + st.drops[no] + '</span>' +
          (closed ? '' : '<button class="calc-drop-undo" data-cplus="' + no + '">＋</button>') +
        '</span>' +
        '</div>';
    }).join('') +
    '</div>';
}

function calcHistHTML(){
  const c = calcStateOf();
  const items = [];
  c.acts.forEach(function(a){
    a.sessions.forEach(function(s){
      if(s.closed) items.push({act:a, ses:s});
    });
  });
  if(!items.length) return '';
  items.sort(function(x, y){ return y.ses.closed - x.ses.closed; });
  return '<div class="calc-drops calc-hist">' +
    '<div class="calc-drops-title"><span>历史总表（' + items.length + ' 次已结束的活动）</span></div>' +
    items.map(function(it){
      const t = sesStats(it.ses);
      const sp = sesSpan(it.ses);
      return '<div class="calc-drop-item" data-hist="' + it.act.id + '|' + it.ses.id + '">' +
        '<span class="calc-drop-name">' + esc(it.ses.name) + '</span>' +
        '<span class="calc-drop-type">' + esc(it.act.name) + '</span>' +
        '<span class="calc-drop-count">' + sp[0].slice(5).replace('-', '/') + (it.ses.startT ? ' ' + it.ses.startT : '') + '–' +
          sp[1].slice(5).replace('-', '/') + (it.ses.endT ? ' ' + it.ses.endT : '') + ' · ' + t.total + ' 振</span>' +
        '</div>';
    }).join('') +
    '</div>';
}

function calcDefaultSesName(act){
  const dt = new Date();
  const m = act.name.match(/（([^）]+)）/);
  const short = m ? m[1].split('/')[0] : act.name;
  return (dt.getMonth() + 1) + '.' + dt.getDate() + short;
}

/* ---------- 刀名搜索 ---------- */
function calcBaseRows(){
  const d = curData();
  if(!d) return [];
  return d.tw.slice().sort(function(a, b){ return cmpNo(a.no, b.no); });
}
/* 编号输入：003 / 3 / No.003 / no.3 / #3 / 003-2 / 3-2 都认；分身返回 "3-2" 字符串 */
function noQuery(q){
  const s = String(q || '').trim().toLowerCase()
    .replace(/^[#＃]\s*/, '')
    .replace(/^no\s*\.?\s*/, '');
  if(/^\d{1,4}-\d{1,3}$/.test(s)) return normNo(s) || 0;   /* 分身号 */
  if(/^\d{1,4}$/.test(s)){
    const n = parseInt(s, 10);
    return n > 0 ? n : 0;
  }
  return 0;
}
function renderCalcSuggest(kw){
  const box = $('#calcSuggest');
  if(!box) return;
  const q = (kw || '').trim().toLowerCase();
  if(!q){ box.innerHTML = ''; box.classList.remove('show'); return; }
  const qn = noQuery(q);
  let hits = calcBaseRows().filter(function(x){
    return x.name.toLowerCase().indexOf(q) >= 0 || padNo(x.no) === q || ('no.' + x.no) === q ||
           (qn > 0 && String(x.no) === String(qn));
  });
  if(!hits.length){
    hits = calcBaseRows().filter(function(x){ return (x.src || '').toLowerCase().indexOf(q) >= 0; });
  }
  hits = hits.slice(0, 24);
  calcSuggestIdx = hits.length ? 0 : -1;
  box.innerHTML = hits.length
    ? hits.map(function(x, i){
        return '<div class="calc-suggest-item' + (i === 0 ? ' on' : '') + '" data-no="' + x.no + '">' +
          esc(x.name) + '<i>No.' + padNo(x.no) + ' · ' + esc(x.type) + ' · ' + flowerLabel(x.no) + '</i></div>';
      }).join('')
    : '<div class="calc-suggest-empty"><span>没有找到这把刀…</span>' +
      '<button class="calc-suggest-add" data-addsw="1">＋ 补录进图鉴</button></div>';
  box.classList.add('show');
}
function pickCalcSword(no){
  calcPickNo = normNo(no) || 0;
  const inp = $('#calcInput');
  if(inp) inp.value = calcPickNo ? swordName(calcPickNo) : '';
  $('#calcPicker').classList.toggle('has-text', !!(inp && inp.value));
  $('#calcSuggest').classList.remove('show');
  calcSuggestIdx = -1;
}
function resolveSword(){
  if(calcPickNo) return calcPickNo;
  const kw = ($('#calcInput').value || '').trim();
  if(!kw) return 0;
  const q = kw.toLowerCase();
  const list = calcBaseRows();
  const exact = list.filter(function(x){ return x.name.toLowerCase() === q; });
  if(exact.length) return exact[0].no;
  const num = noQuery(q);
  if(num && rowOf(num)) return num;
  const part = list.filter(function(x){ return x.name.toLowerCase().indexOf(q) >= 0; });
  return part.length === 1 ? part[0].no : 0;
}

/* ---------- 活动记录里改刀剑资料 / 补录新刀（都写回图鉴） ---------- */
function flOptions(sel){
  sel = clampNum(sel, 0, 6, 0);
  let h = '<option value="0"' + (sel === 0 ? ' selected' : '') + '>未知</option>';
  for(let i = 1; i <= 6; i++){
    h += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + i + ' 花</option>';
  }
  return h;
}
function typeOptions(sel){
  return TYPES.map(function(t){ return '<option value="' + t + '"' + (t === sel ? ' selected' : '') + '>' + t + '</option>'; }).join('');
}
function openSwordMeta(no){
  const d = curData();
  const row = rowOf(no);
  if(!d) return;
  if(!row){ openSwordRestore(no); return; }
  const fl = clampNum(row.fl, 0, 6, 0);
  const nameLock = isTplSword(no);
  openModal({
    title: nameLock ? '✎ 同步花数到图鉴' : '✎ 同步到图鉴',
    sub: nameLock
      ? '「' + row.name + '」的刀名随全服刀帐统一，这里只改花数；图鉴卡片和乱舞进度会跟着更新。'
      : '这里改的是图鉴里的「' + row.name + '」：名称、花数保存后，图鉴卡片、筛选和乱舞进度都会跟着更新。',
    body:'<div class="add-grid">' +
        '<label class="fld"><span>编号</span><input type="text" value="No.' + padNo(no) + '" disabled></label>' +
        '<label class="fld"><span>花数</span><select id="smFl">' + flOptions(fl) + '</select></label>' +
        (nameLock ? '' :
          '<label class="fld full"><span>名称</span><input type="text" id="smName" maxlength="20" value="' + esc(row.name) + '"></label>') +
        '</div>' +
        '<p class="calc-form-tip">花数决定每一级乱舞要喂多少把；改小以后进度超过上限会自动进位，改大则进度不变。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存并同步', cls:'btn primary', onClick:function(){
        const nameEl = $('#smName');
        const name = nameLock || !nameEl ? row.name : ((nameEl.value || '').trim().slice(0, 20) || row.name);
        const nfl = clampNum($('#smFl').value, 0, 6, row.fl || 0);
        syncSwordMeta(no, name, nfl);
        closeModal();
      }}
    ]
  });
  if(!nameLock) setTimeout(function(){ const el = $('#smName'); if(el){ el.focus(); el.select(); } }, 60);
}

/* 把名称 / 花数写回图鉴，并补一条变动记录 */
function syncSwordMeta(no, name, fl){
  const d = curData();
  const row = rowOf(no);
  if(!d || !row) return;
  const before = {name:row.name, fl:clampNum(row.fl, 0, 6, 0), r:clampNum(row.r, 1, RB_MAX(), 1)};
  const changes = [];
  if(name !== before.name) changes.push({f:'name', from:before.name, to:name});
  if(fl !== before.fl) changes.push({f:'fl', from:before.fl, to:fl});
  if(!changes.length){ toast('「' + row.name + '」没有改动'); return; }
  row.name = name;
  row.fl = fl;
  /* 花数变了，进度上限跟着变，超出的部分自动进位 */
  let carry = 0;
  while(row.r < RB_MAX()){
    const need = ranbuNeed(row.fl, row.r);
    if(!need || clampNum(row.rp, 0, 999, 0) < need) break;
    row.rp = clampNum(row.rp, 0, 999, 0) - need;
    row.r += 1;
    carry++;
  }
  if(row.r >= RB_MAX()){ row.r = RB_MAX(); row.rp = 0; }
  if(carry) changes.push({f:'r', from:before.r, to:row.r});
  if(!Array.isArray(d.logs)) d.logs = [];
  const act = curAct();
  d.logs.unshift({id:uid(), no:no, name:row.name, act:(act && act.name) || '',
                  changes:changes, ts:Date.now()});
  capLogs(d);
  save();
  renderCatalog(); renderStats(); renderFilters(); renderLogs(); renderSidebar(); renderCalc();
  toast('「' + row.name + '」已同步到图鉴' + (carry ? ' · 乱舞 ' + before.r + '→' + row.r + ' 🎉' : ''));
}

/* 图鉴里这一振被删了，但活动记录还留着 → 补录回去 */
function openSwordRestore(no){
  const d = curData();
  if(!d) return;
  openModal({
    title:'⚠ 图鉴里没有这一振',
    sub:'No.' + padNo(no) + ' 已经从图鉴里删掉了。补录回来才能继续改名称和花数。',
    body:'<div class="add-grid">' +
        '<label class="fld"><span>编号</span><input type="text" value="No.' + padNo(no) + '" disabled></label>' +
        '<label class="fld"><span>花数</span><select id="srFl">' + flOptions(0) + '</select></label>' +
        '<label class="fld full"><span>名称</span><input type="text" id="srName" maxlength="20" placeholder="这把刀的名字"></label>' +
        '<label class="fld"><span>刀种</span><select id="srType">' + typeOptions('打刀') + '</select></label>' +
        '</div>' +
        '<p class="calc-form-tip">补录后会按「乱舞 1、普、Lv1」重新进图鉴，极化默认<b>未开放</b>，掉落次数保持不变。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'补录回图鉴', cls:'btn primary', onClick:function(){
        const name = ($('#srName').value || '').trim();
        if(!name){ toast('请先填写刀剑名称', true); $('#srName').focus(); return; }
        const row = {no:no, name:name.slice(0, 20),
                     type: TYPES.indexOf($('#srType').value) >= 0 ? $('#srType').value : '打刀',
                     k:0, r:1, rp:0, lv:1, exp:0, src:'',
                     fl: clampNum($('#srFl').value, 0, 6, 0), own:1};
        const beforeR = d.tw.length;
        d.tw.push(row);
        d.tw.sort(function(a, b){ return cmpNo(a.no, b.no); });
        /* 补录的刀按普刀重建，极化保持未开放 */
        if(!Array.isArray(d.open)) d.open = [];
        pushLog({kind:'new', no:no, name:row.name,
                 act:(curAct() && curAct().name) || '', ses:(curSes() && curSes().name) || '',
                 changes:[{f:'roster', from:beforeR, to:d.tw.length}]});
        save(); closeModal();
        renderCatalog(); renderStats(); renderFilters(); renderSidebar(); renderCalc();
        toast('「' + row.name + '」已补录回图鉴 · 刀帐 ' + beforeR + '→' + d.tw.length);
      }}
    ]
  });
  setTimeout(function(){ const el = $('#srName'); if(el) el.focus(); }, 60);
}

/* 活动记录里补录一把图鉴没有的刀，可选同时登记到当前记录 */
function calcNewSwordFromCalc(){
  const d = curData();
  if(!d){ toast('请先新建账号', true); return; }
  const nextNo = d.tw.reduce(function(m, x){ return Math.max(m, Number(x.no) || 0); }, 0) + 1;
  const pre = ($('#calcInput') ? $('#calcInput').value : '').trim();
  const preName = /^\d+$/.test(pre) ? '' : pre;
  openModal({
    title:'＋ 补录新刀',
    sub:'图鉴里没有的刀在这里补：填好编号、名称、花数就会进图鉴，同时把这一把登记到当前记录。',
    body:'<div class="add-grid">' +
        '<label class="fld"><span>编号</span><input type="number" id="csNo" min="1" max="9999" step="1" value="' + nextNo + '"></label>' +
        '<label class="fld"><span>花数</span><select id="csFl">' + flOptions(0) + '</select></label>' +
        '<label class="fld full"><span>名称</span><input type="text" id="csName" maxlength="20" placeholder="如 山姥切国広" value="' + esc(preName.slice(0, 20)) + '"></label>' +
        '<label class="fld"><span>刀种</span><select id="csType">' + typeOptions('打刀') + '</select></label>' +
        '</div>' +
        '<p class="calc-form-tip" id="csTip">花数不确定就先选「未知」，之后到图鉴页改；这里只登记掉落次数。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'补录并登记', cls:'btn primary', onClick:function(){
        const name = ($('#csName').value || '').trim();
        if(!name){ toast('请先填写刀剑名称', true); $('#csName').focus(); return; }

        /* 先查刀帐和图鉴：已有的刀不重复新增，只是改成已拥有并直接登记 */
        const raw = rawOfInput('', name);
        const exist = d.tw.filter(function(x){ return x.name === name; })[0] ||
                      (raw ? d.tw.filter(function(x){ return x.no === raw.no; })[0] : null);
        if(exist || raw){
          let hit = exist;
          if(hit){
            if(Number(hit.own) === 0){
              hit.own = 1;
              if(!(Number(hit.fl) > 0)) hit.fl = FLOWER[hit.no-1] || 0;
              pushLog({kind:'sword', no:hit.no, name:hit.name, act:(curAct() && curAct().name) || '',
                       ses:(curSes() && curSes().name) || '', changes:[{f:'own', from:0, to:1}]});
            }
          }else{
            const beforeB = d.tw.length;
            hit = {no:raw.no, name:raw.name, type:raw.type, k:0, r:1, rp:0,
                   lv:1, exp:0, src:'', fl:poolFl(raw), own:1};
            d.tw.push(hit);
            pushLog({kind:'new', no:hit.no, name:hit.name, act:(curAct() && curAct().name) || '',
                     ses:(curSes() && curSes().name) || '',
                     changes:[{f:'roster', from:beforeB, to:d.tw.length}]});
            d.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
            if(!Array.isArray(d.open)) d.open = [];
            if(raw.k === 1 && d.open.indexOf(raw.no) < 0) d.open.push(raw.no);
          }
          save(); closeModal();
          renderCatalog(); renderStats(); renderFilters(); renderSidebar();
          const ses = curSes();
          if(ses && !ses.closed){
            const day = calcDayKey();
            ses.daily[day] = ses.daily[day] || {};
            ses.daily[day][hit.no] = (ses.daily[day][hit.no] || 0) + 1;
            ses.firsts = ses.firsts || {};
            if(!ses.firsts[hit.no]) ses.firsts[hit.no] = day;
            save(); renderCalc();
            calcStatus('🌸 ' + hit.name + ' 已在图鉴里，已标记为拥有并登记（本次 ' + sesTotal(ses) + ' 振）');
          }else{
            renderCalc();
            toast('「' + hit.name + '」已在图鉴里，已标记为拥有；现在没有可登记的记录');
          }
          return;
        }

        const no = clampNum($('#csNo').value, 1, 9999, nextNo);
        if(d.tw.some(function(x){ return String(x.no) === String(no); })){
          toast('编号 No.' + padNo(no) + ' 已被占用，换一个', true);
          $('#csNo').focus(); return;
        }
        const row = {no:no, name:name.slice(0, 20),
                     type: TYPES.indexOf($('#csType').value) >= 0 ? $('#csType').value : '打刀',
                     k:0, r:1, rp:0, lv:1, exp:0, src:'',
                     fl: clampNum($('#csFl').value, 0, 6, 0), own:1};
        const beforeC = d.tw.length;
        d.tw.push(row);
        pushLog({kind:'new', no:row.no, name:row.name, act:(curAct() && curAct().name) || '',
                 ses:(curSes() && curSes().name) || '',
                 changes:[{f:'roster', from:beforeC, to:d.tw.length}]});
        d.tw.sort(function(a, b){ return cmpNo(a.no, b.no); });
        /* 补录的新刀默认极化未开放 */
        save(); closeModal();
        renderCatalog(); renderStats(); renderFilters(); renderSidebar();
        const ses = curSes();
        if(ses && !ses.closed){
          /* 这一把就是刚入库的那一振，乱舞已经是 1，不再重复 +1 */
          const day = calcDayKey();
          ses.daily[day] = ses.daily[day] || {};
          ses.daily[day][no] = (ses.daily[day][no] || 0) + 1;
          ses.firsts = ses.firsts || {};
          if(!ses.firsts[no]) ses.firsts[no] = day;
          save(); renderCalc();
          calcStatus('🌸 ' + row.name + ' 已补录并登记到「' + ses.name + '」（本次 ' + sesTotal(ses) + ' 振）');
        }else{
          renderCalc();
          toast('「' + row.name + '」已补录进图鉴；现在没有可登记的记录');
        }
      }}
    ]
  });
  /* 边输边提示：这次到底是「新增」还是「标记已有」，免得补完以为没记日志 */
  const csN = $('#csName'), csTip = $('#csTip');
  const csBtn = document.querySelector('#modalRoot .modal-foot .btn.primary');
  const csHint = function(){
    if(!csN || !csTip) return;
    const nm = (csN.value || '').trim();
    if(!nm){
      csTip.textContent = '花数不确定就先选「未知」，之后到图鉴页改；这里只登记掉落次数。';
      if(csBtn) csBtn.textContent = '补录并登记';
      return;
    }
    const raw = rawOfInput('', nm);
    const ex = d.tw.filter(function(x){ return x.name === nm; })[0] ||
               (raw ? d.tw.filter(function(x){ return x.no === raw.no; })[0] : null);
    if(ex){
      csTip.innerHTML = '图鉴里已经有「' + esc(ex.name) + '」' +
        (Number(ex.own) === 0 ? '（未拥有）' : '') +
        '，保存后只标记为已拥有并登记，不会新增，也不记「新刀」日志。';
      if(csBtn) csBtn.textContent = '标记并登记';
    }else if(raw){
      csTip.innerHTML = '刀帐里有「' + esc(raw.name) + '」（No.' + padNo(raw.no) +
        '），保存后按刀帐补回图鉴并登记，记一条「新刀」日志。';
      if(csBtn) csBtn.textContent = '补回并登记';
    }else{
      csTip.innerHTML = '会作为新刀补进图鉴（刀帐 +1），并记一条「新刀」日志。';
      if(csBtn) csBtn.textContent = '补录并登记';
    }
  };
  if(csN) csN.addEventListener('input', csHint);
  csHint();
  setTimeout(function(){ const el = $('#csName'); if(el){ el.focus(); el.select(); } }, 60);
}

/* ---------- 登记 ---------- */
/* 活动记录里登记了一把图鉴没有的刀：直接补录一行（普刀 · 乱舞 1 · Lv1），并记一条「新刀」日志 */
function autoAddSword(name, act, ses){
  const d = curData();
  if(!d) return 0;
  const kw = String(name || '').trim().slice(0, 20);
  if(!kw) return 0;
  let raw = rawOfInput('', kw);
  if(!raw){
    const q = kw.toLowerCase();
    const hits = rosterPool().filter(function(r){ return !r.custom && r.name.toLowerCase().indexOf(q) >= 0; });
    if(hits.length === 1) raw = poolByNo(hits[0].no);   // 只命中一把就按刀帐补名
  }
  const qno = noQuery(kw);
  const maxNo = d.tw.reduce(function(m, x){ return Math.max(m, Number(x.no) || 0); }, 0);
  let no = raw ? raw.no : ((qno && !d.tw.some(function(x){ return x.no === qno; })) ? qno : maxNo + 1);
  if(!no || d.tw.some(function(x){ return String(x.no) === String(no); })) return 0;
  const row = {no:no, name:raw ? raw.name : kw, type:raw ? raw.type : '太刀',
               k:0, r:1, rp:0, lv:1, exp:0, src:'', fl:raw ? poolFl(raw) : 0, own:1};
  const before = d.tw.length;
  d.tw.push(row);
  d.tw.sort(function(a, b){ return cmpNo(a.no, b.no); });
  pushLog({kind:'new', no:no, name:row.name, act:(act && act.name) || '',
           ses:(ses && ses.name) || '', changes:[{f:'roster', from:before, to:d.tw.length}]});
  renderStats(); renderFilters();
  if(ui.tab === 'catalog') renderCatalog();
  return no;
}
function addDrop(){
  const d = curData();
  const c = calcStateOf();
  const ses = curSes();
  const act = curAct();
  if(!d || !c) return;
  if(!ses){ toast('先在「记录存档」里新建一条记录', true); return; }
  if(ses.closed){ toast('这次活动已结束，点「重新打开」才能继续记', true); return; }
  let no = resolveSword();
  let addedTip = '';
  let justAdded = false;
  if(!no){
    /* 图鉴里没有 → 自动补录，本次这一把照常登记 */
    no = autoAddSword(($('#calcInput').value || '').trim(), act, ses);
    if(!no){
      toast('没找到这把刀，从下拉里选一把，或把名字/编号打全', true);
      $('#calcInput').focus();
      return;
    }
    calcPickNo = no;
    const inp0 = $('#calcInput');
    if(inp0) inp0.value = swordName(no);
    const pk = $('#calcPicker');
    if(pk) pk.classList.add('has-text');
    justAdded = true;
    addedTip = ' · ＋ 新刀已补录（普刀 · 乱舞 1 · Lv1 · 极化未开放，下次登记开始喂乱舞）';
    renderCatalog();
  }
  const day = calcDayKey();
  const nowTs = Date.now();
  /* 记录这一把的每一次登记时间（明细行显示最近、点开看全部），留下旧数组供撤销精确回退 */
  ses.dtimes = ses.dtimes || {};
  const prevDts = dtsArr(ses.dtimes[no]);
  ses.dtimes[no] = prevDts.concat([nowTs]);
  /* 撤销快照：记下登记前的日志 id 集合，登记后 diff 出这次新增的日志 */
  const oldLogIds = {};
  (d.logs || []).forEach(function(l){ oldLogIds[l.id] = 1; });
  const rbBefore = (function(){ const x = rowOf(no); return x ? {r:clampNum(x.r,1,RB_MAX(),1), rp:clampNum(x.rp,0,999,0)} : null; })();
  ses.daily[day] = ses.daily[day] || {};
  ses.daily[day][no] = (ses.daily[day][no] || 0) + 1;
  ses.firsts = ses.firsts || {};
  const isFirst = !ses.firsts[no];
  if(isFirst) ses.firsts[no] = day;

  const row = rowOf(no);
  /* 掉了一把就说明拿到了：未拥有 → 已拥有 */
  if(row && Number(row.own) === 0){
    row.own = 1;
    pushLog({kind:'sword', no:no, name:row.name, act:(act && act.name) || '', ses:(ses && ses.name) || '',
             changes:[{f:'own', from:0, to:1}]});
  }
  /* 图鉴里这振还没设花数 → 按刀帐花数补上，再算乱舞 */
  if(row && !(Number(row.fl) > 0)){
    const flSeed = Number(row.fl) > 0 ? Number(row.fl) : (FLOWER[baseOf(no) - 1] || 0);
    if(flSeed){
      row.fl = flSeed;
      if(!Array.isArray(d.logs)) d.logs = [];
      d.logs.unshift({id:uid(), no:no, name:row.name, act:(act && act.name) || '',
                      changes:[{f:'fl', from:0, to:flSeed}], ts:Date.now()});
      capLogs(d);
      renderLogs();
    }
  }

  /* 可选：把这一把喂进图鉴里的乱舞进度 */
  let boostTxt = '';
  /* 刚补录的刀保持乱舞 1：这一把只计入活动统计，不重复喂进度 */
  /* 先喂乱舞，再判断是否真的变了（喂之前 row 的 r/rp 还等于 rbBefore，判断会永远为 false） */
  if(c.lvlSync && !justAdded) boostTxt = applyRanbuGain(no, act, ses);
  const rbDidFeed = !!(c.lvlSync && !justAdded && rbBefore && rowOf(no) &&
    (Number(rowOf(no).r) !== rbBefore.r || Number(rowOf(no).rp) !== rbBefore.rp));
  /* 收集这次登记产生的所有日志 id，供撤销精确删除 */
  const newLogIds = (d.logs || []).filter(function(l){ return !oldLogIds[l.id]; }).map(function(l){ return String(l.id); });
  ses.lastOp = {
    no:no, day:day, ts:nowTs, prevDts:prevDts,
    rb: !!rbDidFeed,
    fromR: rbBefore ? rbBefore.r : 1,
    fromRp: rbBefore ? rbBefore.rp : 0,
    wasFirst: isFirst,
    logIds: newLogIds,
    newSword: justAdded
  };
  save();
  renderCalc();
  calcStatus('🌸 ' + swordName(no) + ' 已登记（今日 ' + ses.daily[day][no] + ' 振·本次 ' + sesTotal(ses) + ' 振）' +
    (isFirst ? ' · 本次首振' : '') + boostTxt + addedTip + ' · 可点「↩ 撤销一把」回退');
  toast('🌸 已登记 ' + swordName(no) + ' · 本次 ' + sesTotal(ses) + ' 振');
  const inp = $('#calcInput');
  if(inp && inp.value) inp.select();
}

/* 乱舞进度变动的核心：delta=+1 喂一把（喂满自动升级，满 RB_MAX 不再加）；
   delta=-1 退一把（rp 退回上一级并跨级回退，乱舞 1 且 rp=0 时不再退）。
   返回 {changed, r, rp, fromR, fromRp, msg}；真正写日志由调用方决定，便于撤销时精确回滚。
   justAdd：登记的是刚补录的新刀，这一把不喂进度（和原登记逻辑一致）。 */
function ranbuDeltaCore(no, delta, justAdd){
  const x = rowOf(no);
  if(!x) return null;
  let r = clampNum(x.r, 1, RB_MAX(), 1);
  let rp = clampNum(x.rp, 0, 999, 0);
  const fl = clampNum(x.fl, 0, 6, 0);
  const fromR = r, fromRp = rp;
  if(delta > 0){
    if(justAdd) return {changed:false, r:r, rp:rp, fromR:fromR, fromRp:fromRp, msg:''};
    if(r >= RB_MAX()) return {changed:false, r:r, rp:rp, fromR:fromR, fromRp:fromRp, msg:' · 乱舞已满'};
    const need = ranbuNeed(fl, r);
    if(!need) return {changed:false, r:r, rp:rp, fromR:fromR, fromRp:fromRp, msg:' · 花数未设，未记进度'};
    rp += 1;
    while(r < RB_MAX() && rp >= ranbuNeed(fl, r)){ rp -= ranbuNeed(fl, r); r += 1; }
    if(r >= RB_MAX()){ r = RB_MAX(); rp = 0; }
  }else{
    if(r <= 1 && rp <= 0) return {changed:false, r:r, rp:rp, fromR:fromR, fromRp:fromRp, msg:''};
    if(rp > 0){ rp -= 1; }
    else{
      /* 本级没进度可退 → 退回上一级，rp 设成上一级所需-1（即从上一级末尾退一把） */
      const prevNeed = ranbuNeed(fl, r - 1);
      r -= 1;
      rp = Math.max(0, (prevNeed || 1) - 1);
    }
  }
  x.r = r; x.rp = rp;
  return {changed:true, r:r, rp:rp, fromR:fromR, fromRp:fromRp, msg:''};
}
/* 写一条乱舞变动日志（gain 可正可负；渲染层按方向显示） */
function logRanbuDelta(no, act, ses, res, delta, justAdd){
  const x = rowOf(no);
  if(!x) return;
  const fl = clampNum(x.fl, 0, 6, 0);
  pushLog({
    kind:'ranbu', no:no, name:x.name, act:(act && act.name) || '',
    ses:(ses && ses.name) || '', src:'活动',
    changes:[{f:'ranbu', r:res.fromR, rp:res.fromRp, r2:res.r, rp2:res.rp,
              n:ranbuNeed(fl, res.fromR) || 0,
              n2: res.r >= RB_MAX() ? 0 : (ranbuNeed(fl, res.r) || 0),
              gain: delta * (justAdd ? 0 : 1)}]
  });
}
/* 登记一把 → 喂乱舞 +1（喂满自动升级）。返回状态文字。 */
function applyRanbuGain(no, act, ses){
  const res = ranbuDeltaCore(no, +1, false);
  if(!res) return '';
  if(!res.changed) return res.msg;
  logRanbuDelta(no, act, ses, res, +1, false);
  renderStats(); renderFilters();
  if(res.r !== res.fromR) return ' · 乱舞 ' + res.fromR + '→' + res.r + ' 🎉';
  return ' · 乱舞 ' + res.r + ' · 升' + (res.r+1) + ' 还差 ' + Math.max(0, (ranbuNeed(clampNum(rowOf(no).fl,0,6,0), res.r) || 0) - res.rp) + ' 把';
}
/* 减一把 → 乱舞回退 -1（跨级退回）。返回状态文字。 */
function applyRanbuRewind(no, act, ses){
  const res = ranbuDeltaCore(no, -1, false);
  if(!res) return '';
  if(!res.changed) return '';
  logRanbuDelta(no, act, ses, res, -1, false);
  renderStats(); renderFilters();
  if(res.r !== res.fromR) return ' · 乱舞 ' + res.fromR + '→' + res.r + '（回退）';
  return ' · 乱舞 ' + res.r + ' · 进度 -1';
}

function calcPlusMinus(no, plus){
  const c = calcStateOf();
  const act = curAct();
  const ses = curSes();
  if(!ses || ses.closed) return;
  ses.daily = ses.daily || {};
  let rbTxt = '';
  ses.dtimes = ses.dtimes || {};
  if(plus){
    const day = calcDayKey();
    ses.daily[day] = ses.daily[day] || {};
    ses.daily[day][no] = (ses.daily[day][no] || 0) + 1;
    ses.dtimes[no] = dtsArr(ses.dtimes[no]).concat([Date.now()]);
    /* 加：同步喂乱舞（满级不加），和「掉了一把」口径一致 */
    if(c && c.lvlSync) rbTxt = applyRanbuGain(no, act, ses);
  }else{
    const days = Object.keys(ses.daily).filter(function(d){ return (ses.daily[d] || {})[no] > 0; }).sort().reverse();
    if(!days.length) return;
    const day = days[0];
    ses.daily[day][no] -= 1;
    if(ses.daily[day][no] <= 0) delete ses.daily[day][no];
    if(!Object.keys(ses.daily[day]).length) delete ses.daily[day];
    /* 减一把 → 移除最近一条登记时间；减到本次为 0 → 时间全清掉 */
    if(!(sesDrops(ses)[no] > 0)) delete ses.dtimes[no];
    else { const arr = dtsArr(ses.dtimes[no]); arr.pop(); ses.dtimes[no] = arr; }
    /* 减：乱舞同步回退（跨级退回，乱舞1·0不再退） */
    if(c && c.lvlSync) rbTxt = applyRanbuRewind(no, act, ses);
  }
  /* 手动 ± 改动后，撤销快照不再可靠（乱舞可能已被别处改），清掉防误撤 */
  ses.lastOp = null;
  save();
  renderCalc();
  /* 增减后给出明确提示：哪把刀、+1/−1、现在几振、本次共几振、乱舞是否跟着动。
     原来只有登记框旁一行小字，手机上滑到明细列表根本看不到，改用居中的 toast。 */
  const nowCnt = (sesStats(ses).drops || {})[no] || 0;
  const msg = '🌸 ' + swordName(no) + ' ' + (plus ? '+1' : '−1') +
    (nowCnt ? ' · 现在 ×' + nowCnt : ' · 已移除') +
    '（本次共 ' + sesTotal(ses) + ' 振）' + rbTxt;
  calcStatus(msg);
  toast(msg, false, 2800);
}

/* 撤销最近一次登记：完整回退 daily / 乱舞 / 日志 / 首振 / 补录新刀。
   只回退「最近一把」登记（lastOp 由 addDrop 写入，任何后续 ± 会清空它）。 */
function undoLastDrop(){
  const d = curData();
  const ses = curSes();
  if(!d || !ses || ses.closed){ toast('这次记录已结束，不能撤回', true); return; }
  /* 没有精确快照（登记后又用 ± 调过）→ 按最近登记时间退一把，保证按钮随时可用 */
  if(!ses.lastOp){
    const dts = ses.dtimes || {};
    let bestNo = 0, bestTs = 0;
    Object.keys(dts).forEach(function(k){
      const n = normNo(k), arr = dtsArr(dts[k]);
      const ts = arr.length ? arr[arr.length - 1] : 0;
      if(ts > bestTs && (sesDrops(ses)[String(n)] || 0) > 0){ bestTs = ts; bestNo = n; }
    });
    if(bestNo){ calcPlusMinus(bestNo, false); return; }
    toast('没有可撤回的登记', true); return;
  }
  const op = ses.lastOp;
  const no = op.no;
  /* 1) 回退这一把的每日计数 */
  if(op.day && ses.daily && ses.daily[op.day] && (ses.daily[op.day][no] || 0) > 0){
    ses.daily[op.day][no] -= 1;
    if(ses.daily[op.day][no] <= 0) delete ses.daily[op.day][no];
    if(!Object.keys(ses.daily[op.day]).length) delete ses.daily[op.day];
  }
  /* 2) 登记时间回退：还有这把刀就恢复登记前的全部时间，没了就清掉 */
  if(ses.dtimes){
    if(sesDrops(ses)[no] > 0){
      const prev = dtsArr(op.prevDts);
      if(prev.length) ses.dtimes[no] = prev; else delete ses.dtimes[no];
    } else delete ses.dtimes[no];
  }
  /* 首振回退 */
  if(op.wasFirst && ses.firsts){ delete ses.firsts[no]; }
  /* 3) 乱舞恢复到登记前（用快照精确回退，不写新日志） */
  if(op.rb){
    const x = rowOf(no);
    if(x){ x.r = clampNum(op.fromR, 1, RB_MAX(), 1); x.rp = clampNum(op.fromRp, 0, 999, 0); }
  }
  /* 4) 删除这次登记产生的日志（拥有/花数/新刀/乱舞等） */
  if(Array.isArray(d.logs) && op.logIds && op.logIds.length){
    const rm = {}; op.logIds.forEach(function(id){ rm[id] = 1; });
    d.logs = d.logs.filter(function(l){ return !rm[String(l.id)]; });
  }
  /* 5) 补录的新刀：整行移除（连同它的乱舞/拥有状态一起回退） */
  if(op.newSword && Array.isArray(d.tw)){
    d.tw = d.tw.filter(function(x){ return String(x.no) !== String(no); });
  }
  ses.lastOp = null;
  save();
  renderCalc(); renderStats(); renderFilters(); renderLogs(); renderCatalog(); renderSidebar();
  toast('已撤销上一把 · 乱舞 / 日志 / 统计已一并回退');
  calcStatus('↩ 已撤销最近一把登记，乱舞 / 日志 / 统计已一并回退');
}

/* ---------- 新建 / 结束 / 清空 / 删除 ---------- */
function calcPrompt(title, sub, dft, onOk, placeholder){
  openModal({
    title: title,
    sub: sub,
    body: '<label class="fld"><span>名称</span><input type="text" id="cpName" maxlength="30" ' +
          'placeholder="' + esc(placeholder || '') + '" value="' + esc(dft || '') + '"></label>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确定', cls:'btn primary', onClick:function(){
        const v = ($('#cpName').value || '').trim();
        if(!v){ toast('名称不能为空', true); $('#cpName').focus(); return; }
        closeModal();
        onOk(v.slice(0, 30));
      }}
    ]
  });
  setTimeout(function(){ const el = $('#cpName'); if(el){ el.focus(); el.select(); } }, 60);
}
/* 切换活动 / 记录：方案B——点当前卡弹出搜索面板，输入即筛，点记录即切换 */
function openActSwitch(){
  const c = calcStateOf();
  const acts = (c && Array.isArray(c.acts)) ? c.acts : [];
  openModal({
    title:'🔍 切换活动 / 记录',
    sub:'搜活动名或记录名，点记录即切换。当前正在看的会高亮。',
    body:'<div class="asw-hint info">输入即筛，不用翻长长的列表。</div>' +
      '<input class="input" id="swQ" placeholder="搜活动 / 记录名…" autocomplete="off">' +
      '<div id="swList" class="sw-list"></div>' +
      '<div class="as-foot">' +
        '<button class="btn primary" id="swNewRec">＋ 新建活动记录</button>' +
        '<button class="btn" id="swNewAct">＋ 只建活动</button>' +
      '</div>',
    actions:[{text:'关闭', cls:'btn', onClick:closeModal}]
  });
  const list = $('#swList');
  function renderList(q){
    if(!list) return;
    q = String(q || '').trim().toLowerCase();
    let html = '', shown = 0;
    acts.forEach(function(a){
      const sesArr = Array.isArray(a.sessions) ? a.sessions : [];
      const actHit = !q || String(a.name).toLowerCase().indexOf(q) >= 0;
      const hitSes = sesArr.filter(function(s){ return !q || String(s.name).toLowerCase().indexOf(q) >= 0; });
      if(!actHit && !hitSes.length) return;
      shown++;
      const showSes = q ? (actHit ? sesArr : hitSes) : sesArr;
      html += '<div class="sw-act' + (a.id === c.cur ? ' on' : '') + '" data-swact="'+esc(a.id)+'">' +
        '<div class="sw-act-h">🎪 '+esc(a.name)+' <span class="sw-n">'+sesArr.length+' 条记录</span></div><div class="sw-ses">';
      if(!showSes.length) html += '<span class="sw-none">还没记录，点下面「＋ 新建记录」</span>';
      showSes.forEach(function(s){
        const n = sesTotal(s), live = !s.closed;
        html += '<button class="sw-ses-row' + (a.id===c.cur && s.id===c.curS ? ' on' : '') + '" data-swact="'+esc(a.id)+'" data-swses="'+esc(s.id)+'">' +
          '<span class="sw-ses-nm">'+esc(s.name)+'</span>' +
          '<span class="sw-ses-meta">'+(live?'● 进行中':'🔒 已结束')+(n?' · '+n+' 振':'')+'</span></button>';
      });
      html += '</div></div>';
    });
    if(!shown) html = '<div class="sw-none" style="padding:16px 4px;">没找到匹配的活动 / 记录</div>';
    list.innerHTML = html;
  }
  renderList('');
  const qi = $('#swQ');
  if(qi) qi.addEventListener('input', function(){ renderList(this.value); });
  if(list) list.addEventListener('click', function(e){
    const row = e.target.closest('[data-swses]');
    if(row){
      c.cur = row.getAttribute('data-swact');
      c.curS = row.getAttribute('data-swses');
      calcOpsOpen = false; save(); closeModal(); renderCalc();
      calcStatus('已切到「'+safeNameOf(curAct() && curAct().name)+'」');
      return;
    }
    const act = e.target.closest('[data-swact]');
    if(act){
      const a = acts.find(function(x){ return x.id === act.getAttribute('data-swact'); });
      if(!a) return;
      c.cur = a.id;
      c.curS = (a.sessions.length ? a.sessions[a.sessions.length-1].id : '');
      calcOpsOpen = false; save(); renderList(qi ? qi.value : ''); renderCalc();
    }
  });
  const nr = $('#swNewRec'), na = $('#swNewAct');
  if(nr) nr.onclick = function(){ closeModal(); setTimeout(calcNewRecord, 60); };
  if(na) na.onclick = function(){ closeModal(); setTimeout(calcNewAct, 60); };
  setTimeout(function(){ if(qi) qi.focus(); }, 60);
}
/* 安全取名（活动名不涉及刀名，做个兜底避免 undefined 显示） */
function safeNameOf(s){ return String(s || '该活动'); }
/* 新建活动记录（统一入口）：整页表单（非弹窗）——顶部「← 返回」回总览；
   活动类型从「活动设置」的类型里下拉选（不用手填）；日期自填；记录名自动「日期 + 活动名」；
   建好后直接进入这一条的聚焦页。 */
function calcNewRecord(){
  const d = curData();
  if(!d) return;
  const c = calcStateOf();
  if(!c) return;
  const types = (Array.isArray(d.actTypes)) ? d.actTypes.map(function(t){ return String(t.name || '').trim(); }).filter(Boolean) : [];
  const today = calcDayKey();
  const shortDate = function(dt){
    const p = String(dt || '').split('-');
    return p.length === 3 ? (Number(p[1]) + '.' + Number(p[2])) : '';
  };

  /* 组装活动类型下拉选项：带门票单价提示，没配置时给占位 */
  const sel = $('#nrActSel');
  if(sel){
    if(!types.length){
      sel.innerHTML = '<option value="">（活动设置里还没有类型，请先添加）</option>';
    }else{
      sel.innerHTML = types.map(function(t){
        const p = ticketPriceOf(t);
        return '<option value="'+esc(t)+'">'+esc(t)+(p ? ' · '+p+' 小判/张' : ' · 无门票')+'</option>';
      }).join('');
    }
  }
  const dateInp = $('#nrDate'), nameInp = $('#nrName'), endInp = $('#nrEnd');
  if(dateInp) dateInp.value = today;
  if(endInp) endInp.value = '';
  const startSel = $('#nrStartT'), endSel = $('#nrEndT');
  if(startSel) startSel.innerHTML = hourOptsHTML('15:00');
  if(endSel) endSel.innerHTML = hourOptsHTML('12:00');

  /* 记录名自动拼：日期(短) + 选中的活动类型；手动改过就不再覆盖 */
  let nameTouched = false;
  function autoName(){
    if(!nameInp || nameTouched) return;
    const t = sel ? sel.value : '';
    nameInp.value = shortDate(dateInp ? dateInp.value : today) + t;
  }
  if(sel) sel.addEventListener('change', autoName);
  if(dateInp) dateInp.addEventListener('change', autoName);
  if(nameInp) nameInp.addEventListener('input', function(){ nameTouched = true; });
  autoName();

  calcNewOpen = true;
  calcFocus = false;
  renderCalc();
  window.scrollTo({top:0, behavior:'smooth'});
  setTimeout(function(){ if(sel) sel.focus(); }, 60);
}

/* 提交整页新建表单：读下拉类型 + 日期 + 记录名，建活动 / 记录后进聚焦页 */
function submitNewRecord(){
  const c = calcStateOf();
  if(!c) return;
  const sel = $('#nrActSel'), dateInp = $('#nrDate'), nameInp = $('#nrName');
  const typeName = sel ? (sel.value || '').trim() : '';
  if(!typeName){ toast('先在活动设置里添加活动类型', true); return; }
  const rawDate = dateInp ? dateInp.value : '';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(rawDate || '')){ toast('请填日期', true); if(dateInp) dateInp.focus(); return; }
  const p = rawDate.split('-');
  const shortDate = (Number(p[1]) + '.' + Number(p[2]));
  let name = nameInp ? (nameInp.value || '').trim() : '';
  if(!name) name = shortDate + typeName;
  const endInp = $('#nrEnd');
  let end = endInp && /^\d{4}-\d{2}-\d{2}$/.test(endInp.value || '') ? endInp.value : '';
  if(end && end < rawDate) end = rawDate;
  const startTSel = $('#nrStartT'), endTSel = $('#nrEndT');
  const startT = validHour(startTSel && startTSel.value) || '15:00';
  const endT = end ? (validHour(endTSel && endTSel.value) || '12:00') : '';
  /* 找到同名活动复用，没有就建一个；再在其下新建一条记录 */
  let act = c.acts.find(function(a){ return String(a.name) === typeName; });
  if(!act){ act = {id:uid(), name:typeName.slice(0,40), created:Date.now(), sessions:[]}; c.acts.push(act); }
  const ses = {id:uid(), name:name.slice(0, 30), created:Date.now(), closed:0,
               start:rawDate, startT:startT, end:end, endT:endT,
               koban:0, resId:'', daily:{}, firsts:{},
               ticket:{need:0, price:0, buys:[], ticketResId:''},
               pt:{target:actTypePtOf(typeName), recs:[]}, lastOp:null};
  act.sessions.push(ses);
  c.cur = act.id; c.curS = ses.id;
  calcNewOpen = false; calcOpsOpen = false; calcFocus = true;
  save(); renderCalc();
  window.scrollTo({top:0, behavior:'smooth'});
  calcStatus('已进入「' + ses.name + '」聚焦页 · 搜刀名开记，点左上「← 返回」回总览');
}

/* 新建活动：仿「新增刀剑」——输入即出候选（活动类型来自活动设置），点候选反填；
   也可直接输入新名字。建好后门票单价自动按活动类型从活动设置读取。 */
function calcNewAct(){
  const d = curData();
  const types = (d && Array.isArray(d.actTypes)) ? d.actTypes.map(function(t){ return t.name; }) : [];
  openModal({
    title:'＋ 新建活动',
    sub:'输入即出候选（活动类型来自「⚙️ 活动设置」）：点一行就按它建活动；都不对就直接输入新名字。门票单价自动带出，不用在这里填。',
    body:'<div class="asw-hint info" id="nsaHint">打一个字试试，如「秘宝」「大阪」「江户」。</div>' +
      '<label class="fld"><span>活动名称</span><input type="text" id="nsaName" maxlength="40" placeholder="搜活动类型，或直接输入新活动名" autocomplete="off"></label>' +
      '<div class="asw-sug" id="nsaSug" hidden></div>' +
      '<div class="calc-form-tip" id="nsaTip">门票单价：由活动设置按活动类型自动决定，建好后到活动记录里只读显示。</div>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'建活动', cls:'btn primary', onClick:function(){
        const name = ($('#nsaName').value || '').trim();
        if(!name){ toast('活动名称不能为空', true); $('#nsaName').focus(); return; }
        const c = calcStateOf();
        const act = {id:uid(), name:name.slice(0,40), created:Date.now(), sessions:[]};
        c.acts.push(act);
        c.cur = act.id; c.curS = '';
        save(); closeModal(); renderCalc();
        const tp = ticketPriceOf(name);
        calcStatus('已新建活动「' + name + '」' + (tp ? '（门票 '+tp+' 小判/张已带出）' : '') + '，接着点「＋ 新建记录」');
      }}
    ]
  });
  setTimeout(function(){
    const inp = $('#nsaName'); if(!inp) return;
    inp.focus();
    inp.addEventListener('input', function(){
      const q = inp.value.trim();
      const box = $('#nsaSug');
      if(!q){ box.hidden = true; box.innerHTML = ''; $('#nsaTip').textContent = '门票单价：由活动设置按活动类型自动决定，建好后到活动记录里只读显示。'; return; }
      const hit = types.filter(function(t){ return t.indexOf(q) >= 0; });
      let rows = hit.map(function(t){
        const p = ticketPriceOf(t);
        return '<div class="asw-sug-item" data-nsa="'+esc(t)+'">🎪 '+esc(t)+'<i>'+(p?p+' 小判/张':'无门票')+'</i></div>';
      }).join('');
      rows += '<div class="asw-sug-empty">都不对，用「'+esc(q)+'」作为新活动 <button class="asw-sug-add" data-nsa="'+esc(q)+'">建这个</button></div>';
      box.innerHTML = rows; box.hidden = false;
      const auto = hit.length ? hit[0] : '';
      $('#nsaTip').textContent = auto
        ? ('候选「'+auto+'」的门票单价：' + (ticketPriceOf(auto)?ticketPriceOf(auto)+' 小判/张':'无门票') + '（来自活动设置）')
        : ('新活动「'+q+'」：活动设置里没有同名类型，门票单价默认 0（需要门票请去活动设置添加类型并填单价）');
    });
    $('#nsaSug').addEventListener('click', function(e){
      const it = e.target.closest('[data-nsa]');
      if(!it) return;
      const nm = it.getAttribute('data-nsa');
      inp.value = nm; this.hidden = true;
      $('#nsaTip').textContent = '门票单价：' + (ticketPriceOf(nm)?ticketPriceOf(nm)+' 小判/张':'无门票') + '（来自活动设置，只读）';
    });
  }, 60);
}
function calcNewSes(){
  const act = curAct();
  const c = calcStateOf();
  if(!act){ toast('先新建一个活动', true); return; }
  const today = calcDayKey();
  const validDate = function(v){ return /^\d{4}-\d{2}-\d{2}$/.test(v || ''); };
  openModal({
    title:'📒 新建记录',
    sub:'这次「' + act.name + '」的记录起个名字，再填上活动的开始和结束时间。',
    body:'<div class="add-grid">' +
        '<label class="fld full"><span>记录名称</span><input type="text" id="nsName" maxlength="30" ' +
          'placeholder="例如 11.5秘宝之里" value="' + esc(calcDefaultSesName(act)) + '"></label>' +
        '<label class="fld full"><span>开始（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="nsStart" value="' + today + '">' +
          '<select id="nsStartT" title="活动开始的整点">' + hourOptsHTML('15:00') + '</select></div></label>' +
        '<label class="fld full"><span>结束（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="nsEnd" value="">' +
          '<select id="nsEndT" title="活动结束的整点">' + hourOptsHTML('12:00') + '</select></div></label>' +
        '</div>' +
        '<p class="calc-form-tip">开始默认 15:00、结束默认 12:00（整点可改，活动一般是 15:00 / 16:00 开、12:00 收）。结束日期留空表示还在进行；建好后也能在「✎ 记录资料」里改。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'建好开记', cls:'btn primary', onClick:function(){
        const name = ($('#nsName').value || '').trim();
        if(!name){ toast('记录名称不能为空', true); $('#nsName').focus(); return; }
        let start = validDate($('#nsStart').value) ? $('#nsStart').value : today;
        let end = validDate($('#nsEnd').value) ? $('#nsEnd').value : '';
        if(end && end < start) end = start;
        const startT = validHour($('#nsStartT').value) || '15:00';
        const endT = end ? validHour($('#nsEndT').value) : '';
        const ses = {id:uid(), name:name.slice(0, 30), created:Date.now(), closed:0,
                     start:start, startT:startT, end:end, endT:endT,
                     koban:0, resId:'', daily:{}, firsts:{},
                     pt:{target:actTypePtOf(act.name), recs:[]}};
        act.sessions.push(ses);
        c.curS = ses.id;
        save(); closeModal(); renderCalc();
        calcStatus('已新建记录「' + ses.name + '」 · ' + start + (startT ? ' ' + startT : '') +
          (end ? ' ~ ' + end + (endT ? ' ' + endT : '') : ' 起') + '，搜刀名就能开始记了');
      }}
    ]
  });
  setTimeout(function(){ const el = $('#nsName'); if(el){ el.focus(); el.select(); } }, 60);
}

/* 记录资料：名称 + 起止日期，结束后也能改（只锁掉落数据，不锁记录信息） */
function calcEditSes(){
  const act = curAct();
  const ses = curSes();
  if(!ses) return;
  const d = curData();
  const sp = sesSpan(ses);
  const validDate = function(v){ return /^\d{4}-\d{2}-\d{2}$/.test(v || ''); };
  /* 活动类型下拉：活动设置里的全部类型 + 当前所属活动（兼容旧的自定义活动名） */
  const types = (d && Array.isArray(d.actTypes)) ? d.actTypes.map(function(t){ return String(t.name || '').trim(); }).filter(Boolean) : [];
  const curType = (act && act.name) || '';
  if(curType && types.indexOf(curType) < 0) types.unshift(curType);
  openModal({
    title:'✎ 记录资料',
    sub:'改的是这条记录本身（活动类型、名称、活动起止日期与整点），不影响已经登记的掉落。',
    body:'<div class="add-grid">' +
        '<label class="fld full"><span>活动类型</span><select id="esType">' +
          types.map(function(t){
            return '<option value="' + esc(t) + '"' + (t === curType ? ' selected' : '') + '>' + esc(t) + '</option>';
          }).join('') + '</select></label>' +
        '<label class="fld full"><span>记录名称</span><input type="text" id="esName" maxlength="30" value="' + esc(ses.name) + '"></label>' +
        '<label class="fld full"><span>开始（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="esStart" value="' + sp[0] + '">' +
          '<select id="esStartT" title="活动开始的整点">' + hourOptsHTML(ses.startT || '15:00') + '</select></div></label>' +
        '<label class="fld full"><span>结束（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="esEnd" value="' + (ses.end || '') + '">' +
          '<select id="esEndT" title="活动结束的整点">' + hourOptsHTML(ses.endT || '12:00') + '</select></div></label>' +
        '</div>' +
        '<p class="calc-form-tip">开始多为 15:00 / 16:00，结束多为 12:00。结束日期留空 = 进行中；记录锁定后，日期和活动类型照样可以回来改。改活动类型会把这条记录移到新类型下，已登记的掉落与 PT 记录保留，门票单价和默认 PT 目标按新类型读取。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){
        const name = ($('#esName').value || '').trim();
        if(!name){ toast('记录名称不能为空', true); $('#esName').focus(); return; }
        const newType = ($('#esType') && $('#esType').value) ? String($('#esType').value).trim() : curType;
        let start = validDate($('#esStart').value) ? $('#esStart').value : (ses.start || sp[0]);
        let end = validDate($('#esEnd').value) ? $('#esEnd').value : '';
        if(end && end < start) end = start;
        const oldName = ses.name, oldStart = ses.start, oldStartT = ses.startT;
        const oldEnd = ses.end, oldEndT = ses.endT;
        const newStartT = validHour($('#esStartT').value) || (ses.startT || '15:00');
        const newEndT = end ? (validHour($('#esEndT').value) || ses.endT || '12:00') : '';
        const dts = [];
        if(oldName !== name.slice(0, 30)) dts.push('名称 ' + oldName + '→' + name.slice(0, 30));
        if(oldStart !== start || oldStartT !== newStartT) dts.push('开始 ' + (oldStart || '—') + ' ' + (oldStartT || '') + '→' + start + ' ' + newStartT);
        if(oldEnd !== end || oldEndT !== newEndT) dts.push('结束 ' + (oldEnd || '进行中') + ' ' + (oldEndT || '') + '→' + (end || '进行中') + ' ' + newEndT);
        ses.name = name.slice(0, 30);
        ses.start = start;
        ses.startT = newStartT;
        ses.end = end;
        ses.endT = newEndT;
        syncSesResDate(ses);
        /* 资源记录里带的活动名跟着改，免得对不上 */
        if(oldName !== ses.name && Array.isArray(curData().res)){
          curData().res.forEach(function(r){ if(r && r.sesId === ses.id) r.actName = ses.name; });
        }
        /* 活动类型变更：把这条记录移到目标活动下，默认 PT 目标跟随新类型 */
        if(act && newType && newType !== act.name){
          const c = calcStateOf();
          const oldAct = act;
          let target = c.acts.find(function(a){ return a.name === newType; });
          if(!target){
            target = {id:uid(), name:newType.slice(0, 40), created:Date.now(), sessions:[]};
            c.acts.push(target);
          }
          oldAct.sessions = oldAct.sessions.filter(function(x){ return x.id !== ses.id; });
          target.sessions.push(ses);
          const oldDef = actTypePtOf(oldAct.name), newDef = actTypePtOf(target.name);
          if(ses.pt && typeof ses.pt === 'object'){
            const curT = Number(ses.pt.target) || 0;
            if(curT === 0 || curT === oldDef) ses.pt.target = newDef;
          }
          /* 原活动保留（活动设置里的类型都要留在筛选里），只把记录挪走 */
          c.cur = target.id; c.curS = ses.id;
          dts.push('活动类型 ' + oldAct.name + '→' + target.name);
        }
        save(); closeModal(); renderCalc();
        if(oldName !== ses.name) renderResources();
        toast(dts.length ? '记录资料已保存 · ' + dts.length + ' 处变动\n' + dts.join('\n') : '记录资料已保存 · 没有改动', false, 4600);
      }}
    ]
  });
  setTimeout(function(){ const el = $('#esName'); if(el){ el.focus(); el.select(); } }, 60);
}
function calcCloseSes(){
  const ses = curSes();
  if(!ses) return;
  if(ses.closed){
    openModal({
      title:'🔓 重新打开',
      sub:'重新打开后可以继续登记掉落，也会从历史总表里暂时移出。',
      body:'<p style="margin:0;">确定重新打开【' + esc(ses.name) + '】吗？</p>',
      actions:[
        {text:'取消', cls:'btn', onClick:closeModal},
        {text:'重新打开', cls:'btn primary', onClick:function(){
          ses.closed = 0; save(); closeModal(); renderCalc(); toast('已重新打开，可以继续记录了');
        }}
      ]
    });
    return;
  }
  openModal({
    title:'🔒 结束本次活动',
    sub:'结算后这条记录会锁定、不能再改，同时进入下面的历史总表。之后想改可以「重新打开」。',
    body:'<p style="margin:0;">确定结束【' + esc(ses.name) + '】吗？当前共 ' + sesTotal(ses) + ' 振。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'结束并锁定', cls:'btn primary', onClick:function(){
        ses.closed = Date.now();
        if(!ses.end){ ses.end = calcDayKey(); if(!ses.endT) ses.endT = '12:00'; }
        save(); closeModal(); renderCalc(); toast('已结束并锁定，可在历史总表查看');
      }}
    ]
  });
}
function calcClearSes(){
  const ses = curSes();
  if(!ses) return;
  if(ses.closed){ toast('这条记录已锁定，先「重新打开」再清空', true); return; }
  openModal({
    title:'🧹 清空本记录',
    sub:'只清空这条记录里的掉落数据，记录本身和活动都还在。',
    body:'<p style="margin:0;">确定清空【' + esc(ses.name) + '】的 ' + sesTotal(ses) + ' 振记录吗？</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'清空', cls:'btn primary', onClick:function(){
        ses.daily = {}; ses.firsts = {}; save(); closeModal(); renderCalc(); toast('本记录已清空');
      }}
    ]
  });
}
/* 解锁删除：若活动设置设过密码则先验密码；没设过密码直接解锁（离开本页会自动锁回） */
function recDelUnlock(){
  const pwd = asGetPw();
  if(!pwd){
    recDelUnlocked = true; renderOverview();
    toast('已解锁删除 · 切换页面会自动重新锁定');
    return;
  }
  openModal({
    title:'🔓 解锁删除',
    sub:'删除活动记录默认锁定，输入活动设置密码后才能解锁删除。',
    body:'<label class="fld"><span>密码</span><input type="password" id="rdPwIn" maxlength="32" placeholder="输入活动设置密码" autocomplete="off"></label>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'解锁', cls:'btn primary', onClick:function(){
        const v = ($('#rdPwIn').value || '');
        if(asEnc(v) !== pwd){ toast('密码不对', true); const el=$('#rdPwIn'); if(el) el.focus(); return; }
        recDelUnlocked = true; closeModal(); renderOverview();
        toast('已解锁删除 · 切换页面会自动重新锁定');
      }}
    ]
  });
  setTimeout(function(){ const el = $('#rdPwIn'); if(el) el.focus(); }, 60);
}
function recDelLock(){
  recDelUnlocked = false; renderOverview(); toast('已锁定删除');
}
function calcDelSesConfirm(act, ses){
  if(!ses || !act) return;
  const st = sesStats(ses);
  const nameEsc = esc(ses.name);
  const doDel = function(){
    act.sessions = act.sessions.filter(function(s){ return s.id !== ses.id; });
    const c = calcStateOf();
    if(c.cur === act.id && c.curS === ses.id){
      c.curS = act.sessions.length ? act.sessions[act.sessions.length-1].id : '';
    }
    save(); closeModal(); renderCalc(); toast('记录已删除');
  };
  /* 第一次确认：说明影响范围，点「下一步」进入二次确认 */
  openModal({
    title:'🗑 删除活动记录',
    sub:'记录会从「' + act.name + '」下面整条移除，无法恢复。',
    body:'<p style="margin:0 0 8px;">确定删除【' + nameEsc + '】吗？</p>' +
      '<p style="margin:0;font-size:11.5px;color:var(--muted);">这条记录共登记 ' + st.total + ' 振 · ' + st.days + ' 天，删除后无法恢复。点「下一步」还会再确认一次。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'下一步', cls:'btn primary', onClick:function(){
        /* 二次确认 */
        openModal({
          title:'⚠️ 再次确认删除',
          sub:'最后确认一次：删除后这条记录及其登记内容都无法恢复。',
          body:'<p style="margin:0 0 8px;">真的要永久删除【' + nameEsc + '】吗？</p>' +
            '<p style="margin:0;font-size:11.5px;color:#b85c5c;">所属活动：' + esc(act.name) + ' · 共 ' + st.total + ' 振登记将一并移除。</p>',
          actions:[
            {text:'取消', cls:'btn', onClick:closeModal},
            {text:'确认删除', cls:'btn primary', onClick:doDel}
          ]
        });
      }}
    ]
  });
}
function calcDelSes(){
  const act = curAct();
  const ses = curSes();
  if(!ses || !act) return;
  calcDelSesConfirm(act, ses);
}
function calcDelAct(){
  const act = curAct();
  if(!act) return;
  openModal({
    title:'🗑 删除本活动',
    sub:'活动下面的 ' + act.sessions.length + ' 条记录会一起消失，无法恢复。',
    body:'<p style="margin:0;">确定删除活动【' + esc(act.name) + '】吗？</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'删除', cls:'btn primary', onClick:function(){
        const c = calcStateOf();
        c.acts = c.acts.filter(function(a){ return a.id !== act.id; });
        c.cur = c.acts.length ? c.acts[0].id : '';
        const na = c.acts.find(function(a){ return a.id === c.cur; });
        c.curS = (na && na.sessions.length) ? na.sessions[na.sessions.length-1].id : '';
        save(); closeModal(); renderCalc(); toast('活动已删除');
      }}
    ]
  });
}

/* ---------- 分享图 ---------- */
function calcShareImage(){
  const act = curAct();
  const ses = curSes();
  if(!act){ toast('先选一个活动', true); return; }
  if(!ses){ toast('先新建一条记录', true); return; }
  const st = sesStats(ses);
  if(!st.total){ toast('这条记录还是空的，先登记几把刀', true); return; }
  const cv = buildCalcCanvas(act, ses, st);
  const url = cv.toDataURL('image/png');
  openModal({
    title:'🖼 分享图',
    sub:'长按图片保存，或点下面的「下载图片」。',
    body:'<img src="' + url + '" style="width:100%;border-radius:12px;border:1px solid var(--line);display:block;">',
    actions:[
      {text:'关闭', cls:'btn', onClick:closeModal},
      {text:'下载图片', cls:'btn primary', onClick:function(){
        const a = document.createElement('a');
        a.href = url;
        a.download = '活动记录_' + ses.name.replace(/[\\/:*?"<>|]/g, '_') + '_' + fmtDate(new Date()) + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('分享图已开始下载');
      }}
    ]
  });
}
function buildCalcCanvas(act, ses, st){
  const FONT = '"Noto Serif SC","Songti SC","PingFang SC","Microsoft YaHei",serif';
  const ACC = '#d97b8d', DEEP = '#b1536a', INK = '#4a3b3e', SUB = '#8a7679', LINE = '#f2d7de', TRACK = '#f7eef1';
  const W = 760, PAD = 56, dpr = 2;
  const daily = ses.daily || {};
  const dayList = st.dayList.slice().reverse();
  const drops = Object.keys(st.drops).map(Number).filter(function(n){ return st.drops[n] > 0; })
    .sort(function(a, b){ return b === a ? 0 : (st.drops[b] - st.drops[a]) || (a - b); });

  /* --- 排版量算 --- */
  const meas = document.createElement('canvas').getContext('2d');
  const tf = function(w, s){ return 'bold ' + s + 'px ' + FONT; };
  meas.font = tf(0, 36);
  const titleMax = W - PAD * 2 - 8;
  const titleLines = [];
  let buf = '';
  for(let i = 0; i < ses.name.length; i++){
    const t = buf + ses.name[i];
    if(meas.measureText(t).width > titleMax && buf){ titleLines.push(buf); buf = ses.name[i]; }
    else buf = t;
  }
  if(buf) titleLines.push(buf);
  const titleH = titleLines.length * 46;

  const flowerKeys = Object.keys(st.byFlower).map(Number).sort(function(a, b){
    if(a === 0) return 1; if(b === 0) return -1; return b - a;
  });
  const dropCols = 2;
  const dropRows = Math.ceil(drops.length / dropCols);

  const yTitle = 96;
  const yAfterTitle = yTitle + titleH;
  const yAct = yAfterTitle + 4;
  const yMeta = yAct + 30;
  const yStats = yMeta + 40;
  const statH = 92;
  const yBars = yStats + statH + 40;
  const barsH = flowerKeys.length * 34;
  const yDrops = yBars + barsH + 42;
  const dropsH = dropRows * 34;
  const yDays = yDrops + dropsH + 40;
  const daysH = dayList.length * 30;
  const H = Math.max(560, yDays + daysH + 76);

  const cv = document.createElement('canvas');
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);

  const rr = function(x, y, w, h, r){
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const ellip = function(txt, maxW){
    if(g.measureText(txt).width <= maxW) return txt;
    let s = txt;
    while(s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  };

  /* 背景 */
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fffdfd'); bg.addColorStop(1, '#fdf2f5');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fbe6ec';
  g.beginPath(); g.arc(W - 40, 40, 110, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath(); g.arc(W - 40, 40, 76, 0, Math.PI * 2); g.fill();

  /* 抬头 */
  g.textBaseline = 'alphabetic';
  g.fillStyle = ACC; g.font = '600 14px ' + FONT;
  g.fillText('刀剑乱舞管家 · 本丸活动记录', PAD, 52);
  g.fillStyle = DEEP; g.font = tf(0, 36);
  titleLines.forEach(function(line, i){ g.fillText(line, PAD, yTitle + i * 46); });
  g.fillStyle = SUB; g.font = '15px ' + FONT;
  g.fillText(ellip(act.name, W - PAD * 2), PAD, yAct);
  const sp = sesSpan(ses);
  const firstDay = sp[0];
  const lastDay = sp[1];
  g.fillStyle = '#a98f95'; g.font = '13px ' + FONT;
  g.fillText(firstDay.replace(/-/g, '.') + (ses.startT ? ' ' + ses.startT : '') + ' — ' +
    lastDay.replace(/-/g, '.') + (ses.endT ? ' ' + ses.endT : '') + ' · ' + st.days + ' 天 · ' +
    (ses.closed ? '已结束' : '进行中'), PAD, yMeta);

  /* 四个数字 */
  const gap = 12, tw = (W - PAD * 2 - gap * 3) / 4;
  const nums = [[st.total, '共计振数'], [st.kinds, '种刀剑男士'], [st.rare, '五花及以上'], [st.days, '记录天数']];
  nums.forEach(function(item, i){
    const x = PAD + i * (tw + gap);
    g.fillStyle = '#fff'; rr(x, yStats, tw, statH, 14); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 1; rr(x, yStats, tw, statH, 14); g.stroke();
    g.fillStyle = DEEP; g.font = 'bold 28px ' + FONT; g.textAlign = 'center';
    g.fillText(String(item[0]), x + tw / 2, yStats + 52);
    g.fillStyle = '#a98f95'; g.font = '12px ' + FONT;
    g.fillText(item[1], x + tw / 2, yStats + 74);
    g.textAlign = 'left';
  });

  /* 花数分布 */
  g.fillStyle = '#a98f95'; g.font = '600 12px ' + FONT;
  g.fillText('花 数 分 布', PAD, yBars - 14);
  flowerKeys.forEach(function(k, i){
    const y = yBars + i * 34;
    g.fillStyle = '#8f767c'; g.font = '13px ' + FONT;
    g.fillText(k ? k + '花' : '未知', PAD, y + 14);
    const tx = PAD + 46, tw2 = W - PAD * 2 - 46 - 130;
    g.fillStyle = TRACK; rr(tx, y + 3, tw2, 12, 6); g.fill();
    const pct = st.total ? st.byFlower[k] / st.total : 0;
    const fillW = Math.max(6, tw2 * pct);
    const lg = g.createLinearGradient(tx, 0, tx + tw2, 0);
    lg.addColorStop(0, '#f0b3c1'); lg.addColorStop(1, '#d97b8d');
    g.fillStyle = lg; rr(tx, y + 3, fillW, 12, 6); g.fill();
    g.fillStyle = '#8f767c'; g.font = '12px ' + FONT; g.textAlign = 'right';
    g.fillText(st.byFlower[k] + ' 振 · ' + (pct * 100).toFixed(1) + '%', W - PAD, y + 14);
    g.textAlign = 'left';
  });

  /* 掉落明细（两列） */
  g.fillStyle = '#a98f95'; g.font = '600 12px ' + FONT;
  g.fillText('掉 落 明 细', PAD, yDrops - 14);
  const colW = (W - PAD * 2 - 20) / 2;
  drops.forEach(function(no, i){
    const col = Math.floor(i / dropRows), row = i % dropRows;
    const x = PAD + col * (colW + 20), y = yDrops + row * 34;
    g.fillStyle = INK; g.font = '14px ' + FONT;
    g.fillText(ellip(swordName(no), colW - 62), x, y + 15);
    g.fillStyle = DEEP; g.font = 'bold 14px ' + FONT; g.textAlign = 'right';
    g.fillText('× ' + st.drops[no], x + colW, y + 15);
    g.textAlign = 'left';
    g.strokeStyle = '#f6e7eb'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y + 26); g.lineTo(x + colW, y + 26); g.stroke();
  });

  /* 每日收获 */
  if(dayList.length){
    g.fillStyle = '#a98f95'; g.font = '600 12px ' + FONT;
    g.fillText('每 日 收 获', PAD, yDays - 14);
    dayList.forEach(function(day, i){
      const y = yDays + i * 30;
      const m = daily[day] || {};
      let cnt = 0;
      const names = Object.keys(m).map(Number).sort(function(a, b){ return a - b; }).map(function(no){
        cnt += m[no]; return swordName(no) + '×' + m[no];
      }).join('、');
      g.fillStyle = DEEP; g.font = '600 13px ' + FONT;
      g.fillText(day.slice(5).replace('-', '/'), PAD, y + 14);
      g.fillStyle = SUB; g.font = '12px ' + FONT;
      g.fillText(cnt + ' 振', PAD + 54, y + 14);
      g.fillStyle = '#6d5a5e'; g.font = '13px ' + FONT;
      g.fillText(ellip(names, W - PAD * 2 - 110), PAD + 108, y + 14);
    });
  }

  /* 页脚 */
  g.fillStyle = '#c9b3b9'; g.font = '12px ' + FONT;
  g.fillText('刀剑乱舞管家 · 本丸管理', PAD, H - 34);
  g.textAlign = 'right';
  g.fillText(fmtDate(new Date()) + ' 生成', W - PAD, H - 34);
  g.textAlign = 'left';
  return cv;
}

/* ---------- 事件绑定 ---------- */
function bindCalc(){
  const inp = $('#calcInput');
  if(!inp) return;
  inp.addEventListener('input', function(){
    calcPickNo = 0;
    $('#calcPicker').classList.toggle('has-text', !!inp.value.trim());
    renderCalcSuggest(inp.value);
  });
  inp.addEventListener('focus', function(){ if(inp.value.trim()) renderCalcSuggest(inp.value); });
  inp.addEventListener('blur', function(){ setTimeout(function(){ $('#calcSuggest').classList.remove('show'); }, 160); });
  inp.addEventListener('keydown', function(e){
    const box = $('#calcSuggest');
    const items = $$('#calcSuggest .calc-suggest-item');
    if(e.key === 'ArrowDown' && items.length){
      e.preventDefault();
      calcSuggestIdx = Math.min(items.length - 1, calcSuggestIdx + 1);
      items.forEach(function(el, i){ el.classList.toggle('on', i === calcSuggestIdx); });
    }else if(e.key === 'ArrowUp' && items.length){
      e.preventDefault();
      calcSuggestIdx = Math.max(0, calcSuggestIdx - 1);
      items.forEach(function(el, i){ el.classList.toggle('on', i === calcSuggestIdx); });
    }else if(e.key === 'Enter'){
      e.preventDefault();
      if(box.classList.contains('show') && items.length){
        const pick = items[Math.max(0, calcSuggestIdx)] || items[0];
        pickCalcSword(pick.dataset.no);
        addDrop();
      }else{
        addDrop();
      }
    }else if(e.key === 'Escape'){
      box.classList.remove('show');
    }
  });
  $('#calcClear').onclick = function(){
    pickCalcSword(0);
    inp.value = '';
    $('#calcPicker').classList.remove('has-text');
    inp.focus();
  };
  $('#calcSuggest').addEventListener('mousedown', function(e){
    if(e.target.closest('[data-addsw]')){
      e.preventDefault();
      calcNewSwordFromCalc();
      return;
    }
    const item = e.target.closest('.calc-suggest-item');
    if(!item) return;
    e.preventDefault();
    pickCalcSword(item.dataset.no);
  });
  $('#btnAddDrop').onclick = addDrop;
  const undoDropBtn = $('#btnUndoDrop');
  if(undoDropBtn) undoDropBtn.onclick = undoLastDrop;
  const addSwBtn = $('#btnAddSwordCalc');
  if(addSwBtn) addSwBtn.onclick = calcNewSwordFromCalc;
  const fillFlCalc = $('#btnFillFlowerCalc');
  if(fillFlCalc) fillFlCalc.onclick = fillFlowerAll;

  $('#calcBoost').onchange = function(){
    const c = calcStateOf();
    if(!c) return;
    c.lvlSync = this.checked;
    c.boost = this.checked;
    save();
    toast(c.lvlSync ? '之后每登记一把，图鉴里的乱舞进度 +1，喂满自动升级' : '已关闭乱舞进度同步');
  };

  /* 活动起止时间 / 小判增长 */
  $('#calcStats').addEventListener('change', function(e){
    const ses = curSes();
    if(!ses) return;
    const el = e.target.closest('[data-sesf]');
    if(!el) return;
    const f = el.dataset.sesf;
    if(f === 'koban'){
      if(ses.closed) return;
      ses.koban = clampNum(el.value, 0, RES_MAX, 0);
    }else if(f === 'start' || f === 'end'){
      /* 日期属于记录资料，结束后也能改 */
      const v = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : '';
      ses[f] = v;
      if(ses.start && ses.end && ses.end < ses.start) ses.end = ses.start;
      syncSesResDate(ses);
    }else if(f === 'startT' || f === 'endT'){
      /* 整点同样属于记录资料，随日期一起改 */
      ses[f] = validHour(el.value);
    }
    save();
    /* 事件派发过程中不替换容器内的 DOM，避免 blur 与 innerHTML 竞争 */
    setTimeout(renderCalc, 0);
  });
  /* 小判计算器：四个输入框即时重算并存进记录（只刷新结果区，不重绘输入框） */
  $('#calcStats').addEventListener('input', function(e){
    if(e.target.closest('[data-kcf]')) kcRefresh();
  });
  $('#calcStats').addEventListener('change', function(e){
    if(e.target.closest('[data-kcf]')) kcRefresh();
  });

  $('#calcStats').addEventListener('click', function(e){
    if(e.target.closest('[data-sesact="stats"]')){ openCalcStats(); return; }
    if(e.target.closest('[data-sesact="edit"]')){ calcEditSes(); return; }
    if(e.target.closest('[data-sesact="koban"]')) syncKobanRes();
    if(e.target.closest('#btnPtSave')){ savePtRecord(); return; }
    if(e.target.closest('#btnPtLog')){ openPtLogModal(); return; }
    if(e.target.closest('[data-tkact="buy"]')){ calcBuyTicket(); return; }
    const tkDel = e.target.closest('[data-tkdel]');
    if(tkDel){ calcDelTicket(Number(tkDel.dataset.tkdel)); return; }
  });

  /* PT 输入框回车直接记录（委托，容器会随 renderCalc 重绘） */
  $('#calcStats').addEventListener('keydown', function(e){
    if(e.key === 'Enter' && e.target && e.target.id === 'ptInput'){ e.preventDefault(); savePtRecord(); }
  });

  /* 聚焦模式顶栏：返回总览 / 撤销一把 */
  const cfBack = $('#cfBack');
  if(cfBack) cfBack.onclick = function(){
    calcFocus = false; renderCalc();
    window.scrollTo({top:0, behavior:'smooth'});
  };
  const cfUndo = $('#cfUndo');
  if(cfUndo) cfUndo.onclick = function(){ undoLastDrop(); };
  const cfClose = $('#cfClose');
  if(cfClose) cfClose.onclick = function(){ calcCloseSes(); };
  const cfStat = $('#cfStat');
  if(cfStat) cfStat.onclick = function(){ openCalcStats(); };

  /* 新建整页表单：顶部返回 → 回总览；建好开记 → 提交进聚焦页 */
  const cnpBack = $('#cnpBack');
  if(cnpBack) cnpBack.onclick = function(){
    calcNewOpen = false; renderCalc();
    window.scrollTo({top:0, behavior:'smooth'});
  };
  const cnpGo = $('#cnpGo');
  if(cnpGo) cnpGo.onclick = submitNewRecord;
  const btnNewRecord = $('#btnNewRecord');
  if(btnNewRecord) btnNewRecord.onclick = calcNewRecord;
  /* 总览页「🎯 聚焦查看」：进入当前记录的聚焦页（顶部有「← 返回总览」） */
  const btnFocusIn = $('#btnFocusIn');
  if(btnFocusIn) btnFocusIn.onclick = function(){
    const a = curAct(), s = curSes();
    if(!a || !s){ toast('还没有记录，先新建一条', true); return; }
    calcNewOpen = false; calcFocus = true; renderCalc();
    window.scrollTo({top:0, behavior:'smooth'});
    calcStatus('已进入「' + s.name + '」聚焦页 · 点左上「← 返回总览」回总览');
  };

  /* 总览列表：状态分段切换 + 点记录卡片进入该记录详情聚焦页 */
  const ovTabs = $('#ovTabs');
  if(ovTabs) ovTabs.addEventListener('click', function(e){
    const b = e.target.closest('[data-ovs]');
    if(!b) return;
    calcOvState = b.dataset.ovs;
    renderOverview();
  });
  /* 总览页删除锁：点一下解锁，再点锁定 */
  const ovDelLock = $('#ovDelLock');
  if(ovDelLock) ovDelLock.onclick = function(){ if(recDelUnlocked) recDelLock(); else recDelUnlock(); };
  /* 总览页「▾ 筛选」：展开/收起活动类型筛选面板 */
  const ovFilterToggle = $('#ovFilterToggle');
  if(ovFilterToggle) ovFilterToggle.onclick = function(){ calcOvFilterOpen = !calcOvFilterOpen; renderOverview(); };
  /* 总览页活动类型筛选：按活动名过滤记录卡片 */
  const ovActFilter = $('#ovActFilter');
  if(ovActFilter) ovActFilter.addEventListener('click', function(e){
    const b = e.target.closest('[data-ovact]');
    if(!b) return;
    calcOvAct = b.dataset.ovact || '';
    renderOverview();
  });
  const ovList = $('#ovList');
  if(ovList) ovList.addEventListener('click', function(e){
    /* 卡片上的「📊 统计」：只看这一条记录，不进聚焦页 */
    const sb = e.target.closest('[data-ovstat]');
    if(sb){
      e.stopPropagation();
      const p = sb.dataset.ovstat.split('|');
      const c = calcStateOf();
      const a = (c && Array.isArray(c.acts)) ? c.acts.find(function(x){ return x.id === p[0]; }) : null;
      const s = a && Array.isArray(a.sessions) ? a.sessions.find(function(x){ return x.id === p[1]; }) : null;
      if(a && s) openCalcStats(a, s);
      return;
    }
    /* 卡片上的「🗑 删除」：默认锁定，解锁后才可点；点击后再走二次确认弹窗 */
    const db = e.target.closest('[data-ovdel]');
    if(db){
      e.stopPropagation();
      if(!recDelUnlocked){ toast('删除已锁定，先点右上方「🔒 删除已锁定」解锁', true); return; }
      const p = db.dataset.ovdel.split('|');
      const c = calcStateOf();
      const a = (c && Array.isArray(c.acts)) ? c.acts.find(function(x){ return x.id === p[0]; }) : null;
      const sx = a && Array.isArray(a.sessions) ? a.sessions.find(function(x){ return x.id === p[1]; }) : null;
      if(a && sx) calcDelSesConfirm(a, sx);
      return;
    }
    const card = e.target.closest('[data-ov]');
    if(!card) return;
    const parts = card.dataset.ov.split('|');
    const c = calcStateOf();
    c.cur = parts[0]; c.curS = parts[1];
    calcNewOpen = false; calcFocus = true; calcOpsOpen = false;
    save(); renderCalc();
    window.scrollTo({top:0, behavior:'smooth'});
  });

  /* 当前记录卡：点一下弹出「切换活动 / 记录」搜索面板（方案B）；聚焦时不弹，保持单条专注 */
  const curCard = $('#calcCurrent');
  if(curCard) curCard.addEventListener('click', function(){ if(calcFocus) return; openActSwitch(); });

  $('#calcActs').addEventListener('click', function(e){
    if(e.target.closest('[data-actmore]')){
      calcActShowAll = !calcActShowAll;
      renderCalc();
      return;
    }
    const b = e.target.closest('[data-cact]');
    if(!b) return;
    const c = calcStateOf();
    if(b.dataset.cact === 'new'){ calcNewAct(); return; }
    c.cur = b.dataset.cact;
    const a = c.acts.find(function(x){ return x.id === c.cur; });
    c.curS = (a && a.sessions.length) ? a.sessions[a.sessions.length-1].id : '';
    calcOpsOpen = false;
    save(); renderCalc();
  });
  $('#calcSes').addEventListener('click', function(e){
    const b = e.target.closest('[data-cses]');
    if(!b) return;
    if(b.dataset.cses === 'new'){ calcNewSes(); return; }
    const c = calcStateOf();
    c.curS = b.dataset.cses;
    calcOpsOpen = false;
    save(); renderCalc();
  });
  $('#calcDrops').addEventListener('click', function(e){
    if(e.target.closest('[data-undolast]')){ undoLastDrop(); return; }
    const dtimeEl = e.target.closest('[data-dtime]');
    if(dtimeEl){ openDropTimesModal(normNo(dtimeEl.getAttribute('data-dtime'))); return; }
    const sortBtn = e.target.closest('[data-csort]');
    if(sortBtn){ cycleSort(sortBtn.dataset.csort); return; }
    const plus = e.target.closest('[data-cplus]');
    const minus = e.target.closest('[data-cminus]');
    if(plus) calcPlusMinus(normNo(plus.dataset.cplus), true);
    else if(minus) calcPlusMinus(normNo(minus.dataset.cminus), false);
  });
  $('#calcHistory').addEventListener('click', function(e){
    const row = e.target.closest('[data-hist]');
    if(!row) return;
    const parts = row.dataset.hist.split('|');
    const c = calcStateOf();
    c.cur = parts[0]; c.curS = parts[1];
    calcOpsOpen = false;
    save(); renderCalc();
    window.scrollTo({top:0, behavior:'smooth'});
  });

  /* 活动搜索：输入即筛，× 清空后收键盘、不重新聚焦 */
  const actSearch = $('#actSearch');
  if(actSearch){
    actSearch.addEventListener('input', function(){
      calcActQ = this.value.trim();
      $('#actSearchWrap').classList.toggle('has-text', !!this.value);
      renderCalc();
    });
    $('#btnClearActSearch').onclick = function(){
      actSearch.value = ''; calcActQ = '';
      $('#actSearchWrap').classList.remove('has-text');
      renderCalc();
      actSearch.blur();
    };
  }
  $('#actStateFilters').addEventListener('click', function(e){
    const b = e.target.closest('[data-asf]');
    if(!b) return;
    calcActState = b.dataset.asf;
    this.querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); });
    calcActShowAll = false;
    renderCalc();
  });

  $('#btnOpsToggle').onclick = function(){ calcOpsOpen = !calcOpsOpen; renderCalc(); };
  $('#btnShare').onclick = calcShareImage;
  $('#btnCloseSes').onclick = calcCloseSes;
  $('#btnClearSes').onclick = calcClearSes;
  $('#btnDelSes').onclick = calcDelSes;
  $('#btnDelAct').onclick = calcDelAct;
}

