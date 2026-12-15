/* ===================== 全服刀帐模板 · 作者管理界面 ===================== */
let tplEdit = null;        /* 管理模式下的可编辑副本 {ver,locked,rows} */
let tplMode = false;      /* 全服模板页当前是不是编辑模式 */
let tplAuthed = false;     /* 本次会话是否已用作者口令解锁 */
let tplEditNo = null;      /* 作者管理页：当前正在编辑的刀编号，null=整表只读 */
let tplEditSnap = null;    /* 进入某一行编辑时的原值快照，用于「完成」时告诉你改了什么 */
let tplBase = null;        /* 进入编辑那一刻线上模板的行快照 = 改动对比基线。
                              不能用实时 TPL：作者进来后云端模板可能异步到达把 TPL 换掉，
                              那样会把「云端更新」误算成「你改了 2 把」。 */
let tplQ = '';             /* 模板页当前搜索词：进入 / 退出编辑重绘后要保留，不然搜完一点就清空 */
let tplProofCache = '';     /* 本会话验证通过后的写凭证（只存内存，不落盘、不进代码） */
const TPL_TYPES = ['短刀','胁差','打刀','太刀','大太刀','枪','薙刀','剑'];

function tplSourceText(){
  /* 窄屏（手机）只留最关键的三项，避免顶部信息铺满一整屏 */
  if(window.innerWidth <= 640){
    return TPL.rows.length + ' 振 · v' + TPL.ver + (TPL.locked ? ' · 🔒 已锁定' : ' · 未锁定') +
           ' · 极' + POL_MAX() + ' / 乱 ' + RB_MAX();
  }
  return '内置 ' + TPL_BUILTIN.length + ' 振兜底 · 当前 ' + TPL.rows.length + ' 振 · 版本 v' + TPL.ver +
         (TPL.locked ? ' · 🔒 已锁定' : ' · 未锁定') +
         ' · 极上限 Lv' + POL_MAX() + ' · 乱舞上限 ' + RB_MAX();
}
/* 把「当前正在编辑的这一行」输入框里的值读回 tplEdit ——
   防止用户改完没点别处（没触发 change）就直接点「完成 / 发布」而丢改动 */
function tplCommitEditingRow(){
  if(tplEditNo == null || !tplEdit) return;
  const tr = document.querySelector('#tplPage tbody tr[data-no="' + tplEditNo + '"]');
  if(!tr) return;
  Array.prototype.forEach.call(tr.querySelectorAll('[data-tf]'), function(el){
    const i = Number(el.dataset.i), f = el.dataset.tf;
    const row = tplEdit.rows[i];
    if(!row) return;
    if(f === 'pk'){ row.pk = el.checked ? 1 : 0; return; }
    if(f === 'fl'){ row.fl = clampNum(el.value, 0, 5, 0); return; }
    if(f === 'name'){ row.name = String(el.value || '').slice(0, 24); return; }
    row[f] = String(el.value || '');
  });
}
/* 单行差异：如「刀名 A → B；花数 3 → 4」 */
function tplRowDiff(snap, row){
  if(!snap || !row) return '';
  const out = [];
  const mask = function(v){ return (v === '' || v == null) ? '空' : v; };
  if(String(snap.name) !== String(row.name)) out.push('刀名 ' + snap.name + ' → ' + row.name);
  if(String(snap.type) !== String(row.type)) out.push('刀种 ' + snap.type + ' → ' + row.type);
  const f0 = Number(snap.fl) || 0, f1 = Number(row.fl) || 0;
  if(f0 !== f1) out.push('花数 ' + (f0 || '未知') + ' → ' + (f1 || '未知'));
  if(String(snap.src || '') !== String(row.src || '')) out.push('获取方式 ' + mask(snap.src) + ' → ' + mask(row.src));
  const p0 = (Number(snap.pk) === 1) ? 1 : 0, p1 = (Number(row.pk) === 1) ? 1 : 0;
  if(p0 !== p1) out.push('可极化 ' + (p0 ? '是' : '否') + ' → ' + (p1 ? '是' : '否'));
  return out.join('；');
}
/* 整份草稿相对「进入编辑时的线上模板」的改动汇总：待发布条 + 发布前确认都用它 */
function tplDirtyInfo(){
  if(!tplEdit) return null;
  const base = {};
  (tplBase || []).forEach(function(r){ base[Number(r.no)] = r; });
  const cur = {};
  const adds = [], dels = [], mods = [];
  tplEdit.rows.forEach(function(r){
    const n = Number(r.no);
    cur[n] = r;
    const b = base[n];
    if(!b){ adds.push(r); return; }
    const d = tplRowDiff({name:b.name, type:b.type, fl:b.fl, src:b.src, pk:b.pk}, r);
    if(d) mods.push({name:r.name, detail:d});
  });
  Object.keys(base).forEach(function(k){ if(!cur[Number(k)]) dels.push(base[k]); });
  return {adds:adds, dels:dels, mods:mods, total:adds.length + dels.length + mods.length};
}
/* 打开模板面板：默认查看模式 */
function openTplManager(){
  tplEdit = null;
  renderTplPanel(false);
  switchTab('tpl');
}
/* 渲染面板。edit=true 显示可编辑表格；否则只读 */
function renderTplPanel(edit){
  tplMode = !!edit;
  const rows = edit ? tplEdit.rows : TPL.rows;
  /* 模板锁定 = 整张表只读；解锁后才能改刀名 / 删刀 / 改字段。
     注意：这是「作者管理页」的编辑锁，跟图鉴页那把「刀账锁定」是两回事。 */
  const ro = edit && !!tplEdit.locked;
  const dis = ro ? ' disabled' : '';
  const page = $('#tplPage');
  if(!page) return;
  const openN = rows.filter(function(r){ return Number(r.pk) === 1; }).length;
  const bar =
    '<div class="tpl-hd">' +
      '<div class="tpl-hd-txt"><p>' + (edit
          ? (ro ? '🔒 模板已锁定 · 所有行只读，点「🔓 解锁模板」后才能选中编辑'
                : '作者管理 · 默认整表只读，点某行的「改」才编辑那一把 · 改完点「⬆ 发布」全服生效')
          : '查看模式 · 刀名 / 刀种 / 花数 / 可极化 / 上限由作者统一维护；获取方式各账号可自己改') + '</p></div>' +
      '<div class="tpl-hd-acts">' +
        (edit
          ? '<button class="btn" id="tplBackView">← 返回查看</button>'
          : '<button class="btn primary" id="tplEnterEdit">作者管理</button>') +
      '</div>' +
    '</div>';
  const cfg = '<div class="tpl-cfg">' +
    (edit
      ? '<label>极化等级上限 <input class="input" id="tplPmax" type="number" min="1" max="999" step="1" value="' + (tplEdit.openMax || 199) + '"' + dis + '></label>' +
        '<label>乱舞上限 <input class="input" id="tplRmax" type="number" min="1" max="99" step="1" value="' + (tplEdit.ranbuMax || 10) + '"' + dis + '></label>'
      : '<span>极化等级上限 <b>' + POL_MAX() + '</b></span>' +
        '<span>乱舞上限 <b>' + RB_MAX() + '</b></span>') +
    '<span>已开放极化 <b>' + openN + '</b> 振</span></div>';
  const narrow = window.innerWidth <= 640;
  const head =
    '<div class="tpl-stat">' + esc(tplSourceText()) + '</div>' + cfg +
    '<details class="tpl-note-d"' + (narrow ? '' : ' open') + '>' +
      '<summary>ⓘ 哪些字段全服一致</summary>' +
      '<div class="tpl-note">刀名 / 刀种 / 花数 / <b>是否开放极化</b> / 极化与乱舞上限<b>全服一致</b>，由作者统一维护；' +
      '这里的<b>获取方式</b>只是新增刀时的默认值，每个账号可以自己改、保存后不会被同步覆盖。' +
      '「是否拥有 / 已极化 / 等级 / 乱舞 / 收藏」也是每个账号各自记录，不在模板里。</div>' +
    '</details>';
  const searchBar =
    '<div class="tpl-search" id="tplSearchBar">' +
      '<input class="input" id="tplSearch" type="search" placeholder="搜索刀名 / 编号 / 刀种 / 获取方式" autocomplete="off" value="' + esc(tplQ) + '">' +
      '<span class="tpl-search-n" id="tplSearchN"></span>' +
      '<button class="tpl-jump" id="tplToTop" title="回到列表顶部">↑顶</button>' +
      '<button class="tpl-jump" id="tplToBottom" title="跳到列表底部">↓底</button>' +
    '</div>';
  /* 固定列宽：桌面端每行的编号 / 刀种 / 花数 / 可极化 / 删除都在同一条竖线上，
     刀名与获取方式分掉剩下的宽度 */
  const colgroup = '<colgroup>' +
    (edit ? '<col class="tpl-col-drag">' : '') +
    '<col class="tpl-col-no"><col class="tpl-col-name"><col class="tpl-col-type">' +
    '<col class="tpl-col-fl"><col class="tpl-col-src"><col class="tpl-col-pk">' +
    (edit ? '<col class="tpl-col-del">' : '') +
    '</colgroup>';
  let table = searchBar + '<div class="tpl-table-wrap"><table class="tpl-table ' + (edit ? 'manage' : 'readonly') + '">' + colgroup + '<thead><tr>' +
    (edit ? '<th class="tpl-th-drag" data-s=""></th>' : '') +
    '<th class="tpl-th-no" data-s="No.">编号</th><th class="tpl-th-name" data-s="刀名">刀名</th><th class="tpl-th-type" data-s="刀种">刀种</th>' +
    '<th class="tpl-th-fl" data-s="花">花数</th><th class="tpl-th-src" data-s="获取">获取方式</th><th class="tpl-pkcol" data-s="极">可极化</th>' +
    (edit ? '<th class="tpl-th-del" data-s="操作"></th>' : '') + '</tr></thead><tbody>';
  rows.forEach(function(r, i){
    /* 只有被选中的那一行展开成输入框，其余行只读文本，避免 131 行输入框误触 */
    const editing = edit && !ro && Number(r.no) === tplEditNo;
    const pkOn = Number(r.pk) === 1;
    const rowCls = edit ? (editing ? 'tpl-row-edit' : 'tpl-row-ro') : '';
    table += '<tr class="' + rowCls + '"' + (edit ? ' data-no="' + r.no + '"' : '') + ' data-hay="' + esc((r.no + ' ' + r.name + ' ' + r.type + ' ' + (r.src || '')).toLowerCase()) + '">' +
      (edit ? '<td class="tpl-dragcol">' + (editing ? '✎' : '') + '</td>' : '') +
      '<td class="tpl-no tpl-c-no">' + r.no + '</td>' +
      (editing
        ? '<td class="tpl-c-name"><input class="input tpl-in" data-tf="name" data-i="' + i + '" value="' + esc(r.name) + '" maxlength="24"></td>'
        : '<td class="tpl-c-name">' + esc(r.name) + '</td>') +
      (editing
        ? '<td class="tpl-c-type"><select class="select tpl-in" data-tf="type" data-i="' + i + '">' +
            TPL_TYPES.map(function(t){ return '<option' + (t === r.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
          '</select></td>'
        : '<td class="tpl-c-type">' + esc(r.type) + '</td>') +
      (editing
        ? '<td class="tpl-c-fl"><select class="select tpl-in" data-tf="fl" data-i="' + i + '">' +
            [0,1,2,3,4,5].map(function(n){ return '<option value="' + n + '"' + (n === r.fl ? ' selected' : '') + '>' + (n === 0 ? '未知' : n) + '</option>'; }).join('') +
          '</select></td>'
        : '<td class="tpl-c-fl">' + (r.fl || '未知') + '花</td>') +
      (editing
        ? '<td class="tpl-c-src"><input class="input tpl-in" data-tf="src" data-i="' + i + '" value="' + esc(r.src) + '" maxlength="32" placeholder="留空"></td>'
        : '<td class="tpl-c-src">' + (esc(r.src) || '—') + '</td>') +
      (editing
        ? '<td class="tpl-pkcol tpl-c-pk"><label><input type="checkbox" class="tpl-in" data-tf="pk" data-i="' + i + '"' + (pkOn ? ' checked' : '') + ' title="勾上=该刀已开放极化"><span class="tpl-pk-lab">可极化</span></label></td>'
        : '<td class="tpl-pkcol tpl-c-pk">' + (pkOn ? '<span class="pk-on">✔<i class="pk-txt"> 已开放</i></span>' : '<span class="pk-off">—</span>') + '</td>') +
      (edit
        ? '<td class="tpl-c-del">' + (ro
            ? '<span class="tpl-del-na" title="模板已锁定，先解锁再改">锁定</span>'
            : editing
              ? '<button class="tpl-edit-done" title="改完点这里，会告诉你改了什么">完成</button>' +
                '<button class="icon-btn danger tpl-del" data-i="' + i + '" title="从模板移除这一振">🗑</button>'
              : '<button class="tpl-edit-go" title="编辑这一振（刀名 / 刀种 / 花数 / 获取方式 / 可极化）">编辑</button>') + '</td>'
        : '') +
      '</tr>';
  });
  table += '</tbody></table></div>';

  let foot = '';
  if(edit){
    foot =
      '<div class="tpl-guide' + (tplAuthed ? ' ok' : '') + '" id="tplGuide">' +
        (tplAuthed
          ? '✅ <b>已解锁</b>：现在可以编辑表格、新增 / 删除、锁定、发布。改完点「⬆ 发布到云端」才会全服生效。'
          : '① 在下面填<b>口令</b> → ② 点「<b>验证</b>」→ ③ 看到「已解锁」后才能改表格、新增、锁定、发布。<br>初始口令 <b>1234</b>，可点「🔑 自设口令」改成自己好记的（只存本机）。') +
      '</div>' +
      '<div class="tpl-pwd">' +
        '<input class="input" id="tplSecret" type="password" placeholder="口令（初始 1234）" autocomplete="off">' +
        '<button class="btn primary" id="tplVerify">验证</button>' +
        '<button class="btn" id="tplSetPw" title="设一个自己好记的口令，只存本机">🔑 自设口令</button>' +
        '<span class="tpl-authflag ' + (tplAuthed ? 'on' : 'off') + '" id="tplAuthFlag">' +
          (tplAuthed ? '✅ 已解锁编辑' : '🔒 未解锁') + '</span>' +
      '</div>' +
      '<div class="tpl-acts' + (tplAuthed ? '' : ' locked') + '" id="tplActs">' +
        '<button class="btn" id="tplAdd">＋ 新增一振</button>' +
        '<button class="btn" id="tplLock">' + (tplEdit.locked ? '🔓 解锁模板' : '🔒 锁定模板') + '</button>' +
        '<button class="btn primary" id="tplPublish">⬆ 发布到云端（全服生效）</button>' +
        '<button class="btn" id="tplReloadEdit">↺ 放弃改动</button>' +
      '</div>' +
      '<details class="tpl-note-d"' + (narrow ? '' : ' open') + ' style="margin-top:8px;">' +
        '<summary>ⓘ 发布与上限说明</summary>' +
        '<div class="tpl-note">这里每一行（含内置刀）的<b>刀名都能改、刀都能删</b>。<b>🔒 锁定后整张表只读</b>——刀名 / 字段都不能改、不能增删、不能发布；点「🔓 解锁模板」后恢复编辑。注意这是作者管理页的编辑锁，跟每个账号图鉴里的「刀账锁定」是两回事。发布需作者口令；发布后所有账号打开时<b>自动同步</b>刀名 / 刀种 / 花数 / 是否开放极化，版本 +1：<b>用户在图鉴里自己新增的刀不会被覆盖</b>，模板新增的刀会补进各账号（默认未拥有）。获取方式只在新增刀时作为默认值，不会覆盖别人已经写好的。极化上限经验表只覆盖到 Lv199，调到 199 以上时超出部分按 Lv199 的满经验计。</div>' +
      '</details>';
  }

  /* 待发布改动条：随时能看到「这一轮到底改了哪几把、改了什么」，不用靠记忆 */
  let dirty = '';
  if(edit){
    const di = tplDirtyInfo();
    if(di && di.total){
      const parts = [];
      if(di.mods.length) parts.push('修改 ' + di.mods.length + ' 把');
      if(di.adds.length) parts.push('新增 ' + di.adds.length + ' 振');
      if(di.dels.length) parts.push('删除 ' + di.dels.length + ' 振');
      const lines = []
        .concat(di.mods.map(function(m){ return '· ' + esc(m.name) + '：' + esc(m.detail); }))
        .concat(di.adds.map(function(r){ return '· 新增 ' + esc(r.name) + '（No.' + r.no + '）'; }))
        .concat(di.dels.map(function(r){ return '· 删除 ' + esc(r.name) + '（No.' + r.no + '）'; }));
      dirty = '<details class="tpl-dirty" open>' +
          '<summary>📝 待发布：' + parts.join(' · ') + '（还没生效）</summary>' +
          '<div class="tpl-dirty-list">' +
            lines.map(function(s){ return '<div>' + s + '</div>'; }).join('') +
          '</div>' +
        '</details>';
    }
  }

  page.innerHTML = bar + '<div class="tpl-body">' + head + dirty + table + foot + '</div>';
  const sq = $('#tplSearch');
  if(sq){
    const rowsEl = page.querySelectorAll('.tpl-table tbody tr');
    const cnt = $('#tplSearchN');
    const apply = function(){
      const q = (sq.value || '').trim().toLowerCase();
      tplQ = sq.value || '';   /* 记住搜索词，进出编辑重绘后还能续上 */
      let n = 0;
      Array.prototype.forEach.call(rowsEl, function(tr){
        const hit = !q || (tr.dataset.hay || '').indexOf(q) >= 0;
        tr.hidden = !hit;
        if(hit) n++;
      });
      if(cnt) cnt.textContent = q ? (n + ' / ' + rowsEl.length) : '';
    };
    sq.addEventListener('input', apply);
    apply();
  }
  /* 列表顶 / 底快捷跳转：滚动的是 .tpl-table-wrap 这个容器 */
  const wrapEl = page.querySelector('.tpl-table-wrap');
  const toTop = $('#tplToTop'), toBot = $('#tplToBottom');
  if(toTop) toTop.onclick = function(){ if(wrapEl) wrapEl.scrollTop = 0; };
  if(toBot) toBot.onclick = function(){ if(wrapEl) wrapEl.scrollTop = wrapEl.scrollHeight; };
  /* 容器滚动时同步右侧常驻滚动条的位置 */
  if(wrapEl) wrapEl.addEventListener('scroll', vsSchedule, {passive: true});
  vsSchedule();
  const back = $('#tplBackView');
  if(back) back.onclick = function(){
    tplCommitEditingRow();
    const di = tplDirtyInfo();
    if(di && di.total && !confirm('还有 ' + di.total + ' 处改动没发布。\n返回查看会丢掉这些改动，确定要返回吗？\n（想保留请点「⬆ 发布到云端」）')) return;
    tplEdit = null; tplEditNo = null; tplEditSnap = null; renderTplPanel(false);
  };
  const enter = $('#tplEnterEdit');
  if(enter) enter.onclick = function(){
    tplEdit = tplNorm(TPL);
    tplBase = JSON.parse(JSON.stringify(TPL.rows || []));
    tplEditNo = null; tplEditSnap = null;
    renderTplPanel(true);
  };
  if(edit) bindTplEdit();
}

function bindTplEdit(){
  /* 字段改动写回 tplEdit */
  Array.prototype.forEach.call(document.querySelectorAll('.tpl-in'), function(el){
    el.onchange = function(){
      if(tplEdit.locked){ toast('🔒 模板已锁定，先解锁再改', true); return; }
      const i = Number(el.dataset.i), f = el.dataset.tf;
      if(!tplEdit.rows[i]) return;
      if(f === 'pk'){ tplEdit.rows[i].pk = el.checked ? 1 : 0; return; }
      tplEdit.rows[i][f] = (f === 'fl') ? Number(el.value) : el.value;
    };
  });
  const pmax = $('#tplPmax');
  if(pmax) pmax.onchange = function(){ tplEdit.openMax = clampNum(pmax.value, 1, 999, 199); };
  const rmax = $('#tplRmax');
  if(rmax) rmax.onchange = function(){ tplEdit.ranbuMax = clampNum(rmax.value, 1, 99, 10); };

  /* 行内编辑：点某行的「✎ / 整行」才让这一把刀进入编辑态 */
  function enterRowEdit(no){
    if(!tplAuthed){ toast('🔒 请先填作者口令并点「验证」解锁', true); return; }
    if(tplEdit.locked){ toast('🔒 模板已锁定，先点「🔓 解锁模板」再改', true); return; }
    /* 先把上一条没 blur 的改动收进来，再换行，避免丢掉刚打的字 */
    tplCommitEditingRow();
    /* 已经在编辑这一把：不要重绘，否则会打断正在输入的内容 */
    if(tplEditNo != null && Number(tplEditNo) === Number(no)) return;
    tplEditNo = Number(no);
    const row = tplEdit.rows.find(function(r){ return String(r.no) === String(no); });
    tplEditSnap = row ? {name:row.name, type:row.type, fl:row.fl, src:row.src, pk:row.pk} : null;
    renderTplPanel(true);
    /* 滚到正在编辑的行。不自动聚焦 / 全选 —— 手机上会自动弹键盘、光标乱跳，反而更容易点错 */
    const er = document.querySelector('#tplPage tbody tr[data-no="' + no + '"]');
    if(er){
      const wrap = document.querySelector('#tplPage .tpl-table-wrap');
      if(wrap) wrap.scrollTop = Math.max(0, er.offsetTop - wrap.offsetTop - 8);
    }
  }
  Array.prototype.forEach.call(document.querySelectorAll('#tplPage .tpl-edit-go'), function(b){
    b.onclick = function(e){ e.stopPropagation(); const tr = b.closest('tr'); if(tr) enterRowEdit(Number(tr.dataset.no)); };
  });
  /* 只读行不再整行可点：手机上滑一下就误进编辑，改起来还容易点错。统一只认行尾「编辑」按钮 */
  Array.prototype.forEach.call(document.querySelectorAll('#tplPage .tpl-edit-done'), function(b){
    b.onclick = function(){
      tplCommitEditingRow();
      const row = tplEdit.rows.find(function(r){ return Number(r.no) === Number(tplEditNo); });
      const d = tplRowDiff(tplEditSnap, row);
      tplEditNo = null;
      tplEditSnap = null;
      renderTplPanel(true);
      if(!d){ toast('这一把没有改动'); return; }
      toast('✓ 已修改「' + (row ? row.name : '') + '」\n' + d, false, 4600);
    };
  });
  Array.prototype.forEach.call(document.querySelectorAll('.tpl-del'), function(b){
    b.onclick = function(){
      if(!tplAuthed){ toast('🔒 请先填作者口令并点「验证」解锁', true); return; }
      if(tplEdit.locked){ toast('🔒 模板已锁定，先点「🔓 解锁模板」再删', true); return; }
      tplCommitEditingRow();
      const i = Number(b.dataset.i);
      const row = tplEdit.rows[i];
      const nm = row ? row.name : '';
      if(!confirm('从模板移除「' + nm + '」？\n\n这会删掉整个刀位（发布后全服生效，且不可恢复）。\n只是改名 / 改字段请点「编辑」。')) return;
      const removedNo = row ? Number(row.no) : null;
      tplEdit.rows.splice(i, 1);
      if(tplEditNo === removedNo) tplEditNo = null;
      renderTplPanel(true);
      toast('已移除「' + nm + '」，记得发布');
    };
  });
  const v = $('#tplVerify');
  if(v) v.onclick = function(){
    const sec = ($('#tplSecret') ? $('#tplSecret').value : '').trim();
    if(!sec){ toast('请先输入作者口令', true); return; }
    if(tplPwOK(sec)){ tplAuthed = true; tplProofCache = TPL_AUTHOR_PROOF; }
    else { tplAuthed = false; tplProofCache = ''; }
    /* 重绘面板：引导条变绿、状态变色、操作按钮解灰（这里只更新这几处，不丢表格里已改的内容） */
    const guide = $('#tplGuide');
    if(guide){
      guide.className = 'tpl-guide' + (tplAuthed ? ' ok' : '');
      guide.innerHTML = tplAuthed
        ? '✅ <b>已解锁</b>：现在可以编辑表格、新增 / 删除、锁定、发布。改完点「⬆ 发布到云端」才会全服生效。'
        : '① 在下面填<b>口令</b> → ② 点「<b>验证</b>」→ ③ 看到「已解锁」后才能改表格、新增、锁定、发布。<br>统一口令 <b>1234</b>（任何设备都能用、永远有效），也可点「🔑 自设口令」设个自己好记的（只存本机，和 1234 都能解锁）。';
    }
    const flag = $('#tplAuthFlag');
    if(flag){ flag.className = 'tpl-authflag ' + (tplAuthed ? 'on' : 'off'); flag.textContent = tplAuthed ? '✅ 已解锁编辑' : '🔒 未解锁'; }
    const acts = $('#tplActs'); if(acts) acts.className = 'tpl-acts' + (tplAuthed ? '' : ' locked');
    if(v){ v.disabled = false; v.textContent = '验证'; }
    toast(tplAuthed ? '✅ 编辑已解锁，可以改了' : '口令不正确，请重新输入', !tplAuthed);
  };
  /* 自设口令：先验证当前有效口令（内置或已自设），再两次输入新口令，存本机 */
  const setpw = $('#tplSetPw');
  if(setpw) setpw.onclick = function(){
    openModal({
      title:'🔑 自设作者口令',
      sub:'设一个自己好记的口令（至少 4 位），只存在这台设备、不随存档同步。设好后它和统一口令 1234 都能解锁。',
      body:'<label class="fld"><span>当前口令</span><input type="password" id="tplPwOld" maxlength="32" placeholder="统一口令 1234 或你设过的口令" autocomplete="off"></label>' +
        '<label class="fld"><span>新口令</span><input type="password" id="tplPwN1" maxlength="32" placeholder="至少 4 位" autocomplete="off"></label>' +
        '<label class="fld"><span>再输一次</span><input type="password" id="tplPwN2" maxlength="32" placeholder="确认新口令" autocomplete="off"></label>' +
        '<div class="as-tip" style="margin-top:12px;">忘了自设口令：直接用统一口令 1234 就能解锁，再点这里重设即可，不用清数据。</div>',
      actions:[
        {text:'取消', cls:'btn', onClick:closeModal},
        {text:'设定', cls:'btn primary', onClick:function(){
          const old = ($('#tplPwOld').value || '').trim();
          const n1 = ($('#tplPwN1').value || '').trim();
          const n2 = ($('#tplPwN2').value || '').trim();
          if(!tplPwOK(old)){ toast('当前口令不对', true); $('#tplPwOld').focus(); return; }
          if(n1.length < 4){ toast('新口令至少 4 位', true); $('#tplPwN1').focus(); return; }
          if(n1 !== n2){ toast('两次输入不一致', true); $('#tplPwN2').focus(); return; }
          tplSetPw(n1);
          tplAuthed = true; tplProofCache = TPL_AUTHOR_PROOF;
          closeModal(); renderTplPanel(true); toast('✅ 口令已改成你设的，以后用它解锁');
        }}
      ]
    });
    setTimeout(function(){ const el = $('#tplPwOld'); if(el) el.focus(); }, 60);
  };
  const add = $('#tplAdd');
  if(add) add.onclick = function(){
    if(!tplAuthed){ toast('🔒 请先填作者口令并点「验证」解锁', true); return; }
    if(tplEdit.locked){ toast('🔒 模板已锁定，先点「🔓 解锁模板」再加刀', true); return; }
    tplCommitEditingRow();
    tplQ = '';   /* 清掉搜索词，否则新加的那行可能被过滤掉、看不见 */
    let maxNo = 0; tplEdit.rows.forEach(function(r){ if(r.no > maxNo) maxNo = r.no; });
    const newNo = maxNo + 1;
    const fresh = {no:newNo, name:'新刀', type:'打刀', fl:1, src:'', pk:0};
    tplEdit.rows.push(fresh);
    tplEdit.rows.sort(function(a,b){ return cmpNo(a.no, b.no); });
    tplEditNo = newNo;   /* 新增后直接让新刀进入编辑态，省得再找 */
    tplEditSnap = {name:fresh.name, type:fresh.type, fl:fresh.fl, src:fresh.src, pk:fresh.pk};
    renderTplPanel(true);
    const nr = document.querySelector('#tplPage tbody tr[data-no="' + newNo + '"]');
    if(nr){ const w = document.querySelector('#tplPage .tpl-table-wrap'); if(w) w.scrollTop = nr.offsetTop - (w.offsetTop||0) - 8; }
    toast('已新增 No.' + newNo + '，改好点「完成」');
  };
  const lk = $('#tplLock');
  if(lk) lk.onclick = function(){
    if(!tplAuthed){ toast('🔒 请先填作者口令并点「验证」解锁', true); return; }
    tplCommitEditingRow();
    tplEdit.locked = tplEdit.locked ? 0 : 1;
    tplEditNo = null;
    tplEditSnap = null;
    renderTplPanel(true);
    toast(tplEdit.locked ? '🔒 已锁定：整张表只读，记得发布让全服生效' : '🔓 已解锁：可以改刀名 / 删刀了，记得发布');
  };
  const pub = $('#tplPublish');
  if(pub) pub.onclick = async function(){
    if(!tplAuthed || !tplProofCache){ toast('🔒 请先填作者口令并点「验证」解锁', true); return; }
    tplCommitEditingRow();
    const proof = tplProofCache;
    /* 校验编号唯一 */
    const seen = {}; let dup = false;
    tplEdit.rows.forEach(function(r){ if(seen[r.no]) dup = true; seen[r.no] = 1; });
    if(dup){ toast('有重复编号，请检查', true); return; }
    /* 发布前把「这次到底改了什么」摊开给人确认，别糊里糊涂就全服生效 */
    const di = tplDirtyInfo();
    const parts = [];
    if(di && di.mods.length) parts.push('修改 ' + di.mods.length + ' 把：' + di.mods.map(function(m){ return m.name; }).join('、'));
    if(di && di.adds.length) parts.push('新增 ' + di.adds.length + ' 振：' + di.adds.map(function(r){ return r.name + '(No.' + r.no + ')'; }).join('、'));
    if(di && di.dels.length) parts.push('删除 ' + di.dels.length + ' 振：' + di.dels.map(function(r){ return r.name + '(No.' + r.no + ')'; }).join('、'));
    if(di && di.total){
      if(!confirm('确认发布？本次改动：\n\n' + parts.join('\n') + '\n\n发布后全服生效、版本 +1，且不可撤销。')) return;
    }else{
      if(!confirm('这次没有改动，仍要发布一个新版本吗？（只把版本号 +1）')) return;
    }
    const payload = {ver:(Number(TPL.ver) || 0) + 1, locked:tplEdit.locked ? 1 : 0,
                     openMax:clampNum(tplEdit.openMax, 1, 999, 199),
                     ranbuMax:clampNum(tplEdit.ranbuMax, 1, 99, 10),
                     rows:tplEdit.rows.map(function(r){
                       return {no:Number(r.no), name:String(r.name||''), type:String(r.type||'打刀'),
                               fl:Number(r.fl)||0, src:String(r.src||''),
                               pk:Number(r.pk) === 1 ? 1 : 0};
                     }), updatedAt:Date.now()};
    pub.disabled = true; pub.textContent = '发布中…';
    try{
      const res = await tplRpc('honmaru_tpl_put', {p_data:JSON.stringify(payload), p_proof:proof});
      if(res && res.ok){
        const nChg = di ? di.total : 0;
        TPL = tplNorm(payload); tplSaveCache(); applyTplToAll();
        tplEditSnap = null;
        toast('✅ 已发布' + (nChg ? (' · 共 ' + nChg + ' 处改动') : '') +
              '\n全服 ' + TPL.rows.length + ' 振 · 版本 v' + TPL.ver, false, 3200);
        renderTplPanel(false);
      }else{
        toast('发布失败：' + ((res && res.err) || '未知'), true);
      }
    }catch(e){
      toast('发布失败：' + ((e && e.message) || '网络错误'), true);
    }finally{ pub.disabled = false; pub.textContent = '⬆ 发布到云端（全服生效）'; }
  };
  const rel = $('#tplReloadEdit');
  if(rel) rel.onclick = function(){
    const di = tplDirtyInfo();
    if(di && di.total && !confirm('放弃这 ' + di.total + ' 处还没发布的改动？\n表格会回到线上版本。')) return;
    tplEdit = tplNorm(TPL);
    tplBase = JSON.parse(JSON.stringify(TPL.rows || []));
    tplEditNo = null; tplEditSnap = null; renderTplPanel(true);
    toast('已放弃改动，回到线上版本');
  };
}

/* 初次打开（本机还没有存档）时带的初始图鉴：直接铺全服模板（131 振） */
function seedData(){
  /* 全服共用刀帐：新账号直接铺满模板全部刀，统一标「未拥有」，拿到哪振自己改成已拥有 */
  return {ver:6, roster:1, tw:seedTw(0), open:seedOpen(), res:seedRes(), records:[], logs:[],
          searchHist:[], logSearchHist:[], rosterLock:{on:0, at:0, n:0}, tplVer:TPL.ver,
          actTypes:seedActTypes(), calc:seedCalc()};
}
/* 新建账号：按全服模板铺满刀帐、全部「未拥有」；资源/活动/记录仍从零开始 */
function blankData(){
  return {ver:6, roster:1, tw:seedTw(0), open:seedOpen(), res:[], records:[], logs:[],
          searchHist:[], logSearchHist:[], rosterLock:{on:0, at:0, n:0}, tplVer:TPL.ver,
          actTypes:seedActTypes(),
          calc:{acts:[], cur:'', curS:'', boost:true, lvlSync:true}};
}
/* 变动日志：{id, kind, no, name, act, ses, src, date, changes:[{f, ...}], ts}
   kind = sword（图鉴字段） / ranbu（活动登记喂刀 +1） / res（资源快照变化） */
const LOG_FIELDS = {name:'名称', type:'刀种', fl:'花数', k:'极化', r:'乱舞', rp:'乱舞进度', lv:'等级', plv:'极化等级', exp:'经验', src:'获取方式', own:'拥有状态', note:'备注', date:'日期', p199:'极199进度'};
const LOG_KINDS = {sword:'图鉴', ranbu:'乱舞 +1', res:'资源', new:'新刀', del:'删除'};
/* 日志最多留这么多条，超出把最旧的挤掉。只影响明细与每日统计的历史，图鉴 / 资源数据不受影响 */
const LOG_MAX = 2000;
/* 搜索历史：两个搜索框各留这么多条，满了一条新的挤掉最早那条 */
const SEARCH_HIST_MAX = 10;
function normSearchHist(a){
  if(!Array.isArray(a)) return [];
  const out = [];
  a.forEach(function(x){
    const s = String(x == null ? '' : x).trim();
    if(s && s.length <= 80 && out.indexOf(s) < 0) out.push(s);
  });
  return out.slice(-SEARCH_HIST_MAX);   /* 留最近 10 条，最早的在最前 */
}
/* 记住一次搜索：去掉重复、加到末尾、超出就挤掉最早的 */
function pushSearchHist(kind, val){
  const s = String(val == null ? '' : val).trim();
  if(!s || s.length > 80) return;
  const d = curData(); if(!d) return;
  const key = (kind === 'log') ? 'logSearchHist' : 'searchHist';
  const arr = normSearchHist(d[key]);
  const i = arr.indexOf(s);
  if(i >= 0) arr.splice(i, 1);
  arr.push(s);
  if(arr.length > SEARCH_HIST_MAX) arr.splice(0, arr.length - SEARCH_HIST_MAX);
  d[key] = arr;
  save();
}
/* 搜索框历史下拉：聚焦弹出、点选回填、回车/失焦记一条、底部清除。
   apply(v) 由调用方负责回填搜索框并触发对应渲染。 */
function bindSearchHist(inp, wrap, drop, kind, apply){
  if(!inp || !wrap || !drop) return;
  const key = (kind === 'log') ? 'logSearchHist' : 'searchHist';
  let keepOpen = false;   /* 点条目 / 点清除时，别让随后的 blur 把下拉关掉 */
  const render = function(){
    const d = curData();
    const list = (d ? normSearchHist(d[key]) : []).slice().reverse();  /* 最新在最上 */
    let html = '';
    if(!list.length){
      html = '<div class="shist-empty">还没有搜索记录，搜过之后会出现在这里</div>';
    }else{
      html = '<div class="shist-hd"><b>最近搜索</b><span>共 ' + list.length + ' 条</span></div>' +
        list.map(function(s){
          return '<button class="shist-item" data-v="' + esc(s) + '"><span class="shico">🕘</span>' +
                 '<span class="shtxt">' + esc(s) + '</span></button>';
        }).join('');
    }
    html += '<div class="shist-foot"><button class="shist-clear">🗑 清除搜索记录</button></div>';
    drop.innerHTML = html;
    Array.prototype.forEach.call(drop.querySelectorAll('.shist-item'), function(b){
      /* mousedown 阻止默认，避免点条目时输入框失焦把下拉关掉 */
      b.addEventListener('mousedown', function(e){ e.preventDefault(); });
      b.onclick = function(){
        const v = b.getAttribute('data-v');
        keepOpen = true;
        inp.value = v;
        apply(v);
        drop.classList.remove('show');
        setTimeout(function(){ keepOpen = false; }, 160);
      };
    });
    const cb = drop.querySelector('.shist-clear');
    if(cb){
      cb.onclick = function(){
        const dd = curData(); if(!dd) return;
        dd[key] = [];
        save(); render();
        keepOpen = true; drop.classList.add('show');
        setTimeout(function(){ keepOpen = false; }, 160);
        toast('搜索记录已清除');
      };
    }
  };
  const openDrop = function(){ render(); drop.classList.add('show'); };
  inp.addEventListener('focus', openDrop);
  /* 已经聚焦时再点一下（比如回车后下拉关了），也要重新弹出 */
  inp.addEventListener('click', openDrop);
  inp.addEventListener('keydown', function(e){
    if(e.key === 'Enter'){ pushSearchHist(kind, inp.value); drop.classList.remove('show'); }
  });
  inp.addEventListener('blur', function(){
    if((inp.value || '').trim()) pushSearchHist(kind, inp.value);
    setTimeout(function(){ if(!keepOpen) drop.classList.remove('show'); }, 120);
  });
  document.addEventListener('click', function(e){
    if(!wrap.contains(e.target) && !keepOpen) drop.classList.remove('show');
  });
}
function resItemOf(key){
  const hit = RES_ITEMS.filter(function(it){ return it.key === key; })[0];
  return hit || {key:String(key || ''), name:String(key || '资源'), icon:'📦'};
}
function normLogs(arr){
  if(!Array.isArray(arr)) return [];
  const out = [];
  arr.forEach(function(l){
    if(!l || !Array.isArray(l.changes) || !l.changes.length) return;
    const kind = LOG_KINDS[l.kind] ? l.kind : 'sword';
    const changes = [];
    l.changes.forEach(function(c){
      if(!c) return;
      if(c.f === 'ranbu'){
        if(kind !== 'ranbu' && kind !== 'sword') return;   // 编辑保存里改乱舞也会带这条
        const r = clampNum(c.r, 1, RB_MAX(), 1);
        const r2 = clampNum(c.r2, r, RB_MAX(), r);
        changes.push({f:'ranbu', r:r, rp:clampNum(c.rp, 0, 999, 0),
                      r2:r2, rp2:clampNum(c.rp2, 0, 999, 0), n:clampNum(c.n, 0, 999, 0),
                      n2:clampNum(c.n2, 0, 999, 0),
                      gain:(c.gain === undefined || c.gain === null || isNaN(Number(c.gain)))
                             ? null : Number(c.gain)});
      }else if(c.f === 'res'){
        if(kind !== 'res') return;
        const it = resItemOf(c.key);
        if(!RES_ITEMS.some(function(x){ return x.key === it.key; })) return;
        changes.push({f:'res', key:it.key,
                      from:clampNum(c.from, 0, RES_MAX, 0), to:clampNum(c.to, 0, RES_MAX, 0)});
      }else if(c.f === 'roster'){
        if(kind !== 'new' && kind !== 'del') return;
        changes.push({f:'roster', from:clampNum(c.from, 0, 9999, 0), to:clampNum(c.to, 0, 9999, 0)});
      }else if(c.f === 'date'){
        if(kind !== 'res') return;
        const a = String(c.from || ''), b = String(c.to || '');
        if(a && b && /^\d{4}-\d{2}-\d{2}$/.test(a) && /^\d{4}-\d{2}-\d{2}$/.test(b))
          changes.push({f:'date', from:a, to:b});
      }else if(kind !== 'res' && LOG_FIELDS[c.f]){
        changes.push({f:c.f, from:c.from, to:c.to});
      }
    });
    if(!changes.length) return;
    out.push({id:l.id || uid(), kind:kind, no:normNo(l.no),
              name:String(l.name || ''), act:String(l.act || '').slice(0,40),
              ses:String(l.ses || '').slice(0,30), src:String(l.src || '').slice(0,10),
              date:/^\d{4}-\d{2}-\d{2}$/.test(String(l.date || '')) ? String(l.date) : '',
              changes:changes.slice(0,8), ts:Number(l.ts) || Date.now()});
  });
  return out;
}
/* 统一写日志入口：最新的排最前，最多留 2000 条 */
function pushLog(entry){
  const d = curData();
  if(!d) return null;
  if(!Array.isArray(d.logs)) d.logs = [];
  const l = Object.assign({id:uid(), ts:Date.now(), kind:'sword', no:0, name:'',
                           act:'', ses:'', src:'', date:''}, entry);
  d.logs.unshift(l);
  capLogs(d);
  ui.logPage = 1;
  renderLogs();
  renderSidebar();
  return l;
}
/* 旧版本把 1.6 / 1.61 存成了 16000 / 16100，这里改回表格原值 */
function fixLegacyExp(d){
  if(d.ver === 4) return;
  const fix = {16:1.6, 17:1.6, 18:1.6, 19:1.6, 22:1.61, 24:1.6};
  (d.tw || []).forEach(function(x){
    if(fix[x.no] !== undefined && (x.exp === 16000 || x.exp === 16100)) x.exp = fix[x.no];
  });
  d.ver = 4;
}
/* 普刀经验栏口径最终定在「普刀累计」（含门槛），和表里「普通」页一致：
   Lv199 = 门槛 + 极化条 Lv199（太刀 185,882,300），经验 + 距 Lv199 还需能直接相加。
   V2.37 曾短暂改成存折算值（普刀累计 − 门槛），这里把那一版的数据加回门槛；
   更早的存档本来就是累计，不动。标记 expPolar：0/未设 = 累计，1 = 折算值，2 = 累计（新）。 */
function fixPuExp(d){
  if(d.expPolar === 1){
    (d.tw || []).forEach(function(x){
      if(Number(x.k) === 1) return;              // 极刀本来就是极化经验，不动
      const m = expProfile(x.type, x.fl);
      const e = Number(x.exp) || 0;
      if(!m || e <= 0) return;
      x.exp = Math.min(RES_MAX, e + m.ded);      // 折算值 → 普刀累计
    });
  }
  d.expPolar = 2;
  d.puBarFix = 1;
}
/* V2.33：极刀经验如果和等级差出一大截（>10 级），基本是以前填的占位值，
   清 0 让等级说话，避免小条显示成 Lv1 / Lv5 这种明显不对的结果 */
function fixPlaceholderExp(d){
  if(d.expFix233) return;
  (d.tw || []).forEach(function(x){
    if(Number(x.k) !== 1) return;
    const e = Number(x.exp) || 0;
    if(e <= 0) return;
    if(e < 588 || Math.abs(lvFromRawExp(x.type, e, x.fl) - clampNum(x.lv, 1, POL_MAX(), 1)) > 10) x.exp = 0;
  });
  d.expFix233 = 1;
}
/* 单条刀剑数据规整：名称 / 刀种允许改，编号保持不变 */
function normRow(o, dft){
  const base = dft || {no:(o && o.no != null ? normNo(o.no) : 0), name:'未命名', type:'打刀', k:0, r:1, lv:1, exp:0, src:''};
  const kk = Number(o && o.k) === 1 ? 1 : 0;
  const lv = clampNum(o && o.lv, 1, kk === 1 ? POL_MAX() : 99, base.lv);
  /* 经验一律不超过 RES_MAX；普刀满级（1,927,800）之后还能继续攒，所以不再按 PU_MAX 截断 */
  const ex = clampFloat(o && o.exp, 0, RES_MAX, base.exp);
  return {
    no: normNo(base.no),
    name: String((o && o.name) || base.name).trim().slice(0, 20) || base.name,
    type: TYPES.indexOf(o && o.type) >= 0 ? o.type : base.type,
    k: kk,
    r: clampNum(o && o.r, 1, RB_MAX(), base.r),
    lv: lv,
    exp: ex,
    src: String((o && o.src) || '').slice(0, 24),
    fl: clampNum(o && o.fl, 0, 6, Number(base.fl) || 0),
    rp: clampNum(o && o.rp, 0, 999, 0),
    /* 拥有状态：老数据没有这个字段，默认算已拥有 */
    own: (o && Number(o.own) === 0) ? 0 : 1,
    /* 收藏置顶：可以有多振，老数据默认不置顶；favAt 记住收藏时间，先收藏的排前面 */
    fav: (o && Number(o.fav) === 1) ? 1 : 0,
    favAt: (o && Number(o.fav) === 1) ? (Number(o.favAt) || 0) : 0,
    /* 备注：每账号私有的标注（不进全服模板），如「主力队 / 待练 / 等材料」 */
    note: String((o && o.note) || '').slice(0, 60)
  };
}
function normalize(d){
  if(!d || typeof d !== 'object') d = blankData();
  const old = Array.isArray(d.tw) ? d.tw : [];
  const oldMap = {};
  old.forEach(function(o){ if(o && o.no != null) oldMap[String(normNo(o.no))] = o; });
  const seedRows = seedTw();
  const seedMap = {};
  seedRows.forEach(function(r){ seedMap[r.no] = r; });

  let out;
  if(d.roster === 1 || (Array.isArray(d.tw) && d.tw.length === 0)){
    /* 已经铺过名单（含新建的空账号）：以存档为准，删掉的刀不会自己长回来 */
    out = old.filter(function(o){ return o && o.no != null && normNo(o.no); }).map(function(o){
      const uid = normNo(o.no), b = baseOf(uid);
      const seed = seedMap[b];
      return normRow(o, seed ? Object.assign({}, seed, {no:uid}) : {no:uid, name:'未命名', type:'打刀', k:0, r:1, lv:1, exp:0, src:''});
    });
  }else{
    /* 老存档第一次打开：按内置刀帐补全一次，之后打上 roster 标记 */
    out = seedRows.map(function(row){
      const o = oldMap[String(row.no)];
      return o ? normRow(o, row) : row;
    });
    /* 编号超出内置刀帐的刀（后续增补的）保留下来；分身刀（sub>0）也一并保留 */
    old.forEach(function(o){
      if(!o || o.no == null) return;
      const uid = normNo(o.no), b = baseOf(uid);
      if(!uid) return;
      if(!seedMap[b] || subOf(uid) > 0) out.push(normRow(o, {no:uid, name:'未命名', type:'打刀', k:0, r:1, lv:1, exp:0, src:''}));
    });
    d.roster = 1;
  }
  out.sort(function(a,b){ return cmpNo(a.no, b.no); });
  /* 老存档没有收藏时间：按编号顺序补一个很小的序号（1、2、3…），
     之后新收藏的用 Date.now()，必然排在它们后面 —— 先收藏的始终在前 */
  let fseq = 0;
  out.filter(function(x){ return Number(x.fav) === 1; })
     .sort(function(a,b){ return cmpNo(a.no, b.no); })
     .forEach(function(x){ if(!(Number(x.favAt) > 0)) x.favAt = ++fseq; });
  out.forEach(function(x){ if(Number(x.fav) !== 1) x.favAt = 0; });
  /* 老数据里花数被存成 0 的，按内置刀帐反填一次（之后手动选的「未知」不会被覆盖） */
  if(!d.flFix){
    out.forEach(function(x){
      const seedFl = FLOWER[baseOf(x.no) - 1];
      if(!(Number(x.fl) > 0) && seedFl) x.fl = seedFl;
    });
    d.flFix = 1;
  }
  /* 有等级但没填经验的刀：一次性把经验反填成「该等级对应的最低经验」。
     以前这类刀的存储值是 0，只是卡片上临时估算成最低值显示；升级时日志 / 每日统计
     就拿 0 当起点，把从 1 级攒到当前等级的经验全算成这一次涨的。反填后起点真实，
     后续升级按等级对应的最低经验计算。普刀用 puCum、极化用 cumExp，和 expShown
     的估算口径一致，所以反填前后卡片显示的数字不变。只补 Lv>1 的，Lv1 的最低成本就是 0。 */
  if(!d.expLvFix){
    out.forEach(function(x){
      if(Number(x.lv) > 1 && !(Number(x.exp) >= EXP_MIN_VALID)){
        x.exp = expForLv(x.type, x.lv, x.fl, x.k);
      }
    });
    d.expLvFix = 1;
  }
  out.forEach(function(x){
    if(x.r >= RB_MAX()){ x.r = RB_MAX(); x.rp = 0; return; }
    const cap = (typeof ranbuNeed === 'function') ? ranbuNeed(x.fl, x.r) : 0;
    /* 花数未知（0）时算不出上限，先保留已填的进度，别清掉 */
    if(cap) x.rp = clampNum(x.rp, 0, cap, 0);
    else if(Number(x.fl) > 0) x.rp = 0;
  });
  d.tw = out;
  /* 应用全服刀帐模板：name/type/fl/src 以模板为准；仅当模板版本升高时补齐新刀。
     老账号 tplVer 缺省为 0，会在首次迁移时补上第 131 振并打上版本标记。 */
  applyTplToData(d);
  if(!Number(d.tplVer)) d.tplVer = TPL.ver;
  if(!Array.isArray(d.open) || !d.open.length){
    d.open = d.tw.filter(function(x){ return x.k === 1; }).map(function(x){ return x.no; });
  }else{
    const valid = {};
    d.tw.forEach(function(x){ valid[String(x.no)] = 1; });
    d.open = d.open.map(normNo).filter(function(no){ return valid[String(no)]; });
    // 已极化的必然已开放，做一次并集，避免历史数据不一致
    d.tw.forEach(function(x){ if(x.k === 1 && d.open.indexOf(x.no) < 0) d.open.push(x.no); });
  }
  if(!Array.isArray(d.res)) d.res = seedRes();
  /* 搜索历史：老存档没有就补空数组，并钳制到最近 10 条 */
  d.searchHist = normSearchHist(d.searchHist);
  d.logSearchHist = normSearchHist(d.logSearchHist);
  /* 刀账锁定：老存档默认未锁定 */
  if(!d.rosterLock || typeof d.rosterLock !== 'object' || Array.isArray(d.rosterLock)){
    d.rosterLock = {on:0, at:0, n:0};
  }
  d.rosterLock.on = Number(d.rosterLock.on) === 1 ? 1 : 0;
  d.rosterLock.at = Number(d.rosterLock.at) || 0;
  d.rosterLock.n = Number(d.rosterLock.n) || 0;
  if(!d.dayAgg || typeof d.dayAgg !== 'object' || Array.isArray(d.dayAgg)) d.dayAgg = {};
  /* 归档明细不是数组就当没有（手改 / 同步码截断过的数据别把渲染撑崩） */
  Object.keys(d.dayAgg).forEach(function(k){
    const a = d.dayAgg[k];
    if(!a || typeof a !== 'object'){ delete d.dayAgg[k]; return; }
    if(a.l !== undefined && !Array.isArray(a.l)) delete a.l;
  });
  if(!Array.isArray(d.records)) d.records = [];
  /* 活动类型配置：预置 5 个（秘宝之里默认门票 300），可在「活动设置」页增删改。
     老存档没有就补一份；已配置的以用户值为准，只补齐缺失字段。 */
  if(!Array.isArray(d.actTypes) || !d.actTypes.length) d.actTypes = seedActTypes();
  else{
    d.actTypes = d.actTypes.filter(function(t){ return t && typeof t.name === 'string' && t.name.trim(); }).map(function(t){
      return {name:String(t.name).trim().slice(0, 40), price:clampNum(t.price, 0, RES_MAX, 0)};
    });
  }
  d.calc = normCalc(d.calc);
  d.logs = normLogs(d.logs);
  fixLegacyExp(d);
  fixPuExp(d);
  fixPlaceholderExp(d);
  return d;
}
