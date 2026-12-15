/* =========================================================
   编队进度 · 极化经验推演 + 周回统计
   ---------------------------------------------------------
   1–6 号位从刀账「已拥有」里搜索选刀，填几位算几位；
   活动类型拉取活动记录中「进行中」的活动 + 普图，每轮小判
   自动读活动设置里的门票单价；按活动起止日期算每日免费门票
   （开始当天到结束前一天每天 6 张，结束当天 3 张），加上
   小判预算 / 门票价得到可购门票，合计出阵轮次。
   第二个标签「周回统计」：填周回圈数与每把刀增加的经验，
   算每轮平均经验，并选择用手动每轮经验 / 周回平均经验显示进度。
   ========================================================= */
const FM_POS = ['一号位','二号位','三号位','四号位','五号位','六号位'];
const FM_MODE_LABEL = {target:'按目标等级', rounds:'按出阵轮次', budget:'按小判预算'};

function fmState(){
  const d = curData();
  if(!d) return null;
  const old = d.form;
  if(!old || old.v !== 2 || !Array.isArray(old.rows) || old.rows.length !== 6 ||
     old.actKey === undefined || old.perSource === undefined ||
     old.weekRounds === undefined || old.tab === undefined ||
     old.rows.some(function(r){ return !r || r.no === undefined || r.weekExp === undefined ||
       r.targetLevel === undefined || r.locked === undefined; })){
    d.form = normForm(old);
  }
  const f = d.form;
  /* 清理已不存在的刀 / 已不在进行中的活动，避免引用悬空 */
  f.rows.forEach(function(r){
    if(r.no && !fmSwordOf(r)) r.no = '';
  });
  if(f.actKey && f.actKey !== 'plain' && !fmSelectedAct(f)){
    f.actKey = 'plain';
  }
  return f;
}
function fmSave(){ try{ save(); }catch(e){} }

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
/* 门票信息：免费门票按「开始当天到结束前一天每天 6 张 + 结束当天 3 张」；
   预算可购票数 = floor(小判预算 / 活动设置门票单价)。没有门票的活动 / 普图不计。 */
function fmTicketInfo(f){
  const sel = fmSelectedAct(f);
  const price = sel ? (Number(ticketPriceOf(sel.actName)) || 0) : 0;
  let start = '', end = '', diff = 0, free = 0, budgetPaid = 0;
  if(sel && price > 0){
    const sp = sesSpan(sel.ses);
    start = sel.ses.start || sp[0];
    end = sel.ses.end || calcDayKey();
    diff = Math.max(0, fmDayDiff(start, end));
    free = diff * 6 + 3;
    budgetPaid = Math.floor((Number(f.budget) || 0) / price);
  }
  return {sel:sel, price:price, hasTicket:!!(sel && price > 0),
          start:start, end:end, diff:diff, free:free, budgetPaid:budgetPaid};
}
function fmPerRoundAvg(f, row){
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
function fmResultOf(info, per, rounds){
  const cap = formMaxExp(info.type);
  const finalExp = Math.min(cap, Math.floor(info.exp + rounds * per + 1e-9));
  const finalLevel = formLevelForExp(info.type, finalExp);
  const gained = finalLevel - info.level;
  let pct = 100;
  if(finalLevel < 199){
    const curFloor = formExpForLevel(info.type, finalLevel);
    const nextFloor = formExpForLevel(info.type, finalLevel + 1);
    pct = nextFloor > curFloor ? Math.round((finalExp - curFloor) / (nextFloor - curFloor) * 100) : 100;
    pct = Math.min(100, Math.max(0, pct));
  }
  return {
    finalExp:finalExp, finalLevel:finalLevel, gained:gained, pct:pct,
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
  let teamRounds = 0, error = '';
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
    /* 按目标等级：目标等级为空（0）的行不参与；所有已编入的刀都没设目标时总轮次为 0 */
    const targeted = enabledIdx.filter(function(i){ return Number(f.rows[i].targetLevel) > 0; });
    if(targeted.length){
      const req = targeted.map(function(i){
        const row = f.rows[i], ri = infos[i];
        const goal = formExpForLevel(ri.type, row.targetLevel);
        if(ri.exp >= goal) return 0;
        const per = fmEffectivePerRound(f, row);
        if(per <= 0) return Infinity;
        return Math.ceil((goal - ri.exp) / per);
      });
      if(req.some(function(v){ return v === Infinity; })){
        error = f.perSource === 'avg'
          ? '周回圈数未填或增加经验为 0，无法按周回平均经验达成目标。'
          : '存在每轮经验为 0 且尚未达到目标等级的刀剑，无法达成目标。';
      }else{
        teamRounds = req.length ? Math.max.apply(null, req) : 0;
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
    const res = error ? null : fmResultOf(ri, per, teamRounds);
    return {i:i, row:row, info:ri, per:per, res:res};
  });
  return {f:f, rows:rows, enabledIdx:enabledIdx, teamRounds:teamRounds, error:error,
          tk:tk, paid:paid, spent:spent, freeUsed:freeUsed};
}

function fmNoteText(res){
  const f = res.f, tk = res.tk;
  if(res.error) return '⚠ ' + res.error;
  const src = f.perSource === 'avg' ? '当前每轮经验按「周回平均经验」计算。' : '';
  if(f.mode === 'budget'){
    return '活动 ' + tk.start.slice(5).replace('-', '/') + '–' + tk.end.slice(5).replace('-', '/') +
      '：免费门票 ' + fmtNum(tk.free) + ' 张 + 预算可购 ' + fmtNum(tk.budgetPaid) + ' 张（' +
      fmtNum(f.budget) + ' ÷ ' + fmtNum(tk.price) + '）= 共 ' + fmtNum(res.teamRounds) + ' 轮；' +
      '花费 ' + fmtNum(res.spent) + ' 小判，预算余 ' + fmtNum(Math.max(0, Number(f.budget) - res.spent)) + ' 小判。' + src;
  }
  if(tk.hasTicket){
    return '本次 ' + fmtNum(res.teamRounds) + ' 轮：免费门票抵扣 ' + fmtNum(res.freeUsed) + ' 张' +
      (res.paid > 0 ? '，需购 ' + fmtNum(res.paid) + ' 张' : '') +
      '，预计花费 ' + fmtNum(res.spent) + ' 小判。' +
      '（活动 ' + tk.start.slice(5).replace('-', '/') + '–' + tk.end.slice(5).replace('-', '/') +
      ' 免费门票共 ' + fmtNum(tk.free) + ' 张）' + src;
  }
  if(tk.sel && tk.price <= 0){
    return '「' + tk.sel.actName + '」在活动设置里未设门票单价，按无需门票处理（不计算小判与免费门票）。' + src;
  }
  if(f.mode === 'target'){
    const hasGoal = f.rows.some(function(r){ return r.targetLevel > 0 && fmRowInfo(r); });
    if(!hasGoal){
      return '尚未设置目标等级：在每行的「目标等级」里单独填写，或填好一号位（队长）后点「同步队长目标等级」；未设目标的刀不参与总轮次计算。' + src;
    }
    return '按已设置目标等级的刀剑里最慢的一振算总轮次，确保全员都达到各自目标。' + src;
  }
  return '普图不需要门票：按填写的出阵轮次推算每振练完后的等级、累计经验与距下一级进度。' + src;
}

/* ---------- 渲染：主标签 ---------- */
function fmResultHtml(){
  return '<div class="fm-res">' +
      '<div class="fm-res-lv"><span>最终等级</span><b data-fmres="level">—</b><em data-fmres="delta"></em></div>' +
      '<div class="fm-res-exp"><span>最终累计经验</span><b data-fmres="exp">—</b><em data-fmres="pct" title="距下一级的进度"></em></div>' +
      '<div class="fm-bar"><i data-fmres="bar" style="width:0%"></i></div>' +
    '</div>';
}
function fmRenderRows(){
  const f = fmState();
  const box = document.getElementById('fmRows');
  if(!f || !box) return;
  const mode = f.mode;
  const srcAvg = f.perSource === 'avg';
  box.innerHTML = f.rows.map(function(r, i){
    const info = fmRowInfo(r);
    const eff = fmEffectivePerRound(f, r);
    const perVal = srcAvg ? (Math.round(eff * 100) / 100) : r.perRound;
    const locked = !!r.locked;
    const prevLocked = i > 0 && f.rows[i - 1] && !!f.rows[i - 1].locked;
    const nextLocked = i < 5 && f.rows[i + 1] && !!f.rows[i + 1].locked;
    return '<div class="fm-row' + (info ? '' : ' off') + (locked ? ' locked' : '') + '" data-i="' + i + '">' +
      '<div class="fm-pos">' +
        '<div class="fm-pos-main">' +
          (i === 0 ? '<span class="fm-cap" title="一号位默认队长">队</span>' : '') +
          '<b>' + (i === 0 ? '一号位·队长' : FM_POS[i]) + '</b>' +
          '<span class="fm-slot-tag' + (info ? ' on' : '') + '">' + (locked ? '已锁定' : (info ? '已选' : '空位')) + '</span>' +
        '</div>' +
        '<div class="fm-pos-ops">' +
          '<button type="button" class="fm-posbtn" data-fmmove="up" data-i="' + i + '" title="上移一位"' +
            ((i === 0 || locked || prevLocked) ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="fm-posbtn" data-fmmove="down" data-i="' + i + '" title="下移一位"' +
            ((i === 5 || locked || nextLocked) ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="fm-posbtn fm-lockbtn' + (locked ? ' on' : '') + '" data-fmlock="' + i +
            '" title="' + (locked ? '解锁此位置' : '锁定此位置（防止误改 / 移动）') + '">' + (locked ? '🔒' : '🔓') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="fm-cell fm-swordcell">' +
        '<span>刀剑（搜刀账已拥有）</span>' +
        '<div class="fm-sw-wrap">' +
          '<input type="text" data-fmf="swordSearch" value="' + esc(info ? info.label : '') + '" placeholder="搜刀名 / 编号" autocomplete="off"' + (locked ? ' disabled' : '') + '>' +
          '<button type="button" class="fm-sw-clear" data-fmclear="' + i + '" title="清空这个位置"' + (locked ? ' disabled' : '') + '>✕</button>' +
          '<div class="fm-sw-list" data-fmlist="' + i + '" hidden></div>' +
        '</div>' +
        '<div class="fm-sw-meta">' + (info
          ? esc(info.type) + ' · Lv.' + info.level + ' · 经验 ' + fmtNum(info.exp)
          : '未编入：从已拥有的刀里选一把') + '</div>' +
      '</div>' +
      '<label class="fm-cell fm-per"><span>每轮经验' + (srcAvg ? '（周回平均）' : '') + '</span>' +
        '<input data-fmf="perRound" type="number" min="0" step="1" value="' + perVal + '"' +
        (srcAvg ? ' readonly title="当前按周回平均经验计算，去「周回统计」标签修改"' : '') +
        ((info && !locked) ? '' : ' disabled') + ' inputmode="numeric"></label>' +
      '<label class="fm-cell fm-target"' + (mode === 'target' ? '' : ' hidden') + '><span>目标等级</span>' +
        '<input data-fmf="targetLevel" type="number" min="1" max="199" step="1" placeholder="未设" value="' +
        (r.targetLevel > 0 ? r.targetLevel : '') + '"' +
        ((info && !locked) ? '' : ' disabled') + ' inputmode="numeric"></label>' +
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
  if(modeEl) modeEl.value = f.mode;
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
  if(rEl) rEl.disabled = f.mode !== 'rounds';
  if(bEl) bEl.disabled = f.mode !== 'budget';
  const wrEl = document.getElementById('fmWeekRounds');
  if(wrEl) wrEl.value = f.weekRounds;
  const psEl = document.getElementById('fmPerSource');
  if(psEl) psEl.value = f.perSource;
}
function fmRenderWeekRows(){
  const f = fmState();
  const box = document.getElementById('fmWeekRows');
  if(!f || !box) return;
  const rows = [];
  const srcAvg = f.perSource === 'avg';
  f.rows.forEach(function(r, i){
    const info = fmRowInfo(r);
    if(!info) return;
    const eff = fmEffectivePerRound(f, r);
    const perVal = srcAvg ? (Math.round(eff * 100) / 100) : r.perRound;
    rows.push('<div class="fm-wrow" data-i="' + i + '">' +
      '<div class="fm-whead"><span class="fm-wpos">' + (i === 0 ? '队 · ' : '') + FM_POS[i] + '</span>' +
        '<b>' + esc(info.label) + '</b>' +
        '<span class="fm-wmeta">' + esc(info.type) + ' · Lv.' + info.level + ' · 经验 ' + fmtNum(info.exp) + '</span>' +
        (r.locked ? '<span class="fm-wlock">🔒 已锁定</span>' : '') + '</div>' +
      '<div class="fm-wgrid">' +
        '<label class="fm-cell"><span>本次周回增加经验（整数）</span>' +
          '<input data-fmw="weekExp" type="number" min="0" step="1" value="' + (r.weekExp > 0 ? r.weekExp : '') + '" placeholder="0" inputmode="numeric"' + (r.locked ? ' disabled' : '') + '></label>' +
        '<label class="fm-cell"><span>每轮经验' + (srcAvg ? '（周回平均）' : '（手动）') + '</span>' +
          '<input data-fmw="perRound" type="number" min="0" step="1" value="' + perVal + '"' +
          (srcAvg ? ' readonly title="当前按周回平均经验计算，可在上方切换为手动填入"' : '') +
          ((r.locked || srcAvg) ? ' disabled' : '') + ' inputmode="numeric"></label>' +
        '<div class="fm-wavg"><span>每轮平均经验</span><b data-fwavg="' + i + '">—</b></div>' +
        fmResultHtml() +
      '</div>' +
    '</div>');
  });
  box.innerHTML = rows.length ? rows.join('') :
    '<div class="fm-empty">还没有编入刀剑。先到「编队进度」标签，从刀账已拥有的刀里选 1–6 位。</div>';
}

function fmPaintRes(el, r){
  if(!el) return;
  const lvEl = el.querySelector('[data-fmres="level"]');
  const dlEl = el.querySelector('[data-fmres="delta"]');
  const exEl = el.querySelector('[data-fmres="exp"]');
  const pcEl = el.querySelector('[data-fmres="pct"]');
  const barEl = el.querySelector('[data-fmres="bar"]');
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
  if(pcEl) pcEl.textContent = rr.finalLevel >= 199 ? 'MAX' : rr.pct + '%';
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
      fmPaintRes(el, res.rows[i]);
    });
  }
  /* 周回统计标签：按「周回圈数」和每把刀本次增加的经验（或手动每轮经验）算周回后的等级 / 经验 / 进度 */
  const wr = Math.floor(clampNum(f.weekRounds, 0, 999999, 0));
  const wbox = document.getElementById('fmWeekRows');
  if(wbox){
    f.rows.forEach(function(row, i){
      const ri = res.rows[i];
      if(!ri) return;
      const el = wbox.querySelector('.fm-wrow[data-i="' + i + '"]');
      if(!el) return;
      const avgEl = el.querySelector('[data-fwavg="' + i + '"]');
      if(avgEl) avgEl.textContent = fmtNum(fmPerRoundAvg(f, row)) + ' / 轮';
      const wres = fmResultOf(ri.info, ri.per, wr);
      fmPaintRes(el, {res: wres});
    });
  }
  const wOut = document.getElementById('fmWeekOut');
  if(wOut) wOut.textContent = fmtNum(wr) + ' 圈';
  const wSrc = document.getElementById('fmWeekSrc');
  if(wSrc) wSrc.textContent = f.perSource === 'avg'
    ? '周回平均经验（每轮 ' + fmtNum(fmPerRoundAvg(f, f.rows.find(function(r){ return fmRowInfo(r); }) || {})) + '）'
    : '手动填入每轮经验';
}
function fmRenderFull(){
  fmRenderRows();
  fmRenderActOptions();
  fmRenderWeekRows();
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
/* 调整位置：与相邻位置交换整行配置（锁定位置不参与），一号位默认队长 */
function fmMoveRow(i, dir){
  const f = fmState();
  if(!f) return;
  const j = dir === 'up' ? i - 1 : i + 1;
  if(j < 0 || j >= 6) return;
  const a = f.rows[i], b = f.rows[j];
  if(!a || !b) return;
  if(a.locked || b.locked){ toast('锁定的位置不能调整，请先解锁', true); return; }
  ['no', 'perRound', 'targetLevel', 'weekExp'].forEach(function(k){
    const t = a[k]; a[k] = b[k]; b[k] = t;
  });
  fmSave();
  fmRenderFull();
  toast((j === 0 && b.no) ? '已上移到一号位，成为队长' : (dir === 'up' ? '已上移一位' : '已下移一位'));
}
function fmToggleLock(i){
  const f = fmState();
  if(!f || !f.rows[i]) return;
  f.rows[i].locked = !f.rows[i].locked;
  fmSave();
  fmRenderFull();
  toast(f.rows[i].locked
    ? '已锁定 ' + FM_POS[i] + '：不能换刀、改数值或移动'
    : '已解锁 ' + FM_POS[i]);
}
function fmHandleUpdate(i, key, control, isLive){
  const f = fmState();
  if(!f) return;
  const row = f.rows[i];
  if(!row || row.locked) return;
  if(control.value === '' && isLive && key !== 'targetLevel') return;
  if(key === 'perRound'){
    row.perRound = Math.floor(clampNum(control.value, 0, 999999999, 0));
    if(!isLive) control.value = row.perRound;
  }else if(key === 'targetLevel'){
    /* 目标等级允许为空（0=未设）；输入时实时收紧到 1–199 */
    if(control.value === ''){
      row.targetLevel = 0;
      if(!isLive) control.value = '';
    }else{
      row.targetLevel = Math.floor(clampNum(control.value, 1, 199, 0));
      if(!isLive) control.value = row.targetLevel > 0 ? row.targetLevel : '';
    }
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
    const mv = e.target.closest('[data-fmmove]');
    if(mv){
      if(!mv.disabled) fmMoveRow(Number(mv.dataset.i), mv.dataset.fmmove);
      return;
    }
    const lk = e.target.closest('[data-fmlock]');
    if(lk){
      fmToggleLock(Number(lk.dataset.fmlock));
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
  }

  const tabs = document.getElementById('fmTabs');
  if(tabs) tabs.addEventListener('click', function(e){
    const b = e.target.closest('[data-fmtab]');
    if(!b) return;
    const f = fmState();
    if(!f) return;
    f.tab = b.dataset.fmtab === 'weekly' ? 'weekly' : 'calc';
    fmSave(); fmRenderFull();
  });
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
  const perSrc = document.getElementById('fmPerSource');
  if(perSrc) perSrc.addEventListener('change', function(){
    const f = fmState();
    if(!f) return;
    f.perSource = perSrc.value === 'avg' ? 'avg' : 'manual';
    fmSave(); fmRenderFull();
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
    if(!confirm('重置为空白编队与默认参数？')) return;
    const d = curData();
    if(!d) return;
    d.form = seedForm();
    fmSave(); renderFormation();
    toast('已重置');
  };
  const syncPer = document.getElementById('fmSyncPer');
  if(syncPer) syncPer.onclick = function(){
    const f = fmState();
    if(!f) return;
    const lead = f.rows[0];
    const first = (lead && fmRowInfo(lead)) ? lead : f.rows.find(function(r){ return fmRowInfo(r); });
    if(!first){ toast('还没有编入刀剑', true); return; }
    const cap = first.perRound;
    f.rows.forEach(function(r){ if(fmRowInfo(r)) r.perRound = cap; });
    fmSave(); fmRenderFull();
    toast('已把队长的每轮经验同步给已编入的刀剑');
  };
  const syncTarget = document.getElementById('fmSyncTarget');
  if(syncTarget) syncTarget.onclick = function(){
    const f = fmState();
    if(!f) return;
    const lead = f.rows[0];
    const srcRow = (lead && fmRowInfo(lead) && lead.targetLevel > 0)
      ? lead
      : f.rows.find(function(r){ return fmRowInfo(r) && r.targetLevel > 0; });
    if(!srcRow){ toast('请先在一号位（队长）填好目标等级', true); return; }
    const t = srcRow.targetLevel;
    f.rows.forEach(function(r){ if(fmRowInfo(r)) r.targetLevel = t; });
    fmSave(); fmRenderFull();
    toast('已把队长的目标等级 Lv.' + t + ' 同步给已编入的刀剑');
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
