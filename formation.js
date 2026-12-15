/* =========================================================
   编队进度 · 极化经验推演
   ---------------------------------------------------------
   六个位置（一号位 ~ 六号位），每个位置可选刀种、当前等级 /
   当前累计经验、每轮经验、目标等级；支持三种推演方式：
   按目标等级 / 按出阵轮次 / 按小判预算。计算全在本地，
   数据存在当前账号的 d.form 里（随云同步一起保存）。
   ========================================================= */
const FM_POS = ['一号位','二号位','三号位','四号位','五号位','六号位'];
const FM_SHORT = ['一','二','三','四','五','六'];
const FM_MODE_LABEL = {target:'按目标等级', rounds:'按出阵轮次', budget:'按小判预算'};

function fmState(){
  const d = curData();
  if(!d) return null;
  if(!d.form || !Array.isArray(d.form.rows) || d.form.rows.length !== 6){
    d.form = normForm(d.form);
  }
  return d.form;
}
function fmSave(){ try{ save(); }catch(e){} }
function fmRowResultHtml(){
  return '<div class="fm-res">' +
      '<div class="fm-res-lv"><span>最终等级</span><b data-fmres="level">—</b><em data-fmres="delta"></em></div>' +
      '<div class="fm-res-exp"><span>最终累计经验</span><b data-fmres="exp">—</b><em data-fmres="pct"></em></div>' +
      '<div class="fm-bar"><i data-fmres="bar" style="width:0%"></i></div>' +
    '</div>';
}
function fmRenderRows(){
  const f = fmState();
  const box = document.getElementById('fmRows');
  if(!f || !box) return;
  const mode = f.mode;
  box.innerHTML = f.rows.map(function(r, i){
    const opts = FORM_TYPES.map(function(t){
      return '<option value="' + t + '"' + (r.type === t ? ' selected' : '') + '>' + t + '</option>';
    }).join('');
    const cap = formMaxExp(r.type);
    const dis = r.enabled ? '' : ' disabled';
    return '<div class="fm-row' + (r.enabled ? '' : ' off') + '" data-i="' + i + '">' +
      '<div class="fm-pos">' +
        (i === 0 ? '<span class="fm-cap" title="队长">队</span>' : '') +
        '<b>' + FM_POS[i] + '</b>' +
        '<label class="fm-en"><input type="checkbox" data-fmf="enabled"' + (r.enabled ? ' checked' : '') + '> 编入</label>' +
      '</div>' +
      '<label class="fm-cell"><span>刀种</span><select data-fmf="type"' + dis + '>' + opts + '</select></label>' +
      '<label class="fm-cell"><span>当前等级</span><input data-fmf="level" type="number" min="1" max="199" step="1" value="' + r.level + '"' + dis + ' inputmode="numeric"></label>' +
      '<label class="fm-cell fm-wide"><span>当前累计经验</span><input data-fmf="currentExp" type="number" min="0" max="' + cap + '" step="1" value="' + r.currentExp + '"' + dis + ' inputmode="numeric"></label>' +
      '<label class="fm-cell"><span>每轮经验</span><input data-fmf="perRound" type="number" min="0" step="1" value="' + r.perRound + '"' + dis + ' inputmode="numeric"></label>' +
      '<label class="fm-cell fm-target"' + (mode === 'target' ? '' : ' hidden') + '><span>目标等级</span><input data-fmf="targetLevel" type="number" min="1" max="199" step="1" value="' + r.targetLevel + '"' + dis + ' inputmode="numeric"></label>' +
      fmRowResultHtml() +
    '</div>';
  }).join('');
}
function fmSyncParams(){
  const f = fmState();
  if(!f) return;
  const rEl = document.getElementById('fmRounds');
  const cEl = document.getElementById('fmCost');
  const bEl = document.getElementById('fmBudget');
  if(rEl) rEl.value = f.rounds;
  if(cEl) cEl.value = f.cost;
  if(bEl) bEl.value = f.budget;
  document.querySelectorAll('#fmModes [data-fmmode]').forEach(function(b){
    b.classList.toggle('on', b.dataset.fmmode === f.mode);
  });
  const rg = document.querySelector('.fm-p[data-fmp="rounds"]');
  const bg = document.querySelector('.fm-p[data-fmp="budget"]');
  if(rg) rg.classList.toggle('inactive', f.mode !== 'rounds');
  if(bg) bg.classList.toggle('inactive', f.mode !== 'budget');
  const rr = document.getElementById('fmRounds'); if(rr) rr.disabled = f.mode !== 'rounds';
  const bb = document.getElementById('fmBudget'); if(bb) bb.disabled = f.mode !== 'budget';
  const all = f.rows.every(function(r){ return r.enabled; });
  const ea = document.getElementById('fmEnableAll');
  if(ea) ea.textContent = all ? '仅留前两位' : '全员编入';
}
function fmRenderFull(){
  fmRenderRows();
  fmSyncParams();
  fmCalculate();
}
function fmCalculate(){
  const f = fmState();
  if(!f) return;
  const enabled = f.rows.filter(function(r){ return r.enabled; });
  let teamRounds = 0, error = '';
  if(f.mode === 'rounds') teamRounds = clampNum(f.rounds, 0, 999999, 0);
  if(f.mode === 'budget'){
    if(Number(f.cost) <= 0) error = '按小判预算计算时，请填写大于 0 的每轮小判。';
    else teamRounds = Math.floor(Number(f.budget) / Number(f.cost));
  }
  if(f.mode === 'target'){
    const req = enabled.map(function(row){
      const goal = formExpForLevel(row.type, row.targetLevel);
      if(row.currentExp >= goal) return 0;
      if(Number(row.perRound) <= 0) return Infinity;
      return Math.ceil((goal - row.currentExp) / row.perRound);
    });
    if(req.some(function(v){ return v === Infinity; })){
      error = '存在每轮经验为 0 且尚未达到目标的刀剑，当前配置无法达成目标。';
    }else{
      teamRounds = req.length ? Math.max.apply(null, req) : 0;
    }
  }
  const activeEl = document.getElementById('fmActive');
  if(activeEl) activeEl.textContent = '已编入 ' + enabled.length + ' / 6 振';
  const totR = document.getElementById('fmTotRounds');
  const totK = document.getElementById('fmTotKoban');
  if(totR) totR.textContent = error ? '—' : fmtNum(teamRounds);
  if(totK) totK.textContent = error ? '—' : fmtNum(teamRounds * Number(f.cost || 0));
  const note = document.getElementById('fmNote');
  if(note){
    if(error) note.textContent = '⚠ ' + error;
    else if(f.mode === 'budget' && Number(f.cost) > 0){
      note.textContent = '预算可完成 ' + fmtNum(teamRounds) + ' 轮，剩余 ' + fmtNum(Number(f.budget) - teamRounds * Number(f.cost)) + ' 小判。';
    }else if(f.mode === 'target'){
      note.textContent = '按已编入刀剑里最慢的一振算总轮次，确保全员都达到目标等级。';
    }else{
      note.textContent = '按填写的出阵轮次推算每振练完后的等级、累计经验与距下一级进度。';
    }
  }
  const box = document.getElementById('fmRows');
  if(!box) return;
  f.rows.forEach(function(row, i){
    const el = box.querySelector('.fm-row[data-i="' + i + '"]');
    if(!el) return;
    el.classList.toggle('off', !row.enabled);
    el.classList.toggle('is-error', !!error);
    const lvEl = el.querySelector('[data-fmres="level"]');
    const dlEl = el.querySelector('[data-fmres="delta"]');
    const exEl = el.querySelector('[data-fmres="exp"]');
    const pcEl = el.querySelector('[data-fmres="pct"]');
    const barEl = el.querySelector('[data-fmres="bar"]');
    if(!row.enabled || error){
      if(lvEl) lvEl.textContent = '—';
      if(dlEl) dlEl.textContent = '';
      if(exEl) exEl.textContent = '—';
      if(pcEl) pcEl.textContent = '';
      if(barEl) barEl.style.width = '0%';
      return;
    }
    const cap = formMaxExp(row.type);
    const finalExp = Math.min(cap, row.currentExp + teamRounds * Number(row.perRound || 0));
    const finalLevel = formLevelForExp(row.type, finalExp);
    const gained = finalLevel - row.level;
    let pct = 100;
    if(finalLevel < 199){
      const curFloor = formExpForLevel(row.type, finalLevel);
      const nextFloor = formExpForLevel(row.type, finalLevel + 1);
      pct = nextFloor > curFloor ? Math.round((finalExp - curFloor) / (nextFloor - curFloor) * 100) : 100;
      pct = Math.min(100, Math.max(0, pct));
    }
    const deltaText = finalLevel >= 199 ? '满' : (gained > 0 ? '+' + gained : '');
    if(lvEl) lvEl.textContent = finalLevel;
    if(dlEl) dlEl.textContent = deltaText;
    if(exEl) exEl.textContent = fmtNum(finalExp);
    if(pcEl) pcEl.textContent = finalLevel >= 199 ? 'MAX' : pct + '%';
    if(barEl) barEl.style.width = pct + '%';
  });
}
function fmHandleUpdate(i, key, control, isLive, source){
  const f = fmState();
  if(!f) return;
  const row = f.rows[i];
  if(!row) return;
  if(key === 'enabled'){
    row.enabled = !!control.checked;
    fmSave(); fmRenderFull(); return;
  }
  if(key === 'type'){
    row.type = control.value;
    const cap = formMaxExp(row.type);
    if(row.currentExp > cap) row.currentExp = cap;
    row.level = formLevelForExp(row.type, row.currentExp);
    fmSave(); fmRenderFull(); return;
  }
  if(control.value === '' && isLive) return;
  if(key === 'currentExp'){
    row.currentExp = clampNum(control.value, 0, formMaxExp(row.type), 0);
    if(!isLive) control.value = row.currentExp;
    row.level = formLevelForExp(row.type, row.currentExp);
    const lvIn = document.querySelector('#fmRows .fm-row[data-i="' + i + '"] [data-fmf="level"]');
    if(lvIn) lvIn.value = row.level;
  }else if(key === 'level'){
    row.level = clampNum(control.value, 1, 199, 1);
    if(!isLive) control.value = row.level;
    row.currentExp = formExpForLevel(row.type, row.level);
    const exIn = document.querySelector('#fmRows .fm-row[data-i="' + i + '"] [data-fmf="currentExp"]');
    if(exIn) exIn.value = row.currentExp;
  }else if(key === 'targetLevel'){
    row.targetLevel = clampNum(control.value, 1, 199, 1);
    if(!isLive) control.value = row.targetLevel;
  }else if(key === 'perRound'){
    row.perRound = clampNum(control.value, 0, 999999999, 0);
    if(!isLive) control.value = row.perRound;
  }
  fmSave();
  fmCalculate();
}
function renderFormation(){
  const f = fmState();
  if(!f) return;
  fmRenderFull();
}
function bindFormation(){
  const rowsBox = document.getElementById('fmRows');
  if(!rowsBox) return;
  rowsBox.addEventListener('change', function(e){
    const el = e.target.closest('[data-fmf]');
    if(!el) return;
    const rowEl = el.closest('.fm-row');
    if(!rowEl) return;
    fmHandleUpdate(Number(rowEl.dataset.i), el.dataset.fmf, el, false, 'change');
  });
  rowsBox.addEventListener('input', function(e){
    const el = e.target;
    if(el.tagName !== 'INPUT' || el.type !== 'number' || !el.dataset.fmf) return;
    const rowEl = el.closest('.fm-row');
    if(!rowEl) return;
    fmHandleUpdate(Number(rowEl.dataset.i), el.dataset.fmf, el, true, 'input');
  });
  const modeBox = document.getElementById('fmModes');
  if(modeBox) modeBox.addEventListener('click', function(e){
    const b = e.target.closest('[data-fmmode]');
    if(!b) return;
    const f = fmState();
    if(!f) return;
    f.mode = b.dataset.fmmode;
    fmSave(); fmRenderFull();
  });
  const bindNum = function(id, key){
    const el = document.getElementById(id);
    if(!el) return;
    el.addEventListener('input', function(){
      if(el.value === '') return;
      const f = fmState();
      if(!f) return;
      f[key] = key === 'rounds' ? clampNum(el.value, 0, 999999, 0) : clampNum(el.value, 0, RES_MAX, 0);
      fmSave(); fmCalculate();
    });
    el.addEventListener('change', function(){
      const f = fmState();
      if(!f) return;
      f[key] = key === 'rounds' ? clampNum(el.value, 0, 999999, 0) : clampNum(el.value, 0, RES_MAX, 0);
      el.value = f[key];
      fmSave(); fmCalculate();
    });
  };
  bindNum('fmRounds', 'rounds');
  bindNum('fmCost', 'cost');
  bindNum('fmBudget', 'budget');
  const calcBtn = document.getElementById('fmCalc');
  if(calcBtn) calcBtn.onclick = function(){
    fmCalculate();
    const tot = document.querySelector('.fm-total');
    if(tot && tot.scrollIntoView) try{ tot.scrollIntoView({behavior:'smooth', block:'center'}); }catch(e){}
    toast('推演完成');
  };
  const resetBtn = document.getElementById('fmReset');
  if(resetBtn) resetBtn.onclick = function(){
    if(!confirm('重置为默认的六振示例配置？')) return;
    const d = curData();
    if(!d) return;
    d.form = seedForm();
    fmSave(); renderFormation();
    toast('已重置为默认配置');
  };
  const enableAll = document.getElementById('fmEnableAll');
  if(enableAll) enableAll.onclick = function(){
    const f = fmState();
    if(!f) return;
    const all = f.rows.every(function(r){ return r.enabled; });
    f.rows.forEach(function(r, i){ r.enabled = all ? i < 2 : true; });
    fmSave(); fmRenderFull();
  };
  const syncPer = document.getElementById('fmSyncPer');
  if(syncPer) syncPer.onclick = function(){
    const f = fmState();
    if(!f) return;
    const cap = f.rows[0].perRound;
    f.rows.forEach(function(r){ if(r.enabled) r.perRound = cap; });
    fmSave(); fmRenderFull();
    toast('已把队长的每轮经验同步给已编入的刀剑');
  };
  const exportBtn = document.getElementById('fmExport');
  if(exportBtn) exportBtn.onclick = function(){ fmExportImage(); };
}
/* 导出图片：生成一张当前推演结果长图，弹窗预览 + 下载 */
function fmResultData(){
  const f = fmState();
  if(!f) return null;
  const enabled = f.rows.filter(function(r){ return r.enabled; });
  let teamRounds = 0, error = '';
  if(f.mode === 'rounds') teamRounds = clampNum(f.rounds, 0, 999999, 0);
  if(f.mode === 'budget'){
    if(Number(f.cost) <= 0) error = '每轮小判需大于 0';
    else teamRounds = Math.floor(Number(f.budget) / Number(f.cost));
  }
  if(f.mode === 'target'){
    const req = enabled.map(function(row){
      const goal = formExpForLevel(row.type, row.targetLevel);
      if(row.currentExp >= goal) return 0;
      if(Number(row.perRound) <= 0) return Infinity;
      return Math.ceil((goal - row.currentExp) / row.perRound);
    });
    if(req.some(function(v){ return v === Infinity; })) error = '每轮经验为 0 且未达目标';
    else teamRounds = req.length ? Math.max.apply(null, req) : 0;
  }
  const rows = f.rows.map(function(row, i){
    if(!row.enabled || error) return null;
    const cap = formMaxExp(row.type);
    const finalExp = Math.min(cap, row.currentExp + teamRounds * Number(row.perRound || 0));
    const finalLevel = formLevelForExp(row.type, finalExp);
    const gained = finalLevel - row.level;
    let pct = 100;
    if(finalLevel < 199){
      const curFloor = formExpForLevel(row.type, finalLevel);
      const nextFloor = formExpForLevel(row.type, finalLevel + 1);
      pct = nextFloor > curFloor ? Math.round((finalExp - curFloor) / (nextFloor - curFloor) * 100) : 100;
      pct = Math.min(100, Math.max(0, pct));
    }
    return {i:i, row:row, finalExp:finalExp, finalLevel:finalLevel, gained:gained, pct:pct, delta:finalLevel >= 199 ? '满' : (gained > 0 ? '+' + gained : '')};
  });
  return {f:f, teamRounds:teamRounds, error:error, rows:rows};
}
function fmBuildCanvas(){
  const data = fmResultData();
  if(!data) return null;
  if(data.error){ toast('当前配置有误：' + data.error, true); return null; }
  const f = data.f;
  const FONT = '"Noto Serif SC","Songti SC","PingFang SC","Microsoft YaHei",sans-serif';
  const ACC = '#d97b8d', DEEP = '#b1536a', INK = '#453639', SUB = '#8d767b', LINE = '#f0d2d8';
  const W = 760, PAD = 44, dpr = 2;
  const rowH = 58;
  const activeRows = data.rows.filter(Boolean);
  const H = Math.max(430, 196 + activeRows.length * rowH + 110);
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
  g.fillText(FM_MODE_LABEL[f.mode] + ' · 已编入 ' + activeRows.length + ' / 6 振', PAD, 112);

  /* 总轮次 / 总小判 */
  const ySum = 134, sumW = (W - PAD * 2 - 12) / 2;
  [[fmtNum(data.teamRounds), '总轮次'], [fmtNum(data.teamRounds * Number(f.cost || 0)), '预计总小判']].forEach(function(item, i){
    const x = PAD + i * (sumW + 12);
    g.fillStyle = '#fff'; rr(x, ySum, sumW, 62, 12); g.fill();
    g.strokeStyle = LINE; g.lineWidth = 1; rr(x, ySum, sumW, 62, 12); g.stroke();
    g.fillStyle = DEEP; g.font = 'bold 22px ' + FONT; g.textAlign = 'center';
    g.fillText(String(item[0]), x + sumW / 2, ySum + 30);
    g.fillStyle = '#a98f95'; g.font = '11px ' + FONT;
    g.fillText(item[1], x + sumW / 2, ySum + 49);
    g.textAlign = 'left';
  });

  let y = 228;
  activeRows.forEach(function(res, idx){
    const r = res.row;
    g.fillStyle = '#fff'; rr(PAD, y, W - PAD * 2, rowH - 8, 12); g.fill();
    g.strokeStyle = LINE; if(idx === 0) g.strokeStyle = '#e9b8c4'; g.lineWidth = 1; rr(PAD, y, W - PAD * 2, rowH - 8, 12); g.stroke();
    g.fillStyle = ACC; g.font = 'bold 12px ' + FONT;
    g.fillText((res.i === 0 ? '队 ' : '') + FM_POS[res.i], PAD + 14, y + 20);
    g.fillStyle = INK; g.font = 'bold 15px ' + FONT;
    g.fillText(r.type + '  Lv.' + r.level + ' → Lv.' + res.finalLevel + (res.delta ? ' (' + res.delta + ')' : ''), PAD + 14, y + 40);
    g.fillStyle = SUB; g.font = '12px ' + FONT;
    g.fillText('经验 ' + fmtNum(res.finalExp), PAD + 270, y + 24);
    g.fillText('距下一级 ' + (res.finalLevel >= 199 ? 'MAX' : res.pct + '%'), PAD + 270, y + 42);
    /* progress bar */
    const bx = PAD + 440, bw = W - PAD * 2 - 440 - 14;
    g.fillStyle = '#f7eef1'; rr(bx, y + 24, bw, 8, 4); g.fill();
    g.fillStyle = ACC; rr(bx, y + 24, Math.max(2, bw * res.pct / 100), 8, 4); g.fill();
    y += rowH;
  });

  g.fillStyle = '#a98f95'; g.font = '11px ' + FONT;
  g.fillText('每轮小判 ' + fmtNum(f.cost) + ' · 目标等级按已编入最慢的一振计算总轮次', PAD, H - 28);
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
