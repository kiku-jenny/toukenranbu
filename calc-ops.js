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
  const dateInp = $('#nrDate'), nameInp = $('#nrName');
  if(dateInp) dateInp.value = today;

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
  /* 找到同名活动复用，没有就建一个；再在其下新建一条记录 */
  let act = c.acts.find(function(a){ return String(a.name) === typeName; });
  if(!act){ act = {id:uid(), name:typeName.slice(0,40), created:Date.now(), sessions:[]}; c.acts.push(act); }
  const ses = {id:uid(), name:name.slice(0, 30), created:Date.now(), closed:0,
               start:rawDate, startT:'15:00', end:'', endT:'',
               koban:0, resId:'', daily:{}, firsts:{},
               ticket:{need:0, price:0, buys:[], ticketResId:''}, lastOp:null};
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
                     koban:0, resId:'', daily:{}, firsts:{}};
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
  const ses = curSes();
  if(!ses) return;
  const sp = sesSpan(ses);
  const validDate = function(v){ return /^\d{4}-\d{2}-\d{2}$/.test(v || ''); };
  openModal({
    title:'✎ 记录资料',
    sub:'改的是这条记录本身（名称、活动起止日期与整点），不影响已经登记的掉落。',
    body:'<div class="add-grid">' +
        '<label class="fld full"><span>记录名称</span><input type="text" id="esName" maxlength="30" value="' + esc(ses.name) + '"></label>' +
        '<label class="fld full"><span>开始（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="esStart" value="' + sp[0] + '">' +
          '<select id="esStartT" title="活动开始的整点">' + hourOptsHTML(ses.startT || '15:00') + '</select></div></label>' +
        '<label class="fld full"><span>结束（日期 + 整点）</span><div class="fld-row">' +
          '<input type="date" id="esEnd" value="' + (ses.end || '') + '">' +
          '<select id="esEndT" title="活动结束的整点">' + hourOptsHTML(ses.endT || '12:00') + '</select></div></label>' +
        '</div>' +
        '<p class="calc-form-tip">开始多为 15:00 / 16:00，结束多为 12:00。结束日期留空 = 进行中；记录锁定后，日期照样可以回来改。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){
        const name = ($('#esName').value || '').trim();
        if(!name){ toast('记录名称不能为空', true); $('#esName').focus(); return; }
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
function calcDelSes(){
  const act = curAct();
  const ses = curSes();
  if(!ses || !act) return;
  openModal({
    title:'🗑 删除本记录',
    sub:'记录会从「' + act.name + '」下面整条移除，无法恢复。',
    body:'<p style="margin:0;">确定删除【' + esc(ses.name) + '】吗？</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'删除', cls:'btn primary', onClick:function(){
        act.sessions = act.sessions.filter(function(s){ return s.id !== ses.id; });
        const c = calcStateOf();
        c.curS = act.sessions.length ? act.sessions[act.sessions.length-1].id : '';
        save(); closeModal(); renderCalc(); toast('记录已删除');
      }}
    ]
  });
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
  $('#calcStats').addEventListener('click', function(e){
    if(e.target.closest('[data-sesact="stats"]')){ openCalcStats(); return; }
    if(e.target.closest('[data-sesact="edit"]')){ calcEditSes(); return; }
    if(e.target.closest('[data-sesact="koban"]')) syncKobanRes();
    if(e.target.closest('[data-tkact="buy"]')){ calcBuyTicket(); return; }
    const tkDel = e.target.closest('[data-tkdel]');
    if(tkDel){ calcDelTicket(Number(tkDel.dataset.tkdel)); return; }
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

