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

