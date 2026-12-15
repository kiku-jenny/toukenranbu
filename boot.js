/* =========================================================
   视图切换 / 初始化
   ========================================================= */
const TITLES = {
  catalog:['','刀账'],
  formation:['本丸','编队进度'],
  logs:['刀剑','变动记录'],
  daily:['本丸','每日统计'],
  training:['本丸','毕业统计'],
  resources:['本丸','资源记录'],
  records:['本丸','活动记录'],
  actset:['本丸','活动设置'],
  tpl:['刀帐','全服模板']
};
function renderAll(){
  renderSidebar();
  if(ui.tab === 'catalog') renderCatalog();
  if(ui.tab === 'formation') renderFormation();
  if(ui.tab === 'logs') renderLogs();
  if(ui.tab === 'daily') renderDaily();
  if(ui.tab === 'training') renderTraining();
  if(ui.tab === 'resources') renderResources();
  if(ui.tab === 'records') renderCalc();
  if(ui.tab === 'actset') renderActSet();
  vsSchedule();   /* 列表长度变了（筛选 / 搜索），滚动条跟着重算 */
}
function vsSchedule(){
  if(vsRafId) return;
  vsRafId = requestAnimationFrame(function(){ vsRafId = 0; vsUpdate(); });
}
function switchTab(tab){
  ui.tab = tab;
  $$('.menu-item').forEach(function(m){ m.classList.toggle('active', m.dataset.tab === tab); });
  $('#viewCatalog').hidden = tab !== 'catalog';
  $('#viewFormation').hidden = tab !== 'formation';
  $('#viewLogs').hidden = tab !== 'logs';
  $('#viewDaily').hidden = tab !== 'daily';
  $('#viewTraining').hidden = tab !== 'training';
  $('#viewResources').hidden = tab !== 'resources';
  $('#viewRecords').hidden = tab !== 'records';
  $('#viewActSet').hidden = tab !== 'actset';
  /* 离开活动设置页即自动重新锁定，必须再次输密码才能改 */
  if(tab !== 'actset') asUnlocked = false;
  /* 活动记录删除锁：切换页面即自动重新锁定 */
  recDelUnlocked = false;
  $('#viewTpl').hidden = tab !== 'tpl';
  /* 进入活动记录页：有进行中记录则默认进入最新一条的详情页，否则停总览列表 */
  if(tab === 'records'){
    const c = calcStateOf();
    if(c){
      let live = null;
      c.acts.forEach(function(a){
        (a.sessions || []).forEach(function(s){
          if(!s.closed){
            const t = Number(s.created) || 0;
            if(!live || t > live.t) live = {a:a, s:s, t:t};
          }
        });
      });
      calcNewOpen = false;
      if(live){ c.cur = live.a.id; c.curS = live.s.id; calcFocus = true; }
      else calcFocus = false;
      save();
    }
  }
  const tplEntryEl = $('#tplEntry'); if(tplEntryEl) tplEntryEl.classList.toggle('on', tab === 'tpl');
  $('#pageTitle').innerHTML = '<span>'+TITLES[tab][0]+'</span>'+TITLES[tab][1];
  renderAll();
  /* 切页后回到顶部：否则从设置页滚到底再切回图鉴，图鉴会停在相同的滚距（看似「到最底部」）。
     用即时跳转（非 smooth），避免跨页长距离滚动动画拖慢响应。 */
  try{ window.scrollTo(0, 0); }catch(e){ window.scrollY = 0; }
  const tplWrap = document.querySelector('#tplPage .tpl-table-wrap');
  if(tplWrap) tplWrap.scrollTop = 0;
  $('#sidebar').classList.remove('open');
  $('#scrim').classList.remove('on');
  vsUpdate();
}

/* ---------- 常驻侧边滚动条：图鉴页滚整页，模板页滚内层表格容器 ---------- */
/* 按当前页返回滚动目标：{total,view,max,pos,set} —— set 第二参可强制 'auto' 立即跳 */
function vsScroller(){
  if(ui.tab === 'tpl'){
    const el = document.querySelector('#tplPage .tpl-table-wrap');
    if(el){
      return {
        total: el.scrollHeight, view: el.clientHeight,
        max: Math.max(0, el.scrollHeight - el.clientHeight),
        pos: el.scrollTop,
        set: function(v, behavior){ try{ el.scrollTo({top:v, behavior:behavior || 'auto'}); }catch(e){ el.scrollTop = v; } }
      };
    }
  }
  const doc = document.documentElement;
  const total = Math.max(doc.scrollHeight, document.body.scrollHeight);
  const view = window.innerHeight;
  return {
    total: total, view: view, max: Math.max(0, total - view),
    pos: (window.scrollY || 0),
    set: function(v, behavior){
      const far = Math.abs(v - (window.scrollY || 0)) > window.innerHeight * 3;
      const b = behavior || (far ? 'auto' : 'smooth');
      try{ window.scrollTo({top: v, behavior: b}); }catch(e){ window.scrollTo(0, v); }
    }
  };
}
function vsRange(){ return vsScroller(); }
function vsUpdate(){
  const box = $('#vScroll'), track = $('#vsTrack'), thumb = $('#vsThumb'), bar = $('#vsbar');
  if(!box || !track || !thumb) return;
  const r = vsRange();
  /* 图鉴页或模板页，且确实要滚动时才出现 */
  const show = (ui.tab === 'catalog' || ui.tab === 'tpl') && r.max >= 60;
  box.hidden = !show;
  if(bar) bar.classList.toggle('on', show);
  document.body.classList.toggle('vs-on', show);
  if(!show) return;
  const pos = r.pos;
  const th = track.clientHeight || 1;
  const h = Math.min(th, Math.max(34, Math.round(th * r.view / r.total)));
  const y = Math.round((th - h) * Math.min(1, Math.max(0, pos / r.max)));
  thumb.style.height = h + 'px';
  thumb.style.transform = 'translateY(' + y + 'px)';
  const pct = $('#vsbPct');
  if(pct) pct.textContent = (r.max ? Math.round(pos / r.max * 100) : 0) + '%';
  /* 停手两秒淡一点，免得一直挡着；一动就恢复 */
  if(bar){
    bar.classList.remove('idle');
    clearTimeout(vsIdleTimer);
    vsIdleTimer = setTimeout(function(){ bar.classList.add('idle'); }, 2200);
  }
}
function vsJump(top){ vsRange().set(top); }
function vsBind(){
  const box = $('#vScroll'), track = $('#vsTrack'), thumb = $('#vsThumb');
  if(!box || !track || !thumb) return;
  $('#vsTop').onclick = function(){ vsJump(0); };
  $('#vsBottom').onclick = function(){ vsJump(vsRange().max); };
  const bTop = $('#vsbTop'), bBot = $('#vsbBottom');
  if(bTop) bTop.onclick = function(){ vsJump(0); };
  if(bBot) bBot.onclick = function(){ vsJump(vsRange().max); };

  track.addEventListener('pointerdown', function(e){
    const th = track.clientHeight || 1;
    const h = thumb.offsetHeight || 26;
    const rect = track.getBoundingClientRect();
    const sc = vsRange();
    if(e.target === thumb || thumb.contains(e.target)){
      vsDragging = {y: e.clientY, top: sc.pos, th: th, h: h};
    }else{
      /* 点轨道空白处：把滑块中心挪到手指位置 */
      const ratio = Math.max(0, Math.min(1, ((e.clientY - rect.top) - h / 2) / Math.max(1, th - h)));
      sc.set(ratio * sc.max, 'auto');
    }
    box.classList.add('on');
    try{ track.setPointerCapture(e.pointerId); }catch(e2){}
    e.preventDefault();
  });
  track.addEventListener('pointermove', function(e){
    if(!vsDragging) return;
    const sc = vsRange();
    const ratio = (e.clientY - vsDragging.y) / Math.max(1, vsDragging.th - vsDragging.h);
    const target = vsDragging.top + ratio * sc.max;
    sc.set(Math.max(0, Math.min(sc.max, target)), 'auto');
    e.preventDefault();
  });
  ['pointerup', 'pointercancel'].forEach(function(t){
    track.addEventListener(t, function(){
      vsDragging = null;
      box.classList.remove('on');
    });
  });
  window.addEventListener('scroll', vsSchedule, {passive: true});
  window.addEventListener('resize', vsUpdate);
  window.addEventListener('orientationchange', function(){ setTimeout(vsUpdate, 260); });
  vsUpdate();
}

function resetData(){
  openModal({
    title:'恢复初始值',
    sub:'会按全服模板重铺 131 振：极化、乱舞、等级、总经验、获取方式全部恢复成初始值，模板之外的刀也会一并清掉；极化开放名单按模板重置。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;">资源记录、活动记录、变动记录都不受影响。此操作无法撤销。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确认恢复', cls:'btn primary', onClick:function(){
        const d = curData();
        if(!d){ toast('请先新建账号', true); return; }
        d.tw = seedTw();
        d.open = seedOpen();
        ui.edit = {};
        save(); closeModal(); renderCatalog(); renderSidebar();
        toast('图鉴已恢复为初始数据');
      }}
    ]
  });
}

function initEvents(){
  $$('.menu-item').forEach(function(m){ m.onclick = function(){ switchTab(m.dataset.tab); }; });
  $$('.server-btn').forEach(function(b){ b.onclick = function(){ switchServer(b.dataset.server); }; });
  $('#acctSelect').onchange = function(){
    S.current[S.server] = this.value || null;
    save(); renderAll();
  };
  $('#btnAddAcct').onclick = addAccount;
  $('#acctName').addEventListener('keydown', function(e){ if(e.key === 'Enter') addAccount(); });
  $('#btnDelAcct').onclick = delAccount;
  const btnRename = $('#btnRenameAcct'); if(btnRename) btnRename.onclick = renameAccount;
  const pageSub = $('#pageSub'); if(pageSub) pageSub.onclick = renameAccount;

  /* 外观：三套配色 + 夜间 */
  $$('[data-theme-set]').forEach(function(b){
    b.onclick = function(){ setTheme({theme:b.dataset.themeSet}); };
  });
  const btnDark = $('#btnDarkMode');
  if(btnDark) btnDark.onclick = function(){ setTheme({dark: themeState().dark ? 0 : 1}); };
  syncThemeUI();

  $('#btnOpenPool').onclick = openOpenPool;

  $('#btnNotice').onclick = openNotice;
  const btnForce = $('#btnForceUpdate');
  if(btnForce) btnForce.onclick = function(){
    if(confirm('检查更新会核对并载入最新版（必要时清掉旧缓存）。\n你的账号、刀账、日志等数据都存在本机，不会丢失。\n确定继续吗？')) forceUpdate();
  };
  /* 活动设置页：改名 / 删除 / 新增 / 门票单价 */
  const asBody = $('#actSetBody');
  if(asBody){
    asBody.addEventListener('click', function(e){
      if(e.target.closest('#btnAsUnlock')){ asUnlockFlow(); return; }
      if(e.target.closest('#btnAsLock')){ asUnlocked = false; renderActSet(); toast('已锁定'); return; }
      /* 以下编辑操作仅在解锁后可用（锁定时按钮已隐藏，这里再兜底一次） */
      if(e.target.closest('#btnAsAdd')){ if(!asUnlocked) return; asAddType(); return; }
      const ed = e.target.closest('[data-asedit]');
      if(ed){ if(!asUnlocked) return; asEditType(Number(ed.dataset.asedit)); return; }
      const dl = e.target.closest('[data-asdel]');
      if(dl){ if(!asUnlocked) return; asDelType(Number(dl.dataset.asdel)); return; }
    });
    asBody.addEventListener('change', function(e){
      if(!asUnlocked) return;
      const px = e.target.closest('[data-asprice]');
      if(px){
        const i = Number(px.dataset.asprice);
        const d = curData(), t = d.actTypes[i];
        if(!t) return;
        t.price = clampNum(px.value, 0, RES_MAX, 0);
        save(); setTimeout(renderActSet, 0); toast('「'+t.name+'」门票单价已设为 '+(t.price ? t.price+' 小判/张' : '不需要门票'));
        return;
      }
      const pt = e.target.closest('[data-aspt]');
      if(pt){
        const i = Number(pt.dataset.aspt);
        const d = curData(), t = d.actTypes[i];
        if(!t) return;
        t.pt = clampNum(pt.value, 0, RES_MAX, 0);
        save(); setTimeout(renderActSet, 0); toast('「'+t.name+'」活动总pt数已设为 '+(t.pt ? fmtNum(t.pt) : '未设置'));
      }
    });
  }

  const search = $('#fSearch');
  search.addEventListener('input', function(){
    ui.q = this.value.trim();
    $('#searchWrap').classList.toggle('has-text', !!this.value);
    renderCatalog();
  });
  $('#btnClearSearch').onclick = function(){
    search.value = ''; ui.q = ''; $('#searchWrap').classList.remove('has-text'); renderCatalog();
    /* 点 × 直接返回查看：收起输入法、关掉历史下拉，不再重新聚焦搜索框 */
    search.blur(); $('#fSearchHist').classList.remove('show');
  };
  bindSearchHist(search, $('#searchWrap'), $('#fSearchHist'), 'sword', function(v){
    ui.q = String(v || '').trim();
    $('#searchWrap').classList.toggle('has-text', !!ui.q);
    renderCatalog();
  });
  $('#fSort').onchange = function(){ ui.sort = this.value; renderCatalog(); };
  $$('#ownFilters .chip[data-own]').forEach(function(b){
    b.onclick = function(){ ui.own = b.dataset.own; renderCatalog(); };
  });
  [['btnOwnBatch','own'], ['btnKBatch','k'], ['btnRBatch','r']].forEach(function(pair){
    const b = $('#' + pair[0]);
    if(b) b.onclick = function(){ openBatch(pair[1]); };
  });
  $$('#kiwameFilters .chip[data-kw]').forEach(function(b){
    b.onclick = function(){ ui.kiwame = b.dataset.kw; renderCatalog(); };
  });
  $$('#ranbuFilters .chip[data-r]').forEach(function(b){
    b.onclick = function(){ ui.ranbu = b.dataset.r; renderCatalog(); };
  });
  $$('#levelFilters .chip[data-lv]').forEach(function(b){
    b.onclick = function(){
      ui.level = b.dataset.lv;
      /* 选了固定档就清掉自定义等级，避免两处条件叠加让人看不懂 */
      ui.lvMin = ''; ui.lvMax = '';
      const mi = $('#lvMin'), ma = $('#lvMax');
      if(mi) mi.value = '';
      if(ma) ma.value = '';
      renderCatalog();
    };
  });
  /* 自定义等级：≥ 最低 / ≤ 最高，按折算极化等级筛。留空的那一端不限制 */
  const bindLvInput = function(id, key){
    const el = $('#' + id);
    if(!el) return;
    const apply = function(){
      const v = String(el.value || '').trim();
      ui[key] = /^\d+$/.test(v) ? String(Number(v)) : '';
      ui.level = (ui.lvMin !== '' || ui.lvMax !== '') ? 'custom' : '';
      renderCatalog();
    };
    el.addEventListener('input', apply);
    el.addEventListener('change', apply);
  };
  bindLvInput('lvMin', 'lvMin');
  bindLvInput('lvMax', 'lvMax');
  /* 筛选条：点一下展开 / 收起；收起时仍能看到已选条件和结果数 */
  const ftBtn = $('#btnFilterToggle');
  if(ftBtn) ftBtn.onclick = function(){
    ui.filterOpen = !ui.filterOpen;
    renderFilterBar();
  };
  const ftClear = $('#btnFilterClear');
  if(ftClear) ftClear.onclick = clearAllFilters;
  const ftClearAll = $('#btnFilterClearAll');
  if(ftClearAll) ftClearAll.onclick = clearAllFilters;
  $('#btnAddSword').onclick = openAddSword;
  const lockBtn = $('#btnRosterLock'); if(lockBtn) lockBtn.onclick = toggleRosterLock;
  const favSortBtn = $('#btnFavSort');
  if(favSortBtn) favSortBtn.onclick = function(){
    ui.favSort = !ui.favSort;
    renderCatalog();
    toast(ui.favSort ? '排序模式：⇈ 一键置顶、▲▼ 调顺序，调完点「完成排序」' : '已收起排序按钮');
  };
  const fillFlBtn = $('#btnFillFlower');
  if(fillFlBtn) fillFlBtn.onclick = fillFlowerAll;
  $('#btnResetData').onclick = resetData;
  $('#resTabs').onclick = function(e){
    const b = e.target.closest('[data-period]');
    if(!b) return;
    resPeriod = b.dataset.period;
    renderResources();
  };

  $('#btnExport').onclick = exportJson;
  const sBackup = $('#btnStorageBackup');
  if(sBackup) sBackup.onclick = exportJson;
  const sBanner = $('#storeBanner');
  if(sBanner) sBanner.onclick = function(e){
    if(e.target && e.target.id === 'btnStoreBanner') return;   /* 按钮自己有绑定 */
    openStorageDiag();
  };
  const sNote = $('#storageNote');
  if(sNote) sNote.onclick = function(e){
    if(e.target && e.target.id === 'btnStorageBackup') return;   /* 按钮自己管导出 */
    openStorageDiag();
  };
  const sBannerBtn = $('#btnStoreBanner');
  if(sBannerBtn) sBannerBtn.onclick = function(e){ e.stopPropagation(); openStorageDiag(); };
  const openSyncEntry = function(){
    if(syncState.status === 'guard' && pendingGuard){ openCloudGuard(); return; }
    if(syncState.status === 'conflict' && pendingCloud){ openCloudConflict(); return; }
    if(cloudCfgValid() && ownedSwordCount() === 0 && loadSnaps().length){ openRescue(); return; }
    openCloudSync();
  };
  const bCloud = $('#btnSyncCloud'); if(bCloud) bCloud.onclick = openSyncEntry;
  const nSync = $('#syncNote'); if(nSync) nSync.onclick = openSyncEntry;
  const tplE = $('#tplEntry'); if(tplE) tplE.onclick = openTplManager;
  $('#btnImport').onclick = function(){ $('#fileInput').click(); };
  $('#fileInput').onchange = function(){
    const f = this.files[0]; if(!f) return;
    const r = new FileReader();
    r.onload = function(){
      try{
        const obj = JSON.parse(r.result);
        if(applyPayload(obj)){ renderAll(); toast('导入完成'); }
      }catch(e){ toast('导入失败：不是有效的 JSON', true); }
      $('#fileInput').value = '';
    };
    r.readAsText(f, 'utf-8');
  };
  /* 同步码 / 读码入口暂时从页面收起（功能还在，需要时把按钮加回来即可） */
  const sg = $('#btnSyncGen'), sr = $('#btnSyncRead');
  if(sg) sg.onclick = openSyncGen;
  if(sr) sr.onclick = openSyncRead;

  const logSearch = $('#logSearch');
  logSearch.addEventListener('input', function(){
    ui.logQ = this.value.trim();
    ui.logPage = 1;
    $('#logSearchWrap').classList.toggle('has-text', !!this.value);
    renderLogs();
  });
  $('#btnClearLogSearch').onclick = function(){
    logSearch.value = ''; ui.logQ = ''; ui.logPage = 1;
    $('#logSearchWrap').classList.remove('has-text');
    renderLogs();
    /* 点 × 直接返回查看：收起输入法、关掉历史下拉，不再重新聚焦搜索框 */
    logSearch.blur(); $('#logSearchHist').classList.remove('show');
  };
  bindSearchHist(logSearch, $('#logSearchWrap'), $('#logSearchHist'), 'log', function(v){
    ui.logQ = String(v || '').trim(); ui.logPage = 1;
    $('#logSearchWrap').classList.toggle('has-text', !!ui.logQ);
    renderLogs();
  });
  $('#btnClearLogs').onclick = clearLogs;
  $$('#logKinds button[data-lk]').forEach(function(b){
    b.onclick = function(){
      ui.logKind = b.dataset.lk || '';
      ui.logPage = 1;
      renderLogs();
    };
  });
  const logDate = $('#logDate');
  if(logDate) logDate.onchange = function(){
    ui.logDate = this.value || '';
    ui.logPage = 1;
    renderLogs();
  };
  const dayDate = $('#dayDate');
  if(dayDate) dayDate.onchange = function(){
    const v = String(this.value || '');
    if(dayModeOf() === 'month'){
      const m = /^\d{4}-\d{2}$/.test(v) ? (v + '-01') : fmtDate(new Date());
      ui.day = clampDay(m);
      if(ui.day.slice(0,7) > dayToday().slice(0,7)) ui.day = dayToday().slice(0,7) + '-01';
    }
    else ui.day = clampDay(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fmtDate(new Date()));
    ui.dayPageLv = 1; ui.dayPageRb = 1;
    renderDaily();
  };
  $$('#dayModes .day-mode').forEach(function(b){
    b.onclick = function(){
      const m = b.dataset.dm || 'day';
      if(ui.dayMode === m) return;
      ui.dayMode = m;
      /* 第一次切到自定义：默认最近 7 天，免得两个空框 */
      if(m === 'range' && (!ui.dayFrom || !ui.dayTo)){
        const to = clampDay(ui.day || fmtDate(new Date()));
        const dt = new Date(to + 'T00:00:00');
        dt.setDate(dt.getDate() - 6);
        ui.dayFrom = fmtDate(dt);
        ui.dayTo = to;
      }
      ui.dayPageLv = 1; ui.dayPageRb = 1;
      renderDaily();
    };
  });
  /* 等级 · 经验排序：换排法回第一页，免得停在一个新顺序里不存在的页码 */
  $$('#dayLvSort .day-sort-b').forEach(function(b){
    b.onclick = function(){
      const s = b.dataset.ds || 'lv';
      if(dayLvSortOf() === s) return;
      ui.dayLvSort = s;
      ui.dayPageLv = 1;
      renderDaily();
    };
  });
  ['dayFrom','dayTo'].forEach(function(id){
    const el = $('#' + id);
    if(!el) return;
    el.onchange = function(){
      const v = String(this.value || '');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
      const cv = clampDay(v);                  // 未来日期夹回今天
      if(id === 'dayFrom') ui.dayFrom = cv; else ui.dayTo = cv;
      if(!ui.dayFrom) ui.dayFrom = cv;
      if(!ui.dayTo) ui.dayTo = cv;
      /* 起止反了当场对调并写回状态，免得输入框显示的和实际统计的不一样 */
      const rg = dayRange();
      ui.dayFrom = rg[0]; ui.dayTo = rg[1];
      ui.day = ui.dayTo;                 // 锚点跟着到「止」，翻页 / 切月不跑偏
      ui.dayPageLv = 1; ui.dayPageRb = 1;
      renderDaily();
    };
  });
  const dayPrev = $('#btnDayPrev'); if(dayPrev) dayPrev.onclick = function(){ dayShift(-1); };
  const dayNext = $('#btnDayNext'); if(dayNext) dayNext.onclick = function(){ dayShift(1); };
  const viewDailyEl = $('#viewDaily');
  if(viewDailyEl) viewDailyEl.addEventListener('click', function(e){
    const b = e.target.closest('.day-view');
    if(!b) return;
    openDayLogs(normNo(b.dataset.no), Number(b.dataset.cnt), b.dataset.kind || 'lv');
  });
  const dayToday = $('#btnDayToday'); if(dayToday) dayToday.onclick = function(){
    ui.day = fmtDate(new Date()); ui.dayPageLv = 1; ui.dayPageRb = 1; renderDaily();
  };

  $('#btnAddRes').onclick = addRes;

  bindCalc();
  if(typeof bindFormation === 'function') bindFormation();

  $('#menuBtn').onclick = function(){
    $('#sidebar').classList.add('open'); $('#scrim').classList.add('on');
    const sc = document.querySelector('.side-scroll');
    if(sc){ sc.scrollTop = 0; sc.classList.remove('scrolled'); }
  };
  /* 侧栏内容超过一屏时可上下滑动，滑动后顶部淡出提示 */
  (function(){
    const sc = document.querySelector('.side-scroll'); if(!sc) return;
    sc.addEventListener('scroll', function(){
      sc.classList.toggle('scrolled', sc.scrollTop > 2);
    }, {passive:true});
  })();
  /* 滚动一段后把悬浮菜单按钮淡化，别一直压住卡片左上角的星标 */
  window.addEventListener('scroll', function(){
    const b = $('#menuBtn'); if(!b) return;
    b.classList.toggle('quiet', window.scrollY > 120);
  }, {passive:true});
  $('#scrim').onclick = function(){
    $('#sidebar').classList.remove('open'); this.classList.remove('on');
  };

  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape'){
      closeModal();
      $('#sidebar').classList.remove('open');
      $('#scrim').classList.remove('on');
    }
  });
}

function initPetals(){
  const box = $('#petals');
  const n = window.innerWidth < 700 ? 7 : 13;
  let html = '';
  for(let i=0;i<n;i++){
    html += '<i class="petal" style="left:'+(Math.random()*100)+'%;' +
      'animation-duration:'+(11+Math.random()*12)+'s;' +
      'animation-delay:'+(-Math.random()*18)+'s;' +
      'transform:scale('+(0.6+Math.random()*0.9)+');opacity:'+(0.18+Math.random()*0.3)+'"></i>';
  }
  box.innerHTML = html;
}

/* 所有模块已加载完：读取本机存档并回填校正（原在 store.js 中间执行，依赖后面各模块的函数提升） */
S = load();
save();   /* 反填花数、校正乱舞进度后立刻落盘，下次打开也是对的 */

(function init(){
  const now = new Date();
  $('#todayChip').textContent = cnDate(now);
  const dateInput = $('#recDate');
  if(dateInput) dateInput.value = fmtDate(now);
  const resDate = $('#resDate');
  if(resDate) resDate.value = fmtDate(now);
  initPetals();
  bindGrid();
  renderSidebar();
  initEvents();
  applyTheme(themeState());   /* 把主题与 theme-color 再对一次，避免首屏 meta 还是默认色 */
  switchTab('catalog');
  vsBind();   /* 图鉴页右侧常驻滚动条（到顶 / 到底 / 可拖） */
  restoreFromIDB();   /* 本机存储被拦时，看看浏览器数据库里有没有上次的存档 */
  cloudBoot();   /* 已启用云同步时：先拉云端，再允许自动上传（空账号优先，尽早发起请求） */
  tplBoot();     /* 拉取全服刀帐模板（公共库），覆盖静态字段；离线用内置兜底 */
})();

/* ---------- 强制更新：手动兜底，绕开 SW 自动更新链卡住的情况 ----------
   做法：注销本域所有 SW → 删掉本域所有 Cache Storage → 带时间戳跳回页面（绕过 HTTP/CDN 缓存）。
   localStorage 里的数据不动，账号 / 刀账 / 日志全保留。 */
/* ---------- 强制更新结果提示 ----------
   点强更时把当前版本带时间戳存进 sessionStorage；重载后对比：
   版本变了 → 「已更新到 Vx.x，是最新版」；没变 → 「已是最新版本 Vx.x」。
   同时把按钮后的版本号同步成页面真实版本，避免静态文本显示成旧值。 */
const HM_VER_KEY = 'hm_force_from';
function hmCurVer(){
  const el = document.querySelector('.brand-sub');
  const m = el && String(el.textContent).match(/V\d+\.\d+/);
  return m ? m[0] : '';
}
function reportForceUpdate(){
  let raw = null;
  try{ raw = sessionStorage.getItem(HM_VER_KEY); }catch(e){}
  try{ sessionStorage.removeItem(HM_VER_KEY); }catch(e){}
  const cur = hmCurVer();
  if(!raw) return;
  let from = '';
  try{ const o = JSON.parse(raw); if(Date.now() - o.t < 60000) from = o.v || ''; }
  catch(e){ from = raw; }                            /* 兼容旧格式 */
  if(!from) return;                                  /* 超过 60 秒的陈旧标记忽略，避免误报 */
  setTimeout(function(){
    if(from !== cur && cur) toast('✅ 已更新到 ' + cur + '，是最新版', false, 4200);
    else toast('✅ 已是最新版本 ' + (cur || 'V3.91'), false, 3200);
  }, 450);
}
window.addEventListener('load', reportForceUpdate);

/* ---------- 更新提示条：后台加载带进度 → 完成提示 → 用户点一下才刷新 ----------
   全程不卸载当前页面、不白屏；刷新时机交给用户。 */
const updEl = {
  bar:null, msg:null, track:null, fill:null, pct:null, go:null, x:null,
  onGo:null, timer:0
};
function updInit(){
  updEl.bar  = document.getElementById('updBar');
  updEl.msg  = document.getElementById('updMsg');
  updEl.track= document.getElementById('updTrack');
  updEl.fill = document.getElementById('updFill');
  updEl.pct  = document.getElementById('updPct');
  updEl.go   = document.getElementById('updGo');
  updEl.x    = document.getElementById('updX');
  if(updEl.go) updEl.go.onclick = function(){ if(updEl.onGo) updEl.onGo(); };
  if(updEl.x)  updEl.x.onclick  = function(){ updHide(); };
}
/* 显示进度：phase='load' 显示轨道+百分比；msg 是文字 */
function showProgress(pct, msg){
  clearTimeout(updEl.timer);
  if(!updEl.bar) return;
  if(msg && updEl.msg) updEl.msg.textContent = msg;
  if(updEl.bar.classList) updEl.bar.classList.remove('done');
  if(updEl.track) updEl.track.style.display = '';
  if(updEl.fill) updEl.fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
  if(updEl.pct){ updEl.pct.style.display = ''; updEl.pct.textContent = Math.round(pct) + '%'; }
  if(updEl.go) updEl.go.style.display = 'none';
  if(updEl.x)  updEl.x.style.display = 'none';
  updEl.bar.classList.add('on');
}
/* 下载完成：显示「点一下刷新」，不自动 reload */
function showReady(ver){
  clearTimeout(updEl.timer);
  if(!updEl.bar) return;
  if(updEl.msg) updEl.msg.textContent = ver ? ('🆕 新版 ' + ver + ' 已就绪') : '🆕 发现新版本，可刷新体验';
  if(updEl.track) updEl.track.style.display = 'none';
  if(updEl.pct) updEl.pct.style.display = 'none';
  if(updEl.go) updEl.go.style.display = '';
  if(updEl.x)  updEl.x.style.display = '';
  if(updEl.bar.classList) updEl.bar.classList.add('done');
  updEl.onGo = function(){
    try{ sessionStorage.setItem(HM_VER_KEY, JSON.stringify({v: hmCurVer(), t: Date.now()})); }catch(e){}
    location.reload();          /* 缓存已备好新版，命中即秒开 */
  };
  updEl.bar.classList.add('on');
}
/* 已是最新 / 稍后：短暂提示后自动收起 */
function showLatest(ver, ms){
  clearTimeout(updEl.timer);
  if(!updEl.bar) return;
  if(updEl.msg) updEl.msg.textContent = '✅ 已是最新版本 ' + (ver || hmCurVer());
  if(updEl.track) updEl.track.style.display = 'none';
  if(updEl.pct) updEl.pct.style.display = 'none';
  if(updEl.go) updEl.go.style.display = 'none';
  if(updEl.x)  updEl.x.style.display = 'none';
  updEl.bar.classList.add('on');
  updEl.timer = setTimeout(updHide, ms || 2800);
}
function updHide(){ if(updEl.bar) updEl.bar.classList.remove('on'); }

/* 无白屏强更：SW 后台拉最新版写缓存 + 回执进度 → 页面显示进度条 → 完成提示点刷新。
   SW 不可用 / 拉取失败 / 超时，才降级到带 hmforce 的硬跳兜底。 */
function forceUpdate(){
  try{ sessionStorage.setItem(HM_VER_KEY, JSON.stringify({v: hmCurVer(), t: Date.now()})); }catch(e){}
  const btn = document.getElementById('btnForceUpdate');
  const btnHTML = btn ? btn.innerHTML : '';
  if(btn){ btn.textContent = '⏳ 正在检测更新…'; btn.disabled = true; }
  showProgress(0, '正在后台下载新版…');
  let settled = false;
  function restoreBtn(){ if(btn){ btn.innerHTML = btnHTML; btn.disabled = false; } }
  /* 兜底硬跳：SW 不在控制 / 拉取失败 / 超时才走，保证一定能更、不卡住 */
  function hardJump(){
    if(settled) return;
    settled = true;
    updHide(); restoreBtn();
    location.replace(location.pathname + '?hmforce=' + Date.now());
  }
  const ctl = navigator.serviceWorker && navigator.serviceWorker.controller;
  if(!ctl){ hardJump(); return; }        /* 没有 SW 控制（首次/不支持）→ 走兜底 */
  let done = false;
  function onMsg(ev){
    const d = ev.data || {};
    if(d.type === 'HM_FETCH_PROGRESS'){
      if(done) return;
      showProgress(Number(d.pct) || 0, '正在后台下载新版…');
    }else if(d.type === 'HM_FORCE_DONE'){
      if(done) return;
      done = true; settled = true;
      navigator.serviceWorker.removeEventListener('message', onMsg);
      restoreBtn();
      const cur = hmCurVer();
      const ver = d.ver || '';
      const changed = !ver || (cur !== ver);
      if(changed) showReady(ver);         /* 有新版：提示点一下刷新，不自动 reload */
      else{
        try{ sessionStorage.removeItem(HM_VER_KEY); }catch(e){}
        showLatest(ver, 2800);
      }
    }else if(d.type === 'HM_FORCE_FAIL'){
      if(done) return;
      done = true;
      navigator.serviceWorker.removeEventListener('message', onMsg);
      hardJump();
    }
  }
  navigator.serviceWorker.addEventListener('message', onMsg);
  try{ ctl.postMessage({type:'HM_FORCE_FETCH'}); }catch(e){ hardJump(); }
  /* 后台拉取超时（慢网/卡住）→ 兜底硬跳，绝不让按钮一直转 */
  setTimeout(function(){ if(!done) onMsg({data:{type:'HM_FORCE_FAIL'}}); }, 20000);
}

/* 向 SW 查询缓存里页面 HTML 的版本号（拿不到返回空串） */
function cachePageVer(cb){
  const ctl = navigator.serviceWorker && navigator.serviceWorker.controller;
  if(!ctl){ cb(''); return; }
  let done = false;
  function fin(v){
    if(done) return;
    done = true;
    try{ navigator.serviceWorker.removeEventListener('message', onMsg); }catch(e){}
    cb(v || '');
  }
  function onMsg(ev){
    const d = ev.data || {};
    if(d.type === 'HM_CACHE_VER') fin(d.ver);
  }
  navigator.serviceWorker.addEventListener('message', onMsg);
  try{ ctl.postMessage({type:'HM_VER_QUERY'}); }catch(e){ fin(''); }
  setTimeout(function(){ fin(''); }, 900);
}
/* ---------- 离线缓存 ----------
   在线版每次打开都要重新下载整页（约 860 KB），手机网络下又慢又卡。
   装一个 service worker：第一次正常下载，之后纯用本地缓存，打开零网络请求、秒开不卡。
   发版时只改 sw.js 的缓存版本号（几 KB），浏览器后台静默装好新版、自动接管并静默刷新一次；
   平时页面不下载、不比对、不探测。本地双击打开（file://）或浏览器不支持时整段跳过。 */
(function offlineCache(){
  const secure = location.protocol === 'https:' ||
                 location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if(!('serviceWorker' in navigator) || !secure) return;   /* 本地双击打开（file://）直接跳过 */
  window.addEventListener('load', function(){
    try{
      updInit();   /* 初始化更新提示条（进度 / 点此刷新 / 关闭） */
      /* 页面加载时是否已有老 SW 在控制：只有「老版本 → 新版本接管」才提示，首次安装不提示 */
      const hadController = !!navigator.serviceWorker.controller;
      let checking = false;
      /* 新 SW 接管（新页面已备好缓存）：不自动刷新，弹提示条让用户点一下再更新，不打断手头操作。 */
      function softNotify(){
        if(!hadController || checking) return;
        checking = true;
        /* 先问 SW：缓存里的页面版本是多少。
           如果和当前页面版本一致（比如刚用「检查更新」刷新过，页面已是新版，只是 SW 换代接管），
           就不用再弹「刷新即用」；只有缓存里确实是另一个版本时才提示。 */
        cachePageVer(function(ver){
          checking = false;
          const cur = hmCurVer();
          if(ver && cur && ver === cur){
            if(updEl.go && updEl.go.style.display !== 'none') updHide();
            return;
          }
          showReady(ver);
        });
      }
      navigator.serviceWorker.addEventListener('controllerchange', function(){
        softNotify();
      });
      /* updateViaCache:'none' + 主动 update()：每次打开核对 sw.js（只有几 KB，几乎无感），
        发现新版就后台装好并接管；页面本身始终走缓存，零后台下载，不卡。 */
      navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(function(reg){
        try{ reg.update(); }catch(e){}
      }).catch(function(){});
    }catch(e){}
  });
})();
/* 自动更新：SW 后台装好新页面后接管 → 弹提示条 → 用户点一下才刷新，不打断输入 / 弹窗。 */

