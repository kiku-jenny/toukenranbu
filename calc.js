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
            ticketResId: t.ticketResId ? String(t.ticketResId) : ''
          };
        })(s.ticket),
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
        '<button class="ov-stat" data-ovstat="' + x.act.id + '|' + x.ses.id + '" title="只看这一条记录的统计">📊 统计</button></div>' +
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

