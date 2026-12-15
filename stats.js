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

/* =========================================================
   每日统计：把一个区间（一天 / 一周 / 一个月 / 自选范围）里
   同一振的等级 / 经验 / 乱舞变动合并成一行
   ========================================================= */
/* ---------- 每日汇总存档 ----------
   日志最多留 2000 条，也会被主动清空。为了让每日统计在这之后仍然有数，
   每天第一次「变旧」时把当天结果压成一条汇总存进 d.dayAgg：
   每振只留首末值 / 净涨跌 / 最后变动时间，键名压短，一天通常只有几振。
   统计时优先用日志（有明细），日志不在了就退回这一天的汇总。 */
const DAY_AGG_MAX = 600000;   /* 汇总表按字符数封顶，超了从最旧的一天删 */
const DAY_AGG_KEEP = 730;     /* 最多留两年 */
const LOG_ARC_MAX = 900000;   /* 归档明细的字符预算：超了从最旧的一天开始丢明细，当天汇总照留 */
const REL_F = {lv:1, exp:1, plv:1, k:1, ranbu:1, r:1, rp:1};   /* 进统计的变动字段 */

function packDayRec(r){
  const o = {n:r.no, c:r.cnt, t:r.last || 0};
  if(r.lvCnt) o.lc = r.lvCnt;
  if(r.rbCnt) o.rc = r.rbCnt;
  if(r.hasLv){ o.a = r.lvFrom; o.b = r.lvTo; o.g = r.lvGain; }
  if(r.hasPlv){ o.pa = r.plvFrom; o.pb = r.plvTo; o.pg = r.plvGain; }
  if(r.hasExp) o.e = r.expGain;
  if(r.hasRb){ o.ra = r.rbFrom; o.rb = r.rbTo; o.rg = r.rbGain; }
  if(r.polar){ o.p = 1; o.pf = r.polarFrom; o.pv = r.polarLv; }
  return o;
}
function unpackDayRec(o){
  const has = function(v){ return v !== null && v !== undefined; };
  /* 老归档没有 lc/rc，按有没有对应涨跌估一条，角标不会平白变 0 */
  const lvPart = has(o.a) || has(o.b) || has(o.e) || has(o.pa) || has(o.pb) || !!o.p;
  const rbPart = !!o.ra || !!o.rb;
  return {
    no:Number(o.n) || 0, name:'', cnt:Number(o.c) || 0, last:Number(o.t) || 0,
    lvCnt:has(o.lc) ? Number(o.lc) : (lvPart ? 1 : 0),
    rbCnt:has(o.rc) ? Number(o.rc) : (rbPart ? 1 : 0),
    lvFrom:has(o.a) ? o.a : null, lvTo:has(o.b) ? o.b : null,
    lvGain:Number(o.g) || 0, hasLv:has(o.a) || has(o.b),
    plvFrom:has(o.pa) ? o.pa : null, plvTo:has(o.pb) ? o.pb : null,
    plvGain:Number(o.pg) || 0, hasPlv:has(o.pa) || has(o.pb),
    expGain:Number(o.e) || 0, hasExp:has(o.e),
    rbFrom:o.ra || null, rbTo:o.rb || null, rbGain:Number(o.rg) || 0, hasRb:!!o.ra || !!o.rb,
    polar:!!o.p, polarFrom:has(o.pf) ? o.pf : null, polarLv:has(o.pv) ? o.pv : null
  };
}
/* 把一条已经汇总好的振记录并进当天的 map（顺序按「新 → 旧」处理，与日志那条路一致） */
function mergeDayRec(map, src){
  let rec = map[src.no];
  if(!rec){
    rec = map[src.no] = {
      no:src.no, name:src.name || ('No.' + src.no), cnt:0, last:0,
      lvCnt:0, rbCnt:0,
      lvFrom:null, lvTo:null, lvGain:0, hasLv:false,
      plvFrom:null, plvTo:null, plvGain:0, hasPlv:false,
      expGain:0, hasExp:false,
      rbFrom:null, rbTo:null, rbGain:0, hasRb:false,
      polar:false, polarFrom:null, polarLv:null
    };
  }
  rec.cnt += Number(src.cnt) || 0;
  rec.lvCnt += Number(src.lvCnt) || 0;
  rec.rbCnt += Number(src.rbCnt) || 0;
  if(Number(src.last) > Number(rec.last)) rec.last = Number(src.last);
  if(src.name) rec.name = src.name;
  if(src.hasLv){
    rec.hasLv = true;
    if(rec.lvTo === null) rec.lvTo = src.lvTo;
    if(src.lvFrom !== null) rec.lvFrom = src.lvFrom;
    rec.lvGain += Number(src.lvGain) || 0;
  }
  if(src.hasPlv){
    rec.hasPlv = true;
    if(rec.plvTo === null) rec.plvTo = src.plvTo;
    if(src.plvFrom !== null) rec.plvFrom = src.plvFrom;
    rec.plvGain += Number(src.plvGain) || 0;
  }
  if(src.hasExp){ rec.hasExp = true; rec.expGain += Number(src.expGain) || 0; }
  if(src.hasRb){
    rec.hasRb = true;
    if(rec.rbTo === null) rec.rbTo = src.rbTo;
    if(src.rbFrom) rec.rbFrom = src.rbFrom;
    rec.rbGain += Number(src.rbGain) || 0;
  }
  if(src.polar){
    rec.polar = true;
    if(rec.polarFrom === null) rec.polarFrom = src.polarFrom;
    if(rec.polarLv === null) rec.polarLv = src.polarLv;
  }
  return rec;
}
/* ---------- 明细也跟着留一份 ----------
   汇总只有涨跌，点「查看」就什么都看不到了。所以日志真要丢的时候（清空 / 被
   2000 条上限挤出），把那段明细也压一份存进当天的 l。只存进统计的那类变动
   （等级 / 经验 / 极化 / 乱舞），改名、资源这种本来就不在「查看」里。 */
function logInStat(l){
  if(!l || l.kind === 'new' || l.kind === 'del' || l.kind === 'res') return false;
  return (l.changes || []).some(function(c){ return REL_F[c.f]; });
}
function packLogItem(l){
  return {t:l.ts, n:normNo(l.no), c:(l.changes || []).map(function(c){
    const o = {};
    Object.keys(c).forEach(function(k){ if(c[k] !== undefined) o[k] = c[k]; });
    return o;
  })};
}
function unpackLogItem(o, day){
  return {id:'arc-' + o.t + '-' + o.n + '-' + (o.c && o.c[0] ? o.c[0].f : ''),
          ts:Number(o.t) || 0, kind:'sword', no:normNo(o.n), name:'',
          act:'', ses:'', src:'', date:day || '', changes:o.c || [], arc:1};
}
/* frozen：清空日志前存下的「这一段日志已经没有了」。之后同一天新写的日志仍会实时叠加上去 */
function buildDayAgg(d, day, logs, frozen){
  const o = dailyAgg({logs:logs, dayAgg:null}, day, day);
  const out = {c:o.logs, n:o.newCnt, d:o.delCnt, r:o.resCnt, x:o.rows.map(packDayRec)};
  if(frozen){
    out.f = 1;
    const det = [];
    (logs || []).forEach(function(l){ if(logInStat(l)) det.push(packLogItem(l)); });
    if(det.length) out.l = det;
  }
  return out;
}
/* 这天已经冻结过（被上限挤掉一段），日志里又攒了些新的：并进去，别覆盖掉已有的 */
function mergeFrozenDay(d, day, have, list){
  const fresh = dailyAgg({logs:list, dayAgg:null}, day, day);
  const map = {};
  fresh.rows.forEach(function(r){ mergeDayRec(map, r); });        /* 新的在前 */
  (have.x || []).forEach(function(po){ mergeDayRec(map, unpackDayRec(po)); });
  have.x = Object.keys(map).map(function(k){ return packDayRec(map[k]); });
  have.c = (Number(have.c) || 0) + fresh.logs;
  have.n = (Number(have.n) || 0) + fresh.newCnt;
  have.d = (Number(have.d) || 0) + fresh.delCnt;
  have.r = (Number(have.r) || 0) + fresh.resCnt;
  const det = Array.isArray(have.l) ? have.l : [];
  list.forEach(function(l){ if(logInStat(l)) det.push(packLogItem(l)); });
  if(det.length) have.l = det; else delete have.l;
  have.f = 1;
}
function aggSumLen(a){
  return JSON.stringify({c:a.c, n:a.n, d:a.d, r:a.r, x:a.x}).length;
}
function trimDayAgg(d){
  const agg = d.dayAgg || {};
  const days = Object.keys(agg).sort();
  while(days.length > DAY_AGG_KEEP) delete agg[days.shift()];     /* 最多留两年 */
  /* 汇总：超字符上限就从最旧删整天（至少留 60 天，够看一段趋势） */
  let sumLen = 0;
  days.forEach(function(k){ if(agg[k]) sumLen += aggSumLen(agg[k]); });
  while(days.length > 60 && agg[days[0]] && sumLen > DAY_AGG_MAX){
    sumLen -= aggSumLen(agg[days[0]]);
    delete agg[days.shift()];
  }
  /* 明细：单独一份预算，超了只丢最旧那几天的明细（lc 标记，不再回填），汇总照留 */
  let logLen = 0;
  days.forEach(function(k){ if(agg[k] && agg[k].l) logLen += JSON.stringify(agg[k].l).length; });
  while(logLen > LOG_ARC_MAX && days.length > 1){
    const a = agg[days.shift()];
    if(!a || !a.l) continue;
    logLen -= JSON.stringify(a.l).length;
    delete a.l;
    a.lc = 1;
  }
}
/* 把「今天之前」还没归档的日子补上；includeToday 用于清空日志前把今天也存下来 */
function archiveDays(d, opts){
  if(!d) return false;
  const today = fmtDate(new Date());
  const withToday = !!(opts && opts.includeToday);
  const force = !!(opts && opts.force);
  /* 同一天、日志条数没变就不用再扫一遍（保存很频繁，省掉这趟开销） */
  const nLogs = (d.logs || []).length;
  if(!withToday && !force && d.aggMark === today + '/' + nLogs) return false;
  if(!d.dayAgg || typeof d.dayAgg !== 'object') d.dayAgg = {};
  const agg = d.dayAgg;
  const byDay = {};
  (d.logs || []).forEach(function(l){
    const day = fmtDate(new Date(l.ts));
    if(!withToday && day >= today) return;      /* 今天还在变，先用日志实时算 */
    (byDay[day] = byDay[day] || []).push(l);
  });
  d.aggMark = today + '/' + nLogs;
  const plan = {};
  Object.keys(byDay).forEach(function(day){
    const list = byDay[day];
    const have = agg[day];
    if(have && have.f){
      /* 冻结段包含日志里已经没有的内容，不能覆盖；清空前把日志里剩下的并进去 */
      if(force && list.length) plan[day] = 'merge';
      return;
    }
    if(!force && have && Number(have.c) >= list.length) return;   /* 日志没变多（被挤掉 / 删掉的另算） */
    plan[day] = 'build';
  });
  const days = Object.keys(plan);
  if(!days.length) return false;
  /* includeToday 是「马上要清空」，这些天的明细也跟着存一份 */
  days.forEach(function(day){
    if(plan[day] === 'merge') mergeFrozenDay(d, day, agg[day], byDay[day]);
    else agg[day] = buildDayAgg(d, day, byDay[day], withToday);
  });
  trimDayAgg(d);
  return true;
}
/* 某一天的日志被改 / 被删：摘要跟着重算（日志没了就把摘要也撤掉，除非是整表清空） */
function refreshDayAgg(d, day){
  if(!d || !d.dayAgg || !d.dayAgg[day]) return;
  if(d.dayAgg[day].f) return;              /* 清空时留下的冻结段，不跟着单条日志改 */

  const logs = (d.logs || []).filter(function(l){ return fmtDate(new Date(l.ts)) === day; });
  if(!logs.length){ delete d.dayAgg[day]; return; }
  d.dayAgg[day] = buildDayAgg(d, day, logs);
}
/* 日志到达上限：把最旧那几天整天地搬进归档（汇总 + 明细一起），再挤掉。
   按「天」搬是为了别让一天一半在日志、一半在归档——统计时两边对不上。 */
function capLogs(d){
  if(!d || !Array.isArray(d.logs)) return;
  if(d.logs.length <= LOG_MAX) return;
  if(!d.dayAgg || typeof d.dayAgg !== 'object') d.dayAgg = {};
  const edge = d.logs[LOG_MAX - 1];
  const cutDay = fmtDate(new Date(edge ? edge.ts : Date.now()));
  const keep = [], drop = {};
  d.logs.forEach(function(l){
    const day = fmtDate(new Date(l.ts));
    if(day <= cutDay) (drop[day] = drop[day] || []).push(l);
    else keep.push(l);
  });
  Object.keys(drop).sort().forEach(function(day){
    const have = d.dayAgg[day];
    if(have && have.f) mergeFrozenDay(d, day, have, drop[day]);
    else d.dayAgg[day] = buildDayAgg(d, day, drop[day], true);
  });
  d.logs = keep;
  d.aggMark = fmtDate(new Date()) + '/' + d.logs.length;
  if(Object.keys(drop).length) trimDayAgg(d);   /* 真的搬了东西才重算预算，别每条日志都跑一趟 */
}

function dailyAgg(d, from, to){
  const map = {};
  const lo = from, hi = to || from;
  const out = {rows:[], logs:0, days:0, newCnt:0, delCnt:0, resCnt:0, lvTotal:0, expTotal:0, rbTotal:0};
  const daySet = {};

  (d.logs || []).forEach(function(l){
    const day = fmtDate(new Date(l.ts));
    if(day < lo || day > hi) return;
    daySet[day] = 1;
    out.logs++;
    if(l.kind === 'new'){ out.newCnt++; return; }
    if(l.kind === 'del'){ out.delCnt++; return; }
    if(l.kind === 'res'){ out.resCnt++; return; }
    const no = normNo(l.no);
    if(!no) return;
    const chs = l.changes || [];
    const kChg = chs.some(function(c){ return c.f === 'k'; });

    /* 先把这一条日志自己的变动摘出来，再合进这振的当天汇总 */
    let lvA = null, lvB = null, expD = 0, hasExp = false;
    let polarA = null, polarB = null;
    let plvA = null, plvB = null, plvD = 0, hasPlv = false;
    let rbA = null, rbB = null, rbGain = 0, hasRb = false, legacyLv = 0, legacyRp = 0, legacy = false;

    chs.forEach(function(c){
      if(c.f === 'lv'){
        const a = Number(c.from) || 0, b = Number(c.to) || 0;
        if(kChg){ if(polarA === null) polarA = a; if(polarB === null) polarB = b; }
        else if(lvA === null){ lvA = a; lvB = b; }
      }else if(c.f === 'plv'){
        /* 普刀自己的等级没动、极化等级升级：日志里是单独一条 */
        hasPlv = true;
        const a = Number(c.from) || 0, b = Number(c.to) || 0;
        if(plvB === null) plvB = b;
        plvA = a;
        plvD += (b - a);
      }else if(c.f === 'exp'){
        /* 切极时经验被扣掉门槛（普累计→极化经验，如 41,851,974→41,081,174）
           是真实的经验减少，照算涨跌；只有「等级」才是跨口径换算不算。 */
        hasExp = true;
        expD += (Number(c.to) || 0) - (Number(c.from) || 0);
      }else if(c.f === 'ranbu'){
        hasRb = true;
        if(!rbB) rbB = {r:Number(c.r2), rp:Number(c.rp2) || 0, n:Number(c.n2) || 0};
        rbA = {r:Number(c.r), rp:Number(c.rp) || 0, n:Number(c.n) || 0};
        rbGain += ranbuChangeGain(c);
      }else if(c.f === 'r' || c.f === 'rp'){
        /* V2.41 之前的老日志：乱舞等级和进度是两条 */
        hasRb = true; legacy = true;
        const a = Number(c.from) || 0, b = Number(c.to) || 0;
        if(!rbA) rbA = {r:null, rp:null, n:0};
        if(!rbB) rbB = {r:null, rp:null, n:0};
        if(c.f === 'r'){ legacyLv += b - a; rbA.r = a; rbB.r = b; }
        else{ legacyRp += b - a; rbA.rp = a; rbB.rp = b; }
      }
    });

    /* 只关心等级 / 经验 / 乱舞这三类；只改了名字、获取方式的不进统计 */
    if(lvA === null && !kChg && !hasExp && !hasRb && !hasPlv) return;

    let rec = map[no];
    if(!rec){
      rec = map[no] = {
        no:no, name:l.name || ('No.' + no), cnt:0, last:0,
        lvCnt:0, rbCnt:0,
        lvFrom:null, lvTo:null, lvGain:0, hasLv:false,
        plvFrom:null, plvTo:null, plvGain:0, hasPlv:false,
        expGain:0, hasExp:false,
        rbFrom:null, rbTo:null, rbGain:0, hasRb:false,
        polar:false, polarFrom:null, polarLv:null
      };
    }
    rec.cnt++;
    /* 等级/经验 与 乱舞 分开计数：批量编辑可能一条里两样都改，两边各记一次，
       点「查看」时只给对应的那一类，角标也只显示那一类的条数 */
    if(lvA !== null || kChg || hasExp || hasPlv) rec.lvCnt++;
    if(hasRb) rec.rbCnt++;
    /* 这段里最后一次变动的时间：换「更新时间」排序用，名字下面也拿它标时刻 */
    if(!rec.last || l.ts > rec.last) rec.last = l.ts;
    if(l.name) rec.name = l.name;

    if(lvA !== null){
      rec.hasLv = true;
      if(rec.lvTo === null) rec.lvTo = lvB;    /* 日志新的在前，第一次见到的是最新值 */
      rec.lvFrom = lvA;                        /* 一路被更老的记录覆盖，最后就是当天起始值 */
      rec.lvGain += (lvB - lvA);
    }
    if(hasPlv){
      rec.hasPlv = true;
      if(rec.plvTo === null) rec.plvTo = plvB;
      rec.plvFrom = plvA;
      rec.plvGain += plvD;
    }
    if(kChg){
      rec.polar = true;
      if(rec.polarFrom === null && polarA !== null) rec.polarFrom = polarA;
      if(rec.polarLv === null && polarB !== null) rec.polarLv = polarB;
    }
    if(hasExp){
      rec.hasExp = true;
      rec.expGain += expD;
    }
    if(hasRb){
      rec.hasRb = true;
      if(rec.rbTo === null && rbB) rec.rbTo = rbB;
      if(rbA) rec.rbFrom = rbA;
      rec.rbGain += legacy ? (legacyLv > 0 ? legacyLv : Math.max(0, legacyRp)) : rbGain;
    }
  });

  /* ② 归档：日志已经不在了（清空过 / 被上限挤出）的日子，用当天汇总补上 */
  const aggAll = d.dayAgg || {};
  const aggDays = Object.keys(aggAll).sort().reverse();
  for(let ai = 0; ai < aggDays.length; ai++){
    const day = aggDays[ai];
    if(day < lo || day > hi) continue;
    const a = aggAll[day] || {};
    if(daySet[day] && !a.f) continue;      /* 日志还在：普通归档只是备份，别重复算；冻结段要叠上 */
    daySet[day] = 1;
    out.logs += Number(a.c) || 0;
    out.newCnt += Number(a.n) || 0;
    out.delCnt += Number(a.d) || 0;
    out.resCnt += Number(a.r) || 0;
    (a.x || []).forEach(function(po){ mergeDayRec(map, unpackDayRec(po)); });
  }

  out.days = Object.keys(daySet).length;
  out.rows = Object.keys(map).map(function(k){ return map[k]; });
  out.rows.forEach(function(r){
    /* 极化那一下不算「升级」（Lv99 → 极 Lv34 是换算，不是涨了 65 级）；
       极化之后又在区间里升的级照算，所以只加 lvGain（kChg 那条的 lv 已经单独摘出去了） */
    out.lvTotal += r.lvGain + (r.hasPlv ? r.plvGain : 0);
    out.expTotal += r.expGain;
    out.rbTotal += r.rbGain;
  });
  return out;
}

function signedNum(n, unit){
  n = Number(n) || 0;
  if(!n) return '0' + (unit || '');
  return (n > 0 ? '+' : '-') + fmtNum(Math.abs(n)) + (unit || '');
}
/* ---------- 统计范围：日 / 周 / 月 / 自定义 ---------- */
/* 等级 · 经验那张表的排法：涨幅（默认）/ 经验 / 更新时间。乱舞固定按获得振数，不跟这个走 */
function dayLvSortOf(){
  return ['lv','exp','time'].indexOf(ui.dayLvSort) >= 0 ? ui.dayLvSort : 'lv';
}
function dayModeOf(){
  return ['day','week','month','range'].indexOf(ui.dayMode) >= 0 ? ui.dayMode : 'day';
}
/* 今天（YYYY-MM-DD）。日期串可直接按字典序比大小 */
function dayToday(){ return fmtDate(new Date()); }
/* 日期不得超过今天：未来的日子不会有记录，选了也没意义 */
function clampDay(v){ const t = dayToday(); return (v && v > t) ? t : v; }
/* 当前范围：周从周一起算，月按自然月，自定义按起止日（反了自动对调） */
function dayRange(){
  const base = clampDay(ui.day || fmtDate(new Date()));
  const dt = new Date(base + 'T00:00:00');
  if(isNaN(dt.getTime())) return [fmtDate(new Date()), fmtDate(new Date())];
  const m = dayModeOf();
  if(m === 'week'){
    const dow = (dt.getDay() + 6) % 7;
    const a = new Date(dt); a.setDate(dt.getDate() - dow);
    const b = new Date(a); b.setDate(a.getDate() + 6);
    return [fmtDate(a), fmtDate(b)];
  }
  if(m === 'month'){
    const a = new Date(dt.getFullYear(), dt.getMonth(), 1);
    const b = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
    return [fmtDate(a), fmtDate(b)];
  }
  if(m === 'range'){
    const ok = /^\d{4}-\d{2}-\d{2}$/;
    let a = ok.test(String(ui.dayFrom || '')) ? clampDay(ui.dayFrom) : base;
    let b = ok.test(String(ui.dayTo || '')) ? clampDay(ui.dayTo) : a;
    return a <= b ? [a, b] : [b, a];
  }
  return [base, base];
}
function daySpan(from, to){
  const a = new Date(from + 'T00:00:00'), b = new Date(to + 'T00:00:00');
  if(isNaN(a.getTime()) || isNaN(b.getTime())) return 1;
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}
/* 范围标题：2026 年 11 月 / 11/09 – 11/15 / 2026-11-09 */
function dayRangeText(from, to){
  const m = dayModeOf();
  if(m === 'month') return from.slice(0,4) + ' 年 ' + Number(from.slice(5,7)) + ' 月';
  if(from === to) return from;
  const f = from.slice(5).replace('-', '/'), t = to.slice(5).replace('-', '/');
  return (from.slice(0,4) === to.slice(0,4)) ? (f + ' – ' + t) : (from + ' – ' + to);
}
function dayShift(n){
  const base = clampDay(ui.day || fmtDate(new Date()));
  const dt = new Date(base + 'T00:00:00');
  if(isNaN(dt.getTime())) return;
  const m = dayModeOf();
  if(m === 'week') dt.setDate(dt.getDate() + 7 * n);
  else if(m === 'month'){ dt.setDate(1); dt.setMonth(dt.getMonth() + n); }
  else dt.setDate(dt.getDate() + n);
  /* 往后翻不能越过今天；到今天为止就不再前进 */
  const today = dayToday();
  let next = fmtDate(dt);
  if(n > 0 && next > today) next = (m === 'month') ? today.slice(0,7) + '-01' : today;
  if(m === 'month') next = next.slice(0,7) + '-01';
  ui.day = next;
  ui.dayPageLv = 1; ui.dayPageRb = 1;
  renderDaily();
}
/* 行尾「查看」：这段里这振有几条记录，点开按时间先后列出来 */
function dayLogCell(rec, kind){
  const isRb = kind === 'rb';
  const n = isRb
    ? (Number(rec.rbCnt) || (rec.hasRb ? 1 : 0))
    : (Number(rec.lvCnt) || ((rec.hasLv || rec.hasExp || rec.hasPlv || rec.polar) ? 1 : 0));
  const label = isRb ? '乱舞' : '等级经验';
  return '<td data-l="记录" class="dt-op"><button class="day-view" data-no="' + rec.no + '" data-kind="' + kind + '" data-cnt="' + n + '" title="按时间看这振在这段里的 ' +
    n + ' 条' + label + '变动">查看' + (n > 1 ? '<em>' + n + '</em>' : '') + '</button></td>';
}
/* 这振在 [from, to] 里真正进了统计的那些日志（改名 / 换获取方式这种不算）。
   日志被清空 / 被挤掉之后，明细从当天的归档 l 里取，两边按内容去重后一起按时间排。 */
function dayLogList(no, from, to){
  const d = curData();
  if(!d) return [];
  const items = [], seen = {};
  const fpOf = function(l){ return l.ts + '|' + l.no + '|' + JSON.stringify(l.changes || []); };
  (d.logs || []).forEach(function(l){
    if(!logInStat(l)) return;
    if(String(l.no) !== String(no)) return;
    const day = fmtDate(new Date(l.ts));
    if(day < from || day > to) return;
    const fp = fpOf(l);
    if(seen[fp]) return;
    seen[fp] = 1;
    items.push({l:l, s:items.length});
  });
  const agg = d.dayAgg || {};
  Object.keys(agg).forEach(function(day){
    if(day < from || day > to) return;
    const det = Array.isArray(agg[day].l) ? agg[day].l : [];
    det.forEach(function(p){
      const l = unpackLogItem(p, day);
      if(String(l.no) !== String(no)) return;
      const fp = fpOf(l);
      if(seen[fp]) return;
      seen[fp] = 1;
      items.push({l:l, s:items.length});
    });
  });
  /* 时间先后，老的在上；万一同一条日志落在同一毫秒，按写入的先后（数组里越靠前越新） */
  return items.sort(function(a, b){ return (a.l.ts - b.l.ts) || (b.s - a.s); })
              .map(function(x){ return x.l; });
}
function openDayLogs(no, cnt, kind){
  const d = curData();
  const row = rowOf(no);
  if(!d || !row) return;
  const isRb = kind === 'rb';
  const label = isRb ? '乱舞' : '等级经验';
  /* 只留这一类字段：等级经验表看 lv/exp/plv/k，乱舞表看 ranbu/r/rp。
     一条日志可能两样都改（批量编辑），两边都会列出来，但每边只显示自己那几项。 */
  const keepC = function(c){
    return isRb
      ? (c.f === 'ranbu' || c.f === 'r' || c.f === 'rp')
      : (c.f === 'lv' || c.f === 'exp' || c.f === 'plv' || c.f === 'k');
  };
  const flat = function(l){ return logFlat({kind:l.kind, changes:(l.changes || []).filter(keepC)}); };
  const rg = dayRange();
  const from = rg[0], to = rg[1];
  const same = from === to;
  const list = dayLogList(no, from, to).filter(function(l){
    return (l.changes || []).some(keepC);
  });
  /* 本段汇总：直接取这振在 dailyAgg 里的净变动，和表里的口径一致。
     等级 = 普刀等级 + 极化等级；经验、乱舞等级、获得振数各取净增。 */
  const drec = (dailyAgg(d, from, to).rows || []).filter(function(r){ return String(r.no) === String(no); })[0] || {};
  const lvNet = (Number(drec.lvGain) || 0) + (drec.hasPlv ? (Number(drec.plvGain) || 0) : 0);
  const expNet = Number(drec.expGain) || 0;
  const rbLevelNet = (drec.rbFrom && drec.rbTo && drec.rbFrom.r !== null && drec.rbTo.r !== null)
    ? (Number(drec.rbTo.r) - Number(drec.rbFrom.r)) : 0;
  const rbNet = Number(drec.rbGain) || 0;
  const dcls = function(v){ return v > 0 ? 'up' : (v < 0 ? 'down' : 'flat'); };
  /* 汇总卡片较窄，长数字（经验动辄上亿）按长度缩小字号，保证完整显示不被裁 */
  const dnum = function(v, label){
    const txt = v ? signedNum(v) : '0';
    const len = txt.length;
    const sz = len >= 11 ? ' xxl' : (len >= 9 ? ' xl' : (len >= 7 ? ' lg' : ''));
    return '<div class="dv-s"><b class="' + dcls(v) + sz + '" title="' + txt + '">' + txt +
           '</b><small>' + label + '</small></div>';
  };
  const sumHTML = '<div class="dv-sum">' +
    dnum(lvNet, '等级') + dnum(expNet, '经验') +
    dnum(rbLevelNet, '乱舞等级') + dnum(rbNet, '获得振数') +
    '</div>';
  if(!list.length){
    /* 明细被清空 / 被上限挤出后，这一振在这段里可能只剩每日汇总 */
    const agg = d.dayAgg || {};
    const archived = Object.keys(agg).some(function(day){
      if(day < from || day > to) return false;
      return (agg[day].x || []).some(function(p){ return Number(p.n) === no; });
    });
    openModal({
      title: '「' + row.name + '」的' + label + '变动时间',
      sub: (same ? from : (from + ' 至 ' + to)) + ' · 0 条明细',
      body: sumHTML + '<p class="muted" style="margin:0;font-size:12px;line-height:1.9;">' +
        (archived
          ? '这振在这段里的明细没留下来（清空的那些日子已经有了明细备份，更早的只存了汇总，或明细超出保留量被裁掉了）——' +
            '每日统计里的' + label + '涨跌仍然保留，只是看不到逐条时间。'
          : '这段里没有找到这振的' + label + '变动记录。') + '</p>',
      actions: [{text:'关闭', cls:'btn', onClick:closeModal}]
    });
    return;
  }
  /* 汇总里的记录条数比明细多，说明有几天只剩汇总了 */
  const miss = Number(cnt) > list.length;
  openModal({
    title: '「' + row.name + '」的' + label + '变动时间',
    sub: (same ? from : (from + ' 至 ' + to)) + ' · 共 ' + list.length + ' 条' + label + '明细' +
         (miss ? '（另有 ' + (Number(cnt) - list.length) + ' 条只留了汇总）' : '') + ' · 按时间先后',
    body: sumHTML + '<div id="dvWrap"></div>',
    actions: [{text:'关闭', cls:'btn', onClick:closeModal}]
  });

  /* 记录多的时候分页看，省得在一长条里滚；序号接着全局的排，翻页不会又从 1 开始 */
  const per = (window.innerWidth <= 560 || window.innerHeight < 620) ? 5 : 6;
  const pages = Math.max(1, Math.ceil(list.length / per));
  let page = 1, fullH = 0;
  function dvDraw(){
    const start = (page - 1) * per;
    const rows = list.slice(start, start + per).map(function(l, i){
      const full = fmtTime(l.ts);
      /* 看一天就只写时分秒；看一段带上月 / 日，免得分不清是哪天 */
      const t = same ? full.slice(11) : (full.slice(5, 10).replace('-', '/') + ' ' + full.slice(11, 16));
      /* 这一条的变动：和日志页一样的 chip + 这振这一条的4类增量 */
      const chips = (l.changes || []).filter(keepC).map(function(c){ return logChangeHTML(c, l.kind, l); }).join('');
      const dd = dayRowDeltas(l);
      const cell = function(v, label){
        if(!v) return '';
        const cls = v > 0 ? 'up' : 'down';
        return '<span class="dv-d ' + cls + '">' + signedNum(v) + '<small>' + label + '</small></span>';
      };
      const delta = cell(dd.lv, '等级') + cell(dd.exp, '经验') +
                    cell(dd.rbLv, '乱舞') + cell(dd.rbGain, '振');
      return '<div class="dv-row">' +
        '<span class="dv-i">' + (start + i + 1) + '</span>' +
        '<span class="dv-t">' + t + '</span>' +
        '<span class="dv-c">' +
          (chips ? '<span class="dv-chips">' + chips + '</span>' : '') +
          (delta ? '<span class="dv-deltas">' + delta + '</span>' : '') +
        '</span>' +
      '</div>';
    }).join('');
    const pager = pages > 1
      ? '<div class="dv-pager">' +
          '<button class="dv-pg" data-dv="1"' + (page <= 1 ? ' disabled' : '') + ' title="第一页">« 首页</button>' +
          '<button class="dv-pg" data-dv="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>‹ 上一页</button>' +
          (function(){
            let h = '', from = Math.max(1, page - 2), to = Math.min(pages, from + 4);
            from = Math.max(1, to - 4);
            if(from > 1) h += '<button class="dv-pg dv-pgnum' + (page === 1 ? ' on' : '') + '" data-dv="1">1</button>' + (from > 2 ? '<span class="dv-pgn">…</span>' : '');
            for(let i = from; i <= to; i++){
              h += '<button class="dv-pg dv-pgnum' + (i === page ? ' on' : '') + '" data-dv="' + i + '">' + i + '</button>';
            }
            if(to < pages) h += (to < pages - 1 ? '<span class="dv-pgn">…</span>' : '') + '<button class="dv-pg dv-pgnum" data-dv="' + pages + '">' + pages + '</button>';
            return h;
          })() +
          '<button class="dv-pg" data-dv="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页 ›</button>' +
          '<button class="dv-pg" data-dv="' + pages + '"' + (page >= pages ? ' disabled' : '') + ' title="最后一页">末页 »</button>' +
          '<span class="dv-pgn">第 ' + page + ' / ' + pages + ' 页 · 每页 ' + per + ' 条</span>' +
        '</div>'
      : '';
    const wrap = $('#dvWrap');
    if(!wrap) return;
    wrap.innerHTML = '<div class="dv-list">' + rows + '</div>' + pager;
    /* 最后一页条数少，撑住列表高度，翻页时弹窗不会跟着一缩一跳 */
    const lst = wrap.querySelector('.dv-list');
    if(lst && pages > 1){
      if(!fullH) fullH = lst.offsetHeight;
      else lst.style.minHeight = fullH + 'px';
    }
    Array.prototype.forEach.call(wrap.querySelectorAll('.dv-pg'), function(b){
      b.onclick = function(){
        const pg = Number(b.dataset.dv);
        if(!pg || pg === page || pg < 1 || pg > pages) return;
        const oldList = wrap.querySelector('.dv-list');
        const top = oldList ? oldList.scrollTop : 0;
        page = pg;
        dvDraw();
        const newList = wrap.querySelector('.dv-list');
        if(newList) newList.scrollTop = top;   /* 翻页后列表滚回原来的位置，不跳到底 */
      };
    });
  }
  dvDraw();
}
function dayNameCell(rec, extra){
  const row = rowOf(rec.no);
  const meta = ['No.' + padNo(rec.no)];
  if(row && row.type) meta.push(row.type);
  if(extra) meta.push(extra);
  /* 标明这把现在是普刀还是极刀：两边「等级」的含义不一样，普刀看的是极化等级 */
  const isK = row && Number(row.k) === 1;
  return '<div class="day-name"><b>' + esc(rec.name) +
    '<span class="day-k ' + (isK ? 'k1' : 'k0') + '">' + (isK ? '极' : '普') + '</span></b>' +
    '<small>' + esc(meta.join(' · ')) + '</small></div>';
}
/* 等级格：
   当天极化 → 普刀 Lv a → 极 Lv b
   极刀     → Lv a → b
   普刀     → 主行写极化等级（经验涨了也可能升级），普刀自己的等级放副行
   只动了经验、等级没变，也把当前等级写出来，不留「—」 */
function dayLvHTML(r){
  const row = rowOf(r.no) || {};
  const isK = Number(row.k) === 1;
  const deltaOf = function(num){
    const v = Number(num) || 0;
    /* 等级没变就只写等级，不摆一个「—」占位 */
    return v ? '<span class="day-delta ' + (v > 0 ? 'up' : 'down') + '">' + signedNum(v, ' 级') + '</span>' : '';
  };
  const pairOf = function(pre, a, b){
    return '<span class="day-lv">' + (pre ? '<em>' + pre + '</em>' : '') +
           '<b>Lv ' + a + '</b><i>→</i><b>Lv ' + b + '</b></span>';
  };
  const oneOf = function(pre, v){
    return '<span class="day-lv dim">' + (pre ? '<em>' + pre + '</em>' : '') + '<b>Lv ' + v + '</b></span>';
  };

  if(r.polar){
    const to = r.polarLv !== null ? r.polarLv : (row.lv || '?');
    /* 切极前后是同一批经验换口径（普99→极72 其实没掉级），普刀那侧按经验
       折算成极化等级显示，两端都带「极」才可比：(普)极72 → 极72。
       优先取那条切极日志里记下的切极前累计经验，老日志回退按卡面等级折算。 */
    const kcLog = (curData().logs || []).filter(function(l){
      return String(l.no) === String(r.no) && (l.changes || []).some(function(c){
        return c.f === 'k' && Number(c.from) !== Number(c.to);
      });
    })[0];
    const ec = kcLog && (kcLog.changes || []).filter(function(c){ return c.f === 'exp'; })[0];
    const beforeX = Object.assign({}, row, {k:0, lv:r.polarFrom});
    if(ec && ec.from !== undefined && ec.from !== null) beforeX.exp = ec.from;
    const fromPol = polarLvOf(beforeX);
    /* 区间里先极化、后来又升级：极化那一下照写，后面的级数单独跟上 */
    const after = (r.hasLv && r.lvGain)
      ? '<span class="day-sub">极 Lv ' + r.lvFrom + ' → ' + r.lvTo + '</span>' : '';
    return '<span class="day-lv"><b>(普)极' + (Number(fromPol) || 0) + '</b><i>→</i><b>极' + to + '</b></span>' +
           '<span class="day-tag">' + (dayModeOf() === 'day' ? '当天极化' : '区间内极化') + '</span>' +
           after + deltaOf(r.lvGain);
  }
  if(r.hasPlv){
    const sub = (r.hasLv && r.lvGain)
      ? '<span class="day-sub">普 Lv ' + r.lvFrom + ' → ' + r.lvTo + '</span>'
      : '<span class="day-sub">普 Lv ' + (row.lv || '?') + '</span>';
    return pairOf('极', r.plvFrom, r.plvTo) + sub + deltaOf(r.plvGain);
  }
  if(r.hasLv && r.lvGain){
    if(isK) return pairOf('', r.lvFrom, r.lvTo) + deltaOf(r.lvGain);
    /* 普刀等级涨了、但还没到门槛，极化等级没动 */
    return pairOf('普', r.lvFrom, r.lvTo) +
           '<span class="day-sub">极 Lv ' + polarLvOf(row) + '</span>' + deltaOf(r.lvGain);
  }
  /* 只动了经验：等级照写出来 */
  if(isK) return oneOf('', row.lv || '?') + deltaOf(0);
  return oneOf('极', polarLvOf(row)) +
         '<span class="day-sub">普 Lv ' + (row.lv || '?') + '</span>' + deltaOf(0);
}
function dayPages(el, pages, page, go, per){
  if(!el) return;
  if(pages <= 1){ el.innerHTML = ''; return; }
  const btns = [];
  btns.push('<button data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>‹ 上一页</button>');
  let from = Math.max(1, page - 2), to = Math.min(pages, from + 4);
  from = Math.max(1, to - 4);
  if(from > 1) btns.push('<button data-page="1">1</button>' + (from > 2 ? '<span class="pg-info">…</span>' : ''));
  for(let i = from; i <= to; i++){
    btns.push('<button data-page="' + i + '" class="' + (i === page ? 'on' : '') + '">' + i + '</button>');
  }
  if(to < pages) btns.push((to < pages - 1 ? '<span class="pg-info">…</span>' : '') + '<button data-page="' + pages + '">' + pages + '</button>');
  btns.push('<button data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页 ›</button>');
  btns.push('<span class="pg-info">第 ' + page + ' / ' + pages + ' 页 · 每页 ' + (per || DAY_PER) + ' 振</span>');
  el.innerHTML = btns.join('');
  Array.prototype.forEach.call(el.querySelectorAll('button[data-page]'), function(b){
    b.onclick = function(){
      const pg = Number(b.dataset.page);
      if(!pg || pg === page || pg < 1 || pg > pages) return;
      /* 翻页会整表重绘：记录分页器此刻在视口里的位置，重绘后把它对齐回去，
         避免页面跳到顶 / 表格变矮时被夹到底部，视线始终留在列表这一带。 */
      const rectBefore = el.getBoundingClientRect();
      const anchor = window.scrollY;
      go(pg);
      const rectAfter = el.getBoundingClientRect();
      /* 若重绘后分页器还在文档里且位置变了，按前后差值补偿滚动 */
      const delta = rectAfter.top - rectBefore.top;
      if(delta || window.scrollY !== anchor){
        const target = Math.max(0, Math.min(
          document.body.scrollHeight - window.innerHeight,
          window.scrollY + delta));
        window.scrollTo(0, target);
      }
      /* 兜底：末页行数少、页面被夹短时，确保分页器仍完整可见 */
      requestAnimationFrame(function(){ el.scrollIntoView({block:'nearest'}); });
    };
  });
}

/* =========================================================
   练级统计：按刀种看每振刀练到 极199 / 极100 的进度
   ========================================================= */
/* 折算极化等级：已极化看极化等级，未极化按经验折算；统一一把尺子 */
function trPolarLv(x){ return polarLvOf(x); }
/* 该刀种的个人已拥有刀（own=1，不分普/极）；自定义新增刀也在内 */
function trOwnRows(type){
  const d = curData();
  return ((d && d.tw) || []).filter(function(x){
    return x.type === type && Number(x.own) !== 0;
  });
}
/* 模板口径：只数模板里的刀，不受个人新增刀影响 */
function trTplRows(type){
  return (TPL.rows || []).filter(function(t){ return t.type === type; });
}
/* 某刀种的全部统计口径；type='__all__' 时为全部刀种汇总 */
function trStats(type){
  const all = type === '__all__';
  const d = curData();
  /* 统计口径：tpl=只看模板编号 1-131 的主刀（不含分身）；all=含多号机分身（003-2 等） */
  const withSub = ui.trMode === 'all';
  const owned = (function(){
    const list = (d && d.tw) || [];
    return list.filter(function(x){ return Number(x.own) !== 0 && (withSub || !subOf(x.no)); });
  })();
  const rows = all ? owned : owned.filter(function(x){ return x.type === type; });
  const MAX = POL_MAX();
  const buckets = {p_199:[], p_lt199:[], p_lt100:[], n_199:[], n_lt199:[], n_lt100:[], p_ge100:[], ge199:[], ge100:[]};
  rows.forEach(function(x){
    const k = Number(x.k) === 1;
    const lv = trPolarLv(x);
    const reach199 = lv >= MAX, reach100 = lv >= 100;
    /* ⑦⑧进度：折算达标即算，不分普极（未极化只是没开放极化，经验够了照样算） */
    if(reach199) buckets.ge199.push(x);
    if(reach100) buckets.ge100.push(x);
    if(k){
      if(reach199) buckets.p_199.push(x);
      if(reach100) buckets.p_ge100.push(x);
      if(!reach199) buckets.p_lt199.push(x);
      if(!reach100) buckets.p_lt100.push(x);
    }else{
      if(!reach199) buckets.n_lt199.push(x);
      if(!reach100) buckets.n_lt100.push(x);
      if(reach199) buckets.n_199.push(x);
    }
  });
  const tpl = all ? (TPL.rows || []) : trTplRows(type);
  /* 分母：tpl 口径 = 模板刀数；all 口径 = 模板刀数 + 该范围分身数（多号机） */
  const subsInScope = withSub
    ? (((d && d.tw) || []).filter(function(x){ return subOf(x.no) > 0 && Number(x.own) !== 0 && (all || x.type === type); }).length)
    : 0;
  return {
    rows: rows, buckets: buckets,
    total: rows.length,                                   /* ① 该范围已拥有数（按当前口径） */
    /* ② 已开放极化：模板口径仍按模板 pk 数（不变）；含多号机口径按图鉴逐振 isOpen（基础号判断，分身共享主刀开放），把分身也计入 */
    tplPolarOpen: withSub
      ? (((d && d.tw) || []).filter(function(x){ return isOpen(x.no) && (all || x.type === type); }).length)
      : tpl.filter(function(t){ return Number(t.pk) === 1; }).length,
    tplTotal: tpl.length + subsInScope,                   /* ⑨ 分母：模板数（+含多号机时的分身数） */
    baseTplTotal: tpl.length,                             /* 纯模板数，供说明用 */
    subCount: subsInScope
  };
}
/* 满足条件的可点数字（详情用）；den 为分母，denLab 写清分母含义 */
function trAB(num, den, denLab, key){
  return '<span class="tr-ab"><button class="tr-chip' + (num === 0 ? ' zero' : '') +
         '" data-tr="' + key + '" title="查看这 ' + num + ' 振刀">' + num + '</button>' +
         '<span class="tr-b">/' + den + '</span>' +
         '<span class="tr-lab">' + denLab + '</span></span>';
}
/* 只显示满足条件的可点数字，不带 /分母 */
function trCount(num, key){
  return '<button class="tr-chip' + (num === 0 ? ' zero' : '') +
         '" data-tr="' + key + '" title="查看这 ' + num + ' 振刀">' + num + '</button>';
}
function renderTraining(){
  const grid = $('#trGrid');
  if(!grid) return;
  const MAX = POL_MAX();
  const intro = $('#trIntro');
  if(intro){
    const isAll = ui.trMode === 'all';
    intro.innerHTML = (isAll
      ? '当前口径<b>含多号机</b>：分母 = 模板刀数 + 分身，已开放极化按图鉴逐振、含分身。'
      : '当前口径<b>仅模板</b>：只看刀账编号 1-' + (TPL.rows || []).length + ' 的主刀，不含分身。') +
      ' <b>已拥有</b>=个人图鉴已拥有。极199/100 按折算极化等级算，未极化经验够也计入（≥<b>' + MAX + '</b> / ≥<b>100</b>）。';
  }
  /* 统计口径切换：模板 / 含多号机 */
  const modeBox = $('#trMode');
  if(modeBox){
    modeBox.querySelectorAll('.tr-mode-btn').forEach(function(btn){
      btn.classList.toggle('active', btn.dataset.mode === ui.trMode);
      btn.onclick = function(){
        if(ui.trMode === btn.dataset.mode) return;
        ui.trMode = btn.dataset.mode;
        renderTraining();
      };
    });
  }
  /* 第一张卡是「全部刀种」总进度，后面每个刀种一张 */
  const list = [{type:'__all__', name:'全部刀种 · 总进度'}].concat(
    TYPES.map(function(t){ return {type:t, name:t}; })
  );
  grid.innerHTML = list.map(function(item){
    const type = item.type, isAll = type === '__all__';
    const s = trStats(type), b = s.buckets;
    const p199 = b.ge199.length, p100 = b.ge100.length;   /* 折算达标即算，不分普极 */
    /* 下面 4 条：只显示满足条件的数字，不再带 /分母 */
    function line(label, arr, key){
      return '<div class="tr-stat"><span class="tr-stat-l">' + label + '</span>' +
        trCount(arr.length, key) + '</div>';
    }
    const denLab = ui.trMode === 'all' ? '刀账总数(含多)' : '刀账总数';
    return '<div class="tr-card' + (isAll ? ' tr-total-card' : '') + '" data-type="' + type + '">' +
      '<div class="tr-head"><span class="tr-kind">' + item.name + '</span></div>' +
      '<div class="tr-base">' + denLab + ' <b>' + s.tplTotal + '</b> · 已开放极化 <b>' + s.tplPolarOpen + '</b> · 已拥有 <b>' + s.total + '</b>' +
        (ui.trMode === 'all' && s.subCount ? '（含分身 <b>' + s.subCount + '</b>）' : '') + '</div>' +
      '<div class="tr-bar-row"><span class="tr-bar-lab">极199</span>' +
        '<span class="tr-bar-track"><i style="width:' + Math.min(100, s.tplTotal ? p199 / s.tplTotal * 100 : 0) + '%"></i></span>' +
        '<span class="tr-bar-val">' + trAB(p199, s.tplTotal, denLab, 'p_199') + '</span></div>' +
      '<div class="tr-bar-row"><span class="tr-bar-lab">极100</span>' +
        '<span class="tr-bar-track lv100"><i style="width:' + Math.min(100, s.tplTotal ? p100 / s.tplTotal * 100 : 0) + '%"></i></span>' +
        '<span class="tr-bar-val">' + trAB(p100, s.tplTotal, denLab, 'p_ge100') + '</span></div>' +
      '<div class="tr-sep"></div>' +
      line('已极化·未达极199', b.p_lt199, 'p_lt199') +
      line('已极化·未达极100', b.p_lt100, 'p_lt100') +
      line('未极化·未达极199', b.n_lt199, 'n_lt199') +
      line('未极化·未达极100', b.n_lt100, 'n_lt100') +
      '</div>';
  }).join('');
  grid.querySelectorAll('[data-tr]').forEach(function(btn){
    btn.onclick = function(){ openTrainingDetail(btn.dataset.tr, btn.closest('.tr-card').dataset.type); };
  });
}
/* 点数字看满足条件的刀：只读、带编号、可排序筛选、可翻页，★收藏的着重标金 */
function openTrainingDetail(key, type){
  const s = trStats(type), b = s.buckets;
  const map = {
    p_199:['极199 · 折算达标（含未极化）', b.ge199], p_ge100:['极100 · 折算达标（含未极化）', b.ge100],
    p_lt199:['已极化 · 未达极199', b.p_lt199], p_lt100:['已极化 · 未达极100', b.p_lt100],
    n_lt199:['未极化 · 未达极199', b.n_lt199], n_lt100:['未极化 · 未达极100', b.n_lt100],
    n_199:['未极化 · 折算已达极199', b.n_199]
  };
  const info = map[key];
  if(!info) return;
  const arrAll = info[1].slice();
  const MAX = POL_MAX();
  const st = { sort:'no', page:1, per:12 };   /* sort: no=刀账顺序 | lvAsc | lvDesc */
  const sorts = [['no','刀账顺序'], ['lvAsc','极化等级 低→高'], ['lvDesc','极化等级 高→低']];

  function sorted(){
    const a = arrAll.slice();
    /* 极化等级统一用折算极化等级：已极化看极化等级，未极化按经验折算 */
    if(st.sort === 'lvAsc') a.sort(function(x,y){ return trPolarLv(x) - trPolarLv(y) || cmpNo(x.no, y.no); });
    else if(st.sort === 'lvDesc') a.sort(function(x,y){ return trPolarLv(y) - trPolarLv(x) || cmpNo(x.no, y.no); });
    else a.sort(function(x,y){ return cmpNo(x.no, y.no); });
    return a;
  }
  function draw(){
    const a = sorted();
    const pages = Math.max(1, Math.ceil(a.length / st.per));
    if(st.page > pages) st.page = pages;
    if(st.page < 1) st.page = 1;
    const slice = a.slice((st.page - 1) * st.per, st.page * st.per);
    const mb = document.querySelector('#modalRoot .modal-body');
    if(!mb) return;
    const tools = '<div class="tr-detail-tools"><span class="tr-lab">排序</span>' +
      sorts.map(function(x){ return '<button class="tr-sort-btn' + (st.sort === x[0] ? ' on' : '') +
        '" data-sort="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
    const list = slice.length
      ? slice.map(function(x, i){
          const seq = (st.page - 1) * st.per + i + 1;
          const fav = Number(x.fav) === 1;
          const plv = trPolarLv(x), k = Number(x.k) === 1;
          return '<div class="tr-dt-row' + (fav ? ' fav' : '') + '">' +
            '<div class="tr-dt-line1">' +
              '<span class="tr-dt-no">' + seq + '.</span>' +
              '<span class="tr-dt-star">★</span>' +
              '<span class="tr-dt-name">' + esc(x.name) + '<small>No.' + padNo(x.no) + '</small></span>' +
              '<span class="tr-dt-k' + (k ? ' k1' : '') + '">' + (k ? '极' : ((key === 'p_199' || key === 'p_ge100') ? '普·待开放' : '普')) + '</span>' +
            '</div>' +
            '<div class="tr-dt-line2">' +
              '<span class="tr-dt-lv">' + (plv >= MAX ? '极MAX' : '极' + plv) +
                (k ? '' : ' · Lv' + (Number(x.lv) || 0)) + '</span>' +
              '<span class="tr-dt-exp">经验 ' + fmtNum(x.exp) + '</span>' +
            '</div>' +
            '</div>';
        }).join('')
      : '<p class="muted" style="margin:8px 0;">这里目前没有满足条件的刀。</p>';
    const pager = '<div class="tr-pager">' +
      '<button data-pg="prev"' + (st.page <= 1 ? ' disabled' : '') + '>← 上一页</button>' +
      '<span class="tr-pg-info">' + st.page + ' / ' + pages + ' 页 · 共 ' + a.length + ' 振</span>' +
      '<button data-pg="next"' + (st.page >= pages ? ' disabled' : '') + '>下一页 →</button>' +
      '</div>';
    mb.innerHTML = tools + list + pager;
  }
  openModal({
    title: (type === '__all__' ? '全部刀种' : type) + ' · ' + info[0],
    sub: '共 ' + arrAll.length + ' 振 · 只看不改，★为图鉴里已收藏置顶的刀；极化等级口径含未极化刀折算',
    body: '',
    actions: [{text:'关闭', cls:'btn primary', onClick:closeModal}]
  });
  const mb = document.querySelector('#modalRoot .modal-body');
  mb.addEventListener('click', function(e){
    const sb = e.target.closest('[data-sort]');
    if(sb){ st.sort = sb.dataset.sort; st.page = 1; draw(); return; }
    const pb = e.target.closest('[data-pg]');
    if(pb && !pb.disabled){ st.page += (pb.dataset.pg === 'next' ? 1 : -1); draw(); }
  });
  draw();
}
function renderDaily(){
  const d = curData();
  const inp = $('#dayDate');
  if(!inp) return;
  if(!ui.day) ui.day = fmtDate(new Date());
  ui.day = clampDay(ui.day);
  const mode = dayModeOf();
  const rg = dayRange();
  const from = rg[0], to = rg[1];
  const span = daySpan(from, to);
  const rTxt = dayRangeText(from, to);
  const per = mode === 'day' ? DAY_PER : 20;
  const today = dayToday();

  /* 日期控件：月模式切成 type=month；自定义模式换成两个日期框。
     max 锁到今天，避免选到未来（未来不会有记录） */
  if(mode === 'month'){
    if(inp.type !== 'month') inp.type = 'month';
    inp.value = from.slice(0, 7);
    inp.max = today.slice(0, 7);
  }else{
    if(inp.type !== 'date') inp.type = 'date';
    inp.value = mode === 'range' ? from : ui.day;
    inp.max = today;
  }
  inp.hidden = mode === 'range';
  const dFrom = $('#dayFrom'), dTo = $('#dayTo');
  const rangeWrap = $('#dayRangeWrap');
  if(rangeWrap) rangeWrap.hidden = mode !== 'range';
  if(dFrom && mode === 'range'){ dFrom.value = from; dFrom.max = today; }
  if(dTo && mode === 'range'){ dTo.value = to; dTo.max = today; }
  const navPrev = $('#btnDayPrev'), navNext = $('#btnDayNext'), navToday = $('#btnDayToday');
  [navPrev, navNext, navToday].forEach(function(b){ if(b) b.hidden = mode === 'range'; });
  /* 当前段已经含今天：后面不会再有记录了，禁用「下一段」 */
  if(navNext) navNext.disabled = (mode !== 'range' && to >= today);
  const rt = $('#dayRangeTxt');
  if(rt) rt.textContent = mode === 'range' ? ('共 ' + span + ' 天')
    : (mode === 'day' ? '' : rTxt + ' · ' + span + ' 天');
  $$('#dayModes .day-mode').forEach(function(b){ b.classList.toggle('on', b.dataset.dm === mode); });
  const lvSort = dayLvSortOf();
  $$('#dayLvSort .day-sort-b').forEach(function(b){ b.classList.toggle('on', b.dataset.ds === lvSort); });

  const lvBody = $('#dayLvBody'), rbBody = $('#dayRbBody');
  const lvPager = $('#dayLvPager'), rbPager = $('#dayRbPager');
  const lvEmpty = $('#dayLvEmpty'), rbEmpty = $('#dayRbEmpty');
  const lvWrap = lvBody ? lvBody.parentNode.parentNode : null;
  const rbWrap = rbBody ? rbBody.parentNode.parentNode : null;
  const dayCount = $('#dayLogCount');

  if(!d){
    if(dayCount) dayCount.textContent = '';
    if(lvWrap) lvWrap.hidden = true;
    if(rbWrap) rbWrap.hidden = true;
    if(lvPager) lvPager.innerHTML = '';
    if(rbPager) rbPager.innerHTML = '';
    lvEmpty.hidden = false; lvEmpty.textContent = '还没有账号，先在左侧新建一个账号。';
    rbEmpty.hidden = false; rbEmpty.textContent = '还没有账号，先在左侧新建一个账号。';
    return;
  }

  const st = dailyAgg(d, from, to);
  const expUnit = function(no){
    const row = rowOf(no);
    return row && Number(row.k) === 1 ? '极化经验' : '普刀累计经验';
  };
  /* 「这一天 / 这一周 / 这个月 / 这段」——换个范围时提示别对不上 */
  const scope = mode === 'day' ? '这一天' : (mode === 'week' ? '这一周' : (mode === 'month' ? '这个月' : '这段时间'));
  const emptyBase = !(d.logs || []).length
    ? (Number(d.logsClearedAt) > 0
        ? '变动记录在 ' + fmtDate(new Date(d.logsClearedAt)) + ' 清空过，页面上看不到之前的逐条日志了；图鉴与资源数据都还在，' +
          '每日统计的汇总和明细另存了一份，之后的新变动会照常按天记上来。'
        : '这个账号还没有变动记录：保存图鉴、喂刀、记资源后，会按天统计在这里。')
    : (st.logs ? '' : scope + '没有变动记录，换个日期或范围看看。');

  if(dayCount){
    dayCount.textContent = st.logs
      ? ((mode === 'day' ? '这天' : rTxt + ' · ' + (st.days || span) + ' 天有记录') + ' · ' + st.logs + ' 条记录 · 等级 ' +
         signedNum(st.lvTotal, ' 级') + ' · 乱舞 ' + signedNum(st.rbTotal, ' 振'))
      : (mode === 'day' ? '这天没有记录' : rTxt + ' 没有记录');
  }

  /* ① 等级 · 经验：一把刀一行 */
  const lvAll = st.rows.filter(function(r){
    return (r.hasLv && r.lvGain !== 0) || r.polar || r.hasExp || r.hasPlv;
  });
  /* 三种排法：涨幅（默认，涨的级数多的在上） / 经验（经验增长多的在上） / 更新时间（最近变动的在上）。
     同分时退到其余两种口径，保证顺序稳定，不会每次刷新跳来跳去 */
  const lvGainOf = function(r){ return Math.abs(r.lvGain + (r.hasPlv ? r.plvGain : 0)); };
  lvAll.sort(function(a, b){
    if(lvSort === 'exp'){
      return (b.expGain - a.expGain) || (lvGainOf(b) - lvGainOf(a)) || (cmpNo(a.no, b.no));
    }
    if(lvSort === 'time'){
      return ((b.last || 0) - (a.last || 0)) || (cmpNo(a.no, b.no));
    }
    return (lvGainOf(b) - lvGainOf(a)) || (b.expGain - a.expGain) || (cmpNo(a.no, b.no));
  });

  if(!lvAll.length){
    if(lvWrap) lvWrap.hidden = true;
    lvBody.innerHTML = '';
    if(lvPager) lvPager.innerHTML = '';
    lvEmpty.hidden = false;
    lvEmpty.textContent = emptyBase || (scope + '没有等级或经验变化。');
  }else{
    if(lvWrap) lvWrap.hidden = false;
    lvEmpty.hidden = true;
    const pages = Math.max(1, Math.ceil(lvAll.length / per));
    if(ui.dayPageLv > pages) ui.dayPageLv = pages;
    if(ui.dayPageLv < 1) ui.dayPageLv = 1;
    const start = (ui.dayPageLv - 1) * per;
    lvBody.innerHTML = lvAll.slice(start, start + per).map(function(r){
      let expTxt = '<span class="day-delta flat">—</span>';
      if(r.hasExp){
        expTxt = '<span class="day-delta ' + (r.expGain > 0 ? 'up' : (r.expGain < 0 ? 'down' : 'flat')) + '" title="' +
          esc(expUnit(r.no)) + '">' + signedNum(r.expGain) + '</span>';
      }
      /* 按更新时间排时，把这条最后变动的时刻写在名字下面，不然看不出为什么是这个顺序 */
      const lastTxt = (lvSort === 'time' && r.last)
        ? ('最后 ' + fmtTime(r.last).slice(5, 16).replace('-', '/'))
        : '';
      return '<tr><td>' + dayNameCell(r, lastTxt) + '</td>' +
        '<td data-l="等级"><div class="day-cell day-cell-l">' + dayLvHTML(r) + '</div></td>' +
        '<td data-l="经验增长"><div class="day-cell">' + expTxt + '</div></td>' +
        dayLogCell(r, 'lv') + '</tr>';
    }).join('');
    dayPages(lvPager, pages, ui.dayPageLv, function(pg){ ui.dayPageLv = pg; renderDaily(); }, per);
  }

  /* ② 乱舞 */
  const rbAll = st.rows.filter(function(r){ return r.hasRb; });
  rbAll.sort(function(a, b){ return (b.rbGain - a.rbGain) || (cmpNo(a.no, b.no)); });

  if(!rbAll.length){
    if(rbWrap) rbWrap.hidden = true;
    rbBody.innerHTML = '';
    if(rbPager) rbPager.innerHTML = '';
    rbEmpty.hidden = false;
    rbEmpty.textContent = emptyBase || (scope + '没有喂刀记录。');
  }else{
    if(rbWrap) rbWrap.hidden = false;
    rbEmpty.hidden = true;
    const pages = Math.max(1, Math.ceil(rbAll.length / per));
    if(ui.dayPageRb > pages) ui.dayPageRb = pages;
    if(ui.dayPageRb < 1) ui.dayPageRb = 1;
    const start = (ui.dayPageRb - 1) * per;
    rbBody.innerHTML = rbAll.slice(start, start + per).map(function(r){
      let rbTxt = '<span class="day-delta flat">—</span>';
      if(r.rbFrom && r.rbTo){
        const a = r.rbFrom, b = r.rbTo;
        const ar = a.r === null ? '?' : a.r, br = b.r === null ? '?' : b.r;
        const head = (ar === br) ? ('乱舞 ' + br) : ('乱舞 ' + ar + ' → ' + br);
        const rpA = (a.rp === null || a.rp === undefined) ? '?' : a.rp;
        const rpB = (b.rp === null || b.rp === undefined) ? '?' : b.rp;
        const fl = (rowOf(r.no) || {}).fl || 0;
        const needOf = function(rv, stored){
          if(stored) return stored;
          const rr = Number(rv);
          return (rr ? (ranbuNeed(fl, rr) || '?') : '?');
        };
        const fromTxt = (ar !== '?' && Number(ar) >= RB_MAX()) ? 'MAX' : (rpA + '/' + needOf(ar, a.n));
        const sub = (br !== '?' && Number(br) >= RB_MAX()) ? 'MAX'
          : (fromTxt + ' → ' + rpB + '/' + needOf(br, b.n));
        rbTxt = '<span class="day-rb">' + head + '<em>' + sub + '</em></span>';
      }
      const gainTxt = r.rbGain
        ? '<span class="day-delta ' + (r.rbGain > 0 ? 'up' : 'down') + '">' + signedNum(r.rbGain, ' 振') + '</span>'
        : '<span class="day-delta flat">—</span>';
      return '<tr><td>' + dayNameCell(r) + '</td>' +
        '<td data-l="乱舞变化" class="dt-rb"><div class="day-cell day-cell-l">' + rbTxt + '</div></td>' +
        '<td data-l="获得振数"><div class="day-cell">' + gainTxt + '</div></td>' +
        dayLogCell(r, 'rb') + '</tr>';
    }).join('');
    dayPages(rbPager, pages, ui.dayPageRb, function(pg){ ui.dayPageRb = pg; renderDaily(); }, per);
  }
}
