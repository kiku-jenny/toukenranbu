/* 刀剑乱舞管家 · 离线缓存
   第一次打开正常下载，之后缓存优先，几乎瞬时出页面。

   更新机制（v104 起：缓存秒开 + 后台静默核对，stale-while-revalidate）：
   - 页面导航请求改为缓存优先：命中缓存立即返回，不再等网络往返，所以每次打开都是秒开。
   - 同时后台 fetch 最新版比对内容（waitUntil 保活，不阻塞本次渲染）：内容真变了才写回缓存，
     并给所有打开的页面 postMessage，前端静默 reload 一次；正在输入或开着弹窗时不打断，留到下次。
   - 断网时后台核对失败无所谓，缓存照常秒开；只有首次安装没有缓存时才等网络。
   - 以下两条仍是双保险：sw.js 版本清单（发版 CACHE +1 → skipWaiting + clients.claim + controllerchange
     静默刷新）、侧栏「🔄 强制更新」按钮（注销 SW + 删光缓存 + 带时间戳重载）。
   - 数据都在 localStorage / IndexedDB，任何缓存操作都不动数据。 */

const CACHE = 'honmaru-cache-v104';
/* build 2026-12-10a 修「每次进去加载变慢」：v103 把导航改成网络优先，每次开都要等网络往返。
   现改回缓存优先秒开 + 后台 revalidate 静默比对，兼顾「快」与「自动更新」；CACHE → v104。 */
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
  e.waitUntil(
    caches.open(CACHE)
      /* reload：绕过 HTTP 缓存，确保新装的 SW 里存的一定是这次发的新页面 */
      .then(function(c){ return c.add(new Request(PAGE, {cache:'reload'})); })
      .then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys()
      .then(function(keys){ return Promise.all(keys.map(function(k){ return k === CACHE ? null : caches.delete(k); })); })
      .then(function(){ return self.clients.claim(); })
  );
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

async function serve(req, e){
  const cache = await caches.open(CACHE);
  const isPage = req.mode === 'navigate';
  const key = isPage ? PAGE : req;
  let hit = null;
  try{ hit = await cache.match(key, {ignoreSearch:true}); }catch(err){}

  /* 页面导航：缓存优先，命中就秒开（不再等网络往返）。
     同时后台静默拉最新版比对——内容变了才更新缓存并通知页面刷新。 */
  if(isPage){
    if(hit){
      /* 不 await：让页面立刻用缓存渲染；把核对挂到事件生命周期，SW 不会被回收。
         hit 马上要被返回给浏览器消费，先克隆一份留给后台比对（body 只能读一次）。 */
      const snapshot = hit.clone();
      if(e && e.waitUntil) e.waitUntil(revalidate(req, cache, key, snapshot));
      return hit;
    }
    /* 首次安装没有缓存：只能等网络 */
    try{
      const res = await fetch(req);
      if(res && res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }catch(err){
      return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
        {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  }

  /* 其它静态请求：缓存优先 */
  if(hit) return hit;
  try{
    const res = await fetch(req);
    if(res && res.ok && res.type === 'basic') cache.put(key, res.clone());
    return res;
  }catch(err){
    return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
      {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
  }
}

/* 后台静默核对：拉最新版 → 和缓存逐字比对 → 真变了才写回缓存并通知所有页面静默刷新。
   用 cache:'reload' 绕过 HTTP/CDN 缓存拿真·最新；离线或失败时什么都不做，不影响秒开。 */
async function revalidate(req, cache, key, hit){
  try{
    const res = await fetch(req, {cache:'reload'});
    if(!res || !res.ok || res.type !== 'basic') return;
    const fresh = await res.text();
    const old = await hit.text();                          /* hit 已是克隆体，可读 */
    if(fresh === old) return;                              /* 内容没变，别惊动页面 */
    await cache.put(key, new Response(fresh, {headers:{'Content-Type':'text/html; charset=utf-8'}})); /* 新版写回缓存 */
    let clients = [];
    try{ clients = await self.clients.matchAll({type:'window', includeUncontrolled:true}); }catch(err){}
    clients.forEach(function(c){
      try{ c.postMessage({type:'HM_NEW_VERSION'}); }catch(err){}
    });
  }catch(err){}
}
