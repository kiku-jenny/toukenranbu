/* =========================================================
   图鉴
   ========================================================= */
/* 按编号取刀：uid 唯一（主刀数字 3 / 分身 "3-2"），用字符串宽松匹配兼容 dataset 传来的字符串 */
function rowOf(no){
  const d = curData();
  if(!d || no == null) return null;
  const key = String(no);
  return d.tw.find(function(x){ return String(x.no) === key; }) || null;
}
function openSet(){
  const d = curData();
  return new Set(d && Array.isArray(d.open) ? d.open : []);
}
function isOpen(no){
  const d = curData();
  const b = baseOf(no);   /* 开放状态按基础号，分身共享主刀的开放状态 */
  return !!(d && Array.isArray(d.open) && d.open.some(function(x){ return Number(x) === b; }));
}
/* 普刀和极刀放在同一把尺子上：都折算成「极化后」的等级 / 经验再看。
   极刀本来就在极化经验条上，用自己的经验（填了）或等级；
   普刀的经验栏是普刀累计（含门槛），极化时门槛那段会被扣掉，
   查极化等级时直接加 ded 再查极化条。 */
function polarLvOf(x){
  if(!x) return 1;
  if(Number(x.k) === 1){
    if(expIsSet(x.exp)) return lvFromRawExp(x.type, Math.max(0, Number(x.exp) || 0), x.fl);
    return clampNum(x.lv, 1, POL_MAX(), 1);
  }
  const m = expProfile(x.type, x.fl);
  if(!m) return clampNum(x.lv, 1, 99, 1);
  const e = expIsSet(x.exp) ? Math.max(0, Number(x.exp) || 0) : puCum(clampNum(x.lv, 1, 99, 1));
  /* 普刀每一级的经验条 = 极化条 + 门槛，所以减掉门槛再查极化条 */
  const after = Math.max(0, e - m.ded);
  return after ? lvFromRawExp(x.type, after, x.fl) : 1;
}
function polarExpOf(x){
  if(!x) return 0;
  const m = expProfile(x.type, x.fl);
  if(!m) return Math.max(0, Number(x.exp) || 0);
  if(Number(x.k) === 1){
    return expIsSet(x.exp) ? Math.max(0, Number(x.exp) || 0)
                           : cumExp(x.type, clampNum(x.lv, 1, POL_MAX(), 1), x.fl);
  }
  const e = expIsSet(x.exp) ? Math.max(0, Number(x.exp) || 0) : puCum(clampNum(x.lv, 1, 99, 1));
  return Math.max(0, e - m.ded);          /* 极化条上的经验（门槛以下按 0） */
}
function filteredRows(){
  const d = curData();
  if(!d) return [];
  const os = openSet();
  return d.tw.filter(function(x){
    if(ui.type && x.type !== ui.type) return false;
    if(ui.own === '1' && Number(x.own) === 0) return false;
    if(ui.own === '0' && Number(x.own) !== 0) return false;
    if(ui.kiwame === '1' && x.k !== 1) return false;
    if(ui.kiwame === '0' && x.k !== 0) return false;
    if(ui.kiwame === 'na' && os.has(baseOf(x.no))) return false;
    if(ui.kiwame === 'open' && (!os.has(baseOf(x.no)) || x.k === 1)) return false;
    if(ui.ranbu === '10' && Number(x.r) !== RB_MAX()) return false;
    if(ui.ranbu === 'under' && Number(x.r) >= RB_MAX()) return false;
    /* 等级一律按「折算极化等级」比：极刀看极化等级，普刀按经验折算后比较 */
    if(ui.level){
      const pl = polarLvOf(x);
      if(ui.level === 'ge100' && pl < 100) return false;
      if(ui.level === 'lt100' && pl >= 100) return false;
      if(ui.level === 'geMax' && pl < POL_MAX()) return false;
      if(ui.level === 'custom'){
        if(ui.lvMin !== '' && pl < (Number(ui.lvMin) || 0)) return false;
        if(ui.lvMax !== '' && pl > (Number(ui.lvMax) || 0)) return false;
      }
    }
    if(ui.q){
      const q = ui.q.toLowerCase();
      const hay = (x.name + ' ' + x.no + ' ' + padNo(x.no) + ' no.' + x.no +
                   ' no.' + padNo(x.no) + ' ' + x.type + ' ' + (x.src || '') +
                   ' ' + (x.note || '')).toLowerCase();
      if(hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}
function sortedRows(list){
  const arr = list.slice();
  /* 等级 / 经验都按「折算极等级」这一套口径排，普刀才不会拿着 99 去跟极 120 比 */
  if(ui.sort === 'lvDesc') arr.sort(function(a,b){
    return polarLvOf(b) - polarLvOf(a) || polarExpOf(b) - polarExpOf(a) || cmpNo(a.no, b.no);
  });
  else if(ui.sort === 'lvAsc') arr.sort(function(a,b){
    return polarLvOf(a) - polarLvOf(b) || polarExpOf(b) - polarExpOf(a) || cmpNo(a.no, b.no);
  });
  else if(ui.sort === 'expDesc') arr.sort(function(a,b){
    return polarExpOf(b) - polarExpOf(a) || polarLvOf(b) - polarLvOf(a) || cmpNo(a.no, b.no);
  });
  else if(ui.sort === 'ranbuDesc') arr.sort(function(a,b){ return b.r - a.r || cmpNo(a.no, b.no); });
  else if(ui.sort === 'name') arr.sort(function(a,b){ return a.name.localeCompare(b.name, 'zh'); });
  else arr.sort(function(a,b){ return cmpNo(a.no, b.no); });
  /* 收藏（置顶）的永远排最前，可以有多振；置顶之间按收藏先后排，先收藏的在前，
     同一时间收藏的（或老存档没有时间的）再按编号 */
  const favs = arr.filter(function(x){ return Number(x.fav) === 1; });
  if(favs.length){
    favs.sort(function(a,b){
      const ta = Number(a.favAt) || 0;
      const tb = Number(b.favAt) || 0;
      return ta - tb || cmpNo(a.no, b.no);
    });
    return favs.concat(arr.filter(function(x){ return Number(x.fav) !== 1; }));
  }
  return arr;
}

function renderStats(){
  const d = curData();
  if(!d){ return; }
  const total = d.tw.length;
  const kw = d.tw.filter(function(x){ return x.k === 1; }).length;
  const rb = d.tw.filter(function(x){ return x.r >= RB_MAX(); }).length;
  const maxed = d.tw.filter(isMaxed199).length;   /* 经验折算达标即算，不分普极（未极化只是没开放极化） */
  /* 已开放振数按图鉴页口径逐振判断：分身先看编号（基础号）是否开放，再计入数量，
     跟卡片上的「可极化」显示一致（原来直接数 d.open.length 只算去重基础号，有分身时分母偏小会算出 >100%） */
  const open = d.tw.filter(function(x){ return isOpen(x.no); }).length;
  const left = kw < open ? open - kw : 0;          // 已开放但还没极化
  const rate = open ? Math.round(kw / open * 100) : 0;

  $('#kwNum').textContent = kw;
  $('#totalNum').textContent = open;
  $('#normalNum').textContent = total - open;
  $('#ranbuMaxNum').textContent = rb;
  const lv199 = $('#lv199Num'); if(lv199) lv199.textContent = maxed;
  const lvLab = $('#lvMaxLab'); if(lvLab) lvLab.textContent = '极' + POL_MAX() + ' 进度';
  const totalAll = $('#totalAllNum'); if(totalAll) totalAll.textContent = total;
  $('#progressFill').style.width = rate + '%';
  $('#ringTxt').textContent = rate + '%';
  const C = 2 * Math.PI * 34;
  $('#ringFg').setAttribute('stroke-dasharray', C.toFixed(1));
  $('#ringFg').setAttribute('stroke-dashoffset', (C * (1 - rate/100)).toFixed(1));
  $('#progressHint').textContent = !total
    ? '这个账号还没有刀剑，先「＋ 新增刀剑」或从刀帐填入'
    : (!open
      ? '极化开放名单由全服模板统一下发，稍等模板同步完成'
      : (left === 0
        ? '已开放的 ' + open + ' 振全部极化 · 另有 ' + (total - open) + ' 振尚未开放'
        : '已极化 ' + kw + ' 振，已开放里还有 ' + left + ' 振在等你去修行'));
  $('#menuCount').textContent = kw + '/' + open;
}

function setChipCount(el, n){
  if(!el) return;
  let s = el.querySelector('.cnt');
  if(!s){
    s = document.createElement('span');
    s.className = 'cnt';
    el.appendChild(s);
  }
  s.textContent = n;
}

/* ---------- 筛选条：平时收起，只留一行写清「现在筛的是什么」 ---------- */
function filterCondList(){
  const out = [];
  if(ui.type) out.push(ui.type);
  const ownTxt = {'1':'已拥有', '0':'未拥有'}[ui.own];
  if(ownTxt) out.push(ownTxt);
  const kwTxt = {'1':'极', '0':'普', 'na':'未开放', 'open':'待极化'}[ui.kiwame];
  if(kwTxt) out.push(kwTxt);
  const rbTxt = {'10':'乱舞 MAX', 'under':'未满乱舞'}[ui.ranbu];
  if(rbTxt) out.push(rbTxt);
  let lvTxt = {'ge100':'极 100 及以上', 'lt100':'极 100 以下', 'geMax':'极 ' + POL_MAX()}[ui.level];
  if(ui.level === 'custom'){
    lvTxt = '极 ' + (ui.lvMin !== '' ? ('≥' + ui.lvMin) : '') + (ui.lvMax !== '' ? ((ui.lvMin !== '' ? ' ' : '') + '≤' + ui.lvMax) : '');
    if(ui.lvMin === '' && ui.lvMax === '') lvTxt = '';
  }
  if(lvTxt) out.push(lvTxt);
  return out;
}
function renderFilterBar(){
  const btn = $('#btnFilterToggle'), panel = $('#filterPanel');
  if(!btn || !panel) return;
  const hasData = !!curData();
  const bar = $('.filter-bar');
  if(bar) bar.hidden = !hasData;          // 还没有账号时，这一行没有意义
  panel.hidden = !ui.filterOpen;
  btn.classList.toggle('on', !!ui.filterOpen);
  btn.setAttribute('aria-expanded', ui.filterOpen ? 'true' : 'false');
  const conds = filterCondList();
  const badge = $('#filterBadge'), sum = $('#filterSum'), clr = $('#btnFilterClear');
  if(badge){ badge.hidden = !conds.length; badge.textContent = String(conds.length); }
  if(clr) clr.hidden = !conds.length;
  const d = curData();
  if(!sum) return;
  if(!d){ sum.textContent = ''; return; }
  if(conds.length){
    sum.textContent = conds.join(' · ') + ' · ' + filteredRows().length + ' 振';
    sum.title = conds.join(' · ');
  }else{
    sum.textContent = '全部 ' + d.tw.length + ' 振';
    sum.title = '';
  }
}
/* 一键清空：条件是条件，搜索框也一起清（两个入口共用） */
function clearAllFilters(){
  ui.q = ''; ui.type = ''; ui.own = ''; ui.kiwame = ''; ui.ranbu = ''; ui.level = ''; ui.lvMin = ''; ui.lvMax = '';
  const s = $('#fSearch');
  if(s) s.value = '';
  const sw = $('#searchWrap');
  if(sw) sw.classList.remove('has-text');
  const mi = $('#lvMin'), ma = $('#lvMax');
  if(mi){ mi.value = ''; mi.classList.remove('on'); }
  if(ma){ ma.value = ''; ma.classList.remove('on'); }
  renderCatalog();
  toast('已清除全部筛选');
}
function renderFilters(){
  const d = curData();
  if(!d){ renderFilterBar(); return; }
  const typeBox = $('#typeFilters');
  const counts = {};
  d.tw.forEach(function(x){ const t = x.type; counts[t] = (counts[t]||0)+1; });
  typeBox.innerHTML = '<button class="chip' + (ui.type===''?' active':'') + '" data-type="">全部<span class="cnt">' + d.tw.length + '</span></button>' +
    TYPES.map(function(t){
      return '<button class="chip' + (ui.type===t?' active':'') + '" data-type="'+t+'">'+t+
        '<span class="cnt">'+(counts[t]||0)+'</span></button>';
    }).join('');
  $$('#typeFilters .chip').forEach(function(b){
    b.onclick = function(){ ui.type = b.dataset.type; renderCatalog(); };
  });

  /* 极化 / 乱舞 / 等级 各档位的振数，按当前全图鉴实时统计 */
  const os = openSet();
  let kw = 0, pu = 0, na = 0, wait = 0, maxR = 0, underR = 0, ge = 0, lt = 0, geMax = 0, owned = 0;
  d.tw.forEach(function(x){
    if(Number(x.own) !== 0) owned++;
    if(Number(x.k) === 1) kw++; else pu++;
    const op = os.has(baseOf(x.no));
    if(!op) na++;
    if(op && Number(x.k) !== 1) wait++;
    if(Number(x.r) === RB_MAX()) maxR++; else underR++;
    const pl = polarLvOf(x);
    if(pl >= 100) ge++; else lt++;
    if(pl >= POL_MAX()) geMax++;
  });
  const total = d.tw.length;
  /* 「极 N」快捷档跟着全服上限走，上限改了标签也跟着变 */
  const lvMaxLbl = $('#lvMaxLbl'); if(lvMaxLbl) lvMaxLbl.textContent = POL_MAX();
  const geMaxChip = $('#levelFilters .chip[data-lv="geMax"]');
  if(geMaxChip) geMaxChip.setAttribute('title', '极化等级达到上限 极 ' + POL_MAX() + '（满级），普刀按折算极化等级比较');

  $$('#ownFilters .chip[data-own]').forEach(function(b){
    b.classList.toggle('active', b.dataset.own === ui.own);
    const map = {'':total, '1':owned, '0':total - owned};
    setChipCount(b, map[b.dataset.own] || 0);
  });
  $$('#kiwameFilters .chip[data-kw]').forEach(function(b){
    b.classList.toggle('active', b.dataset.kw === ui.kiwame);
    const map = {'':total, '1':kw, '0':pu, 'na':na, 'open':wait};
    setChipCount(b, map[b.dataset.kw] || 0);
  });
  $$('#ranbuFilters .chip[data-r]').forEach(function(b){
    b.classList.toggle('active', b.dataset.r === ui.ranbu);
    const map = {'':total, '10':maxR, 'under':underR};
    setChipCount(b, map[b.dataset.r] || 0);
  });
  $$('#levelFilters .chip[data-lv]').forEach(function(b){
    const lv = b.dataset.lv;
    /* 自定义区间生效时，等级这一排 chip 都不高亮 */
    b.classList.toggle('active', ui.level !== 'custom' && lv === ui.level);
    const map = {'':total, 'ge100':ge, 'lt100':lt, 'geMax':geMax};
    setChipCount(b, map[lv] || 0);
  });
  /* 自定义等级输入：回显状态 + 高亮 + 匹配数提示 */
  const mi = $('#lvMin'), ma = $('#lvMax'), custRow = $('#levelCustomRow'), custHint = $('#lvCustomHint');
  if(mi){ if(document.activeElement !== mi) mi.value = ui.lvMin; mi.classList.toggle('on', ui.level === 'custom' && ui.lvMin !== ''); }
  if(ma){ if(document.activeElement !== ma) ma.value = ui.lvMax; ma.classList.toggle('on', ui.level === 'custom' && ui.lvMax !== ''); }
  if(custRow) custRow.classList.toggle('active', ui.level === 'custom');
  if(custHint){
    if(ui.level === 'custom'){
      const hit = d.tw.filter(function(x){
        const pl = polarLvOf(x);
        if(ui.lvMin !== '' && pl < (Number(ui.lvMin) || 0)) return false;
        if(ui.lvMax !== '' && pl > (Number(ui.lvMax) || 0)) return false;
        return true;
      }).length;
      custHint.textContent = '匹配 ' + hit + ' 振 · 普刀按折算极化等级比较';
    }else{
      custHint.textContent = '按极化等级筛 · 普刀折算后比较';
    }
  }
  renderFilterBar();
}

function cardHTML(x){
  const long = x.name.length > 6;
  const open = isOpen(baseOf(x.no));              // 该刀是否已开放极化
  const draft = ui.edit[x.no];
  const editing = !!draft;
  const v = editing ? draft : x;
  const favOrder = ui.favOrder || [];
  const favRank = favOrder.indexOf(x.no);   // 在置顶序列中的位置（仅置顶卡片 >= 0）
  const favCount = favOrder.length;
  const srcTxt = (v.src || '').trim();
  /* 普刀即使没填经验，只要等级 >1 也能按该等级最低经验算到 Lv199 的距离 */
  const showEst = v.k === 1 || expIsSet(v.exp) || Number(v.lv) > 1;
  const fl = clampNum(v.fl, 0, 6, 0);
  const r = clampNum(v.r, 1, RB_MAX(), 1);
  const rp = clampNum(v.rp, 0, ranbuNeed(fl, r) || 999, 0);
  const needNext = ranbuNeed(fl, r);
  const remain = ranbuRemain(fl, r, rp);
  const owned = Number(v.own) !== 0;
  const fav = Number(x.fav) === 1;

  const head = '<div class="card-top">' +
      '<span class="card-lead">' +
        (fav && ui.favSort ? '<span class="fav-movers">' +
                '<button class="fav-move fav-top" data-act="favtop" data-no="' + x.no + '"' +
                  (favRank <= 0 ? ' disabled' : '') +
                  ' title="一键置顶：直接移到最前面" aria-label="一键置顶">⇈</button>' +
                '<button class="fav-move" data-act="favup" data-no="' + x.no + '"' +
                  (favRank <= 0 ? ' disabled' : '') +
                  ' title="上移一位" aria-label="上移一位">▲</button>' +
                '<button class="fav-move" data-act="favdown" data-no="' + x.no + '"' +
                  (favRank < 0 || favRank >= favCount - 1 ? ' disabled' : '') +
                  ' title="下移一位" aria-label="下移一位">▼</button>' +
              '</span>' : '') +
        '<button class="fav-btn' + (fav ? ' on' : '') + '" data-act="fav" data-no="' + x.no + '"' +
          ' title="' + (fav ? (ui.favSort ? '取消置顶' : '取消置顶 · 点上方「调整置顶顺序」可排序') : '收藏置顶（可多振）') + '"' +
          ' aria-label="' + (fav ? '取消置顶' : '收藏置顶') + '" aria-pressed="' + (fav ? 'true' : 'false') + '">★</button>' +
        '<span class="card-id">No.'+padNo(x.no)+'</span>' +
      '</span>' +
      '<span class="tag-wrap">' +
        (owned ? '' : '<span class="own-tag" title="还没拿到这振">未拥有</span>') +
        /* 只读态已拥有的刀：右上角放个小 ⧉，一键开多号机（带二次确认防误触） */
        (!editing && owned ? '<button class="clone-tag" data-act="clone" data-no="' + x.no +
          '" title="再开一振同名的刀（' + padNo(baseOf(x.no)) + '-2 等，Lv1 全新进度）" aria-label="新建多号机">⧉</button>' : '') +
        '<span class="fl-tag" title="初始花数（可在修改里改）">' + (fl ? fl + '花' : '—') + '</span>' +
        '<span class="type-tag">'+esc(v.type)+'</span>' +
        /* 编辑态：固定/删除收进右上角标签区当小角标，把吸顶操作栏让给取消/保存 */
        (editing ? (isTplSword(x.no)
          ? '<span class="card-del-na" title="内置刀帐的刀固定在图鉴里，不能删除">固定</span>'
          : (rosterLocked()
              ? '<button class="card-del locked" data-act="dellocked" title="刀账已锁定，先在顶部解锁才能删除">🔒</button>'
              : '<button class="card-del" data-act="del" title="从图鉴里删掉这振">🗑</button>')) : '') +
      '</span>' +
    '</div>' +
    '<div class="card-name'+(long?' long':'')+'">'+esc(v.name)+'</div>' +
    (!editing && (v.note || '').trim()
      ? '<div class="card-note" title="'+esc(v.note)+'">'+esc(v.note)+'</div>' : '');

  if(!editing){
    /* 乱舞这一栏直接给「乱舞 n→n+1」和剩余数量，不再显示 x/y 进度 */
    const rbLeft = Math.max(0, (needNext || 0) - rp);
    const rbLine = (r >= RB_MAX())
      ? '<span>乱舞</span><b title="已乱舞 MAX">' + RB_MAX() + '</b>'
      : (!fl
          ? '<span>乱舞</span><b title="花数未设，算不出升乱舞 ' + (r+1) + ' 要几把">' + r + '</b>'
          : '<span title="当前乱舞 ' + r + '，下一级是 ' + (r+1) + '">乱舞 ' + r + '→' + (r+1) + '</span>' +
            '<b class="rb-need" title="升乱舞 ' + (r+1) + ' 共需 ' + (needNext || '?') +
            ' 把，已喂 ' + rp + ' 把，还差 ' + rbLeft + ' 把">还差 ' + rbLeft + ' 把</b>');
    return '<div class="card' + (v.k===1?' kw':'') + (owned?'':' unowned') + (fav?' fav':'') + '" data-no="'+x.no+'">' + head +
      '<div class="ro">' +
        '<span>极化</span><b class="'+(v.k===1?'k-on':'')+'">'+(v.k===1?'极':'普') +
          (open ? '' : '<i class="na-tag">未开放</i>')+'</b>' +
        rbLine +
        '<span title="从当前乱舞喂到 10 还需多少把">满乱舞</span><b class="rb-need">' +
          (!fl ? '先设花数' : (r >= RB_MAX() ? '已满' : '还差 ' + remain + ' 把')) + '</b>' +
        '<span>等级</span><b>Lv '+v.lv+'</b>' +
        (v.k===1
          ? '<span>极化经验</span><b class="ro-exp" title="'+esc(expTitle(v))+'">'+fmtNum(expShown(v))+'</b>'
          : '<span title="'+esc(puTotalTitle(v))+'">距极'+POL_MAX()+'</span><b class="ro-exp" title="'+esc(puTotalTitle(v))+'">'+
              (puLeftExp(v) ? fmtNum(puLeftExp(v)) : '已满')+'</b>') +
        '<span>获取方式</span><b class="ro-src" title="'+esc(srcTxt)+'">'+(srcTxt?esc(srcTxt):'—')+'</b>' +
      '</div>' +
      (showEst ? estHTML(v.type, v.exp, v.fl, {k:v.k, lv:v.lv}) : '') +
      '<div class="card-actions">' +
        '<button class="card-btn" data-act="edit">✎ 修改</button>' +
      '</div>' +
    '</div>';
  }

  const opts = [];
  for(let i=1;i<=RB_MAX();i++){
    opts.push('<option value="'+i+'"'+(r===i?' selected':'')+'>'+i+'</option>');
  }
  const flOpts = ['<option value="0"'+(fl===0?' selected':'')+'>未知</option>']
    .concat([1,2,3,4,5,6].map(function(f){
      return '<option value="'+f+'"'+(fl===f?' selected':'')+'>'+f+' 花</option>';
    })).join('');
  const typeOpts = TYPES.map(function(t){
    return '<option value="'+t+'"'+(v.type===t?' selected':'')+'>'+t+'</option>';
  }).join('');
  const nameLock = isTplSword(x.no);
  /* 刀种 / 花数来自全服模板：模板里有的刀一律只读；纯本地新增的刀不受限 */
  const tplLock = !!tplRowByNo(x.no);
  const flTxt = fl ? (fl + ' 花') : '未知';
  /* 全服统一的说明并进刀种标签，不再单独占一行 */
  const lockTip = tplLock ? (nameLock ? '刀名、刀种、花数全服统一' : '刀种、花数全服统一') : '';
  const typeHTML = tplLock
    ? '<label class="fld ro"><span title="' + esc(lockTip) + '，不能修改">刀种·统一</span>' +
        '<input type="text" value="' + esc(v.type) + '" readonly title="' + esc(lockTip) + '"></label>'
    : '<label class="fld"><span>刀种</span><select data-no="'+x.no+'" data-f="type">'+typeOpts+'</select></label>';
  return '<div class="card kw-edit' + (v.k===1?' kw':'') + (owned?'':' unowned') + (fav?' fav':'') + ' editing" data-no="'+x.no+'">' + head +
    /* 操作栏置顶并吸顶：点「修改」进来就能取消 / 保存，往下填也不用划回底部 */
    '<div class="card-actions card-actionbar">' +
      '<button class="card-btn ghost" data-act="cancel">取消</button>' +
      '<button class="card-btn primary" data-act="save">保存</button>' +
    '</div>' +
    '<div class="card-ctrl">' +
      '<div class="seg" data-no="'+x.no+'">' +
        (open
          ? '<button class="seg-b'+(v.k===1?' active':'')+'" data-k="1" title="已极化">极</button>'
          : '<button class="seg-b locked" data-k="1" disabled title="该刀尚未开放极化">极</button>') +
        '<button class="seg-b'+(v.k===0?' active':'')+'" data-k="0" title="未极化">普</button>' +
      '</div>' +
      /* 花数在右上角 fl-tag 已显示；模板刀只读、下面不再重复（自定义刀保留编辑入口，否则没地方改） */
      (tplLock
        ? ''
        : '<label class="mini-sel">花数<select data-no="'+x.no+'" data-f="fl">'+flOpts+'</select></label>') +
      '<label class="mini-sel">状态<select data-no="'+x.no+'" data-f="own">' +
        '<option value="1"'+(owned?' selected':'')+'>已拥有</option>' +
        '<option value="0"'+(!owned?' selected':'')+'>未拥有</option>' +
      '</select></label>' +
    '</div>' +
    (open ? '' : '<div class="lock-tip">该刀尚未开放极化 · 名单由全服模板统一维护（⚙ 极化开放 可查看）</div>') +
    /* 内置刀的刀种在右上角 type-tag 已显示且只读，下面不再重复；自定义刀仍需刀种下拉才能改 */
    (nameLock
      ? ''
      : '<div class="card-grid2 name-row">' +
          '<label class="fld"><span>名称</span>' +
            '<input type="text" maxlength="20" data-no="'+x.no+'" data-f="name" value="'+esc(v.name)+'" placeholder="刀剑名称"></label>' +
          typeHTML +
        '</div>') +
    /* 等级放在乱舞前面（V3.81） */
    '<div class="fld"><span>等级</span>' +
      '<div class="num-step">' +
        '<button type="button" class="num-sbtn" data-act="lvstep" data-d="-1" title="等级 −1">−</button>' +
        '<input type="number" min="1" max="'+(v.k===1?POL_MAX():99)+'" step="1" inputmode="numeric" ' +
          'title="'+(v.k===1?'极化刀上限 '+POL_MAX():'普刀上限 99')+'" data-no="'+x.no+'" data-f="lv" value="'+v.lv+'">' +
        '<button type="button" class="num-sbtn" data-act="lvstep" data-d="1" title="等级 +1">+</button>' +
      '</div>' +
    '</div>' +
    /* 乱舞已满级（10）：等级本身就是终点，不再显示「满级共需 X 把」，下拉占满整行 */
    '<div class="card-grid2" data-rb-row="1"' + (r >= RB_MAX() ? ' style="grid-template-columns:1fr"' : '') + '>' +
      '<label class="fld"><span>乱舞</span><select data-no="'+x.no+'" data-f="r">'+opts.join('')+'</select></label>' +
      '<div class="fld" data-rp-wrap="1"' + (r >= RB_MAX() ? ' style="display:none"' : '') + '>' +
        '<span data-rp-label="1" title="填还差几把才能升到下一级乱舞；填 0 表示下一把就升">升乱舞 ' + (r+1) + ' 还需</span>' +
        '<div class="num-step">' +
          '<button type="button" class="num-sbtn" data-act="rbstep" data-d="1" title="多算一把">+</button>' +
          '<input type="number" min="0" max="' + (needNext || 0) + '" step="1" inputmode="numeric" data-no="'+x.no+'" data-f="rp" value="' +
          Math.max(0, (needNext || 0) - rp) + '">' +
          '<button type="button" class="num-sbtn" data-act="rbstep" data-d="-1" title="少算一把">−</button>' +
        '</div>' +
        '<div class="num-quick">' +
          '<button type="button" data-act="rbquick" data-v="0">一键喂满（下一把就升级）</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="rb-tip" data-rbtip="1"' + (r >= RB_MAX() ? ' style="display:none"' : '') + '>' + ranbuTipHTML(fl, r, rp) + '</div>' +
    '<div class="fld"><span title="'+esc(expTitle(v))+'">'+(v.k===1?'极化经验':'普刀累计')+'</span>' +
      '<input type="number" min="0" max="999999999" step="any" data-no="'+x.no+'" data-f="exp" value="'+v.exp+'"' +
        ' placeholder="'+(v.k===1?'填极化经验':'填普刀累计经验')+'"></div>' +
    '<div data-pre="1">' + (showEst ? estHTML(v.type, v.exp, v.fl, {k:v.k, lv:v.lv, no:x.no, editable:true}) : '') + '</div>' +
    '<label class="fld"><span title="只给自己记，改了会保存下来；全服模板同步时不会覆盖">获取方式（自己记）</span><input type="text" maxlength="24" data-no="'+x.no+'" data-f="src" value="'+esc(srcTxt)+'" placeholder="如 7-4王点"></label>' +
    '<label class="fld"><span title="只给自己看的标注，不进全服模板，可点卡片名下方查看">备注（自己记）</span><input type="text" maxlength="60" data-no="'+x.no+'" data-f="note" value="'+esc(v.note || '')+'" placeholder="如 主力队 / 待练 / 等材料"></label>' +
  '</div>';
}

/* 编辑态里的乱舞提示 */
function ranbuTipHTML(fl, r, rp){
  if(!fl) return '<b>先选「花数」</b>，才能按花数算出乱舞各级要喂多少把';
  if(r >= RB_MAX()) return '';   /* 乱舞 10 就是终点，不再提「满级共需多少把」 */
  const n = ranbuNeed(fl, r);
  const fed = Number(rp) || 0;
  const left = Math.max(0, n - fed);
  const over = fed >= n;
  return '升乱舞 ' + (r+1) + ' 还差 <b>' + left + '</b> 把（本级共需 ' + n + ' 把，已喂 ' + fed + ' 把）' +
    (r < 9 ? ' · 至乱舞 10 还差 <b>' + ranbuRemain(fl, r, fed) + '</b> 把' : '') +
    (over ? ' · 本级已喂满，保存后自动进到乱舞 ' + Math.min(10, r+1) : '');
}

function repaintCard(no){
  const el = document.querySelector('#grid .card[data-no="'+no+'"]');
  if(!el) return;
  const row = rowOf(no);
  if(!row) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = cardHTML(row);
  el.parentNode.replaceChild(tmp.firstChild, el);
}

/* 编辑结束（保存/取消）后，把这一把刀的卡片顶端对齐到视口顶部——视线始终落在刚操作的那振上。
   之前只在「整张不在视口」时才滚，刀在屏幕中下方就停在半路、看着像没定位；现在无条件顶端对齐。
   即时跳转 + 下一帧兜底，避开手机端 smooth 偶发不到位；卡片重绘后重新取元素，位置才准。 */
function focusCard(no){
  const card = document.querySelector('#grid .card[data-no="' + no + '"]');
  if(!card) return;
  const scroll = function(){
    const r = card.getBoundingClientRect();
    const top = Math.max(0, Math.round(window.pageYOffset + r.top - 12));
    try{ window.scrollTo({top: top, behavior:'auto'}); }catch(e){ window.scrollTo(0, top); }
  };
  scroll();
  requestAnimationFrame(scroll);
}

/* 把一个控件当前的值校验后写进 draft */
function readField(o, el){
  const f = el.dataset.f;
  if(f === 'r'){
    o.r = clampNum(el.value, 1, RB_MAX(), o.r);
    el.value = o.r;
  }else if(f === 'lv'){
    o.lv = clampNum(el.value, 1, o.k === 1 ? POL_MAX() : 99, o.lv);
    el.value = o.lv;
  }else if(f === 'exp'){
    o.exp = clampFloat(el.value, 0, RES_MAX, o.exp);
    el.value = o.exp;
  }else if(f === 'src'){
    o.src = (el.value || '').trim().slice(0, 24);
    el.value = o.src;
  }else if(f === 'note'){
    o.note = (el.value || '').trim().slice(0, 60);
    el.value = o.note;
  }else if(f === 'name'){
    o.name = (el.value || '').trim().slice(0, 20);
  }else if(f === 'type'){
    if(TYPES.indexOf(el.value) >= 0) o.type = el.value;
  }else if(f === 'fl'){
    o.fl = clampNum(el.value, 0, 6, o.fl || 0);
    el.value = o.fl;
  }else if(f === 'own'){
    o.own = Number(el.value) === 0 ? 0 : 1;
  }else if(f === 'rp'){
    /* 输入框填的是「还差几把」（剩余），内部仍存已喂数 rp */
    const cap = ranbuNeed(o.fl, o.r) || 0;
    const left = clampNum(el.value, 0, Math.max(0, cap), Math.max(0, cap - (o.rp || 0)));
    o.rp = Math.max(0, cap - left);
    el.value = Math.max(0, cap - o.rp);
  }
  return o;
}

/* 编辑态：花数 / 乱舞 / 进度 变化后刷新提示与上限 */
function refreshRanbu(card, draft){
  if(!card) return;
  if(draft.r >= RB_MAX()) draft.rp = 0;
  const cap = ranbuNeed(draft.fl, draft.r);
  if(draft.rp > cap) draft.rp = cap;
  const isMax = draft.r >= RB_MAX();
  const inp = card.querySelector('[data-f="rp"]');
  if(inp){
    inp.value = Math.max(0, (cap || 0) - draft.rp);               /* 显示「还差几把」 */
    inp.max = String(cap || 0);
    inp.disabled = false;
    const lb = card.querySelector('[data-rp-label="1"]');
    if(lb){
      lb.textContent = '升乱舞 ' + (draft.r + 1) + ' 还需';
      lb.title = '填还差几把才能升到下一级乱舞；填 0 表示下一把就升';
    }
  }
  /* 满级：整格「还需」隐藏，乱舞下拉占满整行；改回非满级再恢复 */
  const rpWrap = card.querySelector('[data-rp-wrap="1"]');
  if(rpWrap) rpWrap.style.display = isMax ? 'none' : '';
  const rbRow = card.querySelector('[data-rb-row="1"]');
  if(rbRow) rbRow.style.gridTemplateColumns = isMax ? '1fr' : '';
  const tip = card.querySelector('[data-rbtip="1"]');
  if(tip){
    tip.innerHTML = ranbuTipHTML(draft.fl, draft.r, draft.rp);
    tip.style.display = isMax ? 'none' : '';
  }
}

/* 收藏置顶：可以同时置顶多振；收藏时间决定先后，先收藏的排前面 */
function toggleFav(no){
  const d = curData();
  if(!d) return;
  const row = d.tw.filter(function(x){ return String(x.no) === String(no); })[0];
  if(!row) return;
  const on = Number(row.fav) !== 1;
  row.fav = on ? 1 : 0;
  /* 同一毫秒内连点两振时 +1ms，保证先后不会并列 */
  row.favAt = on ? Math.max(Date.now(), favStampMax(d) + 1) : 0;
  save();
  renderCatalog();
  toast(on ? '⭐ 已置顶「' + row.name + '」' : '已取消置顶「' + row.name + '」');
}
function favStampMax(d){
  return (d.tw || []).reduce(function(m,x){
    return Number(x.fav) === 1 ? Math.max(m, Number(x.favAt) || 0) : m;
  }, 0);
}
/* 置顶卡片上移 / 下移一位：和相邻置顶交换，一步到位。
   dir = -1 上移，dir = +1 下移。交换后整段重排 favAt，避免时间并列导致顺序不稳。 */
function shiftFav(no, dir){
  const d = curData();
  if(!d) return false;
  const favs = d.tw.filter(function(x){ return Number(x.fav) === 1; })
                  .sort(function(a,b){ return (Number(a.favAt)||0) - (Number(b.favAt)||0); });
  const i = favs.findIndex(function(x){ return String(x.no) === String(no); });
  const j = i + dir;
  if(i < 0 || j < 0 || j >= favs.length) return false;
  const tmp = favs[i]; favs[i] = favs[j]; favs[j] = tmp;
  const base = Math.min.apply(null, favs.map(function(x){ return Number(x.favAt) || 0; })) || 1;
  favs.forEach(function(row, k){ row.favAt = base + k; });
  save();
  renderCatalog();
  return true;
}
/* 一键置顶：把这振直接挪到置顶序列最前，不用连点 ▲。
   ts 全段重排，和 shiftFav 同一套排序口径，避免并列。 */
function topFav(no){
  const d = curData();
  if(!d) return false;
  const favs = d.tw.filter(function(x){ return Number(x.fav) === 1; })
                  .sort(function(a,b){ return (Number(a.favAt)||0) - (Number(b.favAt)||0); });
  const i = favs.findIndex(function(x){ return String(x.no) === String(no); });
  if(i <= 0) return false;                       // 不在置顶里，或本来就在最前
  const row = favs.splice(i, 1)[0];
  favs.unshift(row);
  const base = Math.min.apply(null, favs.map(function(x){ return Number(x.favAt) || 0; })) || 1;
  favs.forEach(function(r, k){ r.favAt = base + k; });
  save();
  renderCatalog();
  return true;
}

function startEdit(no){
  const row = rowOf(no);
  if(!row) return;
  ui.edit[no] = {name:row.name, type:row.type, k:row.k, r:row.r, rp:row.rp || 0, fl:row.fl || 0, lv:row.lv, exp:row.exp, src:row.src || '', note:row.note || '', own:(Number(row.own)===0?0:1)};
  repaintCard(no);
  const card = document.querySelector('#grid .card[data-no="'+no+'"]');
  if(card){
    /* 编辑态比只读态高得多（字段/预估全展开）。旧逻辑按展开「前」的位置决定滚不滚，
       卡片停在半屏时展开、底部（含取消/保存）就落到屏幕外，看着像没显示完整——
       二号机尤甚。改为展开后无条件把这张卡顶端对齐视口顶部，跟保存/取消回位一致；
       focusCard 即时 + 下一帧兜底，避开手机端 smooth 偶发不到位。 */
    focusCard(no);
    const first = card.querySelector('.seg-b');
    if(first) first.focus({preventScroll:true});
  }
}

function cancelEdit(no){
  delete ui.edit[no];
  repaintCard(no);
  focusCard(no);            // 取消也一样：卡片收回原尺寸后别把人甩出去
}

/* 编辑态里改经验/刀种/极化时，实时刷新「极化后预估」 */
function refreshEstimate(card, draft){
  if(!card) return;
  const box = card.querySelector('[data-pre="1"]');
  if(!box) return;
  const show = draft.k === 1 || expIsSet(draft.exp) || Number(draft.lv) > 1;
  box.innerHTML = show
    ? estHTML(draft.type, draft.exp, draft.fl,
        {k:draft.k, lv:draft.lv, no:Number(card.getAttribute('data-no')), editable:true})
    : '';
}

function commitEdit(no){
  const d = curData();
  const row = rowOf(no);
  if(!d || !row) return;
  const draft = ui.edit[no] || {name:row.name, type:row.type, k:row.k, r:row.r, rp:row.rp || 0, fl:row.fl || 0, lv:row.lv, exp:row.exp, src:row.src || '', note:row.note || '', own:(Number(row.own)===0?0:1)};
  const card = document.querySelector('#grid .card[data-no="'+no+'"]');
  if(card){
    const els = card.querySelectorAll('[data-f]');
    Array.prototype.forEach.call(els, function(el){ readField(draft, el); });
  }
  /* 刀帐内的刀名锁定：就算绕过只读改了值，也一律以全服刀帐为准；
     刀种 / 花数同理，模板里有的刀不接受本地改动 */
  const trow = tplRowByNo(no);
  if(trow){
    draft.name = trow.name;
    draft.type = trow.type;
    draft.fl = trow.fl;
  }
  const before = {name:row.name, type:row.type, fl:row.fl || 0, k:row.k, r:row.r, rp:row.rp || 0, lv:row.lv, exp:row.exp, src:row.src || '', note:row.note || '', own:(Number(row.own)===0?0:1)};
  const kk = draft.k === 1 ? 1 : 0;
  const next = {
    name: String(draft.name || '').trim().slice(0, 20) || row.name,
    type: TYPES.indexOf(draft.type) >= 0 ? draft.type : row.type,
    fl: clampNum(draft.fl, 0, 6, row.fl || 0),
    k: kk,
    r: clampNum(draft.r, 1, RB_MAX(), row.r),
    rp: clampNum(draft.rp, 0, 999, row.rp || 0),
    lv: clampNum(draft.lv, 1, kk === 1 ? POL_MAX() : 99, row.lv),
    exp: clampFloat(draft.exp, 0, RES_MAX, row.exp),
    src: (draft.src || '').trim().slice(0, 24),
    note: (draft.note || '').trim().slice(0, 60),
    own: Number(draft.own) === 0 ? 0 : 1
  };
  /* 已极化且填了经验：等级以经验为准，保存前再校正一次，避免手填等级与经验对不上 */
  if(next.k === 1 && expIsSet(next.exp)){
    next.lv = clampNum(lvFromRawExp(next.type, next.exp, next.fl), 1, POL_MAX(), next.lv);
  }
  /* 进度喂满自动进位，最多到乱舞 10 */
  while(next.r < RB_MAX() && next.rp >= (ranbuNeed(next.fl, next.r) || 0)){
    const need = ranbuNeed(next.fl, next.r);
    if(!need) break;
    next.rp -= need;
    next.r += 1;
  }
  if(next.r >= RB_MAX()){ next.r = RB_MAX(); next.rp = 0; }
  const changes = [];
  /* 乱舞等级和进度合成一条记录：日志里要能看出「乱舞 5→6」和这次一共喂了几把（+N 振） */
  const rbChanged = Number(next.r) !== Number(before.r) || Number(next.rp) !== Number(before.rp);
  if(rbChanged){
    changes.push({
      f:'ranbu', r:before.r, rp:before.rp, r2:next.r, rp2:next.rp,
      n: ranbuNeed(before.fl, before.r) || 0,
      n2: next.r >= RB_MAX() ? 0 : (ranbuNeed(next.fl, next.r) || 0),
      gain: ranbuGainBetween(next.fl, before.r, before.rp, next.r, next.rp)
    });
  }
  Object.keys(LOG_FIELDS).forEach(function(f){
    if(f === 'r' || f === 'rp' || f === 'plv' || f === 'date' || f === 'p199') return;   // 乱舞/极化等级/日期/极199进度都单独算，不走通用比较
    const a = before[f], b = next[f];
    const same = (f === 'src' || f === 'name' || f === 'type' || f === 'note') ? String(a) === String(b) : Number(a) === Number(b);
    if(!same) changes.push({f:f, from:a, to:b});
  });
  /* 普刀只涨了经验、卡面等级没动，但换算出的极化等级升级了 —— 这也算升一级，
     单独记一条，每日统计和变动记录里都能看到「极化等级 35 → 36」 */
  if(before.k === 0 && next.k === 0){
    const pA = polarLvOf(before), pB = polarLvOf(next);
    if(pA !== pB) changes.push({f:'plv', from:pA, to:pB});
  }
  /* 极199进度：这振刀的折算极化等级达成/跌出上限时（不分普极，经验够就算），
     全局达成数 ±1，在日志里补一条「极199进度 X→Y」。此刻 row 还是旧值，先数一遍作为 from；
     Object.assign 后再数一遍作为 to，只有跨过门槛才记。 */
  const p199Before = countMaxed199(d);
  Object.assign(row, next);
  delete ui.edit[no];
  const p199After = countMaxed199(d);
  if(p199After !== p199Before) changes.push({f:'p199', from:p199Before, to:p199After});

  if(changes.length){
    if(!Array.isArray(d.logs)) d.logs = [];
    const onlyRb = changes.length === 1 && changes[0].f === 'ranbu';
    d.logs.unshift({id:uid(), no:no, name:row.name, kind:(onlyRb ? 'ranbu' : 'sword'), changes:changes, ts:Date.now()});
    capLogs(d);
  }
  save();
  if(changes.length){
    renderCatalog();                    // 改完要重算筛选、排序与预估，整屏重画
  }else{
    repaintCard(no);
  }
  focusCard(no);                        // 回到这一把刀的卡片顶部（不是页面顶部）
  renderStats();
  renderFilters();
  renderLogs();
  renderSidebar();
  if(changes.length){
    toast('「' + row.name + '」已保存 · ' + changes.length + ' 处变动\n' + changeToast(changes).join('\n'), false, 4600);
  }else{
    toast('「' + row.name + '」没有改动，未写入日志');
  }
}

/* 批量设置：拥有状态 / 极化 / 乱舞。按当前筛选列出，勾好一次改完，不用一振一振点「修改」 */
const BATCH_MODES = {
  own: {
    title: '批量设置拥有状态',
    get: function(x){ return Number(x.own) === 0 ? 0 : 1; },
    txt: function(v){ return v ? '已拥有' : '未拥有'; },
    opts: [{v:0, text:'设为未拥有'}, {v:1, text:'设为已拥有', primary:true}],
    sub: '只会改状态不同的那些，每振留一条日志。'
  },
  k: {
    title: '批量设置极化状态',
    get: function(x){ return Number(x.k) === 1 ? 1 : 0; },
    txt: function(v){ return v ? '极' : '普'; },
    opts: [{v:0, text:'设为普'}, {v:1, text:'设为极', primary:true}],
    sub: '设为「极」按普刀累计 − 门槛换算极化等级；没开放极化的刀会跳过。'
  },
  r: {
    title: '批量设置乱舞',
    get: function(x){ return clampNum(x.r, 1, RB_MAX(), 1); },
    txt: function(v){ return '乱舞 ' + v; },
    opts: null,
    sub: '选好等级再点「应用」，只改等级 / 进度不同的那些。'
  }
};
function openBatch(mode){
  const d = curData();
  const cfg = BATCH_MODES[mode];
  if(!d || !cfg) return;
  if(!d.tw.length){ toast('这个账号还没有刀剑，先用「＋ 新增刀剑」', true); return; }
  const rows = sortedRows(filteredRows());
  if(!rows.length){ toast('当前筛选下没有刀剑，先放宽筛选', true); return; }
  const items = rows.map(function(x){
    const dim = mode === 'own' && Number(x.own) === 0;
    return '<label class="ob-item">' +
      '<input type="checkbox" class="ob-cb" value="' + x.no + '" checked>' +
      '<span class="ob-no">' + padNo(x.no) + '</span>' +
      '<span class="ob-name">' + esc(x.name) + (Number(x.k) === 1 ? '<i class="ob-k">极</i>' : '') + '</span>' +
      '<span class="ob-st ' + (dim ? 'off' : 'on') + '">' + esc(cfg.txt(cfg.get(x))) + '</span>' +
    '</label>';
  }).join('');
  const setRow = mode === 'r'
    ? '<div class="ob-set">' +
        '<label class="fld"><span>乱舞等级</span><select id="obR">' +
          [10,9,8,7,6,5,4,3,2,1].map(function(n){
            return '<option value="' + n + '">乱舞 ' + n + (n === 10 ? ' · MAX' : '') + '</option>';
          }).join('') +
        '</select></label>' +
        '<label class="ob-chk"><input type="checkbox" id="obRp" checked> 进度清零</label>' +
      '</div>'
    : '';
  const acts = [{text:'取消', cls:'btn', onClick:closeModal}].concat(
    cfg.opts
      ? cfg.opts.map(function(o){
          return {text:o.text, cls:'btn' + (o.primary ? ' primary' : ''),
                  onClick:function(){ applyBatch(mode, o.v); }};
        })
      : [{text:'应用', cls:'btn primary', onClick:function(){
          const sel = $('#obR');
          applyBatch(mode, clampNum(sel && sel.value, 1, RB_MAX(), 10));
        }}]
  );
  openModal({
    title: cfg.title,
    sub: '列表是当前筛选结果（' + rows.length + ' 振），默认全选；' + cfg.sub,
    body: '<div class="ob-tools" id="obTools">' +
        '<button class="btn" data-ob="all">全选</button>' +
        '<button class="btn" data-ob="none">全不选</button>' +
        '<button class="btn" data-ob="inv">反选</button>' +
        '<span class="ob-cnt" id="obCnt"></span>' +
      '</div>' + setRow +
      '<div class="ob-list" id="obList">' + items + '</div>',
    actions: acts
  });
  const list = $('#obList');
  const cnt = $('#obCnt');
  function syncCnt(){
    const all = list.querySelectorAll('.ob-cb');
    let n = 0;
    Array.prototype.forEach.call(all, function(el){ if(el.checked) n++; });
    cnt.textContent = '已选 ' + n + ' / ' + all.length + ' 振';
    cnt.classList.toggle('none', n === 0);
  }
  $$('#obTools button[data-ob]').forEach(function(b){
    b.onclick = function(){
      const boxes = list.querySelectorAll('.ob-cb');
      const how = b.dataset.ob;
      Array.prototype.forEach.call(boxes, function(el){
        if(how === 'all') el.checked = true;
        else if(how === 'none') el.checked = false;
        else el.checked = !el.checked;
      });
      syncCnt();
    };
  });
  list.addEventListener('change', syncCnt);
  syncCnt();
}
/* 切极 / 普时经验和等级怎么跟着变，和卡片上点「极 / 普」完全一套口径 */
function kiwameConvert(row, k){
  const m = expProfile(row.type, row.fl);
  const ded = m ? m.ded : 0;
  if(k === 1){
    const pu = expIsSet(row.exp) ? Math.max(0, Number(row.exp) || 0)
                                 : puCum(clampNum(row.lv, 1, 99, 1));
    const exp = Math.max(0, pu - ded);
    return {exp: exp, lv: clampNum(lvFromRawExp(row.type, exp, row.fl), 1, 199, 1)};
  }
  const exp = expIsSet(row.exp) ? Math.max(0, Number(row.exp) || 0) + ded
                                : puCum(clampNum(row.lv, 1, 99, 1));
  return {exp: exp, lv: clampNum(puLvFromCum(exp), 1, 99, 1)};
}
function applyBatch(mode, val){
  const d = curData();
  const cfg = BATCH_MODES[mode];
  if(!d || !cfg) return;
  const nos = $$('#obList .ob-cb').filter(function(el){ return el.checked; })
    .map(function(el){ return normNo(el.value); }).filter(Boolean);
  if(!nos.length){ toast('先勾选要设置的刀剑', true); return; }
  const clearRp = mode === 'r' && !!($('#obRp') && $('#obRp').checked);
  if(!Array.isArray(d.logs)) d.logs = [];
  let changed = 0, skipped = 0;
  let batchP199 = countMaxed199(d);   /* 批量切极会连续改动全局极199达成数，逐振记进度 */
  nos.forEach(function(no){
    const row = rowOf(no);
    if(!row) return;
    let changes = null;
    if(mode === 'own'){
      const before = Number(row.own) === 0 ? 0 : 1;
      if(before === val) return;
      row.own = val;
      changes = [{f:'own', from:before, to:val}];
    }else if(mode === 'k'){
      const before = Number(row.k) === 1 ? 1 : 0;
      if(before === val) return;
      if(val === 1 && !isOpen(no)){ skipped++; return; }
      const conv = kiwameConvert(row, val);
      const lvA = clampNum(row.lv, 1, 999, 1), expA = Number(row.exp) || 0;
      changes = [{f:'k', from:before, to:val}];
      if(lvA !== conv.lv) changes.push({f:'lv', from:lvA, to:conv.lv});
      if(expA !== conv.exp) changes.push({f:'exp', from:expA, to:conv.exp});
      row.k = val; row.lv = conv.lv; row.exp = conv.exp;
    }else{
      const rA = clampNum(row.r, 1, RB_MAX(), 1), rpA = clampNum(row.rp, 0, 999, 0);
      const rp = clearRp ? 0 : Math.min(rpA, ranbuNeed(row.fl, val) || 0);
      if(rA === val && rpA === rp) return;
      changes = [{f:'ranbu', r:rA, rp:rpA, r2:val, rp2:rp,
                  n: ranbuNeed(row.fl, rA) || 0,
                  n2: val >= RB_MAX() ? 0 : (ranbuNeed(row.fl, val) || 0),
                  gain: ranbuGainBetween(row.fl, rA, rpA, val, rp)}];
      row.r = val; row.rp = rp;
    }
    changed++;
    const nowP199 = countMaxed199(d);
    if(nowP199 !== batchP199){ changes.push({f:'p199', from:batchP199, to:nowP199}); batchP199 = nowP199; }
    d.logs.unshift({id:uid(), no:no, name:row.name,
                    kind:(mode === 'r' ? 'ranbu' : 'sword'), changes:changes, ts:Date.now()});
  });
  capLogs(d);
  if(!changed){
    closeModal();
    toast(skipped
      ? '勾选的 ' + nos.length + ' 振里没有可改的（' + skipped + ' 振还没开放极化）'
      : '勾选的 ' + nos.length + ' 振本来就是这个状态，没有改动');
    return;
  }
  ui.logPage = 1;
  save(); closeModal();
  renderCatalog(); renderFilters(); renderStats(); renderLogs(); renderSidebar();
  let msg = '已把 ' + changed + ' 振设为「' + (mode === 'r' ? '乱舞 ' + val : cfg.txt(val)) + '」';
  if(nos.length > changed) msg += ' · 另 ' + (nos.length - changed) + ' 振本来就是';
  if(skipped) msg += ' · ' + skipped + ' 振未开放极化没动';
  toast(msg);
  /* 批量保存：定位到第一把改动刀的顶部；若它被筛掉看不到，就退回第一把勾选的刀 */
  const firstNo = nos.find(function(n){ const r = rowOf(n); return r && Number(r.own) !== 0; });
  if(firstNo) focusCard(firstNo);
}

/* 删除一振（新增错了，或想清掉不想要的条目） */
/* 刀账锁定：锁定后任何刀都不能删（包括之后新增的）；解锁后恢复。新增始终允许。 */
function rosterLocked(){
  const d = curData();
  return !!(d && d.rosterLock && Number(d.rosterLock.on) === 1);
}
/* 顶部锁定按钮的文案 / 样式跟随当前账号的锁定状态 */
function updateLockBtn(){
  const b = $('#btnRosterLock');
  if(!b) return;
  const d = curData();
  const on = rosterLocked();
  b.textContent = on ? '🔒 刀账已锁定' : '🔓 刀账未锁定';
  b.classList.toggle('lock-on', on);
  b.title = on
    ? ('已锁定 ' + (d.rosterLock.n || d.tw.length) + ' 振 · 点此解锁（解锁后才能删刀）')
    : '锁定后不能删除任何刀剑（新增不受影响），点此锁定';
}
function toggleRosterLock(){
  const d = curData();
  if(!d) { toast('请先新建账号', true); return; }
  const locking = !rosterLocked();
  if(locking){
    openModal({
      title:'🔒 锁定刀账',
      sub:'把当前刀账固定下来，防止误删。',
      body:'<p style="font-size:12px;color:var(--sub);line-height:2;margin:0;">' +
        '锁定后，<b style="color:var(--ink)">任何刀剑都不能删除</b>——包括现在已有的，以及锁定后新增的。' +
        '修改等级 / 经验 / 乱舞、收藏置顶、<b style="color:var(--ink)">新增刀剑</b>都不受影响。<br>' +
        '要删刀时，先在图鉴顶部点「🔓 解锁刀账」即可。</p>',
      actions:[
        {text:'取消', cls:'btn', onClick:closeModal},
        {text:'确认锁定', cls:'btn primary', onClick:function(){
          d.rosterLock = {on:1, at:Date.now(), n:d.tw.length};
          save(); closeModal(); renderCatalog(); renderSidebar();
          toast('🔒 刀账已锁定 · ' + d.tw.length + ' 振已固定');
        }}
      ]
    });
  }else{
    openModal({
      title:'🔓 解锁刀账',
      sub:'解锁后可以删除刀剑了。',
      body:'<p style="font-size:12px;color:var(--sub);line-height:2;margin:0;">' +
        '解锁只是允许删除，不会改动任何数据。这 ' + d.tw.length +
        ' 振刀照旧在；之后仍可再次锁定。</p>',
      actions:[
        {text:'取消', cls:'btn', onClick:closeModal},
        {text:'确认解锁', cls:'btn primary', onClick:function(){
          d.rosterLock = {on:0, at:Date.now(), n:d.tw.length};
          save(); closeModal(); renderCatalog(); renderSidebar();
          toast('🔓 刀账已解锁，现在可以删除刀剑了');
        }}
      ]
    });
  }
}
/* 多号机快捷角标：开一振同名的刀（003 → 003-2 → 003-3…），Lv1 全新数据、跟主刀各自独立；弹二次确认防误触 */
function cloneSword(no){
  const d = curData();
  const row = rowOf(no);
  if(!d || !row) return;
  if(Number(row.own) === 0){ toast('未拥有的刀不能开多号机', true); return; }
  if(rosterLocked()){
    toast('刀账已锁定，先点顶部「🔓 解锁刀账」才能开多号机', true); return;
  }
  const dupNo = nextSubNo(baseOf(no));
  openModal({
    title:'新建多号机',
    sub:'再开一振「' + esc(row.name) + '」（No.' + padNo(dupNo) + '）。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;line-height:1.8;">新开的是 <b>Lv1、无经验、乱舞1</b> 的全新一振，和主刀各自独立记录。编号自动排成 <b>' + padNo(dupNo) + '</b>。<br>要直接设等级 / 经验，请用右上角 <b>＋ 新增刀剑</b> → 输入这把刀名 → 「新建多号机」。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确认新建', cls:'btn primary', onClick:function(){
        const dd = curData();
        const dup = {no:dupNo, name:row.name, type:row.type, k:0, r:1, rp:0,
                     lv:1, exp:0, src:'', fl:Number(row.fl) || 0, own:1};
        const before = dd.tw.length;
        dd.tw.push(dup);
        dd.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
        pushLog({kind:'new', no:dupNo, name:dup.name,
                 changes:[{f:'roster', from:before, to:dd.tw.length}]});
        save(); closeModal();
        renderStats(); renderFilters(); renderCatalog(); renderSidebar(); renderLogs();
        showSwordAfterAdd(dupNo);
        toast('已新建「' + dup.name + '」的多号机 No.' + padNo(dupNo) + '（Lv1 · 全新进度）');
      }}
    ]
  });
}
function deleteSword(no){
  const d = curData();
  const row = rowOf(no);
  if(!d || !row) return;
  if(isTplSword(no)){ toast('内置刀帐的刀不能删除', true); return; }
  if(rosterLocked()){
    toast('刀账已锁定，先点顶部「🔓 解锁刀账」才能删除', true);
    return;
  }
  openModal({
    title:'删除刀剑',
    sub:'会从当前账号的图鉴里移除「' + row.name + '」（No.' + padNo(no) + '）。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;">它的极化、等级等数据会一起删除，变动记录不受影响。此操作无法撤销。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确认删除', cls:'btn primary', onClick:function(){
        const before = d.tw.length;
        d.tw = d.tw.filter(function(x){ return String(x.no) !== String(no); });
        delete ui.edit[no];
        pushLog({kind:'del', no:no, name:row.name,
                 changes:[{f:'roster', from:before, to:d.tw.length}]});
        save(); closeModal(); renderStats(); renderFilters(); renderCatalog(); renderSidebar();
        toast('「' + row.name + '」已删除 · 刀帐 ' + before + '→' + d.tw.length);
      }}
    ]
  });
}

/* 一键补全：图鉴里还没设花数的，按内置刀帐填上 */
function fillFlowerAll(){
  const d = curData();
  if(!d) return;
  const miss = d.tw.filter(function(x){
    return !(Number(x.fl) > 0) && FLOWER[baseOf(x.no) - 1];
  });
  if(!miss.length){ toast(d.tw.length ? '图鉴里的刀都有花数了 🌸' : '图鉴里还没有刀，先新增一振吧'); return; }
  const sample = miss.slice(0, 6).map(function(x){
    return '「' + x.name + '」' + FLOWER[baseOf(x.no) - 1] + '花';
  }).join('、');
  openModal({
    title:'🌸 补全花数',
    sub:'图鉴里有 ' + miss.length + ' 振还没设花数，按刀帐补上以后，乱舞进度和活动统计才算得准。',
    body:'<p style="margin:0;font-size:12px;line-height:1.95;color:var(--sub);">会补：' + esc(sample) +
         (miss.length > 6 ? ' 等 ' + miss.length + ' 振' : '') +
         '<br>已经填过的不动（包括你自己改过的花数）。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'补全 ' + miss.length + ' 振', cls:'btn primary', onClick:function(){
        miss.forEach(function(x){ x.fl = FLOWER[baseOf(x.no) - 1]; });
        save(); closeModal();
        renderCatalog(); renderStats(); renderFilters(); renderSidebar();
        toast('已按刀帐补全 ' + miss.length + ' 振的花数');
      }}
    ]
  });
}

/* 空账号：一键铺开完整刀帐（以全服模板为准，当前 131 振；只有编号/名称/刀种/花数，进度留空） */
function fillBaseRoster(){
  const d = curData();
  if(!d) return;
  if(d.tw.length){ toast('图鉴里已经有刀了，直接用「＋ 新增刀剑」补就行'); return; }
  const total = TPL_BUILTIN.length;
  openModal({
    title:'📋 填入 ' + total + ' 振刀帐',
    sub:'从头开始也可以先把整本刀帐铺好，再一把把填自己的进度。',
    body:'<p style="margin:0;font-size:12px;line-height:1.95;color:var(--sub);">' +
         '只会填<b>编号、名称、刀种、花数</b>；<b>全部先标成「未拥有」</b>，拿到哪振就在卡片里把状态改成已拥有。' +
         '极化按「普」、乱舞 1、等级 Lv 1、总经验 0，之后按自己实际情况改；极化开放名单一并恢复（90 振）。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'填入 ' + total + ' 振', cls:'btn primary', onClick:function(){
        d.tw = seedTw().map(function(x){
          return {no:x.no, name:x.name, type:x.type, k:0, r:1, lv:1, exp:0, src:'', fl:x.fl, rp:0, own:0};
        });
        d.open = seedOpen();
        save(); closeModal(); renderAll();
        toast('已填入 ' + d.tw.length + ' 振刀帐（都标为未拥有），拿到哪振就改成已拥有');
      }}
    ]
  });
}

/* 新增一振：编号自动排在最后 */
/* 检索池 = 内置刀帐 + 图鉴里后来增补的刀。编号以内置刀帐为准，增补的追加在后面。
   新增弹窗的提示、候选列表、按名/按号命中都用这一份，避免「刚加的刀搜不到」。 */
/* 模板里按编号取一行（编号 / 名称 / 刀种 / 花数，全服一致） */
function tplRowByNo(no){
  const n = Number(no) || 0;
  const rows = (typeof TPL !== 'undefined' && TPL && Array.isArray(TPL.rows) && TPL.rows.length) ? TPL.rows : TPL_BUILTIN;
  for(let i = 0; i < rows.length; i++){ if(Number(rows[i].no) === n) return rows[i]; }
  return null;
}
/* 这振是不是「刀帐内」的刀（刀名全服统一，不能自己改） */
function isTplSword(no){
  const n = Number(no) || 0;
  return !!tplRowByNo(n) || !!TPL_BUILTIN_BY_NO[n];
}
function rosterPool(){
  const d = curData();
  const rows = (typeof TPL !== 'undefined' && TPL && Array.isArray(TPL.rows) && TPL.rows.length) ? TPL.rows : TPL_BUILTIN;
  const out = rows.map(function(t){
    const r = RAW_BY_NO[t.no];
    return {no:Number(t.no), name:t.name, type:t.type,
            k:r && Number(r.k) === 1 ? 1 : 0,
            fl:Number(t.fl) || FLOWER[t.no-1] || 0, custom:false};
  });
  if(d && Array.isArray(d.tw)){
    const have = {};
    out.forEach(function(r){ have[r.no] = 1; });
    d.tw.forEach(function(x){
      const no = Number(x.no) || 0;
      if(!no || have[no]) return;
      have[no] = 1;
      out.push({no:no, name:String(x.name || ('No.' + no)), type:x.type || '打刀',
                k:Number(x.k) === 1 ? 1 : 0, fl:Number(x.fl) || 0, custom:true});
    });
  }
  out.sort(function(a, b){ return cmpNo(a.no, b.no); });
  return out;
}
function poolByNo(no){
  const n = Number(no) || 0;
  if(n < 1) return null;
  const tpl = tplRowByNo(n);
  if(tpl){
    const r = RAW_BY_NO[n];
    return {no:n, name:tpl.name, type:tpl.type, k:r && Number(r.k) === 1 ? 1 : 0,
            fl:Number(tpl.fl) || 0, custom:false};
  }
  const x = rowOf(n);
  if(!x) return null;
  return {no:n, name:x.name, type:x.type || '打刀', k:Number(x.k) === 1 ? 1 : 0,
          fl:Number(x.fl) || 0, custom:true};
}
/* 花数：内置取自刀帐表，增补的取它自己填的 */
function poolFl(raw){ return raw && raw.fl != null ? (Number(raw.fl) || 0) : 0; }
/* 按编号或名称在检索池里找：填了名称就按名称精确匹配，名称为空才按编号 */
function rawOfInput(no, name){
  const nm = String(name || '').trim();
  if(nm){
    const p = rosterPool();
    /* 内置刀帐优先，其次是后来增补的刀 */
    let hit = p.filter(function(r){ return !r.custom && r.name === nm; })[0];
    if(!hit) hit = p.filter(function(r){ return r.name === nm; })[0];
    return hit || null;
  }
  const n = Number(no);
  if(n >= 1) return poolByNo(n);
  return null;
}
/* ---------- 编号工具：多号机 ----------
   no 是每振刀的唯一标识：主刀 = 数字 3（兼容老数据），分身 = 字符串 "3-2"（2 号机）、"3-3"（3 号机）…。
   基础号（模板编号）用 baseOf 取，分身序号用 subOf 取；显示编号统一走 padNo。 */
/* 编号规范化：数字保留；"3-2"/"003-2" 统一成 "3-2"（基础号去前导零）；非法归 0 */
function normNo(no){
  const s = String(no == null ? '' : no).trim();
  if(/^\d+$/.test(s)) return Number(s);
  const m = /^(\d+)-(\d+)$/.exec(s);
  if(m){ const b = Number(m[1]), sub = Number(m[2]); return (b > 0 && sub > 0) ? String(b) + '-' + sub : 0; }
  return 0;
}
function baseOf(no){                       /* 3 → 3；"3-2" → 3；"003-2" → 3 */
  const s = String(no == null ? '' : no).split('-')[0];
  const n = Number(s);
  return n > 0 ? n : 0;
}
function subOf(no){                        /* 3 → 0；"3-2" → 2 */
  const s = String(no == null ? '' : no);
  const i = s.indexOf('-');
  if(i < 0) return 0;
  const n = Number(s.slice(i + 1));
  return n > 0 ? n : 0;
}
function uidOf(base, sub){                 /* 3,0 → 3；3,2 → "3-2" */
  const b = Number(base) || 0, s = Number(sub) || 0;
  return s > 0 ? String(b) + '-' + s : b;
}
function cmpNo(a, b){                      /* 编号排序：先基础号、再分身序号 */
  const d = baseOf(a) - baseOf(b);
  return d || (subOf(a) - subOf(b));
}
function padNo(no){                        /* 3 → "003"；"3-2" → "003-2" */
  const b = baseOf(no), s = subOf(no);
  return String(b).padStart(3, '0') + (s > 0 ? '-' + s : '');
}
/* 给基础号分配下一个空闲分身号：从 2 起，跳开已被占用的序号 */
function nextSubNo(base){
  const d = curData();
  const b = Number(base) || 0;
  const used = {};
  if(d && Array.isArray(d.tw)) d.tw.forEach(function(x){
    if(baseOf(x.no) === b && subOf(x.no) > 0) used[subOf(x.no)] = 1;
  });
  let s = 2;
  while(used[s]) s++;
  return uidOf(b, s);
}

let aswHit = null;
let aswForceNew = false;

/* 新增 / 改拥有状态后：统计、筛选项、刀帐检索立刻跟上；新刀被筛选挡住就放宽并滚过去 */
function showSwordAfterAdd(no){
  const row = rowOf(no);
  renderStats(); renderFilters(); renderCatalog();
  if(!row) return;
  let relax = false;
  if(ui.own === '1' && Number(row.own) === 0){ ui.own = ''; relax = true; }
  if(ui.own === '0' && Number(row.own) !== 0){ ui.own = ''; relax = true; }
  if(ui.type && ui.type !== row.type){ ui.type = ''; relax = true; }
  /* 新增的刀默认极化未开放，极化档位对不上就先放宽，免得新刀藏在筛掉的列表里 */
  const isKw = Number(row.k) === 1, opened = isOpen(no);
  if(ui.kiwame === '1' && !isKw){ ui.kiwame = ''; relax = true; }
  if(ui.kiwame === '0' && isKw){ ui.kiwame = ''; relax = true; }
  if(ui.kiwame === 'na' && opened){ ui.kiwame = ''; relax = true; }
  if(ui.kiwame === 'open' && (!opened || isKw)){ ui.kiwame = ''; relax = true; }
  if(ui.q && (row.name + ' ' + (row.note || '')).toLowerCase().indexOf(String(ui.q).toLowerCase()) < 0){
    ui.q = '';
    const el = $('#fSearch');
    if(el) el.value = '';
    relax = true;
  }
  if(relax){ renderFilters(); renderCatalog(); }
  const card = document.querySelector('#grid .card[data-no="' + no + '"]');
  if(card && card.scrollIntoView){
    setTimeout(function(){ card.scrollIntoView({block:'center', behavior:'auto'}); }, 80);
  }
}

/* 新增刀剑：先查刀帐模板，命中就反填 / 补回，不重复新增 */
function openAddSword(){
  const d = curData();
  if(!d){ toast('请先新建账号', true); return; }
  const nextNo = d.tw.reduce(function(m,x){ return Math.max(m, Number(x.no)||0); }, 0) + 1;
  const poolN = rosterPool().length;
  aswHit = null;
  aswForceNew = false;
  openModal({
    title:'＋ 新增刀剑 / 多号机',
    sub:'刀剑由<b>全服模板</b>统一维护、更新后自动同步，不用自己加新刀。这里主要用来<b>标记已拥有</b>或<b>新建多号机</b>（003-2 等）；输入编号或名称查刀帐（当前 ' + poolN + ' 振）。',
    body:
      '<div class="asw-hint info" id="aswHint">输入编号或名称查刀帐（当前 ' + poolN +
      ' 振）：已拥有→新建多号机，未拥有→可标记已拥有或新建多号机。</div>' +
      '<div class="add-grid asw-main">' +
        '<label class="fld full"><span>名称</span><input type="text" id="aswName" maxlength="20" placeholder="如 小狐丸（打「小」就会列出刀帐里带小的刀）"></label>' +
        '<label class="fld"><span>编号（可留空，自动排最后）</span><input type="number" id="aswNo" min="1" max="9999" step="1" placeholder="如 003"></label>' +
      '</div>' +
      '<div class="asw-sug" id="aswSug" hidden></div>' +
      '<div class="add-grid" id="aswExtra">' +
        '<label class="fld"><span>刀种</span><select id="aswType">' +
          TYPES.map(function(t){ return '<option value="'+t+'">'+t+'</option>'; }).join('') + '</select></label>' +
        '<label class="fld"><span>花数（乱舞 / 活动用）</span><select id="aswFl">' +
          '<option value="0">未知</option><option value="1">1 花</option><option value="2">2 花</option>' +
          '<option value="3">3 花</option><option value="4">4 花</option><option value="5">5 花</option>' +
          '<option value="6">6 花</option>' +
        '</select></label>' +
        '<label class="fld"><span>极化</span><select id="aswK"><option value="0">普</option><option value="1">极</option></select></label>' +
        '<label class="fld"><span>拥有状态</span><select id="aswOwn"><option value="0" selected>未拥有</option><option value="1">已拥有</option></select></label>' +
        '<label class="fld"><span>乱舞</span><input type="number" id="aswR" min="1" max="'+RB_MAX()+'" step="1" value="1"></label>' +
        '<label class="fld"><span>等级</span><input type="number" id="aswLv" min="1" max="199" step="1" title="普刀上限 99，极化刀上限 199" value="1"></label>' +
        '<label class="fld"><span>极化经验</span><input type="number" id="aswExp" min="0" max="999999999" step="any" value="0" title="普刀填普刀累计经验，极化刀填极化经验；留空按等级算"></label>' +
        '<label class="fld"><span>获取方式</span><input type="text" id="aswSrc" maxlength="24" placeholder="如 8-4王点"></label>' +
        '<label class="fld"><span id="aswRpLbl" title="填还差几把才能升到下一级乱舞；填 0 表示下一把就升">升乱舞 2 还需</span><input type="number" id="aswRp" min="0" max="1" step="1" value="1"></label>' +
      '</div>' +
      '<p class="calc-form-tip">新增的刀默认<b>极化未开放</b>：是否开放由全服刀帐模板统一维护，作者发布后所有账号同步；本次直接填「极」的刀会连开放状态一起记下。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存并入库', cls:'btn primary', onClick:function(){
        const name = ($('#aswName').value || '').trim();
        const raw = rawOfInput($('#aswNo').value, name);

        /* ① 刀帐里有的刀：本体未拥有默认标记拥有；已拥有 / 用户选了「新建多号机」则开分身（003-2 / 003-3…） */
        if(raw){
          const exist = d.tw.filter(function(x){ return x.no === raw.no; })[0];
          if(exist){
            /* 已在图鉴内已拥有，或本次选了「新建多号机」→ 开分身，数据取弹窗里填的 */
            const asDup = (Number(exist.own) !== 0) || (aswHit && aswHit.mode === 'dup');
            if(asDup){
              const dupNo = nextSubNo(baseOf(raw.no));
              const baseOpen = isOpen(raw.no);
              const wantK = Number($('#aswK').value) === 1;
              const kBad = wantK && !baseOpen;             /* 基础号没开放极化，选了极也建不了 */
              const k = wantK && baseOpen ? 1 : 0;
              const r = clampNum($('#aswR').value, 1, RB_MAX(), 1);
              const fl = Number(exist.fl) || poolFl(raw);
              const cap = ranbuNeed(fl, r) || 0;
              const left = clampNum($('#aswRp').value, 0, cap, cap);
              const dup = {
                no:dupNo, name:exist.name, type:exist.type, k:k, r:r,
                rp: Math.max(0, cap - left),
                lv: clampNum($('#aswLv').value, 1, k === 1 ? POL_MAX() : 99, 1),
                exp: clampFloat($('#aswExp').value, 0, RES_MAX, 0),
                src: ($('#aswSrc').value || '').trim().slice(0, 24),
                fl: fl, own: 1
              };
              /* 新建多号机前先确认，防手滑误建（角标 ⧉ 那条路径也有自己的确认） */
              const dupInfo = 'Lv' + dup.lv + ' · 乱舞' + dup.r + (k ? ' · 极' : ' · 普') +
                              (kBad ? '（该刀未开放极化，将按普刀建）' : '');
              closeModal();
              openModal({
                title:'确认新建多号机',
                sub:'再开一振「' + esc(dup.name) + '」（No.' + padNo(dupNo) + '）。',
                body:'<p style="font-size:12px;color:var(--sub);margin:0;line-height:1.8;">' +
                     '新开的是 <b>' + esc(dupInfo) + '</b> 的全新一振，和主刀各自独立记录。<br>' +
                     '建成后如需删除，点卡片「✎ 修改」进编辑态再删（刀账锁定时先解锁）。确认要新建吗？</p>',
                actions:[
                  {text:'取消', cls:'btn', onClick:closeModal},
                  {text:'确认新建', cls:'btn primary', onClick:function(){
                    const dd = curData();
                    const before = dd.tw.length;
                    dd.tw.push(dup);
                    dd.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
                    pushLog({kind:'new', no:dupNo, name:dup.name,
                             changes:[{f:'roster', from:before, to:dd.tw.length}]});
                    save(); closeModal();
                    showSwordAfterAdd(dupNo); renderSidebar(); renderLogs();
                    toast('已新建「' + dup.name + '」的多号机 No.' + padNo(dupNo) + ' · ' + dupInfo);
                  }}
                ]
              });
              return;
            }
            /* 本体未拥有、且没选新建多号机 → 标记为已拥有 */
            exist.own = 1;
            if(!(Number(exist.fl) > 0)) exist.fl = poolFl(raw);
            pushLog({kind:'sword', no:exist.no, name:exist.name,
                     changes:[{f:'own', from:0, to:1}]});
            save(); closeModal();
            showSwordAfterAdd(exist.no); renderSidebar(); renderLogs();
            toast('「' + exist.name + '」已标记为已拥有 · 已记日志');
          }else{
            const row = {no:raw.no, name:raw.name, type:raw.type, k:0, r:1, rp:0,
                         lv:1, exp:0, src:'', fl:poolFl(raw),
                         own: Number($('#aswOwn').value) === 1 ? 1 : 0};
            const before = d.tw.length;
            d.tw.push(row);
            d.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
            if(!Array.isArray(d.open)) d.open = [];
            if(raw.k === 1 && d.open.indexOf(raw.no) < 0) d.open.push(raw.no);
            pushLog({kind:'new', no:row.no, name:row.name,
                     changes:[{f:'roster', from:before, to:d.tw.length}]});
            save(); closeModal();
            showSwordAfterAdd(row.no); renderSidebar();
            toast('「' + row.name + '」已按刀帐补回图鉴（No.' + padNo(row.no) + '）· ' +
                  (row.own ? '已拥有' : '未拥有') + ' · 刀帐 ' + before + '→' + d.tw.length);
          }
          return;
        }

        /* ② 刀帐里没有：按填的资料新增 */
        if(!name){ toast('请先填写刀剑名称', true); $('#aswName').focus(); return; }
        const noV = ($('#aswNo').value || '').trim();
        const no = noV ? clampNum(noV, 1, 9999, nextNo) : nextNo;
        if(d.tw.some(function(x){ return String(x.no) === String(no); })){
          toast('编号 No.' + padNo(no) + ' 已被占用，换一个或留空自动排', true); return;
        }
        const k = Number($('#aswK').value) === 1 ? 1 : 0;
        const row = {
          no: no,
          name: name.slice(0, 20),
          type: TYPES.indexOf($('#aswType').value) >= 0 ? $('#aswType').value : '打刀',
          k: k,
          r: clampNum($('#aswR').value, 1, RB_MAX(), 1),
          lv: clampNum($('#aswLv').value, 1, k === 1 ? POL_MAX() : 99, 1),
          exp: clampFloat($('#aswExp').value, 0, RES_MAX, 0),
          src: ($('#aswSrc').value || '').trim().slice(0, 24),
          fl: clampNum($('#aswFl').value, 0, 6, 0),
          own: Number($('#aswOwn').value) === 1 ? 1 : 0
        };
        row.rp = (function(){
          const cap = ranbuNeed(row.fl, row.r) || 0;
          const left = clampNum($('#aswRp').value, 0, cap, cap);
          return Math.max(0, cap - left);
        })();
        const before = d.tw.length;
        d.tw.push(row);
        d.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
        if(!Array.isArray(d.open)) d.open = [];
        /* 新入库的刀默认「极化未开放」，只有这次直接选了「极」才顺带开放 */
        if(k === 1 && d.open.indexOf(no) < 0) d.open.push(no);
        pushLog({kind:'new', no:row.no, name:row.name,
                 changes:[{f:'roster', from:before, to:d.tw.length}]});
        save(); closeModal();
        showSwordAfterAdd(row.no); renderSidebar();
        toast('「' + row.name + '」已入库 · ' + (row.own ? '已拥有' : '未拥有') +
              ' · 极化' + (k === 1 ? '已开放' : '未开放') +
              ' · 刀帐 ' + before + '→' + d.tw.length);
      }}
    ]
  });

  /* 乱舞 / 花数变了：把「升乱舞 n+1 还需」的标题与上限一起改掉 */
  const syncAswRp = function(){
    const lbl = $('#aswRpLbl'), inp = $('#aswRp');
    if(!lbl || !inp) return;
    const rr = clampNum($('#aswR').value, 1, RB_MAX(), 1);
    const ff = clampNum($('#aswFl').value, 0, 6, 0);
    const cap = ranbuNeed(ff, rr) || 0;
    lbl.textContent = rr >= RB_MAX() ? '乱舞已满' : '升乱舞 ' + (rr + 1) + ' 还需';
    inp.max = String(cap || 0);
    inp.disabled = rr >= RB_MAX();
    if(rr >= RB_MAX()) inp.value = 0;
    else if(inp.value === '' || Number(inp.value) > cap) inp.value = cap;
  };
  ['aswR', 'aswFl'].forEach(function(id){
    const el = $('#' + id);
    if(el) el.addEventListener('change', syncAswRp);
  });
  syncAswRp();

  /* 边输边查刀帐 */
    const preview = function(){
      const box = $('#aswHint'); if(!box) return;
      /* 每次重算先清掉上一轮的「标记为已拥有 / 新建多号机」切换按钮 */
      const oldSw = document.querySelector('#modalRoot .asw-mode-switch');
      if(oldSw) oldSw.parentNode.removeChild(oldSw);
      const nameEl = $('#aswName'), noEl = $('#aswNo');
    const sug = $('#aswSug');
    const raw = aswForceNew ? null : rawOfInput(noEl.value, nameEl.value);
    const extra = $('#aswExtra');
    const saveBtn = document.querySelector('#modalRoot .modal-foot .btn.primary');
    const disableExtra = function(on){
      if(!extra) return;
      Array.prototype.forEach.call(extra.querySelectorAll('input,select'), function(el){ el.disabled = on; });
    };
    /* 刀帐模糊候选：输一个字就列出名称含这个字的所有刀 */
    const renderSug = function(kw){
      if(!sug) return 0;
      const q = String(kw || '').trim().toLowerCase();
      if(!q){ sug.innerHTML = ''; sug.hidden = true; return 0; }
      const all = rosterPool().filter(function(r){ return r.name.toLowerCase().indexOf(q) >= 0; });
      const hits = all.slice(0, 12);
      let h = '';
      hits.forEach(function(r){
        const exist = d.tw.filter(function(x){ return x.no === r.no; })[0];
        let tag;
        if(!exist) tag = '<span class="sug-own new">图鉴没有</span>';
        else if(Number(exist.own) === 0) tag = '<span class="sug-own">未拥有</span>';
        else tag = '<span class="sug-own own">已在图鉴</span>';
        h += '<button type="button" class="asw-sug-item" data-pick="' + r.no + '">' +
             '<span class="sug-no">No.' + padNo(r.no) + '</span>' +
             '<span class="sug-name">' + esc(r.name) + '</span>' +
             '<span class="sug-fl">' + (r.fl ? r.fl + '花' : '?') + '</span>' + tag +
             '</button>';
      });
      h += '<button type="button" class="asw-sug-item asw-sug-new" data-pick="new">' +
           '＋ 模板里确实没有，把「' + esc(kw) + '」作为新刀添加（全服同步后一般不需要）</button>';
      sug.innerHTML = h;
      sug.hidden = false;
      return all.length;
    };
    if(raw){
      if(sug){ sug.innerHTML = ''; sug.hidden = true; }
      if(!(nameEl.value || '').trim()) nameEl.value = raw.name;
      $('#aswType').value = raw.type;
      $('#aswFl').value = String(poolFl(raw));
      disableExtra(true);
      const exist = d.tw.filter(function(x){ return String(x.no) === String(raw.no); })[0];
      const base = 'No.' + padNo(raw.no) + ' ' + raw.name + ' · ' + raw.type +
                   ' · ' + (poolFl(raw) ? poolFl(raw) + '花' : '花数未知');
      if(exist && Number(exist.own) !== 0){
        /* 已在图鉴内：放开真正要填的数据字段（等级/经验/乱舞/极化/获取方式），让用户设这振多号机；
           刀种/花数跟主刀一致、拥有状态固定已拥有，保持禁用免得改了不生效 */
        ['aswK','aswR','aswLv','aswExp','aswSrc','aswRp'].forEach(function(id){
          const el = $('#'+id); if(el) el.disabled = false;
        });
        const ownSel = $('#aswOwn'); if(ownSel){ ownSel.value = '1'; ownSel.disabled = true; }
        box.className = 'asw-hint hit';
        box.innerHTML = '刀帐命中：<b>' + esc(base) + '</b><br>这振已在图鉴内。点「取消」放弃，或在<b>下面填好等级 / 经验 / 乱舞</b>后点「<b>新建多号机</b>」再开一振（编号自动排成 ' +
                        padNo(baseOf(raw.no)) + '-2 等）。';
        aswHit = {raw:raw, mode:'dup'};
        if(saveBtn) saveBtn.textContent = '新建多号机';
      }else if(exist){
        /* 本体未拥有：二选一——默认「标记为已拥有」，或切到「新建多号机」开分身（本体不动） */
        ['aswK','aswR','aswLv','aswExp','aswSrc','aswRp'].forEach(function(id){
          const el = $('#'+id); if(el) el.disabled = false;
        });
        const ownSel = $('#aswOwn'); if(ownSel) ownSel.value = '0';
        box.className = 'asw-hint hit';
        let sw = document.querySelector('#modalRoot .asw-mode-switch');
        if(!sw && box.parentNode){
          sw = document.createElement('div');
          sw.className = 'asw-mode-switch';
          box.parentNode.insertBefore(sw, box.nextSibling);
        }
        const setOwn = function(){
          aswHit = {raw:raw, mode:'own'};
          box.innerHTML = '刀帐命中：<b>' + esc(base) + '</b><br>这振在图鉴里标着<b>未拥有</b>。' +
            '点「标记为已拥有」就是把本体设为已拥有；要连开一振多号机，点下面的「改为新建多号机」。';
          if(saveBtn) saveBtn.textContent = '标记为已拥有';
          if(sw){
            sw.innerHTML = '<button type="button" class="asw-mode-btn" data-aswmode="dup">改为新建多号机 →</button>';
            const b = sw.querySelector('[data-aswmode="dup"]'); if(b) b.onclick = setDup;
          }
        };
        const setDup = function(){
          aswHit = {raw:raw, mode:'dup'};
          box.innerHTML = '刀帐命中：<b>' + esc(base) + '</b><br>本体保持「未拥有」不动。在<b>下面填好等级 / 经验 / 乱舞</b>后点「<b>新建多号机</b>」再开一振（编号自动排成 ' +
                          padNo(baseOf(raw.no)) + '-2 等）。';
          if(saveBtn) saveBtn.textContent = '新建多号机';
          if(sw){
            sw.innerHTML = '<button type="button" class="asw-mode-btn" data-aswmode="own">← 改回标记为已拥有</button>';
            const b = sw.querySelector('[data-aswmode="own"]'); if(b) b.onclick = setOwn;
          }
        };
        setOwn();
      }else{
        box.className = 'asw-hint hit';
        box.innerHTML = '刀帐命中：<b>' + esc(base) + '</b><br>图鉴里没有这振，保存后按刀帐资料补回（级别/进度从头开始）。';
        aswHit = {raw:raw, mode:'restore'};
        if(saveBtn) saveBtn.textContent = '按刀帐补回';
      }
    }else{
      disableExtra(false);
      aswHit = null;
      const kw = (nameEl.value || '').trim();
      const noV = (noEl.value || '').trim();
      box.className = 'asw-hint add';
      if(aswForceNew){
        if(sug){ sug.innerHTML = ''; sug.hidden = true; }
        box.innerHTML = '将作为 <b>新刀</b> 添加「' + esc(kw || '未命名') + '」，编号留空就自动排在最后。' +
                        ' <a href="#" class="asw-reset" data-aswreset="1">改回查刀帐</a>';
      }else{
        const n = renderSug(kw);
        if(kw && n){
          box.innerHTML = '刀帐里有 <b>' + n + '</b> 振名称含「' + esc(kw) + '」的刀，点一行就按刀帐反填；' +
                          '要加刀帐外的刀，点列表最后一项。<br>也可以直接忽略，按现在填的内容新增。';
        }else if(kw){
          box.innerHTML = '刀帐（当前 ' + rosterPool().length + ' 振）里没有名称含「' +
                          esc(kw) + '」的刀，会作为 <b>新刀</b>添加。编号留空就自动排在最后。';
        }else if(noV){
          box.innerHTML = '编号 <b>No.' + esc(padNo(clampNum(noV, 1, 9999, nextNo))) + '</b> 不在刀帐命中范围内，将按下面填的资料作为新刀添加。';
        }else{
          box.innerHTML = '输入编号或名称，会先查刀帐（当前 ' + rosterPool().length +
                          ' 振）；打一个字就能列出名称含这个字的刀，选中即反填。';
        }
      }
      if(saveBtn) saveBtn.textContent = '保存并入库';
    }
  };
  const nEl = $('#aswNo'), mEl = $('#aswName');
  if(nEl) nEl.addEventListener('input', preview);
  if(mEl) mEl.addEventListener('input', preview);

  /* 回车：有候选就选第一条，没有就保存 */
  const onEnter = function(e){
    if(e.key !== 'Enter') return;
    e.preventDefault();
    const sugBox = $('#aswSug');
    const first = (sugBox && !sugBox.hidden)
      ? sugBox.querySelector('.asw-sug-item[data-pick]:not(.asw-sug-new)') : null;
    if(first){ first.click(); return; }
    const b = document.querySelector('#modalRoot .modal-foot .btn.primary');
    if(b) b.click();
  };
  if(nEl) nEl.addEventListener('keydown', onEnter);
  if(mEl) mEl.addEventListener('keydown', onEnter);

  /* 点候选项：按刀帐反填；点最后一项：作为新刀 */
  const sugEl = $('#aswSug');
  if(sugEl){
    sugEl.addEventListener('click', function(e){
      const item = e.target.closest('[data-pick]');
      if(!item) return;
      e.preventDefault();
      const v = item.dataset.pick;
      if(v === 'new'){
        aswForceNew = true;
        preview();
        if(mEl) mEl.focus();
        return;
      }
      const r = poolByNo(Number(v));
      if(!r) return;
      aswForceNew = false;
      mEl.value = r.name;
      nEl.value = padNo(r.no);
      preview();
      if(mEl) mEl.focus();
    });
  }
  const hintEl = $('#aswHint');
  if(hintEl){
    hintEl.addEventListener('click', function(e){
      if(!e.target.closest('[data-aswreset]')) return;
      e.preventDefault();
      aswForceNew = false;
      preview();
      if(mEl) mEl.focus();
    });
  }

  setTimeout(function(){ const el = $('#aswName'); if(el) el.focus(); }, 60);
}

function renderCatalog(){
  const d = curData();
  const grid = $('#grid');
  const empty = $('#emptyState');
  if(!d){
    grid.innerHTML = '';
    empty.hidden = false;
    empty.innerHTML = '<b>还没有账号</b>在左侧输入名称并点「＋」新建一个账号，就可以开始管理图鉴了。';
    return;
  }
  renderStats();
  renderFilters();
  const fSortEl = $('#fSort');
  if(fSortEl && fSortEl.value !== ui.sort) fSortEl.value = ui.sort;
  const list = sortedRows(filteredRows());
  const ownedN = d.tw.filter(function(x){ return Number(x.own) !== 0; }).length;
  const favN = d.tw.filter(function(x){ return Number(x.fav) === 1; }).length;
  $('#gridCount').textContent = '共 ' + list.length + ' 振 / 已拥有 ' + ownedN + ' / 全 ' + d.tw.length + ' 振' +
    (favN ? ' · ⭐ 置顶 ' + favN : '');
  /* 置顶排序开关：至少两振置顶时才需要调顺序；少于两振时退出排序模式并隐藏开关 */
  const sortBtn = $('#btnFavSort');
  if(favN < 2 && ui.favSort) ui.favSort = false;
  if(sortBtn){
    sortBtn.hidden = favN < 2;
    sortBtn.classList.toggle('on', ui.favSort);
    sortBtn.textContent = ui.favSort ? '✓ 完成排序' : '⇅ 调整置顶顺序';
    sortBtn.title = ui.favSort ? '退出排序模式，收起上下移按钮' : '显示置顶卡片的 ▲▼ 按钮，调整顺序';
  }
  /* 按等级筛的时候提醒一句：普刀卡片上的「等级」是普刀等级，排序 / 筛选用的是折算后的极等级 */
  const hintEl = $('#gridHint');
  if(hintEl){
    hintEl.textContent = ui.level
      ? '等级按「极化等级」筛：已极化看极化等级，普刀看卡片下方那行「极化等级」'
      : '点卡片「✎ 修改」编辑，保存后锁定 · 可多张同时改';
  }
  if(!list.length){
    grid.innerHTML = '';
    empty.hidden = false;
    if(cloudLoadActive && ownedSwordCount() === 0){
      empty.innerHTML = '<b>⏳ 正在从云端恢复刀帐数据…</b>本机目前是空账号，正在把云端的刀帐拉回来；拉到后会自动显示，不用刷新。';
      return;
    }
    if(!d.tw.length){
      empty.innerHTML = '<b>这个账号还是空的</b>新账号不会预置任何资料。可以一把把「＋ 新增刀剑」，也可以直接从完整的 ' + TPL_BUILTIN.length + ' 振刀帐开始。' +
        '<div class="empty-acts">' +
          '<button class="btn primary" id="btnEmptyAdd">＋ 新增刀剑</button>' +
          '<button class="btn" id="btnEmptyRoster">📋 填入 ' + TPL_BUILTIN.length + ' 振刀帐</button>' +
        '</div>';
      const bAdd = $('#btnEmptyAdd'); if(bAdd) bAdd.onclick = openAddSword;
      const bRoster = $('#btnEmptyRoster'); if(bRoster) bRoster.onclick = fillBaseRoster;
      return;
    }
    empty.innerHTML = '<b>没有符合条件的刀剑</b>试试放宽筛选，或点「清除筛选」重新看看。';
    return;
  }
  empty.hidden = true;
  /* 置顶顺序（按 favAt 升序，与卡片显示顺序一致），供 ▲▼ 按钮判断是否在首/末位 */
  ui.favOrder = d.tw.filter(function(x){ return Number(x.fav) === 1; })
                    .sort(function(a,b){ return (Number(a.favAt)||0) - (Number(b.favAt)||0); })
                    .map(function(x){ return x.no; });
  grid.innerHTML = list.map(cardHTML).join('');
}

function bindGrid(){
  const grid = $('#grid');

  /* ---- 置顶排序改用卡片左上角的 ▲ / ▼ 按钮（见下方 click 的 favup / favdown）---- */

  grid.addEventListener('click', function(e){
    const noOf = function(el){ return el.closest('.card').dataset.no; };

    const act = e.target.closest('[data-act]');
    if(act){
      const no = noOf(act);
      /* 数字步进器：改对应输入框的值后派发 change，复用已有的 readField/联动/刷新逻辑，
         保证与手输完全同口径（rp 输入框填的是"还差几把"，内部换算成已喂数） */
      if(act.dataset.act === 'rbstep'){
        const inp = act.parentNode.querySelector('input[data-f="rp"]');
        if(!inp) return;
        const cap = Number(inp.max) || 0;
        const cur = Number(inp.value) || 0;
        const next = Math.max(0, Math.min(cap, cur + (Number(act.dataset.d) || 0)));
        inp.value = next;
        inp.dispatchEvent(new Event('change', {bubbles:true}));
        return;
      }
      if(act.dataset.act === 'rbquick'){
        const inp = act.closest('[data-rp-wrap="1"]').querySelector('input[data-f="rp"]');
        if(!inp) return;
        inp.value = 0;   /* 一键喂满：还差 0 把，下一把就升级 */
        inp.dispatchEvent(new Event('change', {bubbles:true}));
        return;
      }
      if(act.dataset.act === 'lvstep'){
        const inp = act.parentNode.querySelector('input[data-f="lv"]');
        if(!inp) return;
        const mx = Number(inp.max) || 99;
        const cur = Number(inp.value) || 0;
        inp.value = Math.max(1, Math.min(mx, cur + (Number(act.dataset.d) || 0)));
        inp.dispatchEvent(new Event('change', {bubbles:true}));
        return;
      }
      if(act.dataset.act === 'clone') cloneSword(no);
      else if(act.dataset.act === 'edit') startEdit(no);
      else if(act.dataset.act === 'fav') toggleFav(no);
      else if(act.dataset.act === 'favtop'){ if(topFav(no)) toast('⇈ 已一键置顶「' + (rowOf(no)||{}).name + '」'); }
      else if(act.dataset.act === 'favup'){ if(shiftFav(no,-1)) toast('已上移一位'); }
      else if(act.dataset.act === 'favdown'){ if(shiftFav(no,1)) toast('已下移一位'); }
      else if(act.dataset.act === 'cancel') cancelEdit(no);
      else if(act.dataset.act === 'save') commitEdit(no);
      else if(act.dataset.act === 'del') deleteSword(no);
      else if(act.dataset.act === 'dellocked') toast('刀账已锁定，先点顶部「🔓 解锁刀账」才能删除', true);
      else if(act.dataset.act === 'expcalc') openExpCalc(no);
      return;
    }

    const b = e.target.closest('.seg-b');
    if(!b) return;
    const no = b.closest('.seg').dataset.no;
    const draft = ui.edit[no];
    if(!draft) return;                      // 只读态不可改
    const prevK = draft.k === 1 ? 1 : 0;
    draft.k = Number(b.dataset.k) === 1 ? 1 : 0;
    const seg = b.parentNode;
    Array.prototype.forEach.call(seg.children, function(c){ c.classList.toggle('active', c === b); });
    const card = b.closest('.card');
    card.classList.toggle('kw', draft.k === 1);
    /* 等级上限：普 99 / 极 199，切换时同步输入框与已有数值 */
    const capLv = draft.k === 1 ? POL_MAX() : 99;
    const lvInp = card.querySelector('input[data-f="lv"]');
    if(lvInp){
      lvInp.max = capLv;
      lvInp.title = draft.k === 1 ? '极化刀上限 199' : '普刀上限 99';
      if(Number(lvInp.value) > capLv){ lvInp.value = capLv; draft.lv = capLv; }
      const expInp = card.querySelector('input[data-f="exp"]');
      /* 两栏口径不同，切换时经验值要跟着换算：
         普 → 极：普刀累计 + 门槛 = 极化经验（普 99 太刀 1,927,800 → 2,698,600）
         极 → 普：极化经验 − 门槛 = 普刀累计
         极态没动过经验时，直接还原切换前的普刀累计。 */
      if(prevK !== draft.k){
        const pm = expProfile(draft.type, draft.fl);
        const ded = pm ? pm.ded : 0;
        const curExp = expIsSet(draft.exp) ? Number(draft.exp) : -1;
        if(draft.k === 1){
          const puExp = curExp >= 0 ? curExp : puCum(clampNum(draft.lv, 1, 99, 1));
          draft._puExp = puExp;
          draft._puLv = clampNum(draft.lv, 1, 99, 1);
          draft.exp = Math.max(0, puExp - ded);
          draft.lv = lvFromRawExp(draft.type, draft.exp, draft.fl);
        }else{
          const unchanged = curExp >= 0 && draft._puExp !== undefined &&
                            curExp === Math.max(0, draft._puExp - ded);
          draft.exp = unchanged ? draft._puExp
                                : (curExp >= 0 ? curExp + ded
                                               : puCum(clampNum(draft._puLv || draft.lv, 1, 99, 1)));
          draft.lv = puLvFromCum(draft.exp);
          delete draft._puExp;
        }
        if(expInp) expInp.value = draft.exp;
      }
      lvInp.value = draft.lv;
    }
    refreshEstimate(card, draft);
  });

  grid.addEventListener('input', function(e){
    const el = e.target.closest('[data-f]');
    if(!el) return;
    const f = el.dataset.f;
    if(f === 'rp'){
      /* 填的是「还差几把」：边输边把提示刷成新的剩余数，内部换算成已喂数 */
      const no = el.dataset.no;
      const draft = ui.edit[no];
      if(!draft) return;
      const cap = ranbuNeed(draft.fl, draft.r) || 0;
      const left = clampNum(el.value, 0, cap, Math.max(0, cap - (draft.rp || 0)));
      draft.rp = Math.max(0, cap - left);
      const tip = el.closest('.card').querySelector('[data-rbtip="1"]');
      if(tip) tip.innerHTML = ranbuTipHTML(draft.fl, draft.r, draft.rp);
      return;
    }
    if(f !== 'exp' && f !== 'lv') return;
    const no = el.dataset.no;
    const draft = ui.edit[no];
    if(!draft) return;
    if(f === 'exp'){
      const n = parseFloat(el.value);
      draft.exp = isNaN(n) ? 0 : Math.max(0, Math.min(RES_MAX, n));
      if(!isNaN(n) && n > RES_MAX){ el.value = RES_MAX; }      // 超上限立刻回显，别让框里留个假数字
      draft.expAuto = false;                // 手改了经验，就不再跟着等级走
      /* 填了经验就以经验定等级，等级框跟着改（极刀反推 1–199，普刀反推 1–99） */
      if(expIsSet(draft.exp)){
        const lv = draft.k === 1 ? lvFromRawExp(draft.type, draft.exp, draft.fl)
                                 : puLvFromExp(draft.exp, draft.type, draft.fl);
        draft.lv = lv;
        const lvInp = el.closest('.card').querySelector('input[data-f="lv"]');
        if(lvInp && String(lvInp.value) !== String(lv)) lvInp.value = lv;
      }
    }else{
      const raw = String(el.value).trim();
      const prevLv = draft.lv;
      draft.lv = clampNum(el.value, 1, draft.k === 1 ? POL_MAX() : 99, draft.lv);
      /* 改等级就把经验改成该等级对应值：普/极各按自己的经验条，没填过经验（0）也一样写。
         等级没变（比如重复输入 99）且已有经验比该等级最低值多，说明那是满级后攒的溢出经验，保留不动。 */
      /* 等级没变（重复输入同一个数）且已有经验比该等级折算值多，说明那是满级后攒的，先保住；
         真改了等级就按新等级重算，要保留就改完再自己填经验 */
      const keepOverflow = draft.lv === prevLv &&
                           Number(draft.exp) > expForLv(draft.type, draft.lv, draft.fl, draft.k);
      if(raw !== '' && !keepOverflow){
        const v = expForLv(draft.type, draft.lv, draft.fl, draft.k);
        draft.exp = v;
        draft.expAuto = true;
        const expInp = el.closest('.card').querySelector('input[data-f="exp"]');
        if(expInp && String(expInp.value) !== String(v)) expInp.value = v;
      }
    }
    refreshEstimate(el.closest('.card'), draft);
  });

  grid.addEventListener('change', function(e){
    const el = e.target.closest('[data-f]');
    if(!el) return;
    const no = el.dataset.no;
    const draft = ui.edit[no];
    if(!draft) return;                      // 只读态不可改
    readField(draft, el);
    const f = el.dataset.f;
    const cardEl = el.closest('.card');
    const lvInp = cardEl.querySelector('input[data-f="lv"]');
    const expInp = cardEl.querySelector('input[data-f="exp"]');
    if(f === 'exp'){
      draft.expAuto = false;                // 手改了经验，以经验为准
      /* 填了经验：等级跟经验走（极刀 1–199，普刀 1–99） */
      if(expIsSet(draft.exp)){
        const lv = draft.k === 1 ? lvFromRawExp(draft.type, draft.exp, draft.fl)
                                 : puLvFromExp(draft.exp, draft.type, draft.fl);
        draft.lv = lv;
        if(lvInp && String(lvInp.value) !== String(lv)) lvInp.value = lv;
      }
    }else if(f === 'lv'){
      /* 填等级：经验一律改成该等级对应值（等级是主，普/极各按自己经验条） */
      const v = expForLv(draft.type, draft.lv, draft.fl, draft.k);
      draft.exp = v; draft.expAuto = true;
      if(expInp && String(expInp.value) !== String(v)) expInp.value = v;
    }else if(f === 'type' || f === 'fl'){
      /* 换刀种/花数会换经验条：经验是等级带出来的（或还没填）就按等级重算，否则仍以经验为准 */
      if(draft.expAuto || !(Number(draft.exp) > 0)){
        const v = expForLv(draft.type, draft.lv, draft.fl, draft.k);
        draft.exp = v;
        if(expInp && String(expInp.value) !== String(v)) expInp.value = v;
      }else if(draft.k === 1 && expIsSet(draft.exp)){
        const lv = lvFromRawExp(draft.type, draft.exp, draft.fl);
        draft.lv = lv;
        if(lvInp && String(lvInp.value) !== String(lv)) lvInp.value = lv;
      }
    }
    if(el.dataset.f === 'type' || el.dataset.f === 'exp' || el.dataset.f === 'fl' || el.dataset.f === 'lv'){
      refreshEstimate(el.closest('.card'), draft);
    }
    if(el.dataset.f === 'fl' || el.dataset.f === 'r' || el.dataset.f === 'rp'){
      refreshRanbu(el.closest('.card'), draft);
    }
  });

  grid.addEventListener('keydown', function(e){
    if(e.key !== 'Enter') return;
    const el = e.target.closest('[data-f]');
    if(!el) return;
    const no = el.dataset.no;
    if(ui.edit[no]){ e.preventDefault(); commitEdit(no); }
  });
}

