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
  return CALC_ACTS.map(function(n){ return {name:n, price:(n === '秘宝之里' ? 300 : 0)}; });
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


