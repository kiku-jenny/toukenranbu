/* =========================================================
   编队进度 · 极化经验推演 + 周回统计
   ---------------------------------------------------------
   1–6 号位从刀账「已拥有」里搜索选刀，填几位算几位；
   活动类型拉取活动记录中「进行中」的活动 + 普图，每轮小判
   自动读活动设置里的门票单价；免费门票与活动记录页的小判计算器口径一致：
   从今天（含）到结束日 × 每日张数（默认 3，取活动记录里的设置），已过日期不计；
   小判预算 / 门票价得到可购门票，合计出阵轮次。
   第二个标签「周回统计」：这个页面就是算平均值——每次周回填圈数和每把刀增加的经验，
   可记录多次样本；每轮平均经验 = 累计经验 ÷ 累计圈数（加权平均），
   多记几次不同阵容 / MVP / 地图的周回，样本越大越接近长期平均值。
   ========================================================= */
const FM_POS = ['一号位','二号位','三号位','四号位','五号位','六号位'];
const FM_MODE_LABEL = {target:'按目标等级', rounds:'按出阵轮次', budget:'按小判预算'};

/* ---------- 编辑态（编辑 / 取消 / 保存） ----------
   非编辑态下所有配置只读，只做计算与展示；
   点「编辑」后所有修改先写入草稿 fmDraft，点「保存」才写回账号数据，
   点「取消」丢弃草稿恢复原样。 */
let fmEditing = false;          /* 顶部编辑：参数 + 全部行（含位置调整 / 重置） */
let fmRowEdit = -1;             /* 行内单独编辑：正在编辑的行号，-1 表示无 */
let fmDraft = null;
let fmDraftRef = null;
let fmDirty = false;
function fmClone(o){ return JSON.parse(JSON.stringify(o)); }
function fmInDraft(){ return fmEditing || fmRowEdit >= 0; }
function fmRowAllowed(i){
  if(fmEditing) return true;
  if(fmRowEdit >= 0) return fmRowEdit === i;
  return true;                  /* 查看态：锁定 / 删除 / 移动直接生效并保存 */
}
function fmCanEdit(quiet){
  if(fmEditing) return true;
  if(!quiet) toast('请先点上面的「编辑」再修改参数', true);
  return false;
}
function fmCleanForm(f){
  /* 清理已不存在的刀 / 已不在进行中的活动，避免引用悬空 */
  f.rows.forEach(function(r){
    if(r.no && !fmSwordOf(r)) r.no = '';
  });
  if(f.actKey && f.actKey !== 'plain' && !fmSelectedAct(f)){
    f.actKey = 'plain';
  }
  return f;
}
function fmState(){
  const d = curData();
  if(!d) return null;
  if(fmInDraft() && fmDraft){
    /* 账号被切换时丢弃旧账号的草稿，避免把草稿存进另一个账号 */
    if(fmDraftRef && fmDraftRef !== d){ fmEditing = false; fmRowEdit = -1; fmDraft = null; fmDraftRef = null; fmDirty = false; }
    else return fmDraft;
  }
  const old = d.form;
  if(!old || old.v !== 2 || !Array.isArray(old.rows) || old.rows.length !== 6 ||
     old.actKey === undefined || old.perSource === undefined ||
     old.weekRounds === undefined || old.tab === undefined || !Array.isArray(old.weekSamples) ||
     old.rows.some(function(r){ return !r || r.no === undefined || r.weekExp === undefined ||
       r.targetLevel === undefined || r.locked === undefined; })){
    d.form = normForm(old);
  }
  return fmCleanForm(d.form);
}
function fmSave(){
  /* 编辑态里只改草稿、不落盘，等「保存」时统一写入 */
  if(fmInDraft()){ fmDirty = true; return; }
  try{ save(); }catch(e){}
}
/* 行操作（锁定 / 删除 / 移动）：草稿态里改草稿，查看态直接保存生效 */
function fmAfterRowOp(){
  if(fmInDraft()){
    fmDirty = true;
    fmRenderFull();
    return;
  }
  const d = curData();
  if(d) d.form = normForm(fmCleanForm(fmState()));
  try{ save(); }catch(e){}
  fmRenderFull();
}
function fmEnterEdit(){
  const f = fmState();
  if(!f) return;
  fmRowEdit = -1;
  fmDraft = fmClone(f);
  fmDraftRef = curData();
  fmEditing = true;
  fmDirty = false;
  fmRenderFull();
  toast('已进入编辑：可改参数、重置与调整位置，改完点「保存」生效');
}
function fmEnterRowEdit(i){
  if(fmInDraft()) return;
  const f = fmState();
  if(!f || !f.rows[i]) return;
  if(f.rows[i].locked){ toast('该位置已锁定，先解锁再编辑', true); return; }
  fmDraft = fmClone(f);
  fmDraftRef = curData();
  fmRowEdit = i;
  fmDirty = false;
  fmRenderFull();
  toast('单独编辑 ' + FM_POS[i] + '：改完点行内「保存」');
}
function fmCancelEdit(){
  if(!fmInDraft()) return;
  if(fmDirty && !confirm('放弃本次修改？')) return;
  fmEditing = false;
  fmRowEdit = -1;
  fmDraft = null;
  fmDraftRef = null;
  fmDirty = false;
  fmRenderFull();
  toast('已取消修改');
}
function fmCommitEdit(){
  if(!fmInDraft()) return;
  const f = fmState();
  if(!f) return;
  /* 保存前再校验一次目标等级不低于当前等级 */
  for(let i = 0; i < f.rows.length; i++){
    const row = f.rows[i], info = fmRowInfo(row);
    if(info && row.targetLevel > 0 && row.targetLevel < info.level){
      toast('「' + info.label + '」目标等级 Lv.' + row.targetLevel +
        ' 低于当前等级 Lv.' + info.level + '，无法保存', true, 2800);
      return;
    }
  }
  const d = curData();
  if(!d) return;
  const wasRow = fmRowEdit >= 0 ? fmRowEdit : -1;
  d.form = normForm(fmCleanForm(fmClone(f)));
  fmEditing = false;
  fmRowEdit = -1;
  fmDraft = null;
  fmDraftRef = null;
  fmDirty = false;
  try{ save(); }catch(e){}
  fmRenderFull();
  toast(wasRow >= 0 ? FM_POS[wasRow] + ' 已保存' : '编队已保存');
}
function fmSyncEditUI(){
  const bar = document.getElementById('fmEditBar');
  const tag = document.getElementById('fmEditTag');
  const btnEdit = document.getElementById('fmEdit');
  const btnSave = document.getElementById('fmSaveEdit');
  const btnCancel = document.getElementById('fmCancelEdit');
  const btnReset = document.getElementById('fmReset');
  const rowEditing = fmRowEdit >= 0;
  if(bar) bar.classList.toggle('on', fmEditing || rowEditing);
  if(tag) tag.textContent = fmEditing
    ? (fmDirty ? '编辑中 · 有未保存的修改，保存后生效' : '编辑中 · 可改参数、重置与调整位置，改完点「保存」')
    : (rowEditing
      ? '单独编辑 ' + FM_POS[fmRowEdit] + ' · 在下方该行点「保存」或「取消」'
      : '只读模式 · 顶部点「编辑」改参数与位置；每行点「编辑」单独改这把刀');
  if(btnEdit) btnEdit.hidden = fmEditing || rowEditing;
  if(btnSave) btnSave.hidden = !fmEditing;
  if(btnCancel) btnCancel.hidden = !fmEditing;
  if(btnReset) btnReset.hidden = !fmEditing;
  const view = document.getElementById('viewFormation');
  if(view) view.classList.toggle('fm-readonly', !fmEditing && !rowEditing);
  ['fmSyncPer', 'fmSyncTarget'].forEach(function(id){
    const b = document.getElementById(id);
    if(b) b.disabled = !fmEditing;
  });
}

/* ---------- 刀账（已拥有） ---------- */
function fmOwnedSwords(){
  const d = curData();
  if(!d || !Array.isArray(d.tw)) return [];
  return d.tw.filter(function(x){ return Number(x.own) !== 0; }).sort(function(a,b){ return cmpNo(a.no, b.no); });
}
function fmSwordOf(row){
  if(!row || !row.no) return null;
  const d = curData();
  if(!d || !Array.isArray(d.tw)) return null;
  return d.tw.find(function(x){ return String(x.no) === String(row.no); }) || null;
}
function fmFormTypeOf(x){
  if(!x) return '太刀';
  if(x.type === '打刀') return Number(x.fl) === 2 ? '二花打刀' : '三花打刀';
  return FORM_TYPES.indexOf(x.type) >= 0 ? x.type : '太刀';
}
function fmSwordLabel(x){
  if(!x) return '';
  const no = String(x.no);
  if(no.indexOf('-') >= 0) return x.name + ' · ' + no.split('-').slice(1).join('-') + '号机';
  return x.name;
}
function fmRowInfo(row){
  const x = fmSwordOf(row);
  if(!x) return null;
  const type = fmFormTypeOf(x);
  const cap = formMaxExp(type);
  const exp = Math.min(cap, Math.max(0, polarExpOf(x)));
  const level = formLevelForExp(type, exp);
  return {sw:x, type:type, level:level, exp:exp, label:fmSwordLabel(x)};
}

/* ---------- 活动记录（进行中）与活动设置 ---------- */
function fmActList(){
  const c = calcStateOf();
  const out = [];
  if(!c || !Array.isArray(c.acts)) return out;
  c.acts.forEach(function(a){
    (a.sessions || []).forEach(function(s){
      if(s && !s.closed){
        out.push({
          key: a.id + '|' + s.id,
          actName: a.name || '',
          sesName: s.name || '',
          ses: s,
          price: ticketPriceOf(a.name || '')
        });
      }
    });
  });
  return out;
}
function fmSelectedAct(f){
  if(!f || !f.actKey || f.actKey === 'plain') return null;
  const list = fmActList();
  return list.find(function(x){ return x.key === f.actKey; }) || null;
}
function fmDayDiff(a, b){
  const da = new Date(a + 'T00:00:00'), db = new Date(b + 'T00:00:00');
  if(isNaN(da.getTime()) || isNaN(db.getTime())) return 0;
  return Math.round((db - da) / 86400000);
}
/* 门票信息：免费门票口径与「活动记录 → 小判计算器」一致——
   从今天（含）到结束日，已经过去的日期不计；每日免费张数取该记录计算器里的设置（默认 3 张）；
   活动未开始则从开始日算，活动已结束则剩余 0 张。
   预算可购票数 = floor(小判预算 / 活动设置门票单价)。没有门票的活动 / 普图不计。 */
function fmFreeTicketsOf(ses){
  const cfg = (ses && ses.ticket && ses.ticket.calc) ? ses.ticket.calc : null;
  const daily = (cfg && cfg.daily != null) ? (Number(cfg.daily) || 0) : 3;
  const today = calcDayKey();
  const sp = sesSpan(ses);
  const start = (ses && ses.start) || sp[0];
  const end = (ses && ses.end) || today;
  let days = 0;
  if(end && end >= start){
    const from = today > start ? today : start;
    if(end >= from) days = fmDayDiff(from, end) + 1;
  }
  return {days: days, daily: daily, free: days * daily, start: start, end: end};
}
function fmTicketInfo(f){
  const sel = fmSelectedAct(f);
  const price = sel ? (Number(ticketPriceOf(sel.actName)) || 0) : 0;
  let start = '', end = '', days = 0, daily = 3, free = 0, budgetPaid = 0;
  if(sel && price > 0){
    const ft = fmFreeTicketsOf(sel.ses);
    start = ft.start || '';
    end = ft.end || '';
    days = ft.days;
    daily = ft.daily;
    free = ft.free;
    budgetPaid = Math.floor((Number(f.budget) || 0) / price);
  }
  return {sel:sel, price:price, hasTicket:!!(sel && price > 0),
          start:start, end:end, days:days, daily:daily, free:free, budgetPaid:budgetPaid};
}
/* 周回样本平均：某把刀在所有样本里的累计经验 ÷ 累计圈数（只统计有这把刀数据的样本） */
function fmWeekAvgInfo(f, no){
  const key = String(no || '');
  const samples = (f && Array.isArray(f.weekSamples)) ? f.weekSamples : [];
  let totalR = 0, totalE = 0, n = 0;
  if(key){
    samples.forEach(function(s){
      if(!s || !(Number(s.r) > 0) || !s.e) return;
      if(!Object.prototype.hasOwnProperty.call(s.e, key)) return;
      totalR += Number(s.r) || 0;
      totalE += Number(s.e[key]) || 0;
      n++;
    });
  }
  return {n:n, totalR:totalR, totalE:totalE, avg: totalR > 0 ? totalE / totalR : 0};
}
function fmPerRoundAvg(f, row){
  const key = String((row && row.no) || '');
  if(key){
    const sa = fmWeekAvgInfo(f, key);
    if(sa.n > 0 && sa.totalR > 0) return sa.avg;
  }
  /* 没有样本时退回单次输入：本次周回增加经验 ÷ 周回圈数 */
  const r = Math.floor(clampNum(f.weekRounds, 0, 999999, 0));
  return r > 0 ? (Number(row.weekExp) || 0) / r : 0;
}
function fmEffectivePerRound(f, row){
  if(f.perSource === 'avg') return fmPerRoundAvg(f, row);
  return Number(row.perRound) || 0;
}
function fmFmtPer(v){
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return n % 1 === 0 ? fmtNum(n) : n.toLocaleString('en-US', {maximumFractionDigits:2});
}
/* ---------- 每日统计：每把刀每日经验增长平均值 ----------
   从变动记录 d.logs 与归档汇总 d.dayAgg 里还原出每天的正向经验增长，
   再按「有增长的天数」求平均。与每日统计页面同一套日志/归档口径：
   有日志的日子按日志算（冻结段再叠归档），没日志的日子取归档汇总。 */
function fmDailyAvgMap(){
  const d = curData();
  const out = {};
  if(!d) return out;
  const logsByDay = {}, days = {};
  (d.logs || []).forEach(function(l){
    if(!l || !l.ts) return;
    const day = fmtDate(new Date(l.ts));
    (logsByDay[day] = logsByDay[day] || []).push(l);
    days[day] = 1;
  });
  const agg = d.dayAgg || {};
  Object.keys(agg).forEach(function(day){ days[day] = 1; });
  const sums = {};
  Object.keys(days).forEach(function(day){
    const ls = logsByDay[day] || [];
    const a = agg[day];
    const dayMap = {};
    ls.forEach(function(l){
      if(l.kind === 'new' || l.kind === 'del' || l.kind === 'res') return;
      const no = String(normNo(l.no) || '');
      if(!no) return;
      let delta = 0, has = false;
      (l.changes || []).forEach(function(c){
        if(c && c.f === 'exp'){ has = true; delta += (Number(c.to) || 0) - (Number(c.from) || 0); }
      });
      if(has) dayMap[no] = (dayMap[no] || 0) + delta;
    });
    if(a && (ls.length === 0 || a.f)){
      (a.x || []).forEach(function(po){
        const rec = unpackDayRec(po);
        if(!rec.hasExp) return;
        const no = String(rec.no);
        dayMap[no] = (dayMap[no] || 0) + (Number(rec.expGain) || 0);
      });
    }
    Object.keys(dayMap).forEach(function(no){
      const v = dayMap[no];
      if(v > 0){
        const o = sums[no] || (sums[no] = {total:0, cnt:0});
        o.total += v; o.cnt++;
      }
    });
  });
  Object.keys(sums).forEach(function(no){
    out[no] = {avg: sums[no].total / sums[no].cnt, days: sums[no].cnt, total: sums[no].total};
  });
  return out;
}
/* 预计达成：剩余经验 ÷ 每日统计日均经验（并把剩余经验折算成周回轮次展示） */
function fmEtaOf(info, targetLevel, per, daily){
  if(!info || !(Number(targetLevel) > 0)) return null;
  if(Number(targetLevel) < info.level) return null;
  const goal = formExpForLevel(info.type, Number(targetLevel));
  const remain = Math.max(0, goal - info.exp);
  const needRounds = remain > 0 && per > 0 ? Math.ceil(remain / per) : 0;
  if(remain <= 0){
    return {done:true, days:0, date:fmtDate(new Date()), remain:0, needRounds:0, avg:0, avgDays:0, perDayRounds:0};
  }
  const no = String(normNo(info.sw.no) || '');
  const dm = (daily || {})[no];
  if(!dm || !(dm.avg > 0)){
    return {noData:true, remain:remain, needRounds:needRounds, avg:0, avgDays:0, perDayRounds:0};
  }
  const days = Math.max(1, Math.ceil(remain / dm.avg - 1e-9));
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return {
    days:days, date:fmtDate(dt), remain:remain, needRounds:needRounds,
    avg:dm.avg, avgDays:dm.days, perDayRounds: per > 0 ? dm.avg / per : 0
  };
}
function fmEtaText(eta, full){
  if(!eta) return '';
  if(eta.done) return '目标等级已达成';
  if(eta.noData) return full ? '预计达成：每日统计中暂无该刀经验增长记录' : '预计达成：缺每日统计经验记录';
  const base = '预计 ' + eta.date.replace(/-/g, '/') + ' 达成 · 约 ' + fmtNum(eta.days) + ' 天 · 日均 +' + fmtNum(Math.round(eta.avg)) + ' 经验';
  if(!full) return base;
  let s = base + '（每日统计 ' + fmtNum(eta.avgDays) + ' 天）';
  if(eta.needRounds > 0) s += ' · 剩余 ' + fmtNum(eta.needRounds) + ' 轮';
  if(eta.perDayRounds > 0) s += ' ≈ ' + fmFmtPer(eta.perDayRounds) + ' 轮/天';
  return s;
}
function fmOverallEta(res){
  if(!res) return {text:'—', title:''};
  let maxDays = -1, any = false, missing = false;
  (res.rows || []).forEach(function(r){
    if(!r || !r.row || !(Number(r.row.targetLevel) > 0) || !r.eta) return;
    any = true;
    if(r.eta.noData){ missing = true; return; }
    if(r.eta.done) return;
    if(r.eta.days > maxDays) maxDays = r.eta.days;
  });
  if(!any) return {text:'—', title:''};
  if(maxDays < 0) return {text: missing ? '缺经验记录' : '已达成', title: missing ? '部分刀剑在每日统计中没有经验增长记录' : ''};
  const dt = new Date();
  dt.setDate(dt.getDate() + maxDays);
  const ds = dt.getFullYear() + '/' + String(dt.getMonth() + 1).padStart(2, '0') + '/' + String(dt.getDate()).padStart(2, '0');
  return {
    text: ds + (maxDays > 0 ? ' · 约 ' + fmtNum(maxDays) + ' 天' : ''),
    title: missing ? '部分刀剑在每日统计中没有经验增长记录，未计入预计日期' : '以最慢的一振为准'
  };
}

function fmResultOf(info, per, rounds, goal){
  const cap = formMaxExp(info.type);
  const finalExp = Math.min(cap, Math.floor(info.exp + rounds * per + 1e-9));
  const finalLevel = formLevelForExp(info.type, finalExp);
  const gained = finalLevel - info.level;
  let pct = 100, pctKind = 'next';
  if(goal && goal > 0){
    /* 有目标等级时：进度按「当前 → 目标等级」算，达成即显示目标达成 */
    pctKind = 'target';
    if(goal <= info.exp) pct = 100;
    else pct = Math.min(100, Math.max(0, Math.round((finalExp - info.exp) / (goal - info.exp) * 100)));
  }else if(finalLevel < 199){
    const curFloor = formExpForLevel(info.type, finalLevel);
    const nextFloor = formExpForLevel(info.type, finalLevel + 1);
    pct = nextFloor > curFloor ? Math.round((finalExp - curFloor) / (nextFloor - curFloor) * 100) : 100;
    pct = Math.min(100, Math.max(0, pct));
  }
  return {
    finalExp:finalExp, finalLevel:finalLevel, gained:gained, pct:pct, pctKind:pctKind,
    delta: finalLevel >= 199 ? '满' : (gained > 0 ? '+' + gained : '')
  };
}

/* 统一计算：主标签与周回统计、导出图片共用 */
function fmCompute(){
  const f = fmState();
  if(!f) return null;
  const infos = f.rows.map(function(r){ return fmRowInfo(r); });
  const enabledIdx = [];
  infos.forEach(function(ri, i){ if(ri) enabledIdx.push(i); });
  const tk = fmTicketInfo(f);
  const daily = fmDailyAvgMap();
  let teamRounds = 0, error = '', perRowRounds = null;
  if(f.mode === 'rounds'){
    teamRounds = Math.floor(clampNum(f.rounds, 0, 999999, 0));
  }else if(f.mode === 'budget'){
    if(!tk.sel){
      error = '普图没有门票与小判消耗，按小判预算不适用；请改用「按出阵轮次」或选择一个进行中的活动。';
    }else if(tk.price <= 0){
      error = '所选活动在活动设置里未设门票单价（每轮小判），无法按小判预算计算。';
    }else{
      teamRounds = tk.free + tk.budgetPaid;
    }
  }else{
    /* 按目标等级：每振按自己的目标等级单独算所需轮次，最后各自显示到达目标等级的进度；
       总轮次取最慢的一振。目标等级为空（0）的行不参与；低于当前等级的目标会报错拦截 */
    const targeted = enabledIdx.filter(function(i){ return Number(f.rows[i].targetLevel) > 0; });
    const badIdx = targeted.find(function(i){ return Number(f.rows[i].targetLevel) < infos[i].level; });
    if(badIdx !== undefined){
      error = '「' + infos[badIdx].label + '」目标等级 Lv.' + f.rows[badIdx].targetLevel +
        ' 低于当前等级 Lv.' + infos[badIdx].level + '，请改成不低于当前等级的目标后再推演。';
    }else if(targeted.length){
      const reqMap = {};
      const req = targeted.map(function(i){
        const row = f.rows[i], ri = infos[i];
        const goal = formExpForLevel(ri.type, row.targetLevel);
        let need = 0;
        if(ri.exp < goal){
          const per = fmEffectivePerRound(f, row);
          need = per <= 0 ? Infinity : Math.ceil((goal - ri.exp) / per);
        }
        reqMap[i] = need;
        return need;
      });
      if(req.some(function(v){ return v === Infinity; })){
        error = f.perSource === 'avg'
          ? '周回圈数未填或增加经验为 0，无法按周回平均经验达成目标。'
          : '存在每轮经验为 0 且尚未达到目标等级的刀剑，无法达成目标。';
      }else{
        teamRounds = req.length ? Math.max.apply(null, req) : 0;
        perRowRounds = f.rows.map(function(row, i){
          return Object.prototype.hasOwnProperty.call(reqMap, i) ? reqMap[i] : teamRounds;
        });
      }
    }
  }
  let paid = 0, spent = 0, freeUsed = 0;
  if(tk.hasTicket){
    if(f.mode === 'budget'){
      paid = tk.budgetPaid; freeUsed = tk.free; spent = paid * tk.price;
    }else{
      freeUsed = Math.min(teamRounds, tk.free);
      paid = Math.max(0, teamRounds - tk.free);
      spent = paid * tk.price;
    }
  }
  const rows = f.rows.map(function(row, i){
    const ri = infos[i];
    if(!ri) return null;
    const per = fmEffectivePerRound(f, row);
    const rr = perRowRounds ? perRowRounds[i] : teamRounds;
    const goal = Number(row.targetLevel) > 0 ? formExpForLevel(ri.type, Number(row.targetLevel)) : 0;
    const res = error ? null : fmResultOf(ri, per, rr, goal);
    /* 预计达成只依赖目标等级与每日统计；即使当前每轮经验为 0 导致推演报错，也能先给出预计日期 */
    const eta = fmEtaOf(ri, row.targetLevel, per, daily);
    return {i:i, row:row, info:ri, per:per, rounds:rr, res:res, eta:eta};
  });
  return {f:f, rows:rows, enabledIdx:enabledIdx, teamRounds:teamRounds, error:error,
          tk:tk, paid:paid, spent:spent, freeUsed:freeUsed, daily:daily};
}

function fmNoteText(res){
  const f = res.f, tk = res.tk;
  if(res.error) return '⚠ ' + res.error;
  const src = f.perSource === 'avg' ? '当前每轮经验按「获取周回平均值」计算。' : '';
  if(f.mode === 'budget'){
    return '活动 ' + tk.start.slice(5).replace('-', '/') + '–' + tk.end.slice(5).replace('-', '/') +
      '：剩余免费门票 ' + fmtNum(tk.free) + ' 张（' + tk.days + ' 天 × 每日 ' + tk.daily + ' 张，已过日期不计）+ 预算可购 ' +
      fmtNum(tk.budgetPaid) + ' 张（' + fmtNum(f.budget) + ' ÷ ' + fmtNum(tk.price) + '）= 共 ' +
      fmtNum(res.teamRounds) + ' 轮；花费 ' + fmtNum(res.spent) + ' 小判，预算余 ' +
      fmtNum(Math.max(0, Number(f.budget) - res.spent)) + ' 小判。' + src;
  }
  if(tk.hasTicket){
    return '本次 ' + fmtNum(res.teamRounds) + ' 轮：免费门票抵扣 ' + fmtNum(res.freeUsed) + ' 张' +
      (res.paid > 0 ? '，需购 ' + fmtNum(res.paid) + ' 张' : '') +
      '，预计花费 ' + fmtNum(res.spent) + ' 小判。' +
      '（剩余免费门票共 ' + fmtNum(tk.free) + ' 张 = ' + tk.days + ' 天 × 每日 ' + tk.daily + ' 张，已过日期不计）' + src;
  }
  if(tk.sel && tk.price <= 0){
    return '「' + tk.sel.actName + '」在活动设置里未设门票单价，按无需门票处理（不计算小判与免费门票）。' + src;
  }
  if(f.mode === 'target'){
    const hasGoal = f.rows.some(function(r){ return r.targetLevel > 0 && fmRowInfo(r); });
    if(!hasGoal){
      return '尚未设置目标等级：在每行的「目标等级」里单独填写，或填好一号位（队长）后点「同步队长目标等级」；未设目标的刀不参与总轮次计算。' + src;
    }
    return '按每振自己的目标等级分别计算所需轮次（各自显示到达目标等级的结果），总轮次取最慢的一振；预计达成日期按「每日统计」里对应刀经验增长的日均值估算。' + src;
  }
  return '普图不需要门票：按填写的出阵轮次推算每振练完后的等级、累计经验与距下一级进度。' + src;
}

/* ---------- 渲染：主标签 ---------- */
function fmResultHtml(){
  return '<div class="fm-res">' +
      '<div class="fm-res-lv"><span>最终等级</span><b data-fmres="level">—</b><em data-fmres="delta"></em></div>' +
      '<div class="fm-res-exp"><span>最终累计经验</span><b data-fmres="exp">—</b><em data-fmres="pct" title="距下一级的进度"></em></div>' +
      '<div class="fm-bar"><i data-fmres="bar" style="width:0%"></i></div>' +
      '<div class="fm-eta" data-fmeta></div>' +
    '</div>';
}
function fmRenderRows(){
  const f = fmState();
  const box = document.getElementById('fmRows');
  if(!f || !box) return;
  const mode = f.mode;
  const srcAvg = f.perSource === 'avg';
  const rowEditingSome = fmRowEdit >= 0;
  box.innerHTML = f.rows.map(function(r, i){
    const info = fmRowInfo(r);
    const eff = fmEffectivePerRound(f, r);
    const perVal = srcAvg ? (Math.round(eff * 100) / 100) : r.perRound;
    const locked = !!r.locked;
    const rowOnly = fmRowEdit === i;
    const canRow = fmEditing || rowOnly;        /* 这一行是否可改 */
    const opsOk = fmRowAllowed(i);              /* 这一行的锁定 / 删除是否可点 */
    const prevLocked = i > 0 && f.rows[i - 1] && !!f.rows[i - 1].locked;
    const nextLocked = i < 5 && f.rows[i + 1] && !!f.rows[i + 1].locked;
    const prevAnyLocked = i > 0 && f.rows.slice(0, i).some(function(x){ return x && x.locked; });
    const lockBtn = '<button type="button" class="fm-posbtn fm-lockbtn' + (locked ? ' on' : '') + '" data-fmlock="' + i +
      '" title="' + (locked ? '解锁此位置' : '锁定此位置（防止误改 / 移动 / 删除）') + '"' +
      (opsOk ? '' : ' disabled') + '>' + (locked ? '🔒' : '🔓') + '</button>';
    const delBtn = '<button type="button" class="fm-posbtn fm-delbtn" data-fmdel="' + i + '" title="删除这个位置的刀剑与配置"' +
      ((opsOk && info && !locked) ? '' : ' disabled') + '>🗑</button>';
    let ops = '';
    if(fmEditing){
      ops = '<button type="button" class="fm-posbtn" data-fmmove="top" data-i="' + i + '" title="一键置顶：直接移到一号位（队长）"' +
              ((i === 0 || locked || prevAnyLocked) ? ' disabled' : '') + '>⇈</button>' +
            '<button type="button" class="fm-posbtn" data-fmmove="up" data-i="' + i + '" title="上移一位"' +
              ((i === 0 || locked || prevLocked) ? ' disabled' : '') + '>▲</button>' +
            '<button type="button" class="fm-posbtn" data-fmmove="down" data-i="' + i + '" title="下移一位"' +
              ((i === 5 || locked || nextLocked) ? ' disabled' : '') + '>▼</button>' +
            lockBtn + delBtn;
    }else if(rowOnly){
      ops = '<button type="button" class="fm-posbtn fm-txtbtn fm-savebtn" data-fmsave="' + i + '" title="保存这一行的修改">保存</button>' +
            '<button type="button" class="fm-posbtn fm-txtbtn" data-fmcancel="' + i + '" title="取消这一行的修改">取消</button>' +
            lockBtn + delBtn;
    }else{
      ops = '<button type="button" class="fm-posbtn fm-txtbtn" data-fmedit="' + i + '" title="单独编辑这一行"' +
              ((rowEditingSome || locked) ? ' disabled' : '') + '>编辑</button>' +
            lockBtn + delBtn;
    }
    return '<div class="fm-row' + (info ? '' : ' off') + (locked ? ' locked' : '') + (rowOnly ? ' editing' : '') + '" data-i="' + i + '">' +
      '<div class="fm-pos">' +
        '<div class="fm-pos-main">' +
          (i === 0 ? '<span class="fm-cap" title="一号位默认队长">队</span>' : '') +
          '<b>' + (i === 0 ? '一号位·队长' : FM_POS[i]) + '</b>' +
          '<span class="fm-slot-tag' + (info ? ' on' : '') + '">' + (locked ? '已锁定' : (info ? '已选' : '空位')) + '</span>' +
        '</div>' +
        '<div class="fm-pos-ops">' + ops + '</div>' +
      '</div>' +
      '<div class="fm-cell fm-swordcell">' +
        '<span>刀剑（搜刀账已拥有）</span>' +
        '<div class="fm-sw-wrap">' +
          '<input type="text" data-fmf="swordSearch" value="' + esc(info ? info.label : '') + '" placeholder="' + (canRow ? '搜刀名 / 编号' : '点行内「编辑」后可换刀') + '" autocomplete="off"' + ((!canRow || locked) ? ' disabled' : '') + '>' +
          '<button type="button" class="fm-sw-clear" data-fmclear="' + i + '" title="清空这个位置"' + ((!canRow || locked) ? ' disabled' : '') + '>✕</button>' +
          '<div class="fm-sw-list" data-fmlist="' + i + '" hidden></div>' +
        '</div>' +
        '<div class="fm-sw-meta">' + (info
          ? esc(info.type) + ' · Lv.' + info.level + ' · 经验 ' + fmtNum(info.exp)
          : '未编入：从已拥有的刀里选一把') + '</div>' +
      '</div>' +
      '<label class="fm-cell fm-per"><span>每轮经验' + (srcAvg ? '（周回平均）' : '') + '</span>' +
        '<input data-fmf="perRound" type="number" min="0" step="1" value="' + perVal + '"' +
        (srcAvg ? ' readonly title="当前按「获取周回平均值」计算，去「周回统计」标签填圈数与本刀增加经验"' : '') +
        ((canRow && info && !locked) ? '' : ' disabled') + ' inputmode="numeric"></label>' +
      '<label class="fm-cell fm-target"' + (mode === 'target' ? '' : ' hidden') + '><span>目标等级</span>' +
        '<input data-fmf="targetLevel" type="number" min="1" max="199" step="1" placeholder="未设" value="' +
        (r.targetLevel > 0 ? r.targetLevel : '') + '"' +
        ((canRow && info && !locked) ? '' : ' disabled') + ' inputmode="numeric"></label>' +
      fmResultHtml() +
    '</div>';
  }).join('');
}
function fmRenderActOptions(){
  const f = fmState();
  const selEl = document.getElementById('fmAct');
  if(!f || !selEl) return;
  const list = fmActList();
  let h = '<option value="plain"' + (f.actKey === 'plain' ? ' selected' : '') + '>普图（无门票）</option>';
  list.forEach(function(x){
    h += '<option value="' + esc(x.key) + '"' + (f.actKey === x.key ? ' selected' : '') + '>' +
      esc(x.actName + ' · ' + x.sesName) + '</option>';
  });
  if(!list.length) h += '<option value="" disabled>（活动记录里没有进行中的活动）</option>';
  selEl.innerHTML = h;
  if(f.actKey !== 'plain' && !list.some(function(x){ return x.key === f.actKey; })) selEl.value = 'plain';
}
function fmSyncParams(){
  const f = fmState();
  if(!f) return;
  const modeEl = document.getElementById('fmMode');
  if(modeEl){ modeEl.value = f.mode; modeEl.disabled = !fmEditing; }
  fmRenderActOptions();
  const costEl = document.getElementById('fmCostVal');
  if(costEl){
    const tk = fmTicketInfo(f);
    if(!tk.sel) costEl.textContent = '普图免费 · 0';
    else if(tk.price > 0) costEl.textContent = fmtNum(tk.price) + ' 小判/张';
    else costEl.textContent = '无需门票 · 0';
  }
  const rEl = document.getElementById('fmRounds');
  const bEl = document.getElementById('fmBudget');
  if(rEl) rEl.value = f.rounds;
  if(bEl) bEl.value = f.budget;
  document.querySelectorAll('#fmTabs [data-fmtab]').forEach(function(b){
    b.classList.toggle('on', b.dataset.fmtab === f.tab);
  });
  const calcPane = document.getElementById('fmCalcPane');
  const weekPane = document.getElementById('fmWeekPane');
  if(calcPane) calcPane.hidden = f.tab !== 'calc';
  if(weekPane) weekPane.hidden = f.tab !== 'weekly';
  const rg = document.querySelector('.fm-p[data-fmp="rounds"]');
  const bg = document.querySelector('.fm-p[data-fmp="budget"]');
  if(rg) rg.classList.toggle('inactive', f.mode !== 'rounds');
  if(bg) bg.classList.toggle('inactive', f.mode !== 'budget');
  if(rEl) rEl.disabled = !fmEditing || f.mode !== 'rounds';
  if(bEl) bEl.disabled = !fmEditing || f.mode !== 'budget';
  const actEl = document.getElementById('fmAct');
  if(actEl) actEl.disabled = !fmEditing;
  const wrEl = document.getElementById('fmWeekRounds');
  if(wrEl){ wrEl.value = f.weekRounds; wrEl.disabled = !fmEditing; }
  const pscEl = document.getElementById('fmPerSourceCalc');
  if(pscEl){ pscEl.value = f.perSource; pscEl.disabled = !fmEditing; }
  fmSyncEditUI();
}
function fmRenderWeekRows(){
  const f = fmState();
  const box = document.getElementById('fmWeekRows');
  if(!f || !box) return;
  const rows = [];
  const rowEditingSome = fmRowEdit >= 0;
  f.rows.forEach(function(r, i){
    const info = fmRowInfo(r);
    if(!info) return;
    const rowOnly = fmRowEdit === i;
    const canRow = fmEditing || rowOnly;
    let ops = '';
    if(rowOnly){
      ops = '<button type="button" class="fm-posbtn fm-txtbtn fm-savebtn" data-fmsave="' + i + '" title="保存这一行的修改">保存</button>' +
            '<button type="button" class="fm-posbtn fm-txtbtn" data-fmcancel="' + i + '" title="取消这一行的修改">取消</button>';
    }else if(!fmEditing){
      ops = '<button type="button" class="fm-posbtn fm-txtbtn" data-fmedit="' + i + '" title="单独编辑这一行"' +
              ((rowEditingSome || r.locked) ? ' disabled' : '') + '>编辑</button>';
    }
    rows.push('<div class="fm-wrow' + (rowOnly ? ' editing' : '') + '" data-i="' + i + '">' +
      '<div class="fm-whead"><span class="fm-wpos">' + (i === 0 ? '队 · ' : '') + FM_POS[i] + '</span>' +
        '<b>' + esc(info.label) + '</b>' +
        '<span class="fm-wmeta">' + esc(info.type) + ' · Lv.' + info.level + ' · 经验 ' + fmtNum(info.exp) + '</span>' +
        (r.locked ? '<span class="fm-wlock">🔒 已锁定</span>' : '') +
        (ops ? '<span class="fm-wops">' + ops + '</span>' : '') + '</div>' +
      '<div class="fm-wgrid">' +
        '<label class="fm-cell"><span>本次周回增加经验（整数）</span>' +
          '<input data-fmw="weekExp" type="number" min="0" step="1" value="' + (r.weekExp > 0 ? r.weekExp : '') + '" placeholder="0" inputmode="numeric"' + ((!canRow || r.locked) ? ' disabled' : '') + '></label>' +
        '<div class="fm-wavg"><span>每轮平均经验（周回平均）</span><b data-fwavg="' + i + '">—</b><i class="fm-wavg-n" data-fwavgsrc="' + i + '"></i></div>' +
        fmResultHtml() +
      '</div>' +
    '</div>');
  });
  box.innerHTML = rows.length ? rows.join('') :
    '<div class="fm-empty">还没有编入刀剑。先到「编队进度」标签，从刀账已拥有的刀里选 1–6 位。</div>';
}

/* 周回样本：每次打完记一条「圈数 + 每把刀本次增加的经验」，
   平均每轮 = 所有样本累计经验 ÷ 累计圈数；记的次数、圈数越多，越接近长期平均。 */
function fmAddWeekSample(){
  if(!fmEditing){ toast('请先点上面的「编辑」，记录周回样本后再点「保存」', true); return; }
  const f = fmState();
  if(!f) return;
  const r = Math.floor(clampNum(f.weekRounds, 0, 999999, 0));
  if(r <= 0){ toast('先填「周回圈数」（这次打了几圈）', true); return; }
  const e = {};
  let cnt = 0;
  f.rows.forEach(function(row){
    const info = fmRowInfo(row);
    if(!info) return;
    const no = String(row.no || (info.sw && info.sw.no) || '');
    if(!no) return;
    const v = Math.floor(clampNum(row.weekExp, 0, RES_MAX, 0));
    if(v > 0){ e[no] = v; cnt++; }
  });
  if(!cnt){ toast('先填几把刀的「本次周回增加经验」，再记录本次周回', true); return; }
  if(!Array.isArray(f.weekSamples)) f.weekSamples = [];
  f.weekSamples.push({id:uid(), ts:Date.now(), r:r, e:e});
  if(f.weekSamples.length > 200) f.weekSamples = f.weekSamples.slice(-200);
  /* 记完把“本次增加经验”清空，方便接着记下一次；圈数保留（多半相同） */
  f.rows.forEach(function(row){ if(fmRowInfo(row)) row.weekExp = 0; });
  fmSave();
  fmRenderFull();
  toast('已记录第 ' + f.weekSamples.length + ' 次周回样本（' + r + ' 圈 · ' + cnt + ' 振），点「保存」生效');
}
function fmDelWeekSample(id){
  if(!fmEditing){ toast('请先点上面的「编辑」再删除样本', true); return; }
  const f = fmState();
  if(!f) return;
  f.weekSamples = (Array.isArray(f.weekSamples) ? f.weekSamples : []).filter(function(s){ return s && String(s.id) !== String(id); });
  fmSave();
  fmRenderFull();
  toast('已删除这次周回样本，点「保存」生效');
}
function fmClearWeekSamples(){
  if(!fmEditing){ toast('请先点上面的「编辑」再清空样本', true); return; }
  const f = fmState();
  if(!f) return;
  const arr = Array.isArray(f.weekSamples) ? f.weekSamples : [];
  if(!arr.length){ toast('还没有周回样本'); return; }
  if(!confirm('清空已记录的 ' + arr.length + ' 次周回样本？（仍留在编辑中，点「保存」后生效）')) return;
  f.weekSamples = [];
  fmSave();
  fmRenderFull();
  toast('已清空周回样本，点「保存」生效');
}
function fmRenderWeekSamples(){
  const f = fmState();
  const box = document.getElementById('fmWeekSamples');
  if(!f || !box) return;
  const arr = Array.isArray(f.weekSamples) ? f.weekSamples : [];
  if(!arr.length){
    box.innerHTML = '<div class="fm-ws-empty">还没有记录周回样本。每次周回结束，填好上方圈数和每把刀的「本次周回增加经验」，点「＋ 记录本次周回」记一条；可以记很多次。<br>' +
      '因为 MVP / 队长加成、阵容、拿到 MVP 的刀、地图不同，每圈经验都会有波动：<b>多记几次、每次尽量多打几圈</b>，系统会按「累计总经验 ÷ 累计总圈数」算平均，样本越多越接近长期平均值。</div>';
    return;
  }
  const totalR = arr.reduce(function(s, x){ return s + (Number(x.r) || 0); }, 0);
  const list = arr.slice().reverse().map(function(s){
    const dd = new Date(s.ts || Date.now());
    const tm = (dd.getMonth() + 1) + '/' + dd.getDate() + ' ' +
      ('0' + dd.getHours()).slice(-2) + ':' + ('0' + dd.getMinutes()).slice(-2);
    const cnt = s.e ? Object.keys(s.e).length : 0;
    return '<div class="fm-ws-item">' +
      '<span class="fm-ws-time">' + esc(tm) + '</span>' +
      '<span class="fm-ws-r"><b>' + fmtNum(s.r) + '</b> 圈</span>' +
      '<span class="fm-ws-n">' + cnt + ' 振有记录</span>' +
      '<button type="button" class="fm-posbtn fm-delbtn" data-fmwsdel="' + esc(s.id) + '" title="删除这次样本">✕</button>' +
      '</div>';
  }).join('');
  box.innerHTML = '<div class="fm-ws-head"><span>周回样本 <b>' + arr.length + '</b> 次 · 共 <b>' + fmtNum(totalR) + '</b> 圈（平均 = 累计经验 ÷ 累计圈数）</span>' +
      '<button type="button" class="fm-posbtn fm-txtbtn" data-fmwsclear="1" title="清空全部周回样本">清空样本</button></div>' +
    '<div class="fm-ws-list">' + list + '</div>';
}

function fmPaintRes(el, r){
  if(!el) return;
  const lvEl = el.querySelector('[data-fmres="level"]');
  const dlEl = el.querySelector('[data-fmres="delta"]');
  const exEl = el.querySelector('[data-fmres="exp"]');
  const pcEl = el.querySelector('[data-fmres="pct"]');
  const barEl = el.querySelector('[data-fmres="bar"]');
  const etaEl = el.querySelector('[data-fmeta]');
  if(etaEl){
    /* showEta=false（按出阵轮次 / 按小判预算）时不显示预计达成日期 */
    const showEta = !(r && r.showEta === false);
    etaEl.textContent = showEta ? fmEtaText(r && r.eta, false) : '';
    etaEl.title = showEta ? fmEtaText(r && r.eta, true) : '';
  }
  if(!r || !r.res){
    if(lvEl) lvEl.textContent = '—';
    if(dlEl) dlEl.textContent = '';
    if(exEl) exEl.textContent = '—';
    if(pcEl) pcEl.textContent = '';
    if(barEl) barEl.style.width = '0%';
    return;
  }
  const rr = r.res;
  if(lvEl) lvEl.textContent = rr.finalLevel;
  if(dlEl) dlEl.textContent = rr.delta;
  if(exEl) exEl.textContent = fmtNum(rr.finalExp);
  if(pcEl){
    pcEl.textContent = rr.finalLevel >= 199 ? 'MAX' : rr.pct + '%';
    pcEl.title = rr.pctKind === 'target' ? '目标等级进度' : '距下一级的进度';
  }
  if(barEl) barEl.style.width = rr.pct + '%';
}
function fmCalculate(){
  const res = fmCompute();
  if(!res) return;
  const f = res.f;
  const activeEl = document.getElementById('fmActive');
  if(activeEl) activeEl.textContent = '已编入 ' + res.enabledIdx.length + ' / 6 振';
  const rInp = document.getElementById('fmRounds');
  if(rInp && f.mode !== 'rounds') rInp.value = res.error ? '' : res.teamRounds;
  const totR = document.getElementById('fmTotRounds');
  const totK = document.getElementById('fmTotKoban');
  if(totR) totR.textContent = res.error ? '—' : fmtNum(res.teamRounds);
  if(totK) totK.textContent = res.error ? '—' : fmtNum(res.spent);
  const note = document.getElementById('fmNote');
  if(note) note.textContent = fmNoteText(res);
  const box = document.getElementById('fmRows');
  if(box){
    f.rows.forEach(function(row, i){
      const el = box.querySelector('.fm-row[data-i="' + i + '"]');
      if(!el) return;
      el.classList.toggle('off', !res.rows[i]);
      el.classList.toggle('is-error', !!res.error);
      const pIn = el.querySelector('[data-fmf="perRound"]');
      if(pIn && f.perSource === 'avg') pIn.value = Math.round(fmEffectivePerRound(f, row) * 100) / 100;
      const paintR = res.rows[i] ? Object.assign({}, res.rows[i], {showEta: f.mode === 'target'}) : null;
      fmPaintRes(el, paintR);
    });
  }
  /* 周回统计标签：这个页面就是算平均值——每轮平均经验按周回样本加权（累计经验 ÷ 累计圈数），
     没有样本时用「本次周回增加经验 ÷ 周回圈数」；再用平均每轮经验算周回后的等级 / 经验 / 进度 */
  const wr = Math.floor(clampNum(f.weekRounds, 0, 999999, 0));
  const wbox = document.getElementById('fmWeekRows');
  if(wbox){
    f.rows.forEach(function(row, i){
      const ri = res.rows[i];
      const el = wbox.querySelector('.fm-wrow[data-i="' + i + '"]');
      if(!el){ return; }
      if(!ri){ fmPaintRes(el, null); return; }
      const avg = fmPerRoundAvg(f, row);
      const sa = fmWeekAvgInfo(f, row.no);
      const usedSample = sa.n > 0 && sa.totalR > 0;
      const avgEl = el.querySelector('[data-fwavg="' + i + '"]');
      if(avgEl) avgEl.textContent = fmtNum(Math.round(avg * 100) / 100) + ' / 轮';
      const srcEl = el.querySelector('[data-fwavgsrc="' + i + '"]');
      if(srcEl) srcEl.textContent = usedSample
        ? (sa.n + ' 次样本 · 共 ' + fmtNum(sa.totalR) + ' 圈 · 累计 ' + fmtNum(sa.totalE) + ' 经验')
        : (wr > 0 && row.weekExp > 0 ? '单次：' + fmtNum(row.weekExp) + ' 经验 ÷ ' + fmtNum(wr) + ' 圈' : '填本次经验或记录周回样本后取平均');
      const wgoal = Number(row.targetLevel) > 0 ? formExpForLevel(ri.info.type, Number(row.targetLevel)) : 0;
      const wres = res.error ? null : fmResultOf(ri.info, avg, wr, wgoal);
      const weta = ri.eta || (Number(row.targetLevel) > 0 ? fmEtaOf(ri.info, row.targetLevel, avg, res.daily) : null);
      fmPaintRes(el, {res: wres, eta: weta});
    });
  }
  const wOut = document.getElementById('fmWeekOut');
  if(wOut) wOut.textContent = fmtNum(wr) + ' 圈';
  const overall = fmOverallEta(res);
  const totEtaWrap = document.getElementById('fmTotEtaWrap');
  if(totEtaWrap) totEtaWrap.hidden = f.mode !== 'target';
  const totEta = document.getElementById('fmTotEta');
  if(totEta){ totEta.textContent = overall.text; totEta.title = overall.title || overall.text; }
  const weekEta = document.getElementById('fmWeekEta');
  if(weekEta){ weekEta.textContent = overall.text; weekEta.title = overall.title || overall.text; }
  const wSrc = document.getElementById('fmWeekSrc');
  if(wSrc) wSrc.textContent = '周回平均值（累计经验 ÷ 累计圈数）';
}
function fmRenderFull(){
  fmRenderRows();
  fmRenderActOptions();
  fmRenderWeekRows();
  fmRenderWeekSamples();
  fmSyncParams();
  fmCalculate();
}
function renderFormation(){
  const f = fmState();
  if(!f) return;
  fmRenderFull();
}

/* ---------- 选刀搜索下拉 ---------- */
function fmHideAllSuggest(){
  document.querySelectorAll('#fmRows .fm-sw-list').forEach(function(el){ el.hidden = true; });
}
function fmShowSuggest(i, query){
  if(!(fmEditing || fmRowEdit === i)) return;
  const list = document.querySelector('#fmRows .fm-sw-list[data-fmlist="' + i + '"]');
  if(!list) return;
  const q = String(query || '').trim().toLowerCase();
  const arr = fmOwnedSwords().filter(function(x){
    if(!q) return true;
    const no = String(x.no).toLowerCase();
    const nm = String(x.name || '').toLowerCase();
    return nm.indexOf(q) >= 0 || no.indexOf(q) >= 0 || String(x.type || '').toLowerCase().indexOf(q) >= 0;
  });
  if(!arr.length){
    list.innerHTML = '<div class="fm-sw-none">没有匹配的已拥有刀剑</div>';
  }else{
    const f = fmState();
    const curNo = f && f.rows[i] ? String(f.rows[i].no || '') : '';
    list.innerHTML = arr.map(function(x){
      const type = fmFormTypeOf(x);
      const lv = formLevelForExp(type, Math.min(formMaxExp(type), Math.max(0, polarExpOf(x))));
      return '<button type="button" class="fm-sw-item' + (String(x.no) === curNo ? ' on' : '') +
        '" data-fmsword="' + i + '|' + esc(String(x.no)) + '">' +
        '<b>' + esc(fmSwordLabel(x)) + '</b>' +
        '<span>' + esc(x.type) + (Number(x.k) === 1 ? ' · 极' : '') + ' Lv.' + lv + '</span>' +
      '</button>';
    }).join('');
  }
  list.hidden = false;
}
function fmSelectSword(i, no){
  if(!(fmEditing || fmRowEdit === i)){
    if(!fmInDraft()) toast('请先点该行的「编辑」再换刀', true);
    return;
  }
  const f = fmState();
  if(!f || !f.rows[i]) return;
  if(f.rows[i].locked){ toast('该位置已锁定，先点 🔒 解锁再调整', true); return; }
  const oldNo = String(f.rows[i].no || '');
  const newNo = String(no || '');
  f.rows[i].no = newNo;
  if(oldNo !== newNo) f.rows[i].targetLevel = 0;   /* 换刀 / 新添加后目标等级默认为空 */
  fmSave();
  fmRenderFull();
  toast(no ? '已编入：' + (fmSwordLabel(fmSwordOf(f.rows[i])) || no) : '已清空这个位置');
}
/* 调整位置：参考刀账置顶 —— ⇈ 一键置顶到一号位、▲▼ 与相邻位置交换整行配置
   （锁定位置不参与）；一号位默认队长 */
function fmMoveRow(i, dir){
  if(fmRowEdit >= 0) return;      /* 行内单独编辑时不能移动位置，请用顶部「编辑」 */
  const f = fmState();
  if(!f) return;
  const keys = ['no', 'perRound', 'targetLevel', 'weekExp'];
  if(dir === 'top'){
    if(i <= 0) return;
    for(let k = 0; k <= i; k++){
      if(f.rows[k] && f.rows[k].locked){ toast('锁定的位置不能置顶调整，请先解锁', true); return; }
    }
    const moving = {};
    keys.forEach(function(k){ moving[k] = f.rows[i][k]; });
    for(let k = i; k > 0; k--){
      keys.forEach(function(kk){ f.rows[k][kk] = f.rows[k - 1][kk]; });
    }
    keys.forEach(function(kk){ f.rows[0][kk] = moving[kk]; });
    fmAfterRowOp();
    toast((moving.no ? '已置顶到一号位，成为队长' : '已置顶到一号位') + (fmEditing ? '，点「保存」生效' : ''));
    return;
  }
  const j = dir === 'up' ? i - 1 : i + 1;
  if(j < 0 || j >= 6) return;
  const a = f.rows[i], b = f.rows[j];
  if(!a || !b) return;
  if(a.locked || b.locked){ toast('锁定的位置不能调整，请先解锁', true); return; }
  keys.forEach(function(k){
    const t = a[k]; a[k] = b[k]; b[k] = t;
  });
  fmAfterRowOp();
  toast(((j === 0 && b.no) ? '已上移到一号位，成为队长' : (dir === 'up' ? '已上移一位' : '已下移一位')) +
    (fmEditing ? '，点「保存」生效' : ''));
}
function fmDeleteRow(i){
  if(!fmRowAllowed(i)) return;
  const f = fmState();
  if(!f || !f.rows[i]) return;
  if(f.rows[i].locked){ toast('该位置已锁定，先点 🔒 解锁再删除', true); return; }
  const info = fmRowInfo(f.rows[i]);
  if(!info){ toast('这个位置没有刀剑', true); return; }
  f.rows[i].no = '';
  f.rows[i].perRound = 0;
  f.rows[i].targetLevel = 0;
  f.rows[i].weekExp = 0;
  if(fmRowEdit === i) fmRowEdit = -1;
  const inDraft = fmInDraft();
  fmAfterRowOp();
  toast('已删除 ' + FM_POS[i] + '「' + info.label + '」' + (inDraft ? '，点「保存」生效' : ''));
}
function fmToggleLock(i){
  if(!fmRowAllowed(i)) return;
  const f = fmState();
  if(!f || !f.rows[i]) return;
  f.rows[i].locked = !f.rows[i].locked;
  const inDraft = fmInDraft();
  fmAfterRowOp();
  toast((f.rows[i].locked
    ? '已锁定 ' + FM_POS[i] + '：不能换刀、改数值或移动'
    : '已解锁 ' + FM_POS[i]) + (inDraft && fmEditing ? '（点「保存」生效）' : ''));
}
function fmHandleUpdate(i, key, control, isLive){
  if(!(fmEditing || fmRowEdit === i)) return;
  const f = fmState();
  if(!f) return;
  const row = f.rows[i];
  if(!row || row.locked) return;
  if(control.value === '' && isLive && key !== 'targetLevel') return;
  if(key === 'perRound'){
    row.perRound = Math.floor(clampNum(control.value, 0, 999999999, 0));
    if(!isLive) control.value = row.perRound;
  }else if(key === 'targetLevel'){
    /* 目标等级允许为空（0=未设）；不得低于当前等级：输入过程中不打断，
       失焦/确认时若仍低于当前等级则提示并恢复原值，不保存 */
    const info = fmRowInfo(row);
    const raw = String(control.value == null ? '' : control.value).trim();
    if(raw === ''){
      if(isLive) return;             /* 等失焦再决定清空，避免输入中途误清 */
      row.targetLevel = 0;
      control.value = '';
      fmSave(); fmCalculate();
      return;
    }
    let v = parseInt(raw, 10);
    if(isNaN(v)){
      if(!isLive) control.value = row.targetLevel > 0 ? row.targetLevel : '';
      return;
    }
    v = Math.max(1, Math.min(199, v));
    if(info && v < info.level){
      if(!isLive){
        control.classList.add('bad');
        setTimeout(function(){ control.classList.remove('bad'); }, 1200);
        toast('目标等级不能低于当前等级 Lv.' + info.level + '，未保存', true, 2800);
        control.value = row.targetLevel > 0 ? row.targetLevel : '';
      }
      return;
    }
    row.targetLevel = v;
    if(!isLive) control.value = v;
    fmSave(); fmCalculate();
    return;
  }else if(key === 'weekExp'){
    row.weekExp = Math.floor(clampNum(control.value, 0, RES_MAX, 0));
    if(!isLive) control.value = row.weekExp;
  }
  fmSave();
  fmCalculate();
}

function bindFormation(){
  const rowsBox = document.getElementById('fmRows');
  if(!rowsBox) return;
  rowsBox.addEventListener('mousedown', function(e){
    if(e.target.closest('.fm-sw-list')) e.preventDefault();   /* 点建议项时不让输入框先失焦 */
  });
  rowsBox.addEventListener('focusin', function(e){
    const el = e.target.closest('[data-fmf="swordSearch"]');
    if(!el) return;
    const rowEl = el.closest('.fm-row');
    if(!rowEl) return;
    fmShowSuggest(Number(rowEl.dataset.i), '');
    try{ el.select(); }catch(e2){}
  });
  rowsBox.addEventListener('input', function(e){
    const el = e.target.closest('[data-fmf="swordSearch"]');
    if(el){
      const rowEl = el.closest('.fm-row');
      if(rowEl) fmShowSuggest(Number(rowEl.dataset.i), el.value);
      return;
    }
    const num = e.target.closest('[data-fmf]');
    if(!num || num.tagName !== 'INPUT' || num.type !== 'number') return;
    if(num.dataset.fmf === 'perRound' && num.readOnly) return;
    const rowEl = num.closest('.fm-row');
    if(!rowEl) return;
    fmHandleUpdate(Number(rowEl.dataset.i), num.dataset.fmf, num, true);
  });
  rowsBox.addEventListener('change', function(e){
    const el = e.target.closest('[data-fmf]');
    if(!el || el.dataset.fmf === 'swordSearch') return;
    const rowEl = el.closest('.fm-row');
    if(!rowEl) return;
    fmHandleUpdate(Number(rowEl.dataset.i), el.dataset.fmf, el, false);
  });
  rowsBox.addEventListener('click', function(e){
    const ed = e.target.closest('[data-fmedit]');
    if(ed){
      if(!ed.disabled) fmEnterRowEdit(Number(ed.dataset.fmedit));
      return;
    }
    const sv = e.target.closest('[data-fmsave]');
    if(sv){
      fmCommitEdit();
      return;
    }
    const cn = e.target.closest('[data-fmcancel]');
    if(cn){
      fmCancelEdit();
      return;
    }
    const mv = e.target.closest('[data-fmmove]');
    if(mv){
      if(!mv.disabled) fmMoveRow(Number(mv.dataset.i), mv.dataset.fmmove);
      return;
    }
    const lk = e.target.closest('[data-fmlock]');
    if(lk){
      if(!lk.disabled) fmToggleLock(Number(lk.dataset.fmlock));
      return;
    }
    const del = e.target.closest('[data-fmdel]');
    if(del){
      if(!del.disabled) fmDeleteRow(Number(del.dataset.fmdel));
      return;
    }
    const sw = e.target.closest('[data-fmsword]');
    if(sw){
      const parts = sw.dataset.fmsword.split('|');
      fmSelectSword(Number(parts[0]), parts.slice(1).join('|'));
      return;
    }
    const cl = e.target.closest('[data-fmclear]');
    if(cl){
      fmSelectSword(Number(cl.dataset.fmclear), '');
    }
  });
  document.addEventListener('click', function(e){
    if(!e.target.closest('.fm-swordcell')) fmHideAllSuggest();
  });

  const weekBox = document.getElementById('fmWeekRows');
  if(weekBox){
    weekBox.addEventListener('input', function(e){
      const el = e.target.closest('[data-fmw]');
      if(!el || el.type !== 'number' || el.value === '' || el.readOnly) return;
      const rowEl = el.closest('.fm-wrow');
      if(!rowEl) return;
      fmHandleUpdate(Number(rowEl.dataset.i), el.dataset.fmw, el, true);
    });
    weekBox.addEventListener('change', function(e){
      const el = e.target.closest('[data-fmw]');
      if(!el || el.readOnly) return;
      const rowEl = el.closest('.fm-wrow');
      if(!rowEl) return;
      fmHandleUpdate(Number(rowEl.dataset.i), el.dataset.fmw, el, false);
      if(el.dataset.fmw === 'perRound'){ const f = fmState(); if(f) fmSyncParams(); }
    });
    weekBox.addEventListener('click', function(e){
      const ed = e.target.closest('[data-fmedit]');
      if(ed){
        if(!ed.disabled) fmEnterRowEdit(Number(ed.dataset.fmedit));
        return;
      }
      const sv = e.target.closest('[data-fmsave]');
      if(sv){ fmCommitEdit(); return; }
      const cn = e.target.closest('[data-fmcancel]');
      if(cn){ fmCancelEdit(); return; }
    });
  }

  const tabs = document.getElementById('fmTabs');
  if(tabs) tabs.addEventListener('click', function(e){
    const b = e.target.closest('[data-fmtab]');
    if(!b) return;
    const f = fmState();
    if(!f) return;
    f.tab = b.dataset.fmtab === 'weekly' ? 'weekly' : 'calc';
    if(!fmInDraft()) fmSave();
    fmRenderFull();
  });
  const btnEdit = document.getElementById('fmEdit');
  if(btnEdit) btnEdit.onclick = function(){ fmEnterEdit(); };
  const btnSaveEdit = document.getElementById('fmSaveEdit');
  if(btnSaveEdit) btnSaveEdit.onclick = function(){ fmCommitEdit(); };
  const btnCancelEdit = document.getElementById('fmCancelEdit');
  if(btnCancelEdit) btnCancelEdit.onclick = function(){ fmCancelEdit(); };
  const modeEl = document.getElementById('fmMode');
  if(modeEl) modeEl.addEventListener('change', function(){
    const f = fmState();
    if(!f) return;
    f.mode = (modeEl.value === 'rounds' || modeEl.value === 'budget') ? modeEl.value : 'target';
    fmSave(); fmRenderFull();
  });
  const actEl = document.getElementById('fmAct');
  if(actEl) actEl.addEventListener('change', function(){
    const f = fmState();
    if(!f) return;
    f.actKey = actEl.value || 'plain';
    fmSave(); fmRenderFull();
  });
  const setPerSource = function(v){
    if(!fmEditing) return;
    const f = fmState();
    if(!f) return;
    f.perSource = v === 'avg' ? 'avg' : 'manual';
    fmSave(); fmRenderFull();
  };
  const perSrc = document.getElementById('fmPerSource');
  if(perSrc) perSrc.addEventListener('change', function(){ setPerSource(perSrc.value); });
  const perSrcCalc = document.getElementById('fmPerSourceCalc');
  if(perSrcCalc) perSrcCalc.addEventListener('change', function(){ setPerSource(perSrcCalc.value); });
  const wAdd = document.getElementById('fmWeekAdd');
  if(wAdd) wAdd.addEventListener('click', function(){ fmAddWeekSample(); });
  const wsBox = document.getElementById('fmWeekSamples');
  if(wsBox) wsBox.addEventListener('click', function(e){
    const del = e.target.closest('[data-fmwsdel]');
    if(del){ fmDelWeekSample(del.getAttribute('data-fmwsdel')); return; }
    if(e.target.closest('[data-fmwsclear]')) fmClearWeekSamples();
  });
  const weekRounds = document.getElementById('fmWeekRounds');
  if(weekRounds){
    const apply = function(live){
      if(live && weekRounds.value === '') return;
      const f = fmState();
      if(!f) return;
      f.weekRounds = Math.floor(clampNum(weekRounds.value, 0, 999999, 0));
      if(!live) weekRounds.value = f.weekRounds;
      fmSave();
      fmCalculate();      /* 只重算数值，不重绘列表：避免输入框失焦时 DOM 被替换 */
    };
    weekRounds.addEventListener('input', function(){ apply(true); });
    weekRounds.addEventListener('change', function(){ apply(false); });
  }
  const bindNum = function(id, key, max){
    const el = document.getElementById(id);
    if(!el) return;
    el.addEventListener('input', function(){
      if(el.value === '') return;
      const f = fmState();
      if(!f) return;
      f[key] = Math.floor(clampNum(el.value, 0, max, 0));
      fmSave(); fmCalculate();
    });
    el.addEventListener('change', function(){
      const f = fmState();
      if(!f) return;
      f[key] = Math.floor(clampNum(el.value, 0, max, 0));
      el.value = f[key];
      fmSave(); fmCalculate();
    });
  };
  bindNum('fmRounds', 'rounds', 999999);
  bindNum('fmBudget', 'budget', RES_MAX);
  const calcBtn = document.getElementById('fmCalc');
  if(calcBtn) calcBtn.onclick = function(){
    fmCalculate();
    const tot = document.querySelector('.fm-total');
    if(tot && tot.scrollIntoView) try{ tot.scrollIntoView({behavior:'smooth', block:'center'}); }catch(e){}
    toast('推演完成');
  };
  const resetBtn = document.getElementById('fmReset');
  if(resetBtn) resetBtn.onclick = function(){
    if(!fmCanEdit()) return;
    if(!confirm('重置为空白编队与默认参数？（仍留在编辑中，点「保存」后生效）')) return;
    fmDraft = seedForm();
    fmDirty = true;
    fmRenderFull();
    toast('已重置为空白编队，点「保存」后生效');
  };
  const syncPer = document.getElementById('fmSyncPer');
  if(syncPer) syncPer.onclick = function(){
    if(!fmCanEdit()) return;
    const f = fmState();
    if(!f) return;
    const lead = f.rows[0];
    const first = (lead && fmRowInfo(lead)) ? lead : f.rows.find(function(r){ return fmRowInfo(r); });
    if(!first){ toast('还没有编入刀剑', true); return; }
    const cap = first.perRound;
    let skipped = 0;
    f.rows.forEach(function(r){
      if(!fmRowInfo(r)) return;
      if(r.locked){ skipped++; return; }
      r.perRound = cap;
    });
    fmSave(); fmRenderFull();
    toast('已把队长的每轮经验同步给已编入的刀剑' + (skipped ? '（' + skipped + ' 个锁定位置未改）' : ''));
  };
  const syncTarget = document.getElementById('fmSyncTarget');
  if(syncTarget) syncTarget.onclick = function(){
    if(!fmCanEdit()) return;
    const f = fmState();
    if(!f) return;
    const lead = f.rows[0];
    const srcRow = (lead && fmRowInfo(lead) && lead.targetLevel > 0)
      ? lead
      : f.rows.find(function(r){ return fmRowInfo(r) && r.targetLevel > 0; });
    if(!srcRow){ toast('请先在一号位（队长）填好目标等级', true); return; }
    const t = srcRow.targetLevel;
    const rowsToSync = [];
    for(let i = 0; i < f.rows.length; i++){
      const r = f.rows[i], info = fmRowInfo(r);
      if(!info || r.locked) continue;
      if(t < info.level){
        toast('目标等级 Lv.' + t + ' 低于「' + info.label + '」当前等级 Lv.' + info.level + '，无法同步', true, 2800);
        return;
      }
      rowsToSync.push(r);
    }
    rowsToSync.forEach(function(r){ r.targetLevel = t; });
    fmSave(); fmRenderFull();
    const skipped = f.rows.filter(function(r){ return fmRowInfo(r) && r.locked; }).length;
    toast('已把队长的目标等级 Lv.' + t + ' 同步给已编入的刀剑' + (skipped ? '（' + skipped + ' 个锁定位置未改）' : ''));
  };
  const exportBtn = document.getElementById('fmExport');
  if(exportBtn) exportBtn.onclick = function(){ fmExportImage(); };
}

/* ---------- 导出图片 ---------- */
function fmBuildCanvas(){
  const res = fmCompute();
  if(!res) return null;
  if(res.error){ toast('当前配置有误：' + res.error, true); return null; }
  const f = res.f;
  const activeRows = res.rows.filter(Boolean);
  if(!activeRows.length){ toast('先编入至少一把刀', true); return null; }
  const FONT = '"Noto Serif SC","Songti SC","PingFang SC","Microsoft YaHei",sans-serif';
  const ACC = '#d97b8d', DEEP = '#b1536a', INK = '#453639', SUB = '#8d767b', LINE = '#f0d2d8';
  const W = 760, PAD = 44, dpr = 2;
  const rowH = 62;
  const H = Math.max(460, 206 + activeRows.length * rowH + 112);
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
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fffdfd'); bg.addColorStop(1, '#fdf2f5');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fbe6ec'; g.beginPath(); g.arc(W - 30, 26, 96, 0, Math.PI * 2); g.fill();
  g.fillStyle = ACC; g.font = '600 13px ' + FONT; g.textBaseline = 'alphabetic';
  g.fillText('刀剑乱舞管家 · 编队进度', PAD, 46);
  g.fillStyle = DEEP; g.font = 'bold 28px ' + FONT;
  g.fillText('极化经验推演', PAD, 86);
  g.fillStyle = SUB; g.font = '13px ' + FONT;
  const actTxt = res.tk.sel ? res.tk.sel.actName : '普图';
  g.fillText(FM_MODE_LABEL[f.mode] + ' · ' + actTxt + ' · 已编入 ' + activeRows.length + ' / 6 振', PAD, 112);

  const ySum = 134, sumW = (W - PAD * 2 - 12) / 2;
  [[fmtNum(res.teamRounds) + ' 轮', '总轮次'], [fmtNum(res.spent) + ' 小判', '预计总小判']].forEach(function(item, i){
    const x = PAD + i * (sumW + 12);
    g.fillStyle = '#fff'; rr(x, ySum, sumW, 62, 12); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 1; rr(x, ySum, sumW, 62, 12); g.stroke();
    g.fillStyle = DEEP; g.font = 'bold 21px ' + FONT; g.textAlign = 'center';
    g.fillText(String(item[0]), x + sumW / 2, ySum + 30);
    g.fillStyle = '#a98f95'; g.font = '11px ' + FONT;
    g.fillText(item[1], x + sumW / 2, ySum + 49);
    g.textAlign = 'left';
  });

  let y = 228;
  activeRows.forEach(function(r, idx){
    const ri = r.info, rr0 = r.res;
    g.fillStyle = '#fff'; rr(PAD, y, W - PAD * 2, rowH - 8, 12); g.fill();
    g.strokeStyle = LINE; if(idx === 0) g.strokeStyle = '#e9b8c4'; g.lineWidth = 1; rr(PAD, y, W - PAD * 2, rowH - 8, 12); g.stroke();
    g.fillStyle = ACC; g.font = 'bold 12px ' + FONT;
    g.fillText((r.i === 0 ? '队 ' : '') + FM_POS[r.i], PAD + 14, y + 19);
    g.fillStyle = INK; g.font = 'bold 14px ' + FONT;
    g.fillText(ri.label + ' · ' + ri.type + '  Lv.' + ri.level + ' → Lv.' + rr0.finalLevel + (rr0.delta ? ' (' + rr0.delta + ')' : ''), PAD + 14, y + 41);
    g.fillStyle = SUB; g.font = '12px ' + FONT;
    g.fillText('每轮 ' + fmFmtPer(r.per), PAD + 400, y + 22);
    g.fillText('经验 ' + fmtNum(rr0.finalExp), PAD + 400, y + 42);
    const bx = PAD + 540, bw = W - PAD * 2 - 540 - 10;
    g.fillStyle = '#f7eef1'; rr(bx, y + 26, bw, 8, 4); g.fill();
    g.fillStyle = ACC; rr(bx, y + 26, Math.max(2, bw * rr0.pct / 100), 8, 4); g.fill();
    y += rowH;
  });

  g.fillStyle = '#a98f95'; g.font = '11px ' + FONT;
  const foot = fmNoteText(res).length > 90 ? fmNoteText(res).slice(0, 90) + '…' : fmNoteText(res);
  g.fillText(foot, PAD, H - 28);
  return cv;
}
function fmExportImage(){
  const cv = fmBuildCanvas();
  if(!cv) return;
  const url = cv.toDataURL('image/png');
  openModal({
    title:'🖼 编队进度图',
    sub:'长按图片保存，或点下面的「下载图片」。',
    body:'<img src="' + url + '" style="width:100%;border-radius:12px;border:1px solid var(--line);display:block;">',
    actions:[
      {text:'关闭', cls:'btn', onClick:closeModal},
      {text:'下载图片', cls:'btn primary', onClick:function(){
        const a = document.createElement('a');
        a.href = url;
        a.download = '编队进度_' + fmtDate(new Date()) + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('编队进度图已开始下载');
      }}
    ]
  });
}
