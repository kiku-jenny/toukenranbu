/* =========================================================
   状态
   ========================================================= */
const KEY = 'honmaru_keeper_v3';
let S = null;
let toastTimer = null;   /* toast 在启动时也可能被调用（存储写不进），先声明免得 TDZ */
let vsDragging = null, vsRafId = 0, vsIdleTimer = 0;   /* 图鉴页滚动控件：启动阶段 renderAll 就会用到，先声明 */

/* ---------- 页面脚本自己的异常 ----------
   V2.74 之前 save() 是一个大 try：归档、刷新提示、云同步里任何一句出错，
   都会被当成「本机写不进」，于是弹出「空间不够，去清日志」——方向全错。
   这里把这类错误单独记下来，只进检测窗口，不再冒充存储问题。 */
let appErr = '';
function noteAppErr(where, e){
  const nm = (e && e.name) || 'Error';
  const msg = (e && e.message) || String(e || '');
  let at = '';
  try{
    const st = String((e && e.stack) || '');
    /* 优先报出页面文件里的行号：能直接定位是哪一句 */
    let m = st.match(/(https?:\/\/[^\s)]+:\d+:\d+)/) || st.match(/([^\s()]*index\.html:\d+:\d+)/);
    if(!m){
      const rows = st.split('\n').slice(1);
      for(let i = 0; i < rows.length; i++){
        const t = rows[i].match(/\bat\s+([^\s(]+:\d+:\d+)/);
        if(t){ m = t; break; }
      }
    }
    if(m) at = ' @ ' + m[1].replace(/^https?:\/\/[^/]+\//, '').replace(/^file:\/\/.*\//, '');
  }catch(e2){}
  appErr = where + '：' + nm + (msg ? ' - ' + msg.slice(0, 90) : '') + at;
}
window.addEventListener('error', function(ev){
  if(!ev || !ev.error) return;
  const nm = ev.error.name || '';
  /* 只关心页面自己的脚本（扩展 / 浏览器注入的报错 filename 不一样） */
  if(ev.filename && ev.filename.indexOf(location.origin) !== 0 && ev.filename.indexOf('/toukenranbu/') < 0 &&
     ev.filename.indexOf(location.pathname) < 0) return;
  if(nm === 'ReferenceError' || nm === 'TypeError' || nm === 'RangeError') noteAppErr('页面', ev.error);
});


/* ---------- 本机存储可用性 ----------
   有些浏览器（无痕、关了「网站数据」、应用内打开的窗口）会直接拒绝 localStorage，
   连读都读不到。这里先探一次，后面失败提示和兜底都按它来。 */
let lsDead = false, lsErrName = '', lsProbeDone = false;
function probeLS(){
  if(lsProbeDone) return !lsDead;
  lsProbeDone = true;
  try{
    const k = '__hk_probe__';
    localStorage.setItem(k, '1');
    lsDead = localStorage.getItem(k) !== '1';
    try{ localStorage.removeItem(k); }catch(e){}
  }catch(e){
    lsDead = true;
    lsErrName = (e && (e.name || e.message)) || 'Error';
  }
  return !lsDead;
}
probeLS();

/* ---------- 浏览器数据库兜底（localStorage 被禁时用） ---------- */
const IDB_NAME = 'honmaru_keeper_db', IDB_STORE = 'kv';
let idbPromise = null, idbDead = false;
function idbOpen(){
  if(idbDead) return Promise.reject(new Error('idb off'));
  if(idbPromise) return idbPromise;
  idbPromise = new Promise(function(res, rej){
    if(!window.indexedDB){ idbDead = true; return rej(new Error('no indexedDB')); }
    let req;
    try{ req = indexedDB.open(IDB_NAME, 1); }
    catch(e){ idbDead = true; return rej(e); }
    req.onupgradeneeded = function(){ try{ req.result.createObjectStore(IDB_STORE); }catch(e){} };
    req.onsuccess = function(){ res(req.result); };
    req.onerror = function(){ idbDead = true; rej(req.error || new Error('idb open failed')); };
    req.onblocked = function(){ rej(new Error('idb blocked')); };
  });
  return idbPromise;
}
function idbSet(key, val){
  return idbOpen().then(function(db){
    return new Promise(function(res, rej){
      let tx;
      try{ tx = db.transaction(IDB_STORE, 'readwrite'); }catch(e){ return rej(e); }
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = function(){ res(true); };
      tx.onerror = function(){ rej(tx.error); };
      tx.onabort = function(){ rej(tx.error); };
    });
  });
}
function idbGet(key){
  return idbOpen().then(function(db){
    return new Promise(function(res, rej){
      let tx;
      try{ tx = db.transaction(IDB_STORE, 'readonly'); }catch(e){ return rej(e); }
      const r = tx.objectStore(IDB_STORE).get(key);
      r.onsuccess = function(){ res(r.result); };
      r.onerror = function(){ rej(r.error); };
    });
  });
}
const ui = {tab:'catalog', q:'', type:'', own:'', kiwame:'', ranbu:'', level:'', lvMin:'', lvMax:'', filterOpen:false, sort:'no', favSort:false, edit:{}, logQ:'', logKind:'', logDate:'', logPage:1, day:'', dayMode:'day', dayFrom:'', dayTo:'', dayLvSort:'lv', dayPageLv:1, dayPageRb:1, trMode:'tpl'};

function uid(){ return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function seedTw(ownVal){
  /* 以全服模板为准生成初始图鉴：优先用作者发布的最新模板 TPL.rows（含作者新增刀），
     离线 / 模板还没就绪时用内置兜底 TPL_BUILTIN。个人默认值沿用内置 RAW，
     RAW 里没有的新刀用一套保守默认（未极化 / 乱舞1 / Lv1 / 经验0）。 */
  var own = ownVal === undefined ? 1 : ownVal;
  var src = (typeof TPL !== 'undefined' && TPL && Array.isArray(TPL.rows) && TPL.rows.length)
    ? TPL.rows : TPL_BUILTIN;
  return src.map(function(t){
    /* 全未拥有（own=0）：进度也归零，跟「填入刀帐」一致——新账号什么都没拿到，
       极化/等级/经验从零开始，拿到哪振自己填。已拥有（own=1）才沿用 RAW 里的预置进度。 */
    if(own === 0){
      return {no:t.no, name:t.name, type:t.type, k:0, r:1, lv:1, exp:0,
              src:t.src, fl:t.fl, rp:0, own:0, note:''};
    }
    var r = RAW.filter(function(z){ return z[0] === t.no; })[0];
    return {no:t.no, name:t.name, type:t.type, k:r ? r[3] : 0, r:r ? r[4] : 1,
            lv:r ? r[5] : 1, exp:r ? r[6] : 0, src:t.src, fl:t.fl, rp:0, own:own, note:''};
  });
}
/* 已开放极化的名单：目前 90 振（即已极化的那些），后续官方开放新极化时在页面里勾选即可 */
function seedOpen(){
  /* 极化开放名单全服一致：取模板 pk；模板还没加载时用内置那份（90 振） */
  var rows = (typeof TPL !== 'undefined' && TPL && Array.isArray(TPL.rows) && TPL.rows.length)
    ? TPL.rows : TPL_BUILTIN;
  return rows.filter(function(t){ return Number(t.pk) === 1; }).map(function(t){ return Number(t.no); });
}
function seedRes(){
  return [{id:uid(), date:RES_SEED.date, vals:Object.assign({}, RES_SEED.vals), ts:Date.now()}];
}
const CALC_ACTS = [
  '沉眠于地下的千两箱（大阪城）',
  '战力扩充计划（南瓜/巧克力）',
  '联队战（陆联/海联）',
  '秘宝之里',
  '江户城潜入调查'
];
/* 活动类型默认配置：预置 5 个，秘宝之里门票默认 300 小判/张，其余留空（0=不需要门票） */
function seedActTypes(){
  return CALC_ACTS.map(function(n){ return {name:n, price:(n === '秘宝之里' ? 300 : 0), pt:0}; });
}
/* 按活动名精确/包含匹配配置；返回 {name, price} 或 null */
function actTypeOf(name){
  const d = curData();
  if(!d || !Array.isArray(d.actTypes)) return null;
  const nm = String(name || '');
  if(!nm) return null;
  const hit = d.actTypes.find(function(t){ return t.name === nm; });
  if(hit) return hit;
  return d.actTypes.find(function(t){ return nm.indexOf(t.name) >= 0 || t.name.indexOf(nm) >= 0; }) || null;
}
/* 某活动名的门票单价（0=不需要门票） */
function ticketPriceOf(name){
  const t = actTypeOf(name);
  return t ? (Number(t.price) || 0) : 0;
}
/* 某活动名配置的「活动总 pt 数」（0=未设置，活动记录页不显示目标/PT 模块） */
function actTypePtOf(name){
  const t = actTypeOf(name);
  return t ? (Number(t.pt) || 0) : 0;
}
/* =========================================================
   编队进度（极化经验推演）默认数据与规范化
   ========================================================= */
const FORM_TYPES = ['短刀','胁差','二花打刀','三花打刀','太刀','大太刀','枪','薙刀','剑'];
const FORM_TABLE = {'短刀':'短刀','胁差':'胁差·枪·薙','枪':'胁差·枪·薙','薙刀':'胁差·枪·薙',
                    '二花打刀':'二花打','三花打刀':'三花打','太刀':'太刀','大太刀':'大太刀','剑':'大太刀'};
function formMaxExp(type){
  const bar = (typeof POLAR_TABLE !== 'undefined') ? POLAR_TABLE[FORM_TABLE[type] || '太刀'] : null;
  return bar ? bar[bar.length - 1] : 0;
}
function formExpForLevel(type, lv){
  const bar = (typeof POLAR_TABLE !== 'undefined') ? POLAR_TABLE[FORM_TABLE[type] || '太刀'] : null;
  if(!bar) return 0;
  const L = clampNum(lv, 1, 199, 1);
  return bar[L - 1] || 0;
}
function formLevelForExp(type, exp){
  const bar = (typeof POLAR_TABLE !== 'undefined') ? POLAR_TABLE[FORM_TABLE[type] || '太刀'] : null;
  if(!bar) return 1;
  const target = Math.min(Math.max(0, Number(exp) || 0), bar[bar.length - 1]);
  let lo = 0, hi = bar.length - 1;
  while(lo <= hi){
    const mid = (lo + hi) >> 1;
    if(bar[mid] <= target) lo = mid + 1; else hi = mid - 1;
  }
  return Math.max(1, hi + 1);
}
function seedForm(){
  const rows = [];
  for(let i = 0; i < 6; i++){
    rows.push({no:'', perRound:0, targetLevel:0, weekExp:0, locked:false});
  }
  return {v:2, mode:'target', actKey:'plain', rounds:20, budget:10000,
          perSource:'manual', weekRounds:0, weekSamples:[], tab:'calc', rows:rows};
}
function normForm(f){
  const def = seedForm();
  if(!f || typeof f !== 'object') return def;
  const legacy = f.v !== 2;   /* v1 旧数据：目标等级默认 199，迁移时视为「未设置」 */
  const out = {
    v: 2,
    mode: (f.mode === 'rounds' || f.mode === 'budget') ? f.mode : 'target',
    actKey: (typeof f.actKey === 'string' && f.actKey.trim()) ? f.actKey.trim().slice(0,120) : 'plain',
    rounds: Math.floor(clampNum(f.rounds, 0, 999999, def.rounds)),
    budget: Math.floor(clampNum(f.budget, 0, RES_MAX, def.budget)),
    perSource: f.perSource === 'avg' ? 'avg' : 'manual',
    weekRounds: Math.floor(clampNum(f.weekRounds, 0, 999999, 0)),
    /* 周回样本：每次周回记 {圈数 r, 每把刀的本次增加经验 e:{刀号:经验}}，
       平均每轮 = Σ经验 / Σ圈数（多记几次不同阵容 / MVP / 地图，平均更接近长期水平） */
    weekSamples: (Array.isArray(f.weekSamples) ? f.weekSamples : []).map(function(x){
      if(!x || typeof x !== 'object') return null;
      const r = Math.floor(clampNum(x.r, 1, 999999, 0));
      if(!r) return null;
      const e = {};
      if(x.e && typeof x.e === 'object'){
        Object.keys(x.e).forEach(function(k){
          const no = String(k);
          const v = Math.floor(clampNum(x.e[k], 0, RES_MAX, 0));
          if(no && v > 0) e[no] = v;
        });
      }
      if(!Object.keys(e).length) return null;
      return {id: x.id ? String(x.id) : uid(), ts: Number(x.ts) || Date.now(), r: r, e: e};
    }).filter(Boolean).slice(-200),
    tab: f.tab === 'weekly' ? 'weekly' : 'calc',
    rows: []
  };
  const src = Array.isArray(f.rows) ? f.rows : [];
  for(let i = 0; i < 6; i++){
    const d = def.rows[i], r = (src[i] && typeof src[i] === 'object') ? src[i] : {};
    const no = (r.no !== undefined && r.no !== null && r.no !== '') ? String(r.no).trim().slice(0,20) : '';
    let tv = Math.floor(clampNum(r.targetLevel, 0, 199, d.targetLevel));
    if(legacy && tv === 199) tv = 0;
    out.rows.push({
      no: no,
      perRound: Math.floor(clampNum(r.perRound, 0, 999999999, d.perRound)),
      targetLevel: tv,
      weekExp: Math.floor(clampNum(r.weekExp, 0, RES_MAX, 0)),
      locked: !!r.locked
    });
  }
  return out;
}
const FLOWER = [5,5,3,3,3,1,5,3,5,2,5,2,4,2,2,1,1,1,1,1,1,1,1,1,1,1,5,4,3,4,1,3,3,2,1,2,3,4,4,4,2,1,2,2,2,3,2,2,3,2,2,2,2,2,2,3,2,1,3,5,4,3,4,3,3,4,3,3,1,2,1,3,1,3,2,3,2,2,3,4,2,2,1,2,2,2,2,5,4,2,2,4,1,2,3,2,5,2,4,4,5,5,3,3,3,3,3,4,1,3,2,2,3,2,1,3,5,3,3,4,1,4,2,2,2,3,3,4,3,1];


/* =========================================================
   刀帐模板（全服一致）：编号 / 刀名 / 刀种 / 花数 / 可极化
   ---------------------------------------------------------
   这几项全服一致，由作者一人维护、发布到公共库；获取方式只在新增刀时取模板
   默认值，之后由各账号自己写；「拥有 / 极化 / 等级 / 经验 / 乱舞 / 收藏」是
   账号私有数据，不进模板。
   TPL_BUILTIN 是内置 131 振兜底：离线、或云端还没发布模板时用。 */
const TPL_BUILTIN = [
{no:1,name:"童子切安綱",type:"太刀",fl:5,src:""},
{no:2,name:"三日月宗近",type:"太刀",fl:5,src:""},
{no:3,name:"小狐丸",type:"太刀",fl:3,src:""},
{no:4,name:"石切丸",type:"大太刀",fl:3,src:""},
{no:5,name:"岩融",type:"薙刀",fl:3,src:""},
{no:6,name:"今剣",type:"短刀",fl:1,src:""},
{no:7,name:"大典太光世",type:"太刀",fl:5,src:""},
{no:8,name:"騒速剣",type:"太刀",fl:3,src:""},
{no:9,name:"数珠丸恒次",type:"太刀",fl:5,src:"7-4王点"},
{no:10,name:"にっかり青江",type:"胁差",fl:2,src:""},
{no:11,name:"鬼丸国綱",type:"太刀",fl:5,src:"5-1王点"},
{no:12,name:"鳴狐",type:"打刀",fl:2,src:""},
{no:13,name:"一期一振",type:"太刀",fl:4,src:""},
{no:14,name:"鯰尾藤四郎",type:"胁差",fl:2,src:""},
{no:15,name:"骨喰藤四郎",type:"胁差",fl:2,src:""},
{no:16,name:"平野藤四郎",type:"短刀",fl:1,src:""},
{no:17,name:"厚藤四郎",type:"短刀",fl:1,src:""},
{no:18,name:"後藤藤四郎",type:"短刀",fl:1,src:""},
{no:19,name:"信濃藤四郎",type:"短刀",fl:1,src:""},
{no:20,name:"前田藤四郎",type:"短刀",fl:1,src:""},
{no:21,name:"秋田藤四郎",type:"短刀",fl:1,src:""},
{no:22,name:"博多藤四郎",type:"短刀",fl:1,src:""},
{no:23,name:"乱藤四郎",type:"短刀",fl:1,src:""},
{no:24,name:"五虎退",type:"短刀",fl:1,src:""},
{no:25,name:"薬研藤四郎",type:"短刀",fl:1,src:""},
{no:26,name:"包丁藤四郎",type:"短刀",fl:1,src:""},
{no:27,name:"大包平",type:"太刀",fl:5,src:""},
{no:28,name:"鶯丸",type:"太刀",fl:4,src:""},
{no:29,name:"明石国行",type:"太刀",fl:3,src:""},
{no:30,name:"蛍丸",type:"大太刀",fl:4,src:""},
{no:31,name:"愛染国俊",type:"短刀",fl:1,src:""},
{no:32,name:"千子村正",type:"打刀",fl:3,src:""},
{no:33,name:"蜻蛉切",type:"枪",fl:3,src:""},
{no:34,name:"物吉貞宗",type:"胁差",fl:2,src:""},
{no:35,name:"太鼓鐘貞宗",type:"短刀",fl:1,src:""},
{no:36,name:"亀甲貞宗",type:"打刀",fl:2,src:""},
{no:37,name:"燭台切光忠",type:"太刀",fl:3,src:""},
{no:38,name:"大般若長光",type:"太刀",fl:4,src:""},
{no:39,name:"小竜景光",type:"太刀",fl:4,src:""},
{no:40,name:"江雪左文字",type:"太刀",fl:4,src:""},
{no:41,name:"宗三左文字",type:"打刀",fl:2,src:""},
{no:42,name:"小夜左文字",type:"短刀",fl:1,src:""},
{no:43,name:"加州清光",type:"打刀",fl:2,src:""},
{no:44,name:"大和守安定",type:"打刀",fl:2,src:""},
{no:45,name:"歌仙兼定",type:"打刀",fl:2,src:""},
{no:46,name:"和泉守兼定",type:"打刀",fl:3,src:""},
{no:47,name:"陸奥守吉行",type:"打刀",fl:2,src:""},
{no:48,name:"山姥切国広",type:"打刀",fl:2,src:""},
{no:49,name:"山伏国広",type:"太刀",fl:3,src:""},
{no:50,name:"堀川国広",type:"胁差",fl:2,src:""},
{no:51,name:"蜂須賀虎徹",type:"打刀",fl:2,src:""},
{no:52,name:"浦島虎徹",type:"胁差",fl:2,src:""},
{no:53,name:"長曽祢虎徹",type:"打刀",fl:2,src:""},
{no:54,name:"髭切",type:"太刀",fl:2,src:""},
{no:55,name:"膝丸",type:"太刀",fl:2,src:""},
{no:56,name:"大倶利伽羅",type:"打刀",fl:3,src:""},
{no:57,name:"へし切長谷部",type:"打刀",fl:2,src:""},
{no:58,name:"不動行光",type:"短刀",fl:1,src:""},
{no:59,name:"獅子王",type:"太刀",fl:3,src:""},
{no:60,name:"小烏丸",type:"太刀",fl:5,src:""},
{no:61,name:"抜丸",type:"太刀",fl:4,src:""},
{no:62,name:"同田貫正国",type:"打刀",fl:3,src:""},
{no:63,name:"鶴丸国永",type:"太刀",fl:4,src:""},
{no:64,name:"太郎太刀",type:"大太刀",fl:3,src:""},
{no:65,name:"次郎太刀",type:"大太刀",fl:3,src:""},
{no:66,name:"日本号",type:"枪",fl:4,src:""},
{no:67,name:"御手杵",type:"枪",fl:3,src:""},
{no:68,name:"巴形薙刀",type:"薙刀",fl:3,src:""},
{no:69,name:"毛利藤四郎",type:"短刀",fl:1,src:""},
{no:70,name:"籠手切江",type:"胁差",fl:2,src:""},
{no:71,name:"謙信景光",type:"短刀",fl:1,src:""},
{no:72,name:"小豆長光",type:"太刀",fl:3,src:""},
{no:73,name:"日向正宗",type:"短刀",fl:1,src:"2-2/8-2王点"},
{no:74,name:"静形薙刀",type:"薙刀",fl:3,src:""},
{no:75,name:"南泉一文字",type:"打刀",fl:2,src:"6-4/8-3王点"},
{no:76,name:"千代金丸",type:"太刀",fl:3,src:""},
{no:77,name:"山姥切長義",type:"打刀",fl:2,src:""},
{no:78,name:"豊前江",type:"打刀",fl:2,src:"3-1/8-3/8-4王点"},
{no:79,name:"祢々切丸",type:"大太刀",fl:3,src:""},
{no:80,name:"白山吉光",type:"剑",fl:4,src:""},
{no:81,name:"南海太郎朝尊",type:"打刀",fl:2,src:""},
{no:82,name:"肥前忠広",type:"胁差",fl:2,src:""},
{no:83,name:"北谷菜切",type:"短刀",fl:1,src:""},
{no:84,name:"桑名江",type:"打刀",fl:2,src:"8-4王点"},
{no:85,name:"水心子正秀",type:"打刀",fl:2,src:""},
{no:86,name:"源清麿",type:"打刀",fl:2,src:""},
{no:87,name:"松井江",type:"打刀",fl:2,src:"8-3王点"},
{no:88,name:"山鳥毛",type:"太刀",fl:5,src:"8-4王点"},
{no:89,name:"古今伝授の太刀",type:"太刀",fl:4,src:""},
{no:90,name:"地蔵行平",type:"打刀",fl:2,src:""},
{no:91,name:"治金丸",type:"胁差",fl:2,src:""},
{no:92,name:"日光一文字",type:"太刀",fl:4,src:"7-3/8-4王点"},
{no:93,name:"太閤左文字",type:"短刀",fl:1,src:""},
{no:94,name:"五月雨江",type:"打刀",fl:2,src:""},
{no:95,name:"大千鳥十文字槍",type:"枪",fl:3,src:""},
{no:96,name:"泛塵",type:"胁差",fl:2,src:""},
{no:97,name:"一文字則宗",type:"太刀",fl:5,src:""},
{no:98,name:"村雲江",type:"打刀",fl:2,src:""},
{no:99,name:"姫鶴一文字",type:"太刀",fl:4,src:"8-1王点"},
{no:100,name:"福島光忠",type:"太刀",fl:4,src:""},
{no:101,name:"七星剣",type:"剑",fl:5,src:""},
{no:102,name:"丙子椒林剣",type:"剑",fl:5,src:""},
{no:103,name:"稲葉江",type:"打刀",fl:3,src:""},
{no:104,name:"笹貫",type:"太刀",fl:3,src:""},
{no:105,name:"人間無骨",type:"枪",fl:3,src:""},
{no:106,name:"八丁念仏",type:"太刀",fl:3,src:""},
{no:107,name:"石田正宗",type:"打刀",fl:3,src:""},
{no:108,name:"実休光忠",type:"太刀",fl:4,src:""},
{no:109,name:"京極正宗",type:"短刀",fl:1,src:""},
{no:110,name:"孫六兼元",type:"打刀",fl:3,src:""},
{no:111,name:"後家兼光",type:"打刀",fl:2,src:""},
{no:112,name:"火車切",type:"胁差",fl:2,src:""},
{no:113,name:"富田江",type:"打刀",fl:3,src:""},
{no:114,name:"大慶直胤",type:"打刀",fl:2,src:""},
{no:115,name:"九鬼正宗",type:"短刀",fl:1,src:""},
{no:116,name:"雲生",type:"太刀",fl:3,src:""},
{no:117,name:"道誉一文字",type:"太刀",fl:5,src:""},
{no:118,name:"雲次",type:"太刀",fl:3,src:""},
{no:119,name:"面影",type:"太刀",fl:3,src:""},
{no:120,name:"古備前信房",type:"太刀",fl:4,src:""},
{no:121,name:"倶利伽羅江",type:"短刀",fl:1,src:""},
{no:122,name:"三郎国宗",type:"太刀",fl:4,src:""},
{no:123,name:"安宅切",type:"打刀",fl:2,src:""},
{no:124,name:"二筋樋貞宗",type:"打刀",fl:2,src:""},
{no:125,name:"雲重",type:"打刀",fl:2,src:""},
{no:126,name:"柏太刀",type:"大太刀",fl:3,src:""},
{no:127,name:"波平行安",type:"太刀",fl:3,src:""},
{no:128,name:"狐崎為次",type:"太刀",fl:4,src:""},
{no:129,name:"桃太郎祐定",type:"大太刀",fl:3,src:""},
{no:130,name:"藤四郎",type:"短刀",fl:1,src:""},
{no:131,name:"八八王国吉",type:"太刀",fl:3,src:""}
];
/* pk = 该刀是否已开放极化（全服一致，作者在模板里维护）。
   内置默认取原 130 振名单里已开放的 90 振；官方开放新极化时由作者勾选并发布。 */
TPL_BUILTIN.forEach(function(t){
  const r = RAW_BY_NO[t.no];
  t.pk = r && Number(r.k) === 1 ? 1 : 0;
});
const TPL_BUILTIN_BY_NO = {};
TPL_BUILTIN.forEach(function(t){ TPL_BUILTIN_BY_NO[t.no] = t; });
const TPL_AUTHOR_PROOF = 'eee34826910b5e8b61a5b0242a12eab43d380b27f92daa25ff1a932804ca465a';
const TPL_CACHE_KEY = 'honmaru_tpl_cache_v1';
let TPL = {ver:1, locked:0, openMax:199, ranbuMax:10,
           rows:TPL_BUILTIN.map(function(t){ return Object.assign({}, t); }), updatedAt:0};

/* 极化等级上限 / 乱舞上限：全服统一配置，作者在模板面板里改（默认 199 / 10）。
   经验表只覆盖到 Lv199，若把极化上限调到 199 以上，超出部分按 Lv199 的满经验计。 */
function POL_MAX(){ return clampNum(TPL.openMax, 1, 999, 199); }
/* 是否达成「极199」：经验折算成极化等级到上限即算，不分已极化/未极化
   （未极化只是还没开放极化，经验既然够了就照样算达标）。日志「极199进度」与图鉴顶栏共用此口径 */
function isMaxed199(v){ return !!v && polarLvOf(v) >= POL_MAX(); }
function countMaxed199(d){ return ((d && d.tw) || []).filter(isMaxed199).length; }
function RB_MAX(){ return clampNum(TPL.ranbuMax, 1, 99, 10); }

function tplNorm(t){
  if(!t || typeof t !== 'object') return null;
  var rows = Array.isArray(t.rows)
    ? t.rows.filter(function(r){ return r && r.no != null; }).map(function(r){
        var b = TPL_BUILTIN_BY_NO[Number(r.no)];
        return {no:Number(r.no), name:String(r.name == null ? '' : r.name),
                type:String(r.type || '打刀'), fl:Math.max(0, Math.min(5, Number(r.fl) || 0)),
                src:String(r.src == null ? '' : r.src),
                /* 老模板没有 pk：按内置开放名单兜底，不把大家的开放状态清成 0 */
                pk: r.pk == null ? (b && b.pk ? 1 : 0) : (Number(r.pk) === 1 ? 1 : 0)};
      })
    : TPL_BUILTIN.map(function(r){ return Object.assign({}, r); });
  rows.sort(function(a,b){ return cmpNo(a.no, b.no); });
  return {ver:Number(t.ver) || 0, locked:Number(t.locked) === 1 ? 1 : 0,
          openMax:clampNum(t.openMax, 1, 999, 199), ranbuMax:clampNum(t.ranbuMax, 1, 99, 10),
          rows:rows, updatedAt:Number(t.updatedAt) || 0};
}
function tplSaveCache(){ try{ localStorage.setItem(TPL_CACHE_KEY, JSON.stringify(TPL)); }catch(e){} }
function tplLoadCache(){
  try{
    var raw = localStorage.getItem(TPL_CACHE_KEY);
    if(raw){ var t = tplNorm(JSON.parse(raw)); if(t) TPL = t; }
  }catch(e){}
}
/* 把模板字段覆盖到账号数据：name/type/fl/src 以模板为准（全服一致）。
   账号自己加的刀（模板里没有，如未来新刀）个人数据一律保留。
   补齐新刀只在「模板版本升高」时做一次：账号删过的刀不会被无条件补回来；
   作者发布了更高版本的模板（新增了刀）才补入那批新刀，默认未拥有。 */
function applyTplToData(d){
  if(!d || !Array.isArray(d.tw)) return;
  var byNo = {};
  TPL.rows.forEach(function(t){ byNo[t.no] = t; });
  d.tw.forEach(function(x){
    var t = byNo[baseOf(x.no)];   /* 分身刀按基础号取模板资料 */
    /* 刀名 / 刀种 / 花数全服统一；获取方式留给每个账号自己记，同步时不覆盖 */
    if(t){ x.name = t.name; x.type = t.type; x.fl = t.fl; }
  });
  /* 极化开放名单也全服一致：按模板 pk 重建，开放状态按基础号（同一把刀的分身共享开放）。
     已经极化的刀即使模板里关了开放，也留在名单里，避免状态自相矛盾。 */
  var opens = [];
  d.tw.forEach(function(x){
    var b = baseOf(x.no), t = byNo[b];
    if((t && Number(t.pk) === 1) || Number(x.k) === 1) if(opens.indexOf(b) < 0) opens.push(b);
  });
  opens.sort(function(a,b){ return a - b; });
  d.open = opens;
  var seen = Number(d.tplVer) || 0;
  /* 空账号（一把刀都没记）不跟着模板补刀：新建账号就该是空的，
     要整本刀帐用「📋 填入刀帐」自己铺。 */
  if(TPL.ver > seen && d.tw.length){
    var have = {};
    d.tw.forEach(function(x){ have[baseOf(x.no)] = 1; });
    TPL.rows.forEach(function(t){
      if(!have[t.no]){
        d.tw.push({no:t.no, name:t.name, type:t.type, k:0, r:1, lv:1, exp:0,
                   src:t.src, fl:t.fl, rp:0, own:0, fav:0, favAt:0, note:''});
      }
    });
    d.tw.sort(function(a,b){ return cmpNo(a.no, b.no); });
    d.tplVer = TPL.ver;
  }
}
/* 云端模板走作者公共库（全服一致），不跟账号的个人库 */
async function tplRpc(fn, body){
  var u = String(DEFAULT_SYNC.url || '').replace(/\/+$/, '');
  var ak = String(DEFAULT_SYNC.anon || '');
  var r = await fetch(u + '/rest/v1/rpc/' + fn, {method:'POST',
    headers:{'apikey':ak, 'Authorization':'Bearer ' + ak, 'Content-Type':'application/json'},
    body:JSON.stringify(body || {})});
  var txt = ''; try{ txt = await r.text(); }catch(e){}
  if(!r.ok){ var e = new Error('HTTP ' + r.status + ' ' + (txt || '').slice(0,120)); e.status = r.status; throw e; }
  return txt ? JSON.parse(txt) : null;
}
async function tplBoot(){
  tplLoadCache();
  try{
    var res = await tplRpc('honmaru_tpl_get', {});
    if(res && res.ok && res.data){
      var t = tplNorm(typeof res.data === 'string' ? JSON.parse(res.data) : res.data);
      if(t && t.ver > TPL.ver){
        /* 云端真的更新了。如果作者此刻正在编辑：没改动就静默换成新的；
           有改动就别覆盖他的草稿，提示他自行决定（否则发布会盖掉别人的新版） */
        var hadDraft = false;
        try{ var di = tplDirtyInfo(); hadDraft = !!(di && di.total); }catch(e){}
        TPL = t; tplSaveCache();
        if(tplEdit){
          if(hadDraft){
            toast('云端模板已更新（v' + TPL.ver + '），你有未发布的改动\n建议「放弃改动」后重新进入作者管理', true, 5200);
          }else{
            tplEdit = tplNorm(TPL);
            tplBase = JSON.parse(JSON.stringify(TPL.rows || []));
            tplEditNo = null; tplEditSnap = null;
            if(tplMode) renderTplPanel(true);
          }
        }
      }
    }
  }catch(e){}
  applyTplToAll();
}
function applyTplToAll(){
  try{
    Object.keys(S.data).forEach(function(k){ applyTplToData(S.data[k]); });
    /* 模板应用不是「用户改动」，绝不能因此把本机标成 dirty。
       否则每次打开都会 save() → 标记有改动 → 下次拉取判成冲突，反复弹「两边都改过」。 */
    const prev = syncApplying;
    syncApplying = true;
    try{ save(); }finally{ syncApplying = prev; }
    renderAll();
  }catch(e){}
}
async function tplAuthorProof(secret){
  var h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('honmaru-tpl:' + secret));
  return Array.from(new Uint8Array(h)).map(function(x){ return x.toString(16).padStart(2,'0'); }).join('');
}
/* ---- 作者口令：统一口令（写死代码、全服通用）+ 本机自设口令，两者都能解锁 ----
   内置的 TPL_AUTHOR_PROOF 是发布写凭证，服务端也在校验，不能动。
   统一口令 TPL_EASY_PW 写死在代码里：任何设备打开都是它，是永远有效的兜底——
   万一忘了自设口令，用它照样能进，再点「自设口令」重设即可。
   自设口令只存本机、不随存档同步，开放给作者自己凭旧口令改新口令。
   验证：两者任一匹配即解锁；解锁后写凭证仍用 TPL_AUTHOR_PROOF 原串，发布链路不变。 */
const TPL_EASY_PW = '1234';
const TPL_PW_KEY = 'honmaru_tpl_pw';
function tplGetPw(){ try{ return localStorage.getItem(TPL_PW_KEY) || ''; }catch(e){ return ''; } }
function tplSetPw(v){ try{ localStorage.setItem(TPL_PW_KEY, v); }catch(e){} }
function tplPwOK(input){
  const s = String(input == null ? '' : input).trim();
  if(!s) return false;
  if(s === TPL_EASY_PW) return true;                 /* 统一口令：永远能解锁（忘了自设也能进） */
  const custom = tplGetPw();
  if(custom && s === custom) return true;            /* 自设口令：也能解锁 */
  return false;
}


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
          actTypes:seedActTypes(), calc:seedCalc(), form:seedForm()};
}
/* 新建账号：按全服模板铺满刀帐、全部「未拥有」；资源/活动/记录仍从零开始 */
function blankData(){
  return {ver:6, roster:1, tw:seedTw(0), open:seedOpen(), res:[], records:[], logs:[],
          searchHist:[], logSearchHist:[], rosterLock:{on:0, at:0, n:0}, tplVer:TPL.ver,
          actTypes:seedActTypes(), form:seedForm(),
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
      return {name:String(t.name).trim().slice(0, 40), price:clampNum(t.price, 0, RES_MAX, 0), pt:clampNum(t.pt, 0, RES_MAX, 0)};
    });
  }
  d.calc = normCalc(d.calc);
  d.form = normForm(d.form);
  d.logs = normLogs(d.logs);
  fixLegacyExp(d);
  fixPuExp(d);
  fixPlaceholderExp(d);
  return d;
}
/* ---------- 云同步配置：独立于存档，不会被导出 / 同步码带走 ---------- */
const SYNC_CFG_KEY = 'honmaru_sync_cfg_v1';
const SYNC_STATE_KEY = 'honmaru_sync_state_v1';
/* 公共库：填了这两项，新用户打开就自动预填，只需生成同步密钥就能用。
   留空 = 每个人自己填自己的库。
   安全性前提：库必须跑过 v3 SQL（表权限已收回，只留两个 RPC 函数），
   否则公开 anon key 等于把整张表交给任何人。 */
const DEFAULT_SYNC = { url:'https://myhmkznpcxrgpubhqpws.supabase.co',
                       anon:'sb_publishable_SVMIopgOktohac30hBSf3Q_LnE-_MP6' };
function hasDefaultSync(){ return !!(DEFAULT_SYNC.url && DEFAULT_SYNC.anon); }
function loadSyncCfg(){
  try{
    const o = JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null');
    if(o && typeof o === 'object') return {
      url:String(o.url || '').trim(), anon:String(o.anon || '').trim(),
      key:String(o.key || '').trim(), auto:o.auto !== false, enabled:!!o.enabled,
      mode: o.mode === 'public' ? 'public'
          : (o.mode === 'own' ? 'own' : ((o.url || o.anon) ? 'own' : 'public'))
    };
  }catch(e){}
  return {url:'', anon:'', key:'', auto:true, enabled:false, mode:'public'};
}
let syncCfg = loadSyncCfg();
function saveSyncCfg(){
  try{ localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(syncCfg)); }catch(e){}
}
let syncState = (function(){
  try{
    const o = JSON.parse(localStorage.getItem(SYNC_STATE_KEY) || 'null');
    if(o && typeof o === 'object') return {
      status:o.status || 'off', msg:o.msg || '', lastSyncAt:o.lastSyncAt || '',
      dirty:!!o.dirty, remoteAt:o.remoteAt || '', expiresAt:o.expiresAt || ''
    };
  }catch(e){}
  return {status:'off', msg:'', lastSyncAt:'', dirty:false, remoteAt:'', expiresAt:''};
})();
function saveSyncState(){
  try{ localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(syncState)); }catch(e){}
}
let syncTimer = null, syncBooted = false, syncApplying = false, syncBusy = false, pendingCloud = null, pendingGuard = null;
let syncFlavor = '';   /* '' 新接口（RPC）/ 'legacy' 旧表（没跑升级 SQL 时自动退回） */

/* ---------- 本机数据快照：云端覆盖前留底，随时可恢复 ----------
   独立于主存档 KEY，不参与导出 / 同步码 / 上传，云端永远带不走。 */
const SNAP_KEY = 'honmaru_snapshots_v1';
const SNAP_MAX = 4;
function dataScale(d){
  if(!d) return 0;
  /* 刀帐规模只算「真正拥有」的刀：模板铺底的 own:0 不算数据。
     否则空账号（131 条模板 own:0）会被当成 131 振大账号，
     导致云端数据被误拦成「比本机少」、空账号保护失效、清空数据不留快照。 */
  let own = 0;
  if(Array.isArray(d.tw)){
    for(let i=0;i<d.tw.length;i++){ if(Number(d.tw[i] && d.tw[i].own) !== 0) own++; }
  }
  return own * 1000 +
         (Array.isArray(d.logs) ? d.logs.length : 0) +
         (Array.isArray(d.records) ? d.records.length : 0) * 5 +
         (Array.isArray(d.res) ? d.res.length : 0);
}
/* 整个存档的规模：切账号不该被误判成「数据骤减」 */
function storeScale(){
  let n = 0;
  try{ if(S && S.data) Object.keys(S.data).forEach(function(id){ n += dataScale(S.data[id]); }); }catch(e){}
  return n;
}
function loadSnaps(){
  try{ const a = JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); return Array.isArray(a) ? a : []; }
  catch(e){ return []; }
}
/* 同步版留底：save() 里调用，从「还没被覆盖的旧 localStorage 值」抓一份 */
function syncSnapFromRaw(raw, reason){
  if(!raw) return;
  let old; try{ old = JSON.parse(raw); }catch(e){ return; }
  const id = old.current && old.current[old.server];
  const d = old.data && old.data[id];
  if(!d || !Array.isArray(d.tw) || !d.tw.length) return;
  const sc = dataScale(d);
  if(sc <= 0) return;
  const arr = loadSnaps();
  if(arr.length && arr[0].scale === sc && arr[0].reason === reason) return;
  arr.unshift({ts:Date.now(), reason:reason, scale:sc, tw:d.tw.length,
               logs:(d.logs || []).length, account:'', data:'J1.' + JSON.stringify(d)});
  while(arr.length > SNAP_MAX) arr.pop();
  try{ localStorage.setItem(SNAP_KEY, JSON.stringify(arr)); }catch(e){}
}
async function saveSnapshot(reason){
  const d = curData(); if(!d) return;
  const sc = dataScale(d);
  if(sc <= 0) return;                       /* 空数据不值得留底 */
  let raw;
  try{ raw = 'Z1.' + b64urlEncode(await deflateRawBytes(JSON.stringify(d))); }
  catch(e){ raw = 'J1.' + JSON.stringify(d); }
  const arr = loadSnaps();
  arr.unshift({ts:Date.now(), reason:reason || '云端覆盖前', scale:sc,
               tw:(d.tw || []).length, logs:(d.logs || []).length,
               account:acctInfo() ? acctInfo().name : '', data:raw});
  const out = [];
  arr.forEach(function(s){
    if(out.length && out[out.length-1].scale === s.scale && out[out.length-1].reason === s.reason) return;
    out.push(s);
  });
  while(out.length > SNAP_MAX) out.pop();
  try{ localStorage.setItem(SNAP_KEY, JSON.stringify(out)); }
  catch(e){ try{ localStorage.setItem(SNAP_KEY, JSON.stringify(out.slice(0,2))); }catch(e2){} }
}
async function snapData(s){
  const t = String(s.data || '');
  if(t.indexOf('Z1.') === 0) return JSON.parse(await inflateRawText(b64urlDecode(t.slice(3))));
  return JSON.parse(t.slice(3));
}
/* 扫描本机 localStorage 里其它可能留着旧数据的存档，供数据救援 */
function scanLocalArchives(){
  const skip = {}; skip[SNAP_KEY]=1; skip[SYNC_CFG_KEY]=1; skip[SYNC_STATE_KEY]=1;
  const out = [];
  const curId = S.current ? S.current[S.server] : '';
  const collect = function(k, o){
    if(!o || typeof o !== 'object') return;
    if(Array.isArray(o.tw)){
      out.push({label:k, scale:dataScale(o), tw:o.tw.length,
                logs:(o.logs||[]).length, obj:o});
    }else if(o.data && typeof o.data === 'object'){
      Object.keys(o.data).forEach(function(id){
        const x = o.data[id];
        if(x && Array.isArray(x.tw) && id !== curId){   /* 当前账号已是空的，跳过 */
          const a = (S.accounts[S.server] || []).filter(function(z){ return z.id === id; })[0];
          out.push({label:(a ? a.name : id), scale:dataScale(x), tw:x.tw.length,
                    logs:(x.logs||[]).length, obj:x});
        }
      });
    }
  };
  try{
    for(let i=0; i<localStorage.length; i++){
      const k = localStorage.key(i); if(!k || skip[k]) continue;
      let o; try{ o = JSON.parse(localStorage.getItem(k) || ''); }catch(e){ continue; }
      collect(k, o);
    }
    /* 主存档里其它账号 / 其它服务器的数据也要能救回来 */
    if(S && S.data){
      Object.keys(S.data).forEach(function(id){
        const x = S.data[id];
        if(id !== curId && x && Array.isArray(x.tw) && x.tw.length){
          const a = (S.accounts[S.server] || []).filter(function(z){ return z.id === id; })[0];
          out.push({label:(a ? a.name : id), scale:dataScale(x), tw:x.tw.length,
                    logs:(x.logs||[]).length, obj:x});
        }
      });
    }
  }catch(e){}
  const seen = {};
  return out.filter(function(x){
    if(x.scale <= 0 || seen[x.label]) return false;
    seen[x.label] = 1; return true;
  }).sort(function(a,b){ return b.scale - a.scale; }).slice(0, 8);
}
function scheduleCloudSync(){
  if(!syncBooted || syncApplying || !cloudCfgValid()) return;
  syncState.dirty = true;
  syncState.status = 'pending';
  syncState.msg = '本地有改动，等待上传';
  saveSyncState();
  /* 手动模式 / 正在等用户确认数据差异时，只记账，不自动上传 */
  if(!syncCfg.auto || pendingGuard){ renderSyncNote(); return; }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function(){ cloudPush(); }, 1800);
  renderSyncNote();
}

/* ---------- 本地存储：写入失败要出声，用量要看得见 ---------- */
let saveWarned = '';        /* 记录上次提示过的失败原因，避免同一原因反复刷屏 */
let saveDegraded = '';      /* '' 没出问题 / 'idb' 已暂存到浏览器数据库 / 'none' 连兜底都不行 */
let saveFailReason = '';    /* '' / 'full' 配额满 / 'size' 单次写不下 / 'denied' 不让写 */
let storageWarned = false;
let STORAGE_REF_LIMIT = 5 * 1024 * 1024;   /* 浏览器 localStorage 常见上限，仅作参考 */
/* 本机存储到底是谁在占：主存档、自动快照、其它设置分开算 */
function storageBreakdown(){
  const items = [];
  let total = 0;
  try{
    for(let i = 0; i < localStorage.length; i++){
      const k = localStorage.key(i);
      if(k == null) continue;
      const v = localStorage.getItem(k) || '';
      const b = new Blob([k + v]).size;
      total += b;
      items.push({k:k, bytes:b});
    }
  }catch(e){}
  const label = function(k){
    if(k === KEY) return '主存档（图鉴 / 日志 / 每日汇总）';
    if(k === SNAP_KEY) return '自动快照';
    if(k === 'honmaru_theme_v1') return '外观设置';
    if(k === SYNC_CFG_KEY) return '云同步密钥';
    if(k === SYNC_STATE_KEY) return '云同步状态';
    return k;
  };
  items.sort(function(a, b){ return b.bytes - a.bytes; });
  return {total:total, items:items.map(function(x){ return {k:x.k, label:label(x.k), bytes:x.bytes}; })};
}
function storageUsedBytes(){
  return storageBreakdown().total;
}
/* 这个浏览器到底还能吞下多少：从小往大写临时数据试 */
function probeCapacity(){
  const sizes = [64 * 1024, 256 * 1024, 1024 * 1024, 2 * 1024 * 1024, 4 * 1024 * 1024];
  let max = 0, err = '';
  for(let i = 0; i < sizes.length; i++){
    try{
      localStorage.setItem('__hk_cap__', 'x'.repeat(sizes[i]));
      localStorage.removeItem('__hk_cap__');
      max = sizes[i];
    }catch(e){
      err = (e && (e.name || e.message)) || 'Error';
      try{ localStorage.removeItem('__hk_cap__'); }catch(e2){}
      break;
    }
  }
  return {max:max, err:err};
}
function fmtBytes(n){
  if(n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
function renderStorageNote(silent){
  try{ renderStorageNoteInner(silent); }catch(e){ noteAppErr('刷新存储提示', e); }
}
function renderStorageNoteInner(silent){
  const box = $('#storageNote'), txt = $('#storageText'), btn = $('#btnStorageBackup');
  if(!box || !txt) return;
  /* 页面顶部也提醒一句：手机上看不到侧栏，只有 toast 一闪就没了 */
  const banner = $('#storeBanner'), bTxt = $('#storeBannerText');
  const showBanner = lsDead || !!saveFailReason;
  /* 已经自动改存到浏览器数据库：数据没丢，别再用红色告警吓人 */
  const idbAlive = !!(idbPromise && !idbDead);
  const soft = !lsDead && saveFailReason !== 'full' && (saveDegraded === 'idb' || (saveFailReason === 'size' && idbAlive));
  if(banner){
    banner.hidden = !showBanner;
    banner.classList.toggle('soft', soft);
    if(showBanner && bTxt){
      bTxt.textContent =
        saveFailReason === 'full' ? '⚠ 本机存储已满，这次改动没写进去'
        : saveDegraded === 'idb' ? '这次改动没写进本机，已自动改存浏览器数据库 · 不影响使用'
        : soft ? '这次改动没写进本机 · 正在改存浏览器数据库'
        : saveFailReason === 'size' ? '⚠ 本机写不进这份存档，改动没落盘'
        : saveDegraded === 'none' ? '⚠ 存不进本机，改动关掉就没了'
        : '⚠ 浏览器不让存数据，先点「处理办法」看怎么办';
    }
  }
  if(lsDead){
    box.classList.add('warn');
    txt.textContent = saveDegraded === 'idb'
      ? '⚠ 本机存储被拦 · 已改用浏览器数据库暂存'
      : (saveDegraded === 'none'
          ? '⚠ 本机存储不可用 · 数据只在当前页面'
          : '⚠ 本机存储不可用 · 改动刷新就没了');
    box.title = '点一下检测本机存储（含错误原因与建议）';
    if(btn) btn.hidden = false;
    return;
  }
  const used = storageUsedBytes();
  const cap = fmtBytes(STORAGE_REF_LIMIT);
  if(soft){
    box.classList.add('warn');
    txt.textContent = '改动已存进浏览器数据库 · 本机存档没更新';
    box.title = '点一下看详情：为什么写不进本机';
    if(btn) btn.hidden = false;
    return;
  }
  if(saveFailReason === 'full' || saveFailReason === 'size'){
    box.classList.add('warn');
    txt.textContent = saveFailReason === 'size' ? '⚠ 本机空间不够 · 这次改动没写入' : '⚠ 本机存储已满 · 这次改动没写入';
    box.title = '点一下看详情：空间被谁占了、怎么腾出来';
    if(btn) btn.hidden = false;
    return;
  }
  const near = used / STORAGE_REF_LIMIT >= 0.8;
  box.classList.toggle('warn', near);
  box.title = '点一下检测本机存储用量';
  txt.textContent = (near ? '⚠ 本地存储快满了 · 已用 ' : '数据仅保存在本机浏览器 · 已用 ') +
                    fmtBytes(used) + ' / 约 ' + cap + (near ? '，建议导出备份' : '');
  if(btn) btn.hidden = !near;
  if(near && !silent && !storageWarned){
    storageWarned = true;
    toast('本地存储接近上限，建议导出一次 JSON 备份', true);
  }
  if(!near) storageWarned = false;
}
/* ---------- 本机存储检测：出了问题至少能看到卡在哪一步 ---------- */
function storageDiagLines(cap){
  const lines = [];
  const bd = storageBreakdown();
  lines.push('网址：' + location.href.replace(/[?#].*$/, ''));
  lines.push('浏览器：' + (navigator.userAgent || '未知'));
  const writeBlocked = !!saveFailReason;
  lines.push('本机存储：' + (lsDead ? '读不到（被浏览器挡了）' : (writeBlocked ? '读得到，但写不进' : '读写正常')));
  if(lsErrName) lines.push('  错误：' + lsErrName);
  lines.push('已用 ' + fmtBytes(bd.total) + ' / 约 ' + fmtBytes(STORAGE_REF_LIMIT));
  bd.items.slice(0, 4).forEach(function(x){ lines.push('　　' + x.label + '：' + fmtBytes(x.bytes)); });
  cap = cap || probeCapacity();
  lines.push('写入测试：' + (cap.max ? '还能写进 ' + fmtBytes(cap.max) : '连 64 KB 都写不进') + (cap.err ? '（' + cap.err + '）' : ''));
  lines.push('浏览器数据库（IndexedDB）：' +
    (idbDead ? '不可用' : (idbPromise ? '已连接' : '未检测')));
  if(appErr) lines.push('页面脚本：' + appErr);
  return lines;
}
function copyText(str, btn){
  /* 弹窗里的 toast 会被弹窗盖住，按钮上直接回一句更清楚 */
  const done = function(ok){
    if(btn){
      const old = btn.textContent;
      btn.textContent = ok ? '已复制' : '复制失败';
      setTimeout(function(){ btn.textContent = old; }, 1500);
    }else toast(ok ? '已复制，可以直接发给别人看' : '复制失败，可以手选文字', !ok);
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(str).then(function(){ done(true); }, function(){ done(fallbackCopy(str)); });
  }else done(fallbackCopy(str));
}
function fallbackCopy(str){
  const ta = document.createElement('textarea');
  ta.value = str;
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try{ ok = document.execCommand('copy'); }catch(e){ ok = false; }
  document.body.removeChild(ta);
  return ok;
}
function openStorageDiag(){
  const cap = probeCapacity();
  const lines = storageDiagLines(cap);
  const tips = [];
  const bd = storageBreakdown();
  const snapN = (function(){ try{ return loadSnaps().length; }catch(e){ return 0; } })();
  const mainIt = bd.items.filter(function(x){ return x.k === KEY; })[0];
  const mainB = mainIt ? mainIt.bytes : 0;
  const detN = dayDetailCount();
  const space = saveFailReason === 'size' || saveFailReason === 'full';
  const blocked = lsDead || saveFailReason === 'denied';
  if(space){
    if(saveFailReason === 'full'){
      tips.push('本机存储满了（浏览器一般只给 5 MB 左右），最新这次改动没写进去。');
    }else if(cap.max && mainB && cap.max >= mainB){
      tips.push('小样本能写进 ' + fmtBytes(cap.max) + '，比整份存档（' + fmtBytes(mainB) +
        '）还大，却写不进这一份——说明不是总空间不够。');
      if(appErr){
        tips.push('检测到页面脚本本身报了个错（见上面「页面脚本」那行），保存流程被它中断了，才被记成「写不进」。' +
          '这不是你清得不够干净，先「导出备份」把数据拿在手里，再把这份检测结果发给作者。');
      }else{
        tips.push('大概率是这个浏览器对「单条存档」有限制，或对这份数据做了拦截。把存档缩一缩通常就能过：先「导出备份」再压缩明细 / 清日志。');
      }
    }else{
      tips.push('不是浏览器禁止写，是余量不够：小数据还能写（见上面的写入测试），整份存档 ' + fmtBytes(mainB) + ' 却塞不进去。');
    }
    tips.push('空间主要被这些占着：' + bd.items.slice(0, 3).map(function(x){ return x.label + ' ' + fmtBytes(x.bytes); }).join('、') + '。');
    const steps = ['先「导出备份」'];
    if(snapN) steps.push('清掉 ' + snapN + ' 份自动快照');
    if(detN) steps.push('压缩每日明细（' + fmtNum(detN) + ' 条，只留每天的涨跌）');
    steps.push('去「日志」页清一清很早的日志——清空后每日统计照样有数');
    tips.push('腾空间按这个顺序（每步做完都可以回来再存一次）：' +
      steps.map(function(t, i){ return '①②③④⑤'.charAt(i) + ' ' + t; }).join('；') + '。');
  }else if(blocked){
    tips.push('这个浏览器不让网页往本机写数据，所以每次改动都存不下来。常见原因：无痕 / 隐私窗口、关掉了「网站数据 / Cookie」、开着省流 / 极速模式，或者是从微信、QQ 等聊天里直接点开的应用内窗口。');
    if(appErr) tips.push('另外页面脚本也报了个错：' + appErr + '。');
    tips.push('先把数据搬出去（哪步能成就行）：① 点「导出备份」——手机上会弹系统分享，直接发到微信「文件传输助手」或存进文件；② 换手机自带浏览器打开同一个网址，再用「📤 导入」还原；③ 也可以用「☁ 云同步」，两台设备填同一个密钥就会自动互通。');
    tips.push(saveDegraded === 'idb'
      ? '现在已退一步用浏览器数据库暂存：同一个浏览器关掉再开还在，换浏览器或清理数据会一起没了。'
      : '浏览器数据库也写不进去，改动只在这个页面里，关掉或刷新就没了——先搬数据。');
  }else{
    tips.push('读写正常，已用 ' + fmtBytes(bd.total) + ' / 约 ' + fmtBytes(STORAGE_REF_LIMIT) + '。');
    if(bd.total / STORAGE_REF_LIMIT >= 0.8) tips.push('快满了：建议先「导出备份」，再清一清很早的日志。');
    if(appErr) tips.push('页面脚本报过一次错：' + appErr + '。存档本身没受影响，把这份结果发给作者就能定位。');
  }
  tips.push('数据只存在这个浏览器里，不会自己跨设备。换手机 / 换浏览器要带走，就用「📥 导出」→「📤 导入」，或者配一次「☁ 云同步」（两台设备填同一个密钥，改动自动互通）。');
  const acts = [];
  acts.push({text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }});
  if(snapN) acts.push({text:'清理快照', cls:'btn', onClick:function(){ closeModal(); clearSnapsQuick(); }});
  if(detN) acts.push({text:'压缩每日明细', cls:'btn', onClick:function(){ closeModal(); compressDayDetail(); }});
  acts.push({text:'复制检测结果', cls:'btn', onClick:function(){ copyText(lines.join('\n') + '\n\n' + tips.join('\n'), this); }});
  acts.push({text:'关闭', cls:'btn primary', onClick:closeModal});
  openModal({
    title: '本机存储检测',
    sub: lsDead ? '读不到存档' : (space ? (appErr ? '脚本报错 · 不是空间' : '空间不够') : (blocked ? '写不进本机' : '正常')),
    body: '<div class="stg-box">' +
        '<div class="stg-lines">' + lines.map(function(l){
          return '<div class="stg-l">' + esc(l).replace(/^(\s+)/, '&nbsp;&nbsp;&nbsp;') + '</div>';
        }).join('') + '</div>' +
        '<div class="stg-tips">' + tips.map(function(t){ return '<p>' + esc(t) + '</p>'; }).join('') + '</div>' +
      '</div>',
    actions: acts
  });
}
/* 每日明细（「查看」里的逐条时间）有多少条 */
function dayDetailCount(){
  const d = curData();
  if(!d || !d.dayAgg) return 0;
  let n = 0;
  Object.keys(d.dayAgg).forEach(function(k){
    const a = d.dayAgg[k];
    if(a && Array.isArray(a.l)) n += a.l.length;
  });
  return n;
}
/* 极限瘦身：删掉每日明细，只留每天的涨跌合计 */
function compressDayDetail(){
  const n = dayDetailCount();
  if(!n){ toast('没有可压缩的明细'); return; }
  const before = storageBreakdown().total;
  openModal({
    title: '压缩每日明细',
    sub: n + ' 条 · 只留每天的涨跌',
    body: '<p class="muted" style="margin:0;font-size:12px;line-height:1.9;">' +
      '每日统计里点「查看」看到的逐条时间会被清掉，<b>每天的涨跌合计、条数、起止值全都还在</b>。' +
      '日志页不受影响；之前已经归档的日子才动，最近的日志还在。<br>建议先「导出备份」再压缩。</p>',
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }},
      {text:'压缩', cls:'btn primary', onClick:function(){
        const d = curData();
        let done = 0;
        if(d && d.dayAgg){
          Object.keys(d.dayAgg).forEach(function(k){
            const a = d.dayAgg[k];
            if(a && Array.isArray(a.l)){ done += a.l.length; delete a.l; }
          });
        }
        closeModal();
        const ok = save();
        const freed = Math.max(0, before - storageBreakdown().total);
        const said = '已压缩 ' + fmtNum(done) + ' 条明细，腾出约 ' + fmtBytes(freed);
        renderAll();
        /* 保存失败时会先弹一句「存不进」，等它过去再说压缩结果，免得互相盖掉 */
        if(ok) toast(said);
        else setTimeout(function(){ toast(said + '，但还是没写进去——再清一清日志', true); }, 2400);
      }}
    ]
  });
}
/* 清掉自动快照腾空间（只是备份，不动当前图鉴 / 日志） */
function clearSnapsQuick(){
  const n = (function(){ try{ return loadSnaps().length; }catch(e){ return 0; } })();
  if(!n){ toast('没有自动快照可清'); return; }
  const bd = storageBreakdown();
  const it = bd.items.filter(function(x){ return x.k === SNAP_KEY; })[0];
  const size = it ? fmtBytes(it.bytes) : '';
  openModal({
    title: '清理自动快照',
    sub: n + ' 份 · 约 ' + size,
    body: '<p class="muted" style="margin:0;font-size:12px;line-height:1.9;">快照是「数据骤减 / 清空日志」前自动留的备份，用来反悔。' +
      '删掉它们不会动现在的图鉴、日志、每日统计。<b>但如果之前误删过东西，就靠它们找回</b>——建议先「导出备份」再清。</p>',
    actions: [
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'导出备份', cls:'btn', onClick:function(){ exportJson(); }},
      {text:'清掉 ' + n + ' 份', cls:'btn primary', onClick:function(){
        try{ localStorage.removeItem(SNAP_KEY); }catch(e){}
        closeModal();
        toast('已清掉 ' + n + ' 份快照，腾出约 ' + size);
        const ok = save();          /* 再试一次写入 */
        renderStorageNote();
        if(ok) toast('空间腾出来了，已正常保存');
      }}
    ]
  });
}
let lastSavedScale = 0;
let skipShrinkSnap = false;   /* 主动清日志时不必再留一份「数据骤减」快照（清空前已手动留过） */
function save(){
  let json = '';
  let nowScale = 0;
  /* ①② 先准备好要写的东西。这一段出岔子只影响每日汇总 / 快照，
     不能让「这次的改动到底存没存下来」跟着一起失败。 */
  try{
    const cd = curData();
    if(cd) archiveDays(cd);                     /* 今天之前的变动，顺手存成每日汇总 */
  }catch(e){ noteAppErr('归档每日汇总', e); }
  try{
    if(S) S.savedAt = Date.now();               /* 给两份存档（本机 / 浏览器数据库）比新旧用 */
    json = JSON.stringify(S);
  }catch(e){ noteAppErr('打包存档', e); }
  if(!json) return false;                       /* 连存档都拼不出来，别往下写 */

  let raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e0){}   /* 读都读不到时也别耽误下面的兜底 */
  try{ nowScale = storeScale(); }catch(e){}
  try{
    if(!syncApplying && !skipShrinkSnap && lastSavedScale > 0 && nowScale && nowScale < lastSavedScale * 0.5){
      syncSnapFromRaw(raw, '数据骤减前');        /* 云端覆盖 / 误导入空文件都能留底 */
    }
  }catch(e){ noteAppErr('留快照', e); }

  /* ③ 真正落盘。只有这一句失败，才算「本机写不进」。 */
  let werr = null;
  try{ localStorage.setItem(KEY, json); }catch(e){ werr = e; }
  if(!werr){
    if(nowScale) lastSavedScale = nowScale;
    saveWarned = '';
    saveDegraded = '';
    saveFailReason = '';
    lsErrName = '';
    try{ renderStorageNote(); }catch(e){ noteAppErr('刷新存储提示', e); }
    try{ scheduleCloudSync(); }catch(e){ noteAppErr('云同步', e); }
    try{ scheduleGhBackup(); }catch(e){ noteAppErr('GitHub 冷备', e); }
    return true;                                /* 存进去了：哪怕提示没刷新出来，也算成功 */
  }

  /* ④ 真的没写进去，才按存储问题处理 */
  const e = werr;
  const quota = !!e && (e.name === 'QuotaExceededError' ||
                        e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
                        e.code === 22 || e.code === 1014);
  const why = quota ? 'quota' : 'denied';
  lsErrName = (e && (e.name || '')) || lsErrName;
  /* 有些安卓浏览器「写不下这么大的存档」也报 SecurityError。
     小数据还能写 → 不是不让写，是空间 / 单条容量不够，别冤枉成隐私模式 */
  const smallOk = !quota && !lsDead && (function(){
    try{
      localStorage.setItem('__hk_cap__', 'x'.repeat(65536));
      localStorage.removeItem('__hk_cap__');
      return true;
    }catch(e2){ return false; }
  })();
  /* 失败原因单独记：配额满 / 单次写不下 / 根本不让写。兜底情况另记 */
  saveFailReason = quota ? 'full' : (smallOk ? 'size' : 'denied');
  /* 已经稳在「浏览器数据库」上就别来回改状态，免得每次都重弹一遍提示 */
  if(saveFailReason === 'denied' && saveDegraded !== 'idb') saveDegraded = 'local';
  try{ renderStorageNote(true); }catch(e2){ noteAppErr('刷新存储提示', e2); }
  /* 写不进本机：退一步存进浏览器数据库，至少同一个浏览器关掉再开还在 */
  if(json && !quota) mirrorToIDB(json);
  if(saveWarned !== why){
    saveWarned = why;
    toast(quota ? '存不进本机：空间满了 · 先导出备份再清理'
      : smallOk ? '存不进本机：空间放不下这次改动 · 先备份再清理'
      : '存不进本机：已临时留着，看页面顶部的提示', true);
  }
  return false;
}
/* localStorage 被拦时，从浏览器数据库里把上次的存档捞回来 */
let idbBootDone = false, pendingIDBJson = '';
function idbReadyToMirror(){
  idbBootDone = true;
  if(pendingIDBJson){ const j = pendingIDBJson; pendingIDBJson = ''; mirrorToIDB(j); }
}
function restoreFromIDB(){
  idbGet('raw').then(function(raw){
    if(!raw){ idbReadyToMirror(); return; }
    let p; try{ p = JSON.parse(raw); }catch(e){ idbReadyToMirror(); return; }
    if(!p || !p.accounts || !p.data){ idbReadyToMirror(); return; }
    const idbTs = Number(p.savedAt) || 0;
    const curTs = bootSavedAt || 0;      /* 用启动时读到的，别用刚被 save() 刷成 now 的内存值 */
    /* 只认「本机真的没有存档」；「没有日志」不等于没数据——老用户可能只是没记过变动 */
    const blank = lsBootEmpty;
    /* 只在两种情况下采用库里的：本机是空白的，或者库里的明显更新
       （写不进本机时会走后者——不然刷新后读回旧存档，新改动看着就丢了） */
    if(!blank && !(idbTs > curTs)){ idbReadyToMirror(); return; }
    Object.keys(p.data).forEach(function(k){ p.data[k] = normalize(p.data[k]); });
    S = p;
    saveDegraded = 'idb';
    idbBootDone = true;            /* 恢复的就是库里那份，不用再写回去 */
    pendingIDBJson = '';
    renderAll();
    renderStorageNote();
    toast(blank ? '本机存储被浏览器拦了，已从浏览器数据库把上次的存档捞回来'
                : '本机存不进新改动，已改用浏览器数据库里更新的那份');
  }, function(){ idbReadyToMirror(); });
}
/* localStorage 被拦时把存档镜像进 IndexedDB（同一浏览器有效，换浏览器/清数据照样没有） */
function mirrorToIDB(json){
  if(!idbBootDone){ pendingIDBJson = json; return; }   /* 还在启动恢复，别拿空账号把库覆盖了 */
  idbSet('raw', json).then(function(){
    if(saveDegraded !== 'idb'){
      saveDegraded = 'idb';
      renderStorageNote(true);
      toast('已暂存到浏览器数据库 · 记得导出备份', true);
    }
  }, function(){
    if(saveDegraded !== 'none'){
      saveDegraded = 'none';
      renderStorageNote(true);
    }
  });
}
let lsBootEmpty = false;   /* 启动时 localStorage 里没有存档（新账号 / 读不到） */
let bootSavedAt = 0;       /* 启动时读到的存档时间：跟浏览器数据库里的那份比新旧，用这个而不是刚改过的内存值 */
function load(){
  let raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e){}
  lsBootEmpty = !raw;
  if(raw){
    try{
      const p = JSON.parse(raw);
      if(p && p.accounts && p.data){
        Object.keys(p.data).forEach(function(k){ p.data[k] = normalize(p.data[k]); });
        bootSavedAt = Number(p.savedAt) || 0;
        return p;
      }
    }catch(e){}
  }
  const id = uid();
  return {
    server:'日服',
    accounts:{'日服':[{id:id, name:'本丸一号'}], '国服':[]},
    current:{'日服':id, '国服':null},
    data:{[id]: seedData()},
    feedback:[]
  };
}
/* DOM 查询工具先初始化：下面 load()/save() 会立刻执行，存储状态渲染也要用 */
const $ = function(s){ return document.querySelector(s); };
const $$ = function(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); };
/* 注意：拆分多文件后函数声明不再跨文件提升，S = load(); save(); 移到 boot.js（全部模块加载完后）执行 */

function acctInfo(){
  const list = S.accounts[S.server] || [];
  return list.find(function(a){ return a.id === S.current[S.server]; }) || null;
}
function curData(){
  const a = acctInfo();
  if(!a) return null;
  if(!S.data[a.id]) S.data[a.id] = blankData();
  return S.data[a.id];
}

/* =========================================================
   工具
   ========================================================= */
function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function clampNum(v, min, max, dft){
  const n = parseInt(v, 10);
  if(isNaN(n)) return dft;
  return Math.max(min, Math.min(max, n));
}
function clampFloat(v, min, max, dft){
  const n = parseFloat(v);
  if(isNaN(n)) return dft;
  return Math.max(min, Math.min(max, n));
}
function fmtNum(n){
  n = Number(n) || 0;
  return n.toLocaleString('en-US');
}
function fmtDate(d){
  const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), dd = String(d.getDate()).padStart(2,'0');
  return y + '-' + m + '-' + dd;
}
function cnDate(d){
  return d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日 · ' + WEEK[(d.getDay()+6)%7];
}
function toast(msg, isErr, ms){
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast on' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ t.className = 'toast' + (isErr ? ' err' : ''); }, ms || 2200);
}

/* =========================================================
   外观：淡粉 / 浅绿 / 淡紫 × 日间 / 夜间
   ========================================================= */
const THEME_KEY = 'honmaru_theme_v1';
const THEMES = ['pink', 'green', 'purple'];
function themeState(){
  let o = {};
  try{ o = JSON.parse(localStorage.getItem(THEME_KEY) || '{}') || {}; }catch(e){}
  return {
    theme: THEMES.indexOf(o.theme) >= 0 ? o.theme : 'pink',
    dark: o.dark ? 1 : 0
  };
}
function applyTheme(t){
  const root = document.documentElement;
  root.setAttribute('data-theme', t.theme);
  if(t.dark) root.setAttribute('data-dark', '1');
  else root.removeAttribute('data-dark');
  try{ localStorage.setItem(THEME_KEY, JSON.stringify(t)); }catch(e){}
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta){
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if(bg) meta.setAttribute('content', bg);
  }
  syncThemeUI();
}
function setTheme(patch){
  const t = themeState();
  applyTheme({ theme: patch.theme || t.theme, dark: ('dark' in patch ? patch.dark : t.dark) });
}
function syncThemeUI(){
  const t = themeState();
  Array.prototype.forEach.call(document.querySelectorAll('[data-theme-set]'), function(b){
    b.classList.toggle('on', b.dataset.themeSet === t.theme);
  });
  const d = $('#btnDarkMode');
  if(d){
    d.classList.toggle('on', !!t.dark);
    d.textContent = t.dark ? '☀ 日间' : '🌙 夜间';
    d.title = t.dark ? '切回日间模式' : '切到夜间模式';
  }
}

/* =========================================================
   侧栏 / 账号
   ========================================================= */
function renderSidebar(){
  updateLockBtn();
  $$('.server-btn').forEach(function(b){ b.classList.toggle('active', b.dataset.server === S.server); });
  const list = S.accounts[S.server] || [];
  const sel = $('#acctSelect');
  if(!list.length){
    sel.innerHTML = '<option value="">暂无账号，请先新建</option>';
    sel.disabled = true;
  }else{
    sel.disabled = false;
    sel.innerHTML = list.map(function(a){
      return '<option value="'+a.id+'"'+(a.id===S.current[S.server]?' selected':'')+'>'+esc(a.name)+'</option>';
    }).join('');
  }
  const d = curData();
  const kw = d ? d.tw.filter(function(x){ return x.k === 1; }).length : 0;
  const openN = d ? d.tw.filter(function(x){ return isOpen(x.no); }).length : 0;
  $('#menuCount').textContent = kw + '/' + openN;
  const mc = $('#menuLogCount');
  if(mc) mc.textContent = String(d && Array.isArray(d.logs) ? d.logs.length : 0);
  $('#pageSub').textContent = S.server + ' · ' + (acctInfo() ? acctInfo().name : '未选择账号');
  renderFoot();
  renderSyncNote();
}
/* 底部页脚的刀帐振数跟着当前账号走，增删刀后同步更新 */
function renderFoot(){
  const el = $('#footLine');
  if(!el) return;
  const d = curData();
  const n = d ? d.tw.length : 0;
  el.textContent = '刀剑乱舞管家 · 本地离线版 · 刀帐 ' + (d ? n + ' 振' : '— 振') +
                   '（随游戏更新增补） · 数据来自你的本丸表格';
}
function switchServer(sv){
  S.server = sv;
  save(); renderSidebar(); renderAll();
}
function addAccount(){
  const name = ($('#acctName').value || '').trim();
  if(!name){ toast('请先输入账号名', true); $('#acctName').focus(); return; }
  const list = S.accounts[S.server] || (S.accounts[S.server] = []);
  if(list.some(function(a){ return a.name === name; })){ toast('该账号名已存在', true); return; }
  const id = uid();
  list.push({id:id, name:name});
  S.data[id] = blankData();
  S.current[S.server] = id;
  $('#acctName').value = '';
  save(); renderSidebar(); renderAll();
  /* 手机端侧栏会挡住新账号的空图鉴，建完就收起来 */
  $('#sidebar').classList.remove('open');
  $('#scrim').classList.remove('on');
  toast('已新建账号「' + name + '」');
}
function renameAccount(){
  const a = acctInfo();
  if(!a){ toast('当前没有可修改的账号', true); return; }
  openModal({
    title:'修改本丸名',
    sub:'只改名字，图鉴、资源、活动与变动记录都不受影响。',
    body:'<label class="fld"><span>本丸名</span>' +
         '<input class="input" id="rnName" maxlength="12" value="' + esc(a.name) + '" placeholder="例如：本丸一号"></label>' +
         '<p class="muted" style="margin:8px 0 0;font-size:11px;">最多 12 个字，同一个服务器下不能重名。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'保存', cls:'btn primary', onClick:function(){
        const inp = $('#rnName');
        const name = (inp.value || '').trim();
        if(!name){ toast('本丸名不能为空', true); inp.focus(); return; }
        if(name === a.name){ closeModal(); return; }
        const dup = (S.accounts[S.server] || []).some(function(x){ return x.id !== a.id && x.name === name; });
        if(dup){ toast('这个本丸名已经用过了', true); inp.focus(); return; }
        a.name = name;
        save(); closeModal(); renderSidebar(); renderAll();
        toast('本丸名已改为「' + name + '」');
      }}
    ]
  });
  setTimeout(function(){
    const inp = $('#rnName');
    if(inp){ inp.focus(); inp.select(); }
    inp && inp.addEventListener('keydown', function(e){ if(e.key === 'Enter'){ e.preventDefault(); const ok = document.querySelector('#modalRoot .btn.primary'); if(ok) ok.click(); } });
  }, 60);
}
function delAccount(){
  const a = acctInfo();
  if(!a){ toast('当前没有可删除的账号', true); return; }
  openModal({
    title:'删除账号',
    sub:'账号「' + a.name + '」的图鉴、资源与记录都会被一并删除，且无法恢复。',
    body:'<p style="font-size:12px;color:var(--sub);margin:0;">如果只是想换一个名字，可以新建一个账号后导入之前「📥 导出」的备份文件。</p>',
    actions:[
      {text:'取消', cls:'btn', onClick:closeModal},
      {text:'确认删除', cls:'btn primary', onClick:function(){
        const list = S.accounts[S.server];
        S.accounts[S.server] = list.filter(function(x){ return x.id !== a.id; });
        delete S.data[a.id];
        S.current[S.server] = S.accounts[S.server][0] ? S.accounts[S.server][0].id : null;
        save(); closeModal(); renderSidebar(); renderAll();
        toast('账号已删除');
      }}
    ]
  });
}

