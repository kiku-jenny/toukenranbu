/* =========================================================
   公告 / 反馈 / 弹窗
   ========================================================= */
function openModal(o){
  const root = $('#modalRoot');
  // 抽屉打开时先把抽屉收掉，避免它压住弹窗（手机端曾因此看不到公告内容）
  $('#sidebar').classList.remove('open');
  $('#scrim').classList.remove('on');
  const acts = o.actions || [{text:'关闭', cls:'btn', onClick:closeModal}];
  root.innerHTML = '<div class="scrim on" id="mScrim"></div>' +
    '<div class="modal on" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>'+esc(o.title)+'</h3><button class="modal-x" id="mX">✕</button></div>' +
      (o.sub ? '<p class="modal-sub">'+o.sub+'</p>' : '') +
      '<div class="modal-body">'+(o.body || '')+'</div>' +
      '<div class="modal-foot">' +
        acts.map(function(a,i){ return '<button class="'+a.cls+'" data-act="'+i+'">'+esc(a.text)+'</button>'; }).join('') +
      '</div>' +
    '</div>';
  $('#mX').onclick = closeModal;
  $('#mScrim').onclick = closeModal;
  acts.forEach(function(a,i){
    const b = root.querySelector('[data-act="'+i+'"]');
    if(b) b.onclick = a.onClick;
  });
  document.body.style.overflow = 'hidden';
}
function closeModal(){
  $('#modalRoot').innerHTML = '';
  document.body.style.overflow = '';
}

const NOTICE_DATA_SRC = 'notice-data.js?h=e0647075a5';
let noticeLoading = false;
function openNotice(){
  const show = function(items){
    openModal({
      title:'📢 公告与更新',
      sub:'刀剑乱舞管家 · 本地离线版，所有数据只存在你这台设备的浏览器里。',
      body: items.map(function(it){
        return '<div class="notice-item"><b>'+it[0]+'<span class="notice-tag">'+it[2]+'</span></b>'+it[1]+'</div>';
      }).join('')
    });
  };
  const cached = window.HM_NOTICE_ITEMS;
  if(cached && cached.length){ show(cached); return; }
  if(noticeLoading) return;
  noticeLoading = true;
  toast('正在加载公告…');
  const sc = document.createElement('script');
  sc.src = NOTICE_DATA_SRC;
  sc.onload = function(){
    noticeLoading = false;
    const list = window.HM_NOTICE_ITEMS;
    if(list && list.length) show(list);
    else toast('公告加载失败，请稍后再试', true);
  };
  sc.onerror = function(){
    noticeLoading = false;
    toast('公告加载失败，请检查网络后再试', true);
  };
  document.head.appendChild(sc);
}

/* =========================================================
   极化开放名单（后续开放新极化时在这里更新上限）
   ========================================================= */
function openOpenPool(){
  /* 极化开放名单全服一致：只能查看，改动要作者在「刀帐模板 · 作者管理」里改并发布 */
  const d = curData();
  if(!d){ toast('请先新建账号', true); return; }
  const sel = new Set(Array.isArray(d.open) ? d.open : []);
  const fixed = {};
  d.tw.forEach(function(x){ if(x.k === 1) fixed[x.no] = 1; });

  const rows = d.tw.slice().sort(function(a,b){ return cmpNo(a.no, b.no); }).map(function(x){
    const lock = !!fixed[x.no];
    const on = sel.has(baseOf(x.no));   /* 开放状态按基础号，分身共享 */
    return '<label class="pool-item' + (lock ? ' locked' : '') + '" data-no="' + x.no + '" data-name="' +
        esc((x.name + ' ' + x.no + ' ' + x.type).toLowerCase()) + '">' +
      '<input type="checkbox" data-no="' + x.no + '"' + (on ? ' checked' : '') + ' disabled>' +
      '<span class="pi-no">' + padNo(x.no) + '</span>' +
      '<span class="pi-name">' + esc(x.name) + '</span>' +
      (lock ? '<i class="pi-lock">已极化</i>' : '') +
    '</label>';
  }).join('');

  openModal({
    title:'⚙ 极化开放（全服统一）',
    sub:'目前开放 ' + sel.size + ' 振 · 极化上限 Lv' + POL_MAX() + ' · 乱舞上限 ' + RB_MAX() +
        '。这份名单全服一致，由作者在「📖 刀帐模板 → 作者管理」里勾选「可极化」并发布，所有账号下次打开自动同步。',
    body:
      '<div class="pool-bar">' +
        '<input class="input" id="poolSearch" placeholder="搜索刀名 / 编号 / 刀种" style="margin:0;">' +
        '<button class="chip ghost" id="poolOnly">只看未开放</button>' +
      '</div>' +
      '<div class="pool-tip">这里只能查看。已极化的刀会自动保持开放；新开放的刀由作者发布后，卡片里的「极」按钮立刻可用，不需要每个人自己勾。</div>' +
      '<div class="pool-list" id="poolList">' + rows + '</div>' +
      '<div class="pool-count" id="poolCount"></div>',
    actions:[{text:'知道了', cls:'btn primary', onClick:closeModal}]
  });

  const total = d.tw.length, n = sel.size;
  const box = $('#poolCount');
  if(box) box.innerHTML = '已开放 <b>' + n + '</b> / ' + total + ' 振 · 未开放 <b>' + (total - n) + '</b> 振';

  const list = $('#poolList');
  let onlyOpen = false;
  const applyFilter = function(){
    const q = ($('#poolSearch').value || '').trim().toLowerCase();
    Array.prototype.forEach.call(list.children, function(it){
      const on = sel.has(baseOf(it.dataset.no));
      let show = q ? it.dataset.name.indexOf(q) >= 0 : true;
      if(onlyOpen && on) show = false;
      it.hidden = !show;
    });
  };
  $('#poolSearch').addEventListener('input', applyFilter);
  $('#poolOnly').onclick = function(){
    onlyOpen = !onlyOpen;
    this.classList.toggle('on', onlyOpen);
    this.textContent = onlyOpen ? '✓ 只看未开放' : '只看未开放';
    applyFilter();
  };
}

/* =========================================================
   活动设置页：活动类型 + 门票单价（活动记录读取此配置）
   ========================================================= */
function renderActSet(){
  const box = $('#actSetBody');
  if(!box) return;
  const d = curData();
  const list = (d && Array.isArray(d.actTypes)) ? d.actTypes : [];
  const edit = !!asUnlocked;
  box.classList.toggle('locked', !edit);
  let h = '<div class="as-card">' +
    '<h3>🎪 活动类型' +
      '<span class="as-lockbadge ' + (edit ? 'edit' : 'lock') + '">' + (edit ? '🔓 编辑中' : '🔒 已锁定') + '</span>' +
    '</h3>' +
    '<p class="as-sub">这里维护所有活动类型，新增活动记录时从这里选。门票单价、活动总 PT 数和类型放在一起，改一处全局生效。</p>' +
    '<div class="as-head"><span>活动类型</span><span>门票单价（小判/张）</span><span>活动总pt数</span><span>操作</span></div>' +
    '<div class="as-list">' +
      (list.length ? list.map(function(t, i){
        const pr = Number(t.price) > 0 ? (t.price + ' 小判/张') : '不需要门票';
        const pt = Number(t.pt) > 0 ? (fmtNum(t.pt) + ' pt') : '未设置';
        return '<div class="as-row" data-asi="'+i+'">' +
          '<span class="as-name" title="'+esc(t.name)+'">'+esc(t.name)+'</span>' +
          (edit
            ? '<input class="as-price" data-asprice="'+i+'" type="number" min="0" max="999999999" step="1" ' +
                'value="'+(Number(t.price)>0 ? t.price : '')+'" placeholder="留空=免门票">' +
              '<input class="as-price" data-aspt="'+i+'" type="number" min="0" max="999999999" step="1" ' +
                'value="'+(Number(t.pt)>0 ? t.pt : '')+'" placeholder="留空=不设目标">' +
              '<span class="as-ops">' +
                '<button data-asedit="'+i+'" title="改名">✎</button>' +
                '<button class="danger" data-asdel="'+i+'" title="删除">🗑</button>' +
              '</span>'
            : '<span class="as-price-ro' + (Number(t.price) > 0 ? '' : ' off') + '">' + pr + '</span>' +
              '<span class="as-price-ro' + (Number(t.pt) > 0 ? '' : ' off') + '">' + pt + '</span>') +
        '</div>';
      }).join('') : '<div class="muted" style="padding:12px 2px;font-size:11.5px;">还没有活动类型' +
        (edit ? '，点下面「＋ 新增活动类型」' : '') + '</div>') +
    '</div>' +
    (edit
      ? '<div class="as-foot"><button class="btn primary" id="btnAsAdd">＋ 新增活动类型</button>' +
        '<button class="btn" id="btnAsLock">🔒 锁定</button></div>'
      : '<div class="as-lockbar"><button class="btn primary" id="btnAsUnlock">🔓 解锁编辑</button>' +
        '<span class="as-locknote">已锁定：不能改名、改价、增删。点「解锁编辑」输入密码后才能修改。</span></div>') +
    '<div class="as-tip">门票单价留空 = 该活动不需要门票，活动记录页不会显示门票区。<b>秘宝之里</b>默认 300 小判/张。活动总 pt 数留空 = 记录该活动时<b>不显示目标与 PT 模块</b>；填了就会在活动记录页出现「记录当前 PT / 每日记录 / 目标进度与接下来每日计划」。改完自动保存，活动记录页立即读取新值。已买过的门票记录不会被改动。</div>' +
  '</div>';
  box.innerHTML = h;
}

/* 解锁编辑：没设过密码 → 引导设密码；已设过 → 输密码校验 */
function asUnlockFlow(){
  if(!asGetPw()){
    openModal({
      title:'🔐 设置编辑密码',
      sub:'活动设置默认锁定，只有输入密码才能修改。先设一个密码，只存在本机（不随存档同步），以后每次解锁都要输它。',
      body:'<label class="fld"><span>设置密码</span><input type="password" id="asPw1" maxlength="32" placeholder="输入密码" autocomplete="off"></label>' +
        '<label class="fld"><span>再输一次</span><input type="password" id="asPw2" maxlength="32" placeholder="确认密码" autocomplete="off"></label>' +
        '<div class="as-tip" style="margin-top:12px;">密码忘了会被锁住：到时清除浏览器本网站的本地数据即可重设（会同时清空本应用数据，请谨慎）。</div>',
      actions:[
        {text:'取消', cls:'btn', onClick:closeModal},
        {text:'设定并解锁', cls:'btn primary', onClick:function(){
          const a = ($('#asPw1').value || ''), b = ($('#asPw2').value || '');
          if(a.length < 4){ toast('密码至少 4 位', true); $('#asPw1').focus(); return; }
          if(a !== b){ toast('两次输入不一致', true); $('#asPw2').focus(); return; }
          asSetPw(asEnc(a));
          asUnlocked = true; closeModal(); renderActSet(); toast('密码已设定，可以编辑了');
        }}
      ]
    });
    setTimeout(function(){ const el = $('#asPw1'); if(el) el.focus(); }, 60);
    return;
  }
  openModal({
    title:'🔓 解锁编辑',
    sub:'输入编辑密码才能修改活动类型和门票单价。',
    body:'<label class="fld"><span>密码</span><input type="password" id="asPwIn" maxlength="32" placeholder="输入密码" autocomplete="off"></label>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'解锁', cls:'btn primary', onClick:function(){
        const v = ($('#asPwIn').value || '');
        if(asEnc(v) !== asGetPw()){ toast('密码不对', true); $('#asPwIn').select(); return; }
        asUnlocked = true; closeModal(); renderActSet(); toast('已解锁，可以编辑了');
      }}
    ]
  });
  setTimeout(function(){ const el = $('#asPwIn'); if(el) el.focus(); }, 60);
}
function asAddType(){
  openModal({
    title:'＋ 新增活动类型',
    sub:'输入活动类型名称，比如「联动活动」。门票单价可稍后在列表里填。',
    body:'<label class="fld"><span>活动类型名称</span><input type="text" id="asName" maxlength="40" placeholder="如 联动活动"></label>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'添加', cls:'btn primary', onClick:function(){
        const name = ($('#asName').value || '').trim();
        if(!name){ toast('名称不能为空', true); $('#asName').focus(); return; }
        const d = curData();
        if(d.actTypes.some(function(t){ return t.name === name; })){ toast('这个活动类型已存在', true); return; }
        d.actTypes.push({name:name, price:0, pt:0});
        save(); closeModal(); renderActSet(); toast('已添加活动类型「'+name+'」');
      }}
    ]
  });
  setTimeout(function(){ const el=$('#asName'); if(el){ el.focus(); el.select(); } }, 60);
}
function asEditType(i){
  const d = curData(), t = d.actTypes[i];
  if(!t) return;
  openModal({
    title:'✎ 修改活动类型',
    sub:'改名后，用旧名字建的活动会自动归到新名字下（按名称匹配门票配置）。',
    body:'<label class="fld"><span>活动类型名称</span><input type="text" id="asEditName" maxlength="40" value="'+esc(t.name)+'"></label>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){
        const name = ($('#asEditName').value || '').trim();
        if(!name){ toast('名称不能为空', true); return; }
        if(name !== t.name && d.actTypes.some(function(x){ return x.name === name; })){ toast('这个活动类型已存在', true); return; }
        t.name = name;
        save(); closeModal(); renderActSet(); toast('已改为「'+name+'」');
      }}
    ]
  });
  setTimeout(function(){ const el=$('#asEditName'); if(el){ el.focus(); el.select(); } }, 60);
}
function asDelType(i){
  const d = curData(), t = d.actTypes[i];
  if(!t) return;
  if(!confirm('删除活动类型「'+t.name+'」？\n已有的活动记录不会删除，只是不再有这个类型配置。')) return;
  d.actTypes.splice(i, 1);
  save(); renderActSet(); toast('已删除「'+t.name+'」');
}

