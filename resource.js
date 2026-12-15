/* =========================================================
   资源
   ========================================================= */
function resAsc(d){
  return d.res.slice().sort(function(a,b){
    if(a.date === b.date) return (a.ts||0) - (b.ts||0);
    return a.date < b.date ? -1 : 1;
  });
}
function renderResources(){
  const d = curData();
  if(!d) return;
  const asc = resAsc(d);
  const last = asc[asc.length-1] || null;
  const prev = asc.length > 1 ? asc[asc.length-2] : null;

  $('#resCount').textContent = '共 ' + asc.length + ' 条';

  $('#resStats').innerHTML = RES_ITEMS.map(function(it){
    const val = last ? (last.vals[it.key] || 0) : 0;
    const dPrev = prev ? val - (prev.vals[it.key] || 0) : null;
    function cls(n){ return n > 0 ? 'up' : (n < 0 ? 'down' : 'flat'); }
    function txt(n){ return n > 0 ? '▲ +' + fmtNum(n) : (n < 0 ? '▼ -' + fmtNum(-n) : '— 0'); }
    return '<div class="res-card">' +
      '<div class="res-name">'+it.icon+' '+it.name+'</div>' +
      '<div class="res-val">'+fmtNum(val)+'</div>' +
      '<div class="res-delta">' +
        '<span class="'+cls(dPrev||0)+'">较上次 ' + (dPrev === null ? '—' : txt(dPrev)) + '</span>' +
      '</div>' +
    '</div>';
  }).join('');

  renderResPeriod(d, asc);

  const body = $('#resBody');
  if(!asc.length){
    body.innerHTML = '<tr><td colspan="7" class="res-empty">还没有任何记录，上面填一组数值保存即可开始。</td></tr>';
    return;
  }
  const rows = asc.slice().reverse();
  body.innerHTML = rows.map(function(r){
    const idx = asc.indexOf(r);
    const p = idx > 0 ? asc[idx-1] : null;
    const cells = RES_ITEMS.map(function(it){
      const v = r.vals[it.key] || 0;
      let delta = '';
      if(p){
        const n = v - (p.vals[it.key] || 0);
        const c = n > 0 ? 'up' : (n < 0 ? 'down' : 'flat');
        delta = '<i class="'+c+'">' + (n > 0 ? '+' + fmtNum(n) : (n < 0 ? '-' + fmtNum(-n) : '0')) + '</i>';
      }
      return '<td><b>'+fmtNum(v)+'</b>' + delta + '</td>';
    }).join('');
    return '<tr>' +
      '<td>'+esc(r.date)+(r.actName ? '<span class="res-tag" title="'+esc(r.actName)+'">活动</span>' : '')+'</td>' + cells +
      '<td class="res-ops"><button class="res-edit" data-id="'+r.id+'">编辑</button>' +
        '<button class="res-del" data-id="'+r.id+'">删除</button></td>' +
    '</tr>';
  }).join('');
  $$('#resBody .res-edit').forEach(function(b){
    b.onclick = function(){ openResEdit(b.dataset.id); };
  });
  $$('#resBody .res-del').forEach(function(b){
    b.onclick = function(){
      const id = b.dataset.id;
      d.res = d.res.filter(function(x){ return x.id !== id; });
      save(); renderResources(); toast('该条资源记录已删除');
    };
  });
}
/* ---------- 每周 / 每月增长 ---------- */
let resPeriod = 'week';
function resDayStr(d){
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function weekStartKey(dateStr){
  const d = new Date(dateStr + 'T00:00:00');
  if(isNaN(d.getTime())) return String(dateStr || '').slice(0, 10);
  const off = (d.getDay() + 6) % 7;          // 周一为一周之始
  d.setDate(d.getDate() - off);
  return resDayStr(d);
}
function resPeriodKey(dateStr, mode){
  if(mode === 'month') return String(dateStr || '').slice(0, 7);
  return weekStartKey(dateStr);
}
function resMd(d){ return (d.getMonth()+1) + '/' + String(d.getDate()).padStart(2,'0'); }
function resPeriodLabel(key, mode){
  if(mode === 'month'){
    const p = key.split('-');
    return p[0] + ' 年 ' + Number(p[1]) + ' 月';
  }
  const st = new Date(key + 'T00:00:00');
  if(isNaN(st.getTime())) return key;
  const en = new Date(st);
  en.setDate(st.getDate() + 6);
  return resMd(st) + ' – ' + resMd(en);
}
function renderResPeriod(d, asc){
  const body = $('#resPeriodBody');
  if(!body) return;
  const mode = resPeriod;
  const groups = [];
  const pos = {};
  asc.forEach(function(r){
    const k = resPeriodKey(r.date, mode);
    if(!(k in pos)){ pos[k] = groups.length; groups.push({key:k, rows:[]}); }
    groups[pos[k]].rows.push(r);
  });
  $$('#resTabs .res-tab').forEach(function(b){
    b.classList.toggle('active', b.dataset.period === mode);
  });
  if(!groups.length){
    body.innerHTML = '<tr><td colspan="6" class="res-empty">还没有记录，先在上面保存一条。</td></tr>';
    return;
  }
  const out = groups.map(function(g, i){
    const prevG = i > 0 ? groups[i-1] : null;
    const base = prevG ? prevG.rows[prevG.rows.length-1] : (g.rows.length > 1 ? g.rows[0] : null);
    const last = g.rows[g.rows.length-1];
    const cells = RES_ITEMS.map(function(it){
      if(!base) return '<td><i class="flat">—</i></td>';
      const n = (last.vals[it.key] || 0) - (base.vals[it.key] || 0);
      const c = n > 0 ? 'up' : (n < 0 ? 'down' : 'flat');
      return '<td><i class="' + c + '">' +
        (n > 0 ? '+' + fmtNum(n) : (n < 0 ? '-' + fmtNum(-n) : '0')) + '</i></td>';
    }).join('');
    return '<tr><td>' + esc(resPeriodLabel(g.key, mode)) + '</td>' + cells + '</tr>';
  });
  body.innerHTML = out.reverse().join('');
}

/* 编辑某一条：改完日期或数值后，卡片、每一行的「较上次」、周 / 月增长都按新数据重算 */
function openResEdit(id){
  const d = curData();
  if(!d) return;
  const r = d.res.filter(function(x){ return x.id === id; })[0];
  if(!r){ toast('没找到这条记录，刷新一下试试', true); return; }
  const fields = RES_ITEMS.map(function(it){
    const v = r.vals[it.key];
    return '<label class="fld"><span>' + it.icon + ' ' + it.name + '</span>' +
      '<input type="number" inputmode="numeric" min="0" max="' + RES_MAX + '" ' +
      'id="er' + it.key + '" value="' + (v === undefined || v === null ? '' : v) + '"></label>';
  }).join('');
  openModal({
    title: '编辑资源记录',
    sub: '保存后这一条的数值、较上次和周 / 月增长都会跟着重算，改动会补一条日志（标「编辑更新」）。',
    body: '<div class="res-edit-form">' +
        '<label class="fld"><span>日期</span><input type="date" id="erDate" value="' + esc(r.date) + '"></label>' +
        '<div class="res-edit-grid">' + fields + '</div>' +
      '</div>',
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){ saveResEdit(id); }}
    ]
  });
}
function saveResEdit(id){
  const d = curData();
  if(!d) return;
  const r = d.res.filter(function(x){ return x.id === id; })[0];
  if(!r){ closeModal(); return; }
  const dateEl = $('#erDate');
  const date = (dateEl && dateEl.value) ? dateEl.value : r.date;
  const vals = {};
  RES_ITEMS.forEach(function(it){
    const el = $('#er' + it.key);
    vals[it.key] = clampNum(el && el.value !== '' ? el.value : 0, 0, RES_MAX, 0);
  });
  /* 改完也要留痕：日期挪了、数值变了都写进一条新日志，能看到「从多少改成多少」 */
  const oldDate = r.date;
  const oldVals = Object.assign({}, r.vals || {});
  const changes = [];
  if(date !== oldDate) changes.push({f:'date', from:oldDate, to:date});
  /* 编辑修改的是「数值填错的那条」，基准要用它上一条记录的数值，
     不能用这条自身的旧值（填错时旧值就是错的，日志会变成 0→新值）。
     只对用户真正改动的字段记日志，没动的字段不记。
     prev 取按日期排序后、这条记录前面最近的一条；没有上一条才回退到旧值。 */
  const prev = resAsc(d).filter(function(x){ return x.id !== id && x.date <= date; }).pop() || null;
  RES_ITEMS.forEach(function(it){
    const oldV = clampNum(oldVals[it.key], 0, RES_MAX, 0);
    if(oldV === vals[it.key]) return;                 /* 这项没改，不记日志 */
    const from = clampNum(prev && prev.vals[it.key] !== undefined && prev.vals[it.key] !== null
      ? prev.vals[it.key] : oldV, 0, RES_MAX, 0);
    changes.push({f:'res', key:it.key, from:from, to:vals[it.key]});
  });
  r.date = date;
  r.vals = vals;
  if(changes.length){
    pushLog({kind:'res', name:'资源记录', date:date, src:'编辑', changes:changes});
  }
  save();
  closeModal(); renderResources();
  toast('已更新 ' + date + ' 的资源记录' +
    (changes.length ? ' · ' + changes.length + ' 项改动\n' + changeToast(changes).join('\n') : ' · 没有改动'), false, 4600);
}

function addRes(){
  const d = curData();
  if(!d){ toast('请先新建账号', true); return; }
  const date = $('#resDate').value || fmtDate(new Date());
  const vals = {};
  const filled = {};
  let has = false;
  for(const it of RES_ITEMS){
    const el = $('#res' + it.key.charAt(0).toUpperCase() + it.key.slice(1));
    const raw = (el.value || '').trim();
    if(raw !== ''){ has = true; filled[it.key] = true; }
    vals[it.key] = clampNum(raw === '' ? 0 : raw, 0, RES_MAX, 0);
  }
  if(!has){ toast('至少填一项资源数值', true); return; }
  /* 有条目空着时先弹窗确认，别默默当 0 存进去 */
  const emptyKeys = RES_ITEMS.filter(function(it){ return !filled[it.key]; })
                             .map(function(it){ return it.key; });
  if(emptyKeys.length){
    openResMissing(date, vals, emptyKeys);
    return;
  }
  commitRes(date, vals, RES_ITEMS.map(function(it){ return it.key; }));
}

/* 保存一条资源记录：logKeys 标明这几种资源这次要跟上次比、记进日志 */
function commitRes(date, vals, logKeys){
  const d = curData();
  if(!d) return;
  const prev = resAsc(d).filter(function(r){ return r.date <= date; }).pop() || null;
  d.res.push({id:uid(), date:date, vals:Object.assign({}, vals), ts:Date.now()});
  RES_ITEMS.forEach(function(it){
    const el = $('#res' + it.key.charAt(0).toUpperCase() + it.key.slice(1));
    if(el) el.value = '';
  });
  let logged = 0, resDetail = '';
  if(prev){
    const changes = [];
    RES_ITEMS.forEach(function(it){
      if(logKeys.indexOf(it.key) < 0) return;
      const from = clampNum(prev.vals[it.key], 0, RES_MAX, 0);
      if(from !== vals[it.key]) changes.push({f:'res', key:it.key, from:from, to:vals[it.key]});
    });
    if(changes.length){
      pushLog({kind:'res', name:'资源记录', date:date, src:'手动', changes:changes});
      logged = changes.length;
      resDetail = changeToast(changes).join('\n');
    }
  }
  save(); renderResources();
  toast('已保存 ' + date + ' 的资源记录' + (logged ? ' · ' + logged + ' 项变动\n' + resDetail : ''), false, 4600);
}

/* 有资源项没填时：列出空项，让用户选 按 0 / 沿用上次 / 返回重填 */
function openResMissing(date, vals, emptyKeys){
  const d = curData();
  const prev = resAsc(d).filter(function(r){ return r.date <= date; }).pop() || null;
  const nameOf = function(k){
    const it = RES_ITEMS.filter(function(x){ return x.key === k; })[0];
    return it ? (it.icon + ' ' + it.name) : k;
  };
  const filledKeys = RES_ITEMS.filter(function(it){ return emptyKeys.indexOf(it.key) < 0; })
                              .map(function(it){ return it.key; });
  const rows = emptyKeys.map(function(k){
    const last = prev && prev.vals[k] !== undefined && prev.vals[k] !== null
      ? fmtNum(prev.vals[k]) : '—';
    return '<div class="res-miss"><b>' + esc(nameOf(k)) + '</b><span>上次 ' + last + ' · 不填按 0</span></div>';
  }).join('');
  openModal({
    title: '有 ' + emptyKeys.length + ' 项资源没填',
    sub: '这些项空着：' + emptyKeys.map(nameOf).join('、') + '。怎么存？',
    body: '<div class="res-miss-list">' + rows + '</div>' +
      '<p class="cloud-tip">选「按 0 记」会把空项当作 0；「沿用上次」会填上一条记录的数值；「返回重填」不会保存，回去把数值补上。</p>',
    actions: [
      {text:'返回重填', cls:'btn', onClick:closeModal},
      {text:'沿用上次', cls:'btn', onClick:function(){
        if(!prev){ toast('还没有上一条记录可以沿用', true); return; }
        const v = Object.assign({}, vals);
        emptyKeys.forEach(function(k){
          v[k] = clampNum(prev.vals[k] !== undefined && prev.vals[k] !== null ? prev.vals[k] : 0, 0, RES_MAX, 0);
        });
        closeModal(); commitRes(date, v, filledKeys);
      }},
      {text:'按 0 记', cls:'btn primary', onClick:function(){
        closeModal(); commitRes(date, vals, filledKeys);
      }}
    ]
  });
}

/* =========================================================
   变动记录
   ========================================================= */
const LOG_PER = 10;
const DAY_PER = 10;
function fmtTime(ts){
  const d = new Date(ts);
  function p(n){ return String(n).padStart(2,'0'); }
  return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate()) + ' ' +
         p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function timeParts(ts){
  const full = fmtTime(ts);
  return '<span class="dt">' + full.slice(0, 10) + '</span><span class="tm">' + full.slice(11) + '</span>';
}
function logVal(f, v){
  if(f === 'k') return v === 1 ? '极' : '普';
  if(f === 'plv') return 'Lv ' + (Number(v) || 0);
  if(f === 'own') return Number(v) === 0 ? '未拥有' : '已拥有';
  if(f === 'src') return String(v || '').trim() || '—';
  if(f === 'note') return String(v || '').trim() || '—';
  if(f === 'exp') return fmtNum(v);
  if(f === 'fl') return Number(v) > 0 ? Number(v) + ' 花' : '未知';
  return String(v);
}

/* 按「日期 + 时间」把一条日志对应到活动：日志时间戳要落在活动的
   [开始日 + 开始整点, 结束日 + 结束整点] 区间内才算命中；整点没填则按
   当天 00:00:00 开始 / 23:59:59 结束。多条都命中时取「开始时刻最近」的那条
   （同一天旧活动 12:00 收、新活动 15:00 开，早上的归旧、下午的归新）。
   对不上任何活动就返回空——这条日志的活动格留空。 */
function actNameAtMoment(ts){
  const d = curData();
  if(!d || !d.calc || !Array.isArray(d.calc.acts) || !ts) return '';
  const logT = fmtTime(ts);   /* 'YYYY-MM-DD HH:MM:SS'，定宽字符串比大小即时间先后 */
  let hit = null, hitFrom = '', hitCreated = -1;
  d.calc.acts.forEach(function(a){
    (a.sessions || []).forEach(function(s){
      const sp = sesSpan(s);
      const st = validHour(s.startT) ? (s.startT + ':00') : '00:00:00';
      const et = validHour(s.endT) ? (s.endT + ':00') : '23:59:59';
      const from = sp[0] + ' ' + st;
      const to = sp[1] + ' ' + et;
      if(logT >= from && logT <= to){
        const created = a.created || 0;
        if(from > hitFrom || (from === hitFrom && created > hitCreated)){
          hitFrom = from; hitCreated = created; hit = a;
        }
      }
    });
  });
  return hit ? hit.name : '';
}
function logActOf(l){
  /* 活动归属按「日志发生日期 + 时间」精确对应活动记录的起止（含整点），
     不再用写入时固化的活动名：旧活动结束 / 换新活动 / 删除后都能正确归位，
     时刻不在任何活动区间内则留空。 */
  return actNameAtMoment(l.ts);
}
function logFlat(l, sep){
  return l.changes.map(function(c){
    if(c.f === 'ranbu'){
      const r = Number(c.r) || 1, r2 = Number(c.r2) || r;
      const rp = Number(c.rp) || 0, rp2 = Number(c.rp2) || 0;
      const nA = Number(c.n) || 0, nB = Number(c.n2) || nA;
      const g = ranbuChangeGain(c);
      return '乱舞 ' + r + (r2 === r ? '' : '→' + r2) + ' ' + (r >= RB_MAX() ? 'MAX' : rp + '/' + (nA || '?')) +
             '→' + (r2 >= RB_MAX() ? 'MAX' : rp2 + '/' + (nB || '?')) +
             ' ' + (g < 0 ? '变动 ' : '获得 ') + fmtNum(g) + ' 振';
    }
    if(c.f === 'res'){
      return resItemOf(c.key).name + ' ' + fmtNum(c.from) + '→' + fmtNum(c.to);
    }
    if(c.f === 'roster'){
      return (l.kind === 'del' ? '删除' : '新刀') + ' 刀帐变动 ' + c.from + '→' + c.to;
    }
    if(c.f === 'plv'){
      return '极化等级 Lv ' + (Number(c.from) || 0) + '→Lv ' + (Number(c.to) || 0);
    }
    if(c.f === 'p199'){
      return '极199进度 ' + (Number(c.from) || 0) + '→' + (Number(c.to) || 0);
    }
    return LOG_FIELDS[c.f] + ' ' + logVal(c.f, c.from) + '→' + logVal(c.f, c.to);
  }).join(sep === undefined ? '  ' : sep);
}
/* 保存后的 toast 明细：每条变动独占一行，直接复用日志口径（logFlat）避免两处写法不一致 */
function changeToast(changes){
  return changes.map(function(c){ return logFlat({changes:[c]}); });
}
/* 单条变动渲染成 chip：乱舞 +1 / 资源增减 / 图鉴字段 */
function logChangeHTML(c, kind, l){
  if(c.f === 'ranbu'){
    const r = Number(c.r) || 1, r2 = Number(c.r2) || r;
    const rp = Number(c.rp) || 0, rp2 = Number(c.rp2) || 0;
    const nA = Number(c.n) || 0, nB = Number(c.n2) || nA;
    /* 批量设置可以把乱舞往下改，往下的用灰底「10 → 5」，不跟升级混在一起 */
    const down = r2 < r || (r2 === r && rp2 < rp);
    const head = r2 === r ? ('乱舞 ' + r) : ('乱舞 ' + r + (down ? ' → ' : '→') + r2);
    const from = r >= RB_MAX() ? 'MAX' : (rp + '/' + (nA || '?'));
    const to = r2 >= RB_MAX() ? 'MAX' : (rp2 + '/' + (nB || '?'));
    return '<span class="chg chg-rb' + (down ? ' down' : '') + '">' + (kind === 'ranbu' ? '' : '<em>喂刀</em> ') +
           head + ' · ' + from + ' → ' + to + (!down && r2 > r ? ' 🎉' : '') + '</span>';
  }
  if(c.f === 'roster'){
    const isDel = kind === 'del';
    return '<span class="chg ' + (isDel ? 'chg-del' : 'chg-new') + '"><em>' +
           (isDel ? '删除' : '新刀') + '</em> 刀帐变动 ' + c.from + '→' + c.to + '</span>';
  }
  if(c.f === 'plv'){
    const a = Number(c.from) || 0, b = Number(c.to) || 0;
    return '<span class="chg chg-plv"><em>极化等级</em> <s>Lv ' + a + '</s> → <b>Lv ' + b + '</b></span>';
  }
  if(c.f === 'p199'){
    const a = Number(c.from) || 0, b = Number(c.to) || 0;
    return '<span class="chg chg-p199"><em>极199进度</em> <s>' + a + '</s> → <b>' + b + '</b>' +
           (b > a ? ' 🎉' : '') + '</span>';
  }
  if(c.f === 'res'){
    const it = resItemOf(c.key);
    const dv = Number(c.to) - Number(c.from);
    const txt = dv > 0 ? '+' + fmtNum(dv) : (dv < 0 ? '-' + fmtNum(-dv) : '0');
    return '<span class="chg chg-res">' + it.icon + ' ' + esc(it.name) + ' <b>' + txt + '</b>' +
           ' <span class="chg-to">→ ' + fmtNum(c.to) + '</span></span>';
  }
  /* 切极（k 变化）那条：等级 from 是普刀等级、to 是极化等级，两套口径数字
     没法直接比（普99→极72 其实没掉级）。把两侧都换算成「极化等级」来显示：
     普刀那侧按经验折算并标「(普)」，极化那侧直接取等级，于是显示成
     「(普)极72 → 极72」，两端同口径一眼能比对。 */
  if(c.f === 'lv' && l && Array.isArray(l.changes)){
    const kc = l.changes.filter(function(x){ return x.f === 'k'; })[0];
    const isConv = kc && Number(kc.from) !== Number(kc.to);
    if(isConv){
      const ec = l.changes.filter(function(x){ return x.f === 'exp'; })[0];
      const row = rowOf(l.no) || {};
      /* 任一侧都换算成极化等级：极刀直接取等级，普刀按那一侧的经验折算 */
      function sidePol(k, lvVal, expVal){
        if(Number(k) === 1) return (Number(lvVal) || 0);
        const x = Object.assign({}, row, {k:0, lv:lvVal});
        if(expVal !== undefined && expVal !== null) x.exp = expVal;
        return polarLvOf(x);
      }
      const fromPol = sidePol(kc.from, c.from, ec ? ec.from : undefined);
      const toPol   = sidePol(kc.to,   c.to,   ec ? ec.to   : undefined);
      const tag = function(k, v){ return (Number(k) === 0 ? '(普)极' : '极') + (Number(v) || 0); };
      return '<span class="chg chg-kconv"><em>等级</em> ' + tag(kc.from, fromPol) +
             ' → ' + tag(kc.to, toPol) + '</span>';
    }
  }
  return '<span class="chg">' + LOG_FIELDS[c.f] + ' <s>' + esc(logVal(c.f, c.from)) + '</s> → <b>' +
         esc(logVal(c.f, c.to)) + '</b></span>';
}
/* 变动值：只取能算差值的项。花数是属性设定（开几花），不是增减，一律不记；
   极化 / 拥有 / 名称 / 刀种这类分类字段同样不算 */
/* 一条乱舞记录「这次获得了几振」：优先用记录里存好的 gain，老日志按进度推 */
function ranbuChangeGain(c){
  const g = Number(c.gain);
  if(c.gain !== null && c.gain !== undefined && !isNaN(g)) return g;
  const r = Number(c.r) || 1, r2 = Number(c.r2) || r;
  const rp = Number(c.rp) || 0, rp2 = Number(c.rp2) || 0, n = Number(c.n) || 0;
  if(r2 > r) return (n ? Math.max(0, n - rp) : 1) + rp2;
  return rp2 - rp;
}
function logDeltaList(l){
  const out = [];
  const changes = l.changes || [];
  /* 乱舞升级那一把会把进度清零，这个负数不是「跌」，不放进变动值 */
  const rUp = changes.some(function(c){ return c.f === 'r' && Number(c.to) > Number(c.from); });
  /* 切极那条：等级是跨口径换算（普99→极72 其实都极72）不算涨跌；
     经验扣掉门槛是真实减少（41,851,974→41,081,174），照算涨跌。 */
  const kChg = changes.some(function(c){ return c.f === 'k'; });
  changes.forEach(function(c){
    if(kChg && (c.f === 'lv' || c.f === 'plv')) return;
    if(c.f === 'ranbu'){ out.push(ranbuChangeGain(c)); return; }
    if(c.f === 'roster'){ out.push((Number(c.to) || 0) - (Number(c.from) || 0)); return; }
    if(c.f === 'res'){ out.push((Number(c.to) || 0) - (Number(c.from) || 0)); return; }
    if(c.f === 'rp' && rUp) return;
    /* 普刀等级本身也变了的话，变动值里已经有它的 +N，不重复算一次极化等级 */
    if(c.f === 'plv'){
      if(!changes.some(function(x){ return x.f === 'lv'; })) out.push((Number(c.to) || 0) - (Number(c.from) || 0));
      return;
    }
    if(c.f === 'lv' || c.f === 'exp' || c.f === 'r' || c.f === 'rp'){
      const v = (Number(c.to) || 0) - (Number(c.from) || 0);
      if(v) out.push(v);
    }
  });
  return out;
}
function logDeltaHTML(l){
  const ds = logDeltaList(l);
  if(!ds.length) return '<span class="dv flat">—</span>';
  return ds.map(function(v){
    const cls = v > 0 ? 'up' : (v < 0 ? 'down' : 'flat');
    return '<span class="dv ' + cls + '">' + (v > 0 ? '+' : '') + fmtNum(v) +
           (l.kind === 'ranbu' ? '<em class="dv-u">振</em>' : '') + '</span>';
  }).join('');
}
/* 单条日志里这振的4类净增量（给每日统计「查看」逐条显示用，口径与整段汇总一致）：
   等级 = 普刀等级 + 极化等级；经验；乱舞等级；获得振数 */
function dayRowDeltas(l){
  const cs = l.changes || [];
  /* 切极（k 变化）那条：等级是跨口径换算（普99→极72 其实都极72）不算涨跌；
     经验扣掉门槛是真实减少（如 36,754,051→36,105,251 少了门槛段），照算涨跌。
     与 dailyAgg / logDeltaList 口径一致。 */
  const kChg = cs.some(function(c){ return c.f === 'k'; });
  let lv = 0, exp = 0, rbLv = 0, rbGain = 0;
  cs.forEach(function(c){
    if(kChg && (c.f === 'lv' || c.f === 'plv')) return;
    if(c.f === 'lv' || c.f === 'plv') lv += (Number(c.to) || 0) - (Number(c.from) || 0);
    else if(c.f === 'exp') exp += (Number(c.to) || 0) - (Number(c.from) || 0);
    else if(c.f === 'ranbu'){
      rbGain += ranbuChangeGain(c);
      const r = Number(c.r) || 1, r2 = Number(c.r2) || r;
      rbLv += r2 - r;
    }
    else if(c.f === 'r') rbLv += (Number(c.to) || 0) - (Number(c.from) || 0);
    /* rp 只是乱舞进度，不计入「乱舞等级」或「振数」 */
  });
  return {lv:lv, exp:exp, rbLv:rbLv, rbGain:rbGain};
}
function logMatched(d){
  const q = (ui.logQ || '').toLowerCase();
  let list = (d.logs || []).slice();
  if(ui.logKind) list = list.filter(function(l){ return (l.kind || 'sword') === ui.logKind; });
  if(ui.logDate) list = list.filter(function(l){ return fmtDate(new Date(l.ts)) === ui.logDate; });
  if(!q) return list;
  return list.filter(function(l){
    const hay = (l.name + ' ' + logFlat(l) + ' ' + logActOf(l) + ' ' + (l.ses || '') + ' ' +
                 (l.src || '') + ' ' + (l.date || '') + ' ' +
                 fmtTime(l.ts) + ' ' + fmtDate(new Date(l.ts))).toLowerCase();
    return hay.indexOf(q) >= 0;
  });
}
/* 有日志的日期，新的在前：[{date, n}] */
function logDates(d){
  const map = {};
  (d.logs || []).forEach(function(l){
    const k = fmtDate(new Date(l.ts));
    map[k] = (map[k] || 0) + 1;
  });
  return Object.keys(map).sort().reverse().map(function(k){ return {date:k, n:map[k]}; });
}
/* 变动记录页的日期下拉 */
function renderLogDate(d){
  const sel = $('#logDate');
  if(!sel) return;
  const list = logDates(d);
  if(ui.logDate && !list.some(function(x){ return x.date === ui.logDate; })) ui.logDate = '';
  let html = '<option value="">全部日期</option>';
  html += list.map(function(x){
    return '<option value="' + x.date + '"' + (x.date === ui.logDate ? ' selected' : '') + '>' +
      x.date + ' · ' + x.n + ' 条</option>';
  }).join('');
  sel.innerHTML = html;
  sel.value = ui.logDate || '';
}
function renderLogKinds(d){
  const box = $('#logKinds');
  if(!box) return;
  const counts = {sword:0, ranbu:0, res:0};
  (d.logs || []).forEach(function(l){
    const k = l.kind || 'sword';
    counts[k] = (counts[k] || 0) + 1;
  });
  Array.prototype.forEach.call(box.querySelectorAll('button[data-lk]'), function(b){
    const k = b.dataset.lk || '';
    b.classList.toggle('on', k === (ui.logKind || ''));
    b.textContent = (k ? LOG_KINDS[k] : '全部') + ' ' + (k ? (counts[k] || 0) : (d.logs || []).length);
  });
}
function renderLogs(){
  const d = curData();
  const body = $('#logBody');
  const pager = $('#logPager');
  if(!body) return;
  const empty = $('#logEmpty'), wrap = $('#logWrap');
  if(!d){
    empty.hidden = false;
    empty.textContent = '还没有账号，先在左侧新建一个账号。';
    wrap.hidden = true;
    pager.innerHTML = '';
    $('#logStat').textContent = '';
    const sel0 = $('#logDate');
    if(sel0) sel0.innerHTML = '<option value="">全部日期</option>';
    return;
  }
  renderLogDate(d);
  const all = logMatched(d);
  const total = all.length;
  const pages = Math.max(1, Math.ceil(total / LOG_PER));
  if(ui.logPage > pages) ui.logPage = pages;
  if(ui.logPage < 1) ui.logPage = 1;
  const start = (ui.logPage - 1) * LOG_PER;
  const rows = all.slice(start, start + LOG_PER);

  const today = fmtDate(new Date());
  const todayCount = (d.logs || []).filter(function(l){ return fmtDate(new Date(l.ts)) === today; }).length;
  const filtered = ui.logQ || ui.logKind || ui.logDate;
  $('#logStat').textContent = '共 ' + (d.logs || []).length + ' 条 · 今日 ' + todayCount + ' 条' +
    (filtered ? ' · 当前 ' + total + ' 条' : '') +
    ((d.logs || []).length >= LOG_MAX ? ' · 已满 ' + LOG_MAX + ' 条，最旧的正在被挤出' : '');
  const mc = $('#menuLogCount');
  if(mc) mc.textContent = String((d.logs || []).length);
  renderLogKinds(d);

  if(!rows.length){
    empty.hidden = false;
    const cond = [];
    if(ui.logQ) cond.push('「' + ui.logQ + '」');
    if(ui.logKind) cond.push(LOG_KINDS[ui.logKind]);
    if(ui.logDate) cond.push(ui.logDate);
    empty.textContent = cond.length
      ? '没有匹配 ' + cond.join(' / ') + ' 的日志，换个条件试试。'
      : (Number(d.logsClearedAt) > 0
          ? '变动记录在 ' + fmtDate(new Date(d.logsClearedAt)) + ' 清空过，之后的变动会照常记在这里；' +
            '清掉的那些明细没丢，在每日统计里点「查看」照样看得到。'
          : '还没有日志：图鉴保存、增删刀剑、活动登记喂刀、资源记录变化都会自动记在这里。');
    wrap.hidden = true;
    body.innerHTML = '';
    pager.innerHTML = '';
    return;
  }
  empty.hidden = true;
  wrap.hidden = false;

  body.innerHTML = rows.map(function(l, i){
    const chips = l.changes.map(function(c){ return logChangeHTML(c, l.kind, l); }).join('');
    const actName = l.kind === 'res' ? (l.act || '') : logActOf(l);
    const actShort = actName.replace(/（[^）]*）/g, '');
    let nameCell, actCell;
    if(l.kind === 'res'){
      const srcTxt = l.src === '活动' ? '活动写入' : (l.src === '编辑' ? '编辑更新' : '手动记录');
      nameCell = '<td class="lt-name"><b>资源记录</b><span class="lg-badge lg-res">资源</span>' +
        '<div class="muted" style="font-size:9.5px;">' + esc(l.date || fmtDate(new Date(l.ts))) + ' · ' + srcTxt + '</div>' +
        '<div class="m-time">' + fmtTime(l.ts) + '</div></td>';
      actCell = '<td class="lt-act">' + (actName
        ? '<span class="act-chip" title="' + esc(actName) + '">' + esc(actShort) + '</span>'
        : '<span class="muted" style="font-size:10px;">手动</span>') +
        (l.ses ? '<div class="muted" style="font-size:9.5px;margin-top:2px;">' + esc(l.ses) + '</div>' : '') + '</td>';
    }else{
      nameCell = '<td class="lt-name"><b>' + esc(l.name) + '</b>' +
        (l.kind === 'ranbu' ? '<span class="lg-badge lg-rb">喂刀</span>' : '') +
        '<div class="muted" style="font-size:9.5px;">No.' + padNo(l.no) + '</div>' +
        (actName ? '<div class="m-act" title="' + esc(actName + (l.ses ? ' · ' + l.ses : '')) + '">' +
          esc(actShort) + (l.ses ? ' · ' + esc(l.ses) : '') + '</div>' : '') +
        '<div class="m-time">' + fmtTime(l.ts) + '</div></td>';
      actCell = '<td class="lt-act">' + (actName
        ? '<span class="act-chip" title="' + esc(actName) + '">' + esc(actShort) + '</span>' : '') +
        (l.ses ? '<div class="muted" style="font-size:9.5px;margin-top:2px;">' + esc(l.ses) + '</div>' : '') + '</td>';
    }
    return '<tr>' +
      '<td class="c-no">' + (start + i + 1) + '</td>' +
      nameCell +
      '<td>' + chips + '</td>' +
      '<td class="lt-val">' + logDeltaHTML(l) + '</td>' +
      actCell +
      '<td class="lt-time">' + timeParts(l.ts) + '</td>' +
      '<td class="lt-op">' +
        (l.kind === 'new' || l.kind === 'del' ? '' :
          '<button class="log-edit" data-logedit="' + esc(l.id) + '" title="修改这条日志（改完同步到图鉴 / 资源）">✏ 改</button>') +
        '<button class="log-del" data-logdel="' + esc(l.id) + '" title="删除这条日志">✕</button>' +
      '</td>' +
    '</tr>';
  }).join('');
  Array.prototype.forEach.call(body.querySelectorAll('.log-del'), function(b){
    b.onclick = function(){ deleteLog(b.dataset.logdel); };
  });
  Array.prototype.forEach.call(body.querySelectorAll('.log-edit'), function(b){
    b.onclick = function(){ openLogEdit(b.dataset.logedit); };
  });

  /* 分页器 */
  const btns = [];
  const prevDis = ui.logPage <= 1 ? ' disabled' : '';
  const nextDis = ui.logPage >= pages ? ' disabled' : '';
  btns.push('<button data-page="' + (ui.logPage - 1) + '"' + prevDis + '>‹ 上一页</button>');
  let from = Math.max(1, ui.logPage - 2), to = Math.min(pages, from + 4);
  from = Math.max(1, to - 4);
  if(from > 1) btns.push('<button data-page="1">1</button>' + (from > 2 ? '<span class="pg-info">…</span>' : ''));
  for(let i = from; i <= to; i++){
    btns.push('<button data-page="' + i + '" class="' + (i === ui.logPage ? 'on' : '') + '">' + i + '</button>');
  }
  if(to < pages) btns.push((to < pages - 1 ? '<span class="pg-info">…</span>' : '') + '<button data-page="' + pages + '">' + pages + '</button>');
  btns.push('<button data-page="' + (ui.logPage + 1) + '"' + nextDis + '>下一页 ›</button>');
  btns.push('<span class="pg-info">第 ' + ui.logPage + ' / ' + pages + ' 页 · 每页 ' + LOG_PER + ' 条</span>');
  pager.innerHTML = btns.join('');
  Array.prototype.forEach.call(pager.querySelectorAll('button[data-page]'), function(b){
    b.onclick = function(){
      const pg = Number(b.dataset.page);
      if(!pg || pg === ui.logPage || pg < 1 || pg > pages) return;
      ui.logPage = pg;
      renderLogs();
    };
  });
}

