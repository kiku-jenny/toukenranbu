/* 刀剑乱舞管家 · 离线缓存
   第一次打开正常下载，之后纯缓存优先：打开零网络请求，几乎瞬时出页面，不卡。

   更新机制（v105 起：回到最轻量的「sw.js 版本清单」标准方案）：
   - 页面缓存优先：命中直接返回，不做任何后台下载/比对（v104 的 revalidate 每次偷下整页 860KB，
     手机慢网络上又慢又卡，已彻底移除）。只有首次安装没缓存时才等网络。
   - 更新只靠 sw.js 这个小文件：每次打开浏览器检查 sw.js（几 KB，几乎无感）；发版时 CACHE +1，
     浏览器装新 SW、预缓存新页面、activate 清旧缓存并接管（skipWaiting + clients.claim），
     前端 controllerchange 静默 reload 一次即新版。正在输入或弹窗打开时不打断。
   - 侧栏「🔄 强制更新」按钮兜底：注销 SW + 删光缓存 + 带时间戳重载。
   - 数据都在 localStorage / IndexedDB，任何缓存操作都不动数据。 */

const CACHE = 'honmaru-cache-v116';
/* build 2026-12-15j 修「越更新越慢 / 更新后加载不进去」：
   根源——页面单文件已 906KB，每次发版 CACHE+1，新 SW 安装走 cache:'reload' 绕 CDN 回源重下整页，
   慢线路要十几秒；旧逻辑里一旦这次拉取失败/超时，新缓存是空的、activate 又把旧缓存删了 →
   下次打开只能走网络干等整页，看起来像"加载不进去"。
   修法：install 先把任意旧缓存里的页面继承到新 CACHE 做兜底（保证马上就有页面秒开），
   拉新版加 12s 超时且不阻塞兜底；activate 只有确认新 CACHE 里有页面才删旧缓存。
   这样更新永不让你打不开、不干等；新版拉好由页面提示「刷新即用」。CACHE → v116。 */
/* build 2026-12-15i 「⚡ 拉取本机缓存」：侧栏加显眼入口，空账号启动时提示条挂「从本机缓存恢复」
   按钮——本机自动快照（云端覆盖/数据骤减/清空前留底，最多4份）有的话秒恢复，不必干等慢云端。
   恢复前二次确认+覆盖前留底+不自动上传，数据更安全。CACHE → v115。 */
/* build 2026-12-15h 云同步数据加载体验：本机空账号+已配置同步时，启动显示「正在从云端恢复」
   提示条（带已等待秒数），云端请求加 18s 超时兜底，拉到/失败都有明确 toast，不再让用户对着
   「共0振」空页面干等、误以为数据丢了。不动数据本身。CACHE → v114。 */
/* build 2026-12-15g 更新改「后台加载进度 → 完成提示 → 点击刷新即得」：
   SW 后台拉新版时用 ReadableStream 回执真实下载进度；页面按钮 / 提示条显示百分比；
   拉完不自动刷新，弹提示条让用户点一下才 reload（缓存命中秒开、无白屏）；
   自动检测到新版（controllerchange）也改成提示条，不再静默 reload 打断。CACHE → v113。 */
/* build 2026-12-15f 修「强更进去白屏」：旧做法立刻 location.replace 卸载页面、干等整页 860KB 下载。
   现在强更改为：SW 收到 HM_FORCE_FETCH 后台拉最新版写缓存 → 回执页面 → 页面静默 reload（缓存命中秒开），
   全程不卸载页面、无白屏；失败/超时才降级到 hmforce 硬跳兜底。CACHE → v112。 */
/* build 2026-12-10c 图鉴页「升乱舞还需」的快捷按钮去掉「一半 / 清零」，只留「一键喂满」；
   布局三列改单列。CACHE → v106。 */
/* build 2026-12-10b 修「又慢又卡」：v104 的后台 revalidate 每次打开都下载整页(860KB)做逐字比对，
   手机上是新卡顿源。彻底移除，回到纯缓存优先 + sw.js 版本清单更新；CACHE → v105。 */
/* build 2026-12-09b 修「更新了却没生效」：新增侧栏「🔄 强制更新」按钮 forceUpdate()
   （注销 SW+删缓存+带时间戳重载，localStorage 数据不动）。 */
/* build 2026-12-09a 保存后显示具体变动：logFlat 加 sep 参数 + changeToast 复用日志口径逐行列出；
   图鉴 commitEdit、资源新增/编辑、日志编辑 saveLogEdit、活动记录资料保存 均列出字段 旧→新，无改动照旧提示。 */
/* build 2026-12-08h estHTML 满级态：去掉第二行「已达 Lv199」，改行内 .kw-pill「满级」胶囊；
   满级时标签缩成「极化」给数字+胶囊+⇄让宽，四元素同行不遮挡；未满级「还差 X」不变。 */
/* build 2026-12-08c 活动结束入口+统计合计排序：聚焦栏加常驻 #cfClose（结束/重新打开，走 calcCloseSes 双态）；
   统计弹窗花费明细加 st-buy-sum 合计行、新增「每把刀本次合计」statSwordListHTML（statDropSort 多→少/少→多排序）。 */
/* build 2026-12-08b 活动总览天数口径：进行中的记录按活动跨度（开始日→结束日/今天，自然日含首尾）
   而非登记掉落天数，跟日期范围「–今/–结束日」一致；已结束记录仍按登记天数。新增 sesLiveDays()。 */
/* build 2026-12-08a 「升乱舞还需」加减按钮左右对调：+ 移到左、− 移到右（符号与 data-d 绑定一起移动），功能不变。 */
/* build 2026-12-07d 步进器中间数字取消加粗（font-weight 400），与普通输入框一致。 */
/* build 2026-12-07c 步进器中间数字改回 var(--ink) 常规深色，不再用主题粉色，与普通输入框一致。 */
/* build 2026-12-07b 步进器样式收紧：−/+ 与输入框等高成细栏、快捷三按钮改等宽小胶囊同一行（原先大方块+换行显笨）。功能口径不变。 */
/* build 2026-12-07a 图鉴页编辑态「等级」「升乱舞还需」改数字步进器：−/+ 每次±1（免弹键盘），
   升乱舞另配 喂满/一半/清零(上限) 快捷，文案带动态上限；步进/快捷改输入框值后派发 change，
   复用 readField/refreshRanbu/经验联动，保存口径不变（填还差几把→内部 rp）。 */
/* build 2026-12-03a 修图鉴页进编辑态卡片显示不全：startEdit 原按展开前位置判断滚不滚，展开后卡片变高（二号机尤甚）
   底部落到屏幕外；改为无条件 focusCard 把卡片顶端对齐视口顶部，整张完整可见。 */
/* build 2026-12-01c 撤回只读态分身卡右上角 🗑/🔒 删除角标，删除仍走「✎ 修改」进编辑态（锁定时先解锁）；
   「新增刀剑→新建多号机」二次确认弹窗保留（取消不建，确认才 push），角标 ⧉ 路径原有确认不变。 */
/* build 2026-12-01a 全服模板铺底：seedData/blankData 改为 seedTw(0)（全未拥有、进度归零、优先用 TPL.rows），
   新建账号铺满模板全未拥有；新增弹窗改「新增刀剑/多号机」：本体已拥有→建多号机，未拥有→二选一
   （标记已拥有 / 改为新建多号机，本体不动），aswHit.mode 分流保存。 */
/* build 2026-11-30e 练级进度「已开放极化」口径：模板口径保持模板 pk 数不变；含多号机口径改为
   逐振 isOpen（基础号判断、分身共享主刀开放），把分身计入，跟顶栏/图鉴口径一致。 */
/* build 2026-11-30d 多号机快捷角标：已拥有卡片右上角加小 ⧉，点击弹二次确认→开 Lv1 全新分身；
   角标不挨着编辑按钮、有确认兜底，防误触。 */
/* build 2026-11-30c 多号机创建收进新增弹窗：命中已拥有的刀→放开等级/经验/乱舞/极化字段、
   按钮改「新建多号机」、提示写明可取消或新建；创建时用表单数据（不再写死Lv1）；移除卡片上易误触的＋分身按钮。 */
/* build 2026-11-30b 极化进度按图鉴页口径：顶栏/菜单「已开放振数」改为逐振 isOpen（分身按基础号判断），
   不再只数 d.open.length 去重基础号，修掉有二号机时分母偏小、算出 >100% 的错乱。 */
/* build 2026-11-30a 多号机：no 支持 "3-2" 分身（baseOf/subOf/cmpNo/normNo/padNo），
   日志/每日统计/活动登记/选刀全程带 uid；＋新增与卡片＋分身两种造法。
   练级统计改名练级进度，加「模板 / 含多号机」口径切换。 */
/* build 2026-11-29l 纠正：保存/取消后要回到「这一把刀」的卡片顶部，不是整页顶部。
   focusCard 改为无条件把卡片顶端对齐视口顶部 + 即时跳转 + 下一帧兜底；批量定位到第一把改动刀。 */
/* build 2026-11-29j 练级统计页顶部说明精简，保留要点去掉重复展开；统计口径/数字/详情不变。 */
/* build 2026-11-29i 极199/100 不分普极：未极化但经验折算达标的刀也算进⑦/⑧进度；图鉴顶栏与日志
   「极199进度」判定统一为折算极化等级≥上限。详情里这类刀标「普·待开放」。 */
/* build 2026-11-25l 模板页修搜索(手机端 tr 的 display:grid 压掉 [hidden]，搜索失效)、编辑防误触(取消整行点击、
   编辑按钮加大、不再自动聚焦弹键盘、删除二次确认)、改动提示(完成时列出字段差异、待发布改动条、发布前确认摘要)；
   每版仍升 CACHE，确保浏览器能识别 sw.js 变化并重新预缓存。 */
const PAGE = './';

self.addEventListener('install', function(e){
  e.waitUntil((async function(){
    const c = await caches.open(CACHE);
    /* ① 先把现有任意旧缓存里的页面继承过来当兜底：安装新 SW 时立刻就有可用页面，
       不依赖这次回源拉整页成功。慢网/回源失败时，用户打开照样秒开、不会白屏干等。 */
    try{
      const keys = await caches.keys();
      for(const k of keys){
        if(k === CACHE) continue;
        const old = await (await caches.open(k)).match(PAGE, {ignoreSearch:true});
        if(old){ await c.put(PAGE, old.clone()); break; }
      }
    }catch(err){}
    /* ② 再尝试带时间戳绕 CDN 回源拉最新版覆盖（"更新了却还是旧版"的根治）。
       给 12 秒超时：慢线路拉不完也不卡住安装，保留①继承的旧页面先用着。 */
    try{
      const ub = PAGE + (PAGE.indexOf('?') >= 0 ? '&' : '?') + '_swbust=' + Date.now();
      const ctl = ('AbortController' in self) ? new AbortController() : null;
      const timer = ctl ? setTimeout(function(){ try{ ctl.abort(); }catch(e){} }, 12000) : null;
      let res;
      try{ res = await fetch(new Request(ub, {cache:'reload', signal: ctl ? ctl.signal : undefined})); }
      finally{ if(timer) clearTimeout(timer); }
      if(res && res.ok && res.type === 'basic') await c.put(PAGE, res.clone());
    }catch(err){}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function(e){
  e.waitUntil((async function(){
    /* 只有确认新 CACHE 里确实有页面了，才清理旧缓存。
       若 install 时继承+回源都失败（极低概率：既没旧缓存也没网），宁可留着旧缓存，
       也绝不把缓存删空——否则用户下次打开就得走网络干等整页。 */
    let hasPage = false;
    try{
      const c = await caches.open(CACHE);
      hasPage = !!(await c.match(PAGE, {ignoreSearch:true}));
    }catch(err){}
    if(hasPage){
      try{
        const keys = await caches.keys();
        await Promise.all(keys.map(function(k){ return k === CACHE ? null : caches.delete(k); }));
      }catch(err){}
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function(e){
  const req = e.request;
  if(req.method !== 'GET') return;
  let url;
  try{ url = new URL(req.url); }catch(err){ return; }
  if(url.origin !== self.location.origin) return;          /* 云同步等跨域请求一律不插手 */
  if(url.pathname.indexOf(new URL(PAGE, self.location.href).pathname) !== 0) return;
  e.respondWith(serve(req, e));
});

/* 后台更新：页面 postMessage 请求 → SW 拉最新版写缓存，全程回执真实下载进度。
   页面在收到「完成」前一直显示当前内容（不卸载、不白屏），完成后由用户点一下才 reload。
   进度：流式读 response body，按已收字节 / content-length 回执 HM_FETCH_PROGRESS{pct}。 */
self.addEventListener('message', function(e){
  const d = e.data || {};
  if(d.type !== 'HM_FORCE_FETCH') return;
  const clients = self.clients;
  (async function(){
    let list = [];
    try{ list = await clients.matchAll({type:'window', includeUncontrolled:true}); }catch(err){}
    function post(msg){ list.forEach(function(c){ try{ c.postMessage(msg); }catch(err){} }); }
    try{
      post({type:'HM_FETCH_PROGRESS', pct:2});
      const cache = await caches.open(CACHE);
      const ub = PAGE + (PAGE.indexOf('?') >= 0 ? '&' : '?') + '_swbust=' + Date.now();
      const res = await fetch(new Request(ub, {cache:'reload'}));   /* 带时间戳绕 CDN 回源 */
      if(!res || !res.ok || res.type !== 'basic') throw new Error('fetch fail');
      /* 流式读，边下边报进度；没有 content-length 时只报阶段进度，不卡住 */
      const total = Number(res.headers && res.headers.get('content-length')) || 0;
      let fresh = '';
      if(res.body && res.body.getReader){
        const reader = res.body.getReader();
        const dec = new TextDecoder('utf-8');
        let got = 0;
        for(;;){
          const r = await reader.read();
          if(r.done) break;
          got += r.value.length;
          fresh += dec.decode(r.value, {stream:true});
          if(total) post({type:'HM_FETCH_PROGRESS', pct: Math.max(2, Math.min(96, Math.round(got/total*100)))});
        }
        fresh += dec.decode();
      }else{
        fresh = await res.text();
      }
      post({type:'HM_FETCH_PROGRESS', pct:98});
      await cache.put(PAGE, new Response(fresh, {headers:{'Content-Type':'text/html; charset=utf-8'}}));
      const m = String(fresh).match(/HONMARU KEEPER V[\d.]+/);
      const ver = m ? m[0].replace('HONMARU KEEPER ', '') : '';
      post({type:'HM_FETCH_PROGRESS', pct:100});
      /* changed 交给页面判断：页面用自己正在显示的版本对比 ver，避免"缓存与显示页版本不一致"时误判 */
      post({type:'HM_FORCE_DONE', ver:ver});
    }catch(err){
      post({type:'HM_FORCE_FAIL'});
    }
  })();
});

async function serve(req){
  const cache = await caches.open(CACHE);
  const isPage = req.mode === 'navigate';
  const key = isPage ? PAGE : req;
  let hit = null;
  try{ hit = await cache.match(key, {ignoreSearch:true}); }catch(err){}

  /* 强制更新专用：导航带 hmforce= 参数时，忽略缓存直接走网络拉最新版，并写回缓存。
     这样即使注销/删缓存那步在手机上卡住没完成，强更也一定能拿到最新页面，不会跳回旧版。 */
  if(isPage && /[?&]hmforce=/.test(req.url)){
    try{
      const res = await fetch(req, {cache:'reload'});
      if(res && res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }catch(err){
      if(hit) return hit;
      return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
        {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  }

  /* 纯缓存优先：命中直接返回，零后台下载、零比对——打开就是秒开，不占手机资源。
     更新完全交给 sw.js 版本清单（发版 CACHE +1 → 新 SW 接管 → 静默刷新）和强制更新按钮。 */
  if(hit) return hit;
  /* 没有缓存（首次安装）：才等网络 */
  try{
    const res = await fetch(req);
    if(res && res.ok && res.type === 'basic') cache.put(key, res.clone());
    return res;
  }catch(err){
    return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
      {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
  }
}
