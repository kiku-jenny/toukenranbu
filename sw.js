/* 刀剑乱舞管家 · 离线缓存（v118：多文件 + 内容指纹增量更新）
   页面拆成 index.html（骨架）+ app.css + 多个 js 功能模块，每个资源地址带 ?h=内容哈希：
   文件内容没变 → URL 不变 → 直接复用旧缓存，零网络下载；只有改过的文件才换新 URL 去下载。

   更新机制：
   - 页面导航纯缓存优先：命中直接返回，零后台下载，几乎瞬时出页面。
   - 更新靠 sw.js 小文件 + 内容指纹：每次打开核对 sw.js（几 KB）；发版时 CACHE +1、新 SW 安装：
     ① 回源拉最新 index.html（带时间戳绕 CDN），解析其中的 css/js 清单；
     ② 清单里同 URL（内容哈希相同）的资源直接复用任意旧缓存，零下载；变了的才拉；
     ③ 页面 + 全部资源都齐了才写入新 CACHE 并 skipWaiting；任一步失败就放弃本次安装——
        旧 SW/旧缓存原封不动，下次打开自动重试，绝不会把缓存删空或留下半套文件。
   - 强更按钮：页面 postMessage → SW 后台按同样方式拉新页面+新资源，回执进度，完成后由用户点刷新。
   - 数据都在 localStorage / IndexedDB，任何缓存操作都不动数据。 */

const CACHE = 'honmaru-cache-v231';
/* build 2027-01-02e V3.211 拍屏照片修复：首行数字与上方「主の合計経験値」连成一块被整块过滤导致少一行（第六个显示「未识别」），现在从高块底部按密度谷切出数字行；拍屏「合計周回数」框定位范围放宽；CACHE v231。 */
/* build 2027-01-02d V3.210 拍照录入口径更正：照片「合計経験値」就是本次周回每振获得的经验（纯值），直接填入「本次周回增加经验」，不再减刀账累计、不再扣极刀门槛；CACHE v230。 */
/* build 2027-01-02c V3.209 拍照录入修复：核对列表里手动填/改的「本次周回增加经验」也会写入（不再被识别空值拦住）；没识别到时可留在弹窗里逐行手填再填入；文案明确只填周回记录、不改刀账经验；CACHE v229。 */
/* build 2027-01-02b V3.208 编队进度·周回统计新增「📷 拍照录入」：拍/选周回結果截图，自动识别右上角合計周回数与 6 振合計経験値（懒加载 tesseract.js 识别库，首次约几 MB），弹核对列表确认后按 差值=照片总经验−刀账经验（极刀自动扣极化门槛）填入本次增加经验与圈数；CACHE v228。 */
/* build 2027-01-02 V3.207 刀账页保存提示改为只要在刀账页就抬到 100px：覆盖「保存后 2 秒内点开另一张卡片编辑，提示还挂着、盖住新卡片吸底保存按钮」的时序；CACHE v227。 */
/* build 2027-01-01b V3.206 刀账有卡片处于编辑状态时，保存提示（toast）自动抬高到吸底「保存」按钮条上方，不再盖住下一次点击；CACHE v226。 */
/* build 2027-01-01 V3.205 刀账编辑卡片「取消/保存」按钮条从顶部移到卡片底部（吸底显示），不再紧挨「极/极化中/普」，避免误触保存；CACHE v225。 */
/* build 2026-12-31b V3.204 「需 N 圈」数字前后补空格；CACHE v224。 */
/* build 2026-12-31 V3.203 编队进度卡片「当前下一级…」改为「下一级 Lv.X · 需 N 圈 需有效 X 小时 · 预计 今天 HH:MM 达成」，新增距下一级所需圈数；CACHE v223。 */
/* build 2026-12-30 V3.202 输入框统一为覆盖式输入（点入后旧值淡显占位、直接输入覆盖、未输入离开还原；资源记录默认带出上次数值）；编队进度目标等级默认 199，活动记录门票数默认 99；CACHE v222。 */
/* build 2026-12-28b V3.197 周回统计的周回记录分组与 1 小时圈数分组各加「删此组」按钮，一次删除该编队/地图下全部记录并二次确认；CACHE v217。 */
/* build 2026-12-27a V3.192 导出图片中每把刀的目标达成预计改为显示具体时刻（如「预计 今天 19:02 达成」），与编队进度页卡片一致；未设每日时段时仍显示日期+天数；CACHE v212。 */
/* build 2026-12-26s V3.191 编队进度导出图片去掉每振卡片里的「下一级预计 …」文字（含满速/校准比例），只保留目标等级预计、每轮经验、最终累计与进度条；CACHE v211。 */
/* build 2026-12-26r V3.190 周回统计页卡片进一步精简：去掉「最终等级 / 最终累计经验 / 目标进度」及进度条，只保留刀剑信息、本次周回增加经验、每轮平均经验与来源；两列网格铺满；编队进度页不变；CACHE v210。 */
/* build 2026-12-26q V3.189 周回统计页的编队进度卡片不再显示「预计达成」：去掉当前下一级预计行（含满速/校准切换与明细按钮）和目标预计行，只保留每轮平均经验、最终等级、最终累计经验与目标进度；编队进度页的预计与导出图片不受影响；CACHE v209。 */
/* build 2026-12-26p V3.188 修排期函数 fmSlotsSchedule：逐日生成区间时改用 fmSlotsDayIv，补上前一天跨午夜时段溢出到当天凌晨的部分（如 10:00–02:00 时段的次日 00:00–02:00），与折算口径统一；CACHE v208。 */
/* build 2026-12-26o V3.187 目标预计锚点统一为「该刀上次升级记录时间」，与当前下一级一致，不再随打开页面时刻往后漂移；已过则标「已过」，无升级记录时退回当前时刻；CACHE v207。 */
/* build 2026-12-26n V3.186 撤回 V3.185 未经确认的卡片显示改动，formation.js 恢复为 V3.184 版本（目标预计的排期算法保留）；CACHE v206。 */
/* build 2026-12-26m V3.185 编队进度卡片精简：目标等级模式下不再显示「当前下一级」那一行，只保留目标等级预计；「满速/校准」切换与「明细」按钮移到目标预计行末尾；目标预计正文精简为「预计 今天 HH:MM 达成 · 约 X 小时」，圈数/日均/算法明细移入悬停提示；CACHE v205。 */
/* build 2026-12-26l V3.184 修「目标预计」：剩余经验按当前口径（满速/校准）折有效分钟，从当前时刻起用每日周回时段排期，输出实际达成时刻（如今天 19:42 · 约 9.7 小时），不再用日均 24h 估算向上取整天数把今天能完成的算成明天；全部达成汇总同样按最晚 ETA 时刻显示；未设时段仍沿用旧日均口径；CACHE v204。 */
/* build 2026-12-26k V3.183 明细弹窗按当前口径分流：理想态·满速只显示满速计算（经验÷每小时经验、按时段排期），不再展示校准分段与节奏；按升级记录校准才显示分段/取样与节奏；明细按钮 title 随口径变化；CACHE v203。 */
/* build 2026-12-26j V3.182 折算改为按每日周回时段扣休息时间：每段间隔先按天套当日时段（form.slotDays 按日记录，某天没记录→沿用后一天的；后一天也没有→用默认 dailySlots；跨午夜时段溢出到次日）求「时段内可用分钟」再算节奏；时段设置弹层新增 默认/昨天/今天/明天/后天 日期条可分别保存或清除；排期预计达成时刻与日均同步用同一套按日时段；CACHE v202。 */
/* build 2026-12-26i V3.181 升级记录校准换成「最近 3 天窗口 + 整段间隔 + 中位剔除异常 + 整体加权」：不再扣每日时段（睡觉时间不定，整段间隔含睡觉），只取最后一条记录往前 3 天内的段，节奏低于中位数一半或高于两倍判异常剔除，剩下按 Σ满速÷Σ间隔 加权；满速/折算两口径都保留、仍各自切；CACHE v201。 */
/* build 2026-12-26h V3.180 满速/校准切回“每把刀各自切”（form.etaFullMap 按刀记，旧全局 etaFull 迁移）；目标等级日均同步按各刀自己的口径；保留 V3.179 的明细弹窗；CACHE v200。 */
/* build 2026-12-26g V3.179 预计标签旁的「明细」弹窗可看每把刀校准分段/抽样/节奏；满速/校准改为全队统一开关（任何一行点都切同一个，没记录的刀也跟随）；CACHE v199。 */
/* build 2026-12-26f V3.178 「下一级预计」末端的校准/满速标记改成可点击按钮，点一下切换满速⇄按升级记录校准（存 form.etaFull）；目标等级/全部达成的日均同步按校准折算；CACHE v198。 */
/* build 2026-12-26e V3.177 下一级预计接入升级记录校准（该刀相邻两次升级记录落在每日时段内的分钟数 vs 满速所需，最近 5 段有效样本：2 段取平均、≥3 段去最高最低取平均；不足 2 段退回满速标「理想态·满速」）；去掉「实际有效利用率」输入；编队进度未进编辑不能删除、删除行与 1 小时圈数记录需二次确认（CACHE v197）。 */
/* build 2026-12-26d V3.176 每日周回时段新增「实际有效利用率」（默认 85%，50–100 可调）：1 小时圈数仍是理想速度、还需有效小时不变，排期时按时段 × 利用率折算停顿/操作误差（CACHE v196）。 */
/* build 2026-12-26c V3.175 下一级预计改按「该刀日志里上一次升级的时间」为起点、排升完当前这一级所需的有效小时，并按每日周回时段（开始/结束，可多段/跨午夜/合并）逐段排期；不随打开页面时间漂移，不用周回记录时间当节点（CACHE v195）。 */
/* build 2026-12-26b V3.174 下一级预计改为以「最后一次周回/圈数记录时间」为锚点按每日时段排期：不再随打开页面时间漂移；排期时刻已过则提示「已过，可能停刷或漏记」，不把预计往后推（CACHE v194）。 */
/* build 2026-12-26a V3.173 下一级预计同时显示有效小时数与达成时刻：结果区「还需有效 X 小时 · 预计 明天 HH:MM 达成」，导出图同补（CACHE v193）。 */
/* build 2026-12-25h V3.172 每日周回时段（编队进度参数区折叠一行摘要，点开底部弹层编辑最多 10 段，跨午夜/重叠合并；当前下一级预计精确到时刻，按每天时段从当前时间排期，清空回退每日时长）+ 各页面顶部摘要精简至 1–3 行（CACHE v192）。 */
/* build 2026-12-25g V3.171 周回统计去掉顶部「记录本次周回」按钮：记录前还得往下填每刀本次经验，真正要点的按钮在刀列表下方，顶部那个只留「周回圈数 / 普图地图」两项（CACHE v191）。 */
/* build 2026-12-25f V3.170 周回统计去掉底部汇总条：移除「周回圈数 / 平均口径 / 预计全部达成」卡片（避免把输入框待记录圈数误当作已记录合计，记录列表与每轮平均照旧显示）（CACHE v190）。 */
/* build 2026-12-26a V3.169 编队进度·周回统计地图独立：周回统计的地图可自由选择（非编辑态也能改），默认跟随编队进度地图并记住最近一次选择（切页/切队伍不丢）；改周回地图不改编队进度设置；编队进度改地图并保存后周回统计自动跟随新地图（CACHE v189）。 */
/* build 2026-12-25e V3.168 编队进度·周回统计每条记录的队员顺序改为按阵容（队位）顺序显示：不再跟随对象键的刀号升序，与「每轮平均」「阵容」逐把对应（CACHE v188）。 */
/* build 2026-12-25d V3.167 编队进度·每把刀新增「当前下一级 Lv.X · 预计 N 小时达成」：按每轮经验 × 1 小时圈数估算现实小时数，目标/轮次/预算与周回统计页及导出图片同步显示，满级显示已满级、缺圈数或缺每轮经验给出提示（CACHE v187）。 */
/* build 2026-12-25c V3.166 刀账编辑·乱舞切换等级自动重置已喂：手动把乱舞切到另一级时，本级「已喂」清零，「升乱舞 X 还需」自动变为新一级的完整需求，不再沿用上一级的 0（CACHE v186）。 */
/* build 2026-12-25b V3.165 刀账·普刀卡片属性行错位修正：「未开放」徽标不再作为 .ro 网格独立单元格，放回极化值同一格，乱舞/满乱舞/等级/距极/获取方式恢复左右对齐；还原 V3.164 的置顶顺序改动（CACHE v185）。 */
/* build 2026-12-25a V3.164 刀账·置顶顺序修正：收藏置顶卡片改为最新置顶在最前，手动上移/下移与一键置顶按同一顺序重编号（CACHE v184）。 */
/* build 2026-12-24d V3.163 每日统计·极化等级文案精简：名字旁状态改为「极 / 普」，极化等级显示改为「(普)极 Lv X → (极)极 Lv Y」，等级变动与变动记录同步去掉「极刀」写法（CACHE v183）。 */
/* build 2026-12-24c V3.162 老数据兼容·旧极化日志与历史汇总：早期没有 k / polDone 标记的极化记录，按「普刀累计经验 → 极刀经验换算」自动识别为极化，日志、每日统计、次日汇总与「查看」明细统一显示「(普)极 Lv X → (极)极刀 Lv Y」；自动重算历史 dayAgg 汇总，修正远日刀名显示为 No.xx 的问题（CACHE v182）。 */
/* build 2026-12-24b V3.161 每日统计·极化等级口径修正：极化后不再显示「普 Lv 99 → 极 Lv 34 / -65 级」这类换算降级，改为「(普)极 Lv X → (极)极刀 Lv Y」；名字旁标清「极刀 / 普刀」；换算造成的等级、经验变化不计入涨跌，明细与变动记录同步显示极化等级换算（CACHE v181）。 */
/* build 2026-12-24a V3.160 刀账·极化到期顶部状态修正：顶部极化进度提示与批量修行列表按「可完成极化 / 极化中」区分统计，96 小时到期的刀不再显示「修行中 / 极化中」，而是显示「可完成极化」；页面开着到点时自动刷新顶部与卡片状态（CACHE v180）。 */
/* build 2026-12-23b V3.159 毕业统计·查看详情每行标明刀种（打刀/短刀等），含「全部刀种」汇总入口（CACHE v179）。 */
/* build 2026-12-23a V3.159 刀账·极化中日志状态修正：允许从「极」直接点「极化中」一步送出并落盘（不再强制先改回「普」）；日志极化状态改为「极 / 极化中 / 普」三态显示，送出/完成时正确显示「极 → 极化中」「极化中 → 极」；修复送出/完成日志扁平文本 undefined；兼容旧流程留下的「极→普 + 紧邻送出极化」历史日志显示为极化中，真正改回普刀不受影响（CACHE v179）。 */
/* build 2026-12-22e V3.158 刀账·加速完成可改完成时间：点「⚡ 加速完成」弹窗新增「完成时间」输入框，默认填当前时刻，可改成过去时间以补录「其实早就完成了」；二次确认显示所选时刻，日志 polDone 与提示均用所选完成时间（CACHE v178）。 */
/* build 2026-12-22d V3.157 刀账·改送出时间：极化中/可完成极化的卡片新增「🕒 改送出时间」按钮，可重新打开送出弹窗修改时刻；修改后完成时间自动重算为「新送出时间 + 96 小时」，倒计时与预计完成时刻同步更新，并写入一条送出时间变更日志；同时确认送出即保存、加速完成二次确认、倒计时完整折行显示、三态按钮宽度自适应（CACHE v177）。 */
/* build 2026-12-22c V3.156 刀账·极化修行体验优化：①极化中倒计时文案改紧凑「剩1天22时」并允许折行，窄卡片不再显示成「剩…」；②编辑态「普/极化中/极」三态按钮宽度自适应、不再挤字；③加速完成加二次确认（继续加速→再确认一次）；④「确认送出」直接保存落盘并写日志，不再需要额外点保存（CACHE v176）。 */
/* build 2026-12-22b V3.155 刀账·极化修行：新增「极化中」状态（送出时间 + 96 小时倒计时、到期确认完成、可加速立即完成），编辑按钮改三态「普 / 极化中 / 极」，卡片显示倒计时与加速按钮；修行中不计入已极化，新增筛选与批量修行，日志分别记送出/取消/完成（CACHE v175）。 */
/* build 2026-12-22a V3.154 毕业统计·查看详情：新增「更新时间 远→近」排序（原「近→远」保留，两个方向都没有记录时间的刀统一排最后）；每把刀行内显示最近一次变动记录的时间（YYYY-MM-DD HH:mm）并补充弹窗来源说明（CACHE v174）。 */
/* build 2026-12-21a V3.153 活动和编队·免费门票发放时间点改为北京时间：日本服 05:00 / 17:00 发放折合国内 04:00 / 16:00，批次与免费票计算改按 04:00 / 16:00，页面说明与「每日发放」提示同步标注北京时间与日本时间（CACHE v173）。 */
/* build 2026-12-20f V3.152 编队进度·百分比含义写明：按出阵轮次/预算模式下每把刀右侧写清「距下一级 80%」（跑完后最终等级在 当前级→下一级 经验条里的进度，不是距 199 满级总进度），满级显示「已满级」；目标模式显示「目标进度 92%」＝当前经验÷目标等级总经验；导出图片同步标明并调整布局避免文字压进度条（CACHE v172）。 */
/* build 2026-12-20e V3.151 编队进度·每日周回时长：修复「按目标等级」模式下不用点编辑也能改的问题；现在和其它参数一致——必须点「编辑」进入编辑态才能改，非编辑态禁用（含调整队伍顺序时禁用）（CACHE v171）。 */
/* build 2026-12-20d V3.150 活动记录·门票列表精简（调整）：默认全部收起，列表顶部一个「▾ 展开全部 N 笔 / ▴ 收起全部 N 笔」按钮（展开/收起都在上方），展开后显示全部笔数；单笔改张数/删除回退小判照旧，底部汇总始终显示（CACHE v170）。 */
/* build 2026-12-20c V3.149 活动记录·门票购买列表精简：买票笔数多时默认只显示最近 5 笔，提供「展开全部 / 收起」按钮；单笔 ✎ 改张数 / ✕ 删除回退小判功能不变，汇总（共买张数、花费小判）始终显示（CACHE v169）。 */
/* build 2026-12-20b V3.148 编队进度·目标等级轮次显示：目标模式每个位置所需轮次不同，汇总栏与导出图去掉「总轮次」（原取各刀最大值，接力换刀时无意义）；每把刀仍各自显示「还需 N 圈」；达成目标（不论是否199满级）的位置标注「已满目标 · 可换刀」（CACHE v168）。 */
/* build 2026-12-20a V3.147 编队进度三项：①目标模式每把刀显示「还需 N 圈」；②修复切换编队时只存 params 未存 rows，导致目标等级改动（如70）切回后被旧值（199）覆盖；③导出图片颜色改为读取当前主题 CSS 变量，随粉/绿/紫主题（含夜间）变化（CACHE v167）。 */
/* build 2026-12-19a V3.146 编队进度·目标等级模式进度条：由「推演达成进度」(恒为 100%) 改为「当前经验 ÷ 目标等级总经验」的真实占比，页面与导出图统一口径（CACHE v166）。 */
/* build 2026-12-18f V3.145 编队进度：恢复刀名旁的「经验」标注（V3.140 精简时误删）——现在每个编入的刀显示「普/极 · 类型 Lv.x · 折极 Lv.y · 经验 N」，取当前极化累计经验（CACHE v165）。 */
/* build 2026-12-18e V3.144 三项改动：①每日 PT 记录——目标 PT 改副行完整显示、去掉「整期日均配额」、新增「接下来日均」＝(目标−当前PT)÷剩余天数；②全页面搜索简繁互搜——core.js 注入繁/日汉字→简映射 hmLower()，刀账/编队/活动/统计/公告池所有搜索框统一走它；③毕业统计排序——极化等级排序等级相同按经验、经验相同按刀账号；每个查看详情新增「更新时间 近→远」（取该振最近编辑日志 ts）（CACHE v164）。 */
/* build 2026-12-18d V3.143 修复 Service Worker 语法错误：V3.140 起 sw.js 的 build 注释里混入字面 "\n"，导致整份 SW 脚本解析失败、无法注册——离线缓存与「发现新版本」更新提示全部失效，用户一直停留在旧缓存，看不到编队进度页的改动。改为真实换行并升级缓存号，恢复更新提示与离线能力（CACHE v163）。 */
/* build 2026-12-18c V3.142 同步队长每轮经验：改为只同步「单倍」经验（队长勾双倍则取其值÷2），每位队员保留自己的双倍勾选——已勾双倍的取 单倍×2，未勾的取单倍；不再用队长的 perRound 与 doubleExp 覆盖全体（CACHE v162）。 */
/* build 2026-12-18b V3.141 修复陆联每轮经验：页面加载 / 切换编队时非强制模式会保留老数据里的 3000，只有切活动才强制 9600；改为陆联下始终按双倍 19200 / 未双倍 9600 校正，并在渲染时持久化，切回普图不受影响（CACHE v161）。 */
/* build 2026-12-18a V3.140 编队进度页精简：说明文字大幅精简；行内去掉锁定按钮（非编辑态已置灰，无需锁）并标普/极徽标 + 等级（普刀另示折算极等级），最终/目标等级按极化口径标注，导出图同样标普/极、普刀写"→ 极 Lv.x"；导出图加生成日期并修正顶部卡片数值超框；去掉「每轮经验（极化）」等经验极化标注（经验不再称极化）；页面汇总「预计全部达成」手机端独占一行不溢出（CACHE v160）。 */
/* build 2026-12-17m V3.139 目标等级模式只展示预计：编队进度行结果与导出图片在「按目标等级」下改为显示 目标等级 / 还需经验 / 达成进度 / 预计达成日期与轮次，不再显示最终等级与 Lv.199 满级累计经验；「按出阵轮次 / 按小判预算」仍显示最终等级与最终累计经验；导出图新增「预计全部达成」卡片、页脚自动换行不截断；等级上限改用 POL_MAX() 不再写死 199（CACHE v159）。 */
/* build 2026-12-17l V3.138 刀账页「编队」筛选移到折叠筛选面板外面：放在搜索工具区下方常驻显示，独立描边卡片样式，不再需要展开「⚙ 筛选」才能选编队；筛选角标只统计面板内条件，顶部摘要仍包含当前编队（CACHE v158）。 */
/* build 2026-12-17k V3.137 去掉「开始计算」：结果本来就随参数修改实时计算，移除顶部与吸底条的「开始计算」/计算锁定逻辑，编辑态底部改为「保存 / 取消」悬浮条，避免页面再长也要划回顶部保存（CACHE v157）。 */
/* build 2026-12-17j V3.136 推演设置跟着编队走：已保存编队新增 params 快照（mode/actKey/map/rounds/budget/perSource/dailyHours），保存/更新/编辑覆盖编队时写入，切换编队时恢复对应设置；未选编队/删除当前编队/新建空白编队回初始默认；fmTouchParams 随 fmSave 同步当前编队参数（CACHE v156）。 */
/* build 2026-12-17i V3.135 编辑态实时刷新预计：修复 fmDailyAvgMap 读取 curData().form 而非 fmState()（草稿），导致编辑时改每轮经验/每日时长后预计达成不更新；底部悬浮条新增「✏️ 编辑」按钮，编辑态提示改为「改动后结果自动更新，无需再点计算」；已计算态支持从底部直接进编辑（CACHE v155）。 */
/* build 2026-12-17h V3.134 吸底计算条：底部「开始计算」不再混在页面流中，改为固定在屏幕底部的悬浮条（页面再长也能随时点）；计算完成后悬浮条切换为「↺ 重置」，与顶部按钮 disabled 状态严格同步并加灰化样式；切到周回统计 tab 自动隐藏，避让未保存浮层与 toast，页面底部留白防遮挡（CACHE v154）。 */
/* build 2026-12-17g V3.133 编队进度输入体验优化：每日周回时长移到参数区上方(活动类型旁)并保留未填高亮；队伍列表下方新增「▶ 开始计算」按钮与顶部共用计算逻辑；输入框聚焦时黄色「未保存」浮层(fmDriftDock)自动收起不挡手机键盘；每轮经验与周回经验标注极化口径；切到陆联活动每轮经验重置默认9600(双倍19200)；同步队长每轮经验改二次确认后强制同步含锁定位置；1小时圈数无记录显示「未记录」并说明按编队+地图分开算（CACHE v153）。 */
/* build 2026-12-17f V3.132 预计提示更明确+周回记录按钮更顺手：fmOverallEta 按具体 noData reason 明确提示缺哪项数据（每日周回时长/1小时圈数/每轮经验/未编入刀），不再笼统显示「缺周回数据」；「每日周回时长」保留在编队进度汇总区，未填时高亮提醒；周回统计页刀列表下方新增「＋ 记录本次周回」按钮，与顶部按钮同步可用（CACHE v152）。 */
/* build 2026-12-17e V3.131 1小时圈数记录改为按编队+地图分类：rphSamples 记录新增编队签名/地图字段，与周回记录一致按「当前编队（刀顺序）+地图/活动」分类；列表按编队+地图分组显示并高亮当前组，取平均只统计同编队同地图的记录，换编队/换地图需重新测速；早期未分类记录/单值兼容标注「旧记录」（CACHE v151）。 */
/* build 2026-12-17d V3.130 1小时圈数改为独立多次记录取平均：与周回经验记录完全分开，在「周回统计」区新增独立的「1 小时圈数记录」列表（输入圈数＋记录一次、可逐条删除、显示平均值）；达成时间按多次记录的平均值算每轮耗时，不再依赖单一值；汇总区改为只读显示平均值（标注几次平均）；保留旧单一值作兼容（标注旧值）（CACHE v150）。 */
/* build 2026-12-17c V3.129 预计达成时间改为「1 小时圈数 → 每轮耗时 → 达成时间」：新增「1 小时周回圈数」（游戏 1 小时自动结算能打几圈，汇总区与周回区两处互通）与「每日周回时长」两个输入；系统算每轮耗时=60÷圈数、每日轮数=圈数×时长、每日经验=每日轮数×每轮经验，再推达成日期；直接替换原历史日均与时间戳推算；结果标注 1 小时圈数/每轮耗时/每日时长/每轮经验，未填有明确提示（CACHE v149）。 */
/* build 2026-12-17b V3.128 预计达成时间：日均经验改为基于每条记录的真实时间戳按小时识别断点——同一天内隔几小时、或隔几天的中断都能自动识别（阈值取相邻间隔中位数的 2 倍、最低 2 小时），只取最近一段连续记录算日均并估算达成日期；详细提示标注取了哪段、跳过的断点阈值（CACHE v148）。 */
/* build 2026-12-17a V3.127 编队进度·周回统计：周回区改为只读阵容（去掉调序/逐行编辑/更新/新建，只填每把刀本次经验）；点「记录本次周回」时任一编入刀位没填经验会弹窗列出并禁止记录，记录后圈数自动清空；编队改名/换刀导致阵容变化时，旧阵容的周回记录自动改名为「编队名（旧阵容）」避免与新编队混淆；「编队待更新」只按队伍顺序 + 每位置刀名判定，改目标等级/每轮经验/双倍不再提示；预计达成时间的日均经验改为自动识别最近一段连续记录、跳过中间「去做别的」的断点天数，只按当前这段节奏估算（CACHE v147）。 */
/* build 2026-12-16ac V3.126 编队进度：只读态地图（1-8 图 / 具体图）灰显并标注「只读模式 · 点参数栏编辑后可修改地图」；选中已保存编队后队伍有改动时，页面底部常驻悬浮提示条（滚到队伍区也能看到）带「更新编队」「还原」，离开/刷新页面前有未保存提示，确保改完一定能保存进编队（CACHE v146）。 */
/* build 2026-12-16y V3.121 编队进度：新增「＋ 新建编队」（除默认每轮经验外其余置空，可取消/保存，保存时校验是否与已有编队重复，双方都有 6 把但顺序不同时只按刀是否相同检查并提示）、已保存编队默认收起点击展开、编辑/保存/取消/重置移到「开始计算」旁并将「开始推演」改名「开始计算」、开始计算后置灰需点重置重新打开、陆联每轮经验默认 9600 且每位置可勾选双倍经验 19200（默认不勾选）、刀账更新编队内刀等级/经验后编队进度与周回统计提示「经验已变动请重新计算」（CACHE v141）。 */
/* build 2026-12-16ab V3.125 编队进度：周回统计区的地图也只在编辑态可改（只读态全部地图下拉禁用）；选中已保存编队时队伍被改动会出现「当前队伍与已保存编队不一致」提示条，可一键「更新编队」写回或「还原」，保存按钮也变为「💾 更新编队「名称」」，行内保存/整体保存都会提示编队待更新，修改后一定能保存进编队（CACHE v145）。 */
/* build 2026-12-16aa V3.124 编队进度：主推演参数区的普图地图选择（1-8 图 / 具体地图）与其它参数一致，只在「编辑」状态下可改，只读时禁用，避免未点编辑就改了地图（周回统计区仍可直接选图）（CACHE v144）。 */
/* build 2026-12-16z V3.123 活动记录小判计算器：「当前 PT」改为自动取上方最近一条 PT 记录（不再单独手填，记录/修改/删除 PT 后计算器自动重算）（CACHE v143）。 */
/* build 2026-12-16y V3.122 编队进度：按出阵轮次 / 按小判预算与目标等级无关（不再校验残留目标等级导致无法保存，非目标模式隐藏同步目标等级按钮）；已保存编队新增「全部展开 / 全部收起」一键按钮（CACHE v142）。 */
/* build 2026-12-16x V3.120 修编队进度进度条不一致：按出阵轮次 / 按小判预算模式下只按「最终等级→下一级」算进度，不再受历史残留目标等级影响（此前残留目标等级的刀会显示目标进度甚至 100%，导致同刀种同经验的两把刀进度不同）；按目标等级模式仍各自按目标等级算（CACHE v140）。 */
/* build 2026-12-16w V3.119 刀账筛选持久化：搜索词、刀种/拥有/极化/乱舞/等级/编队筛选、排序方式与筛选面板展开状态存本地，刷新页面或切到别的页面再回来都会保留（一键清除筛选同步清空存储）（CACHE v139）。 */
/* build 2026-12-16v V3.118 刀账按编队筛选时按该编队里的一号位→六号位顺序展示（不再受排序方式与置顶前置影响）（CACHE v138）。 */
/* build 2026-12-16u V3.117 修编队进度页保存编队卡片溢出：阵容签名不再单行省略，改为换行完整显示全部刀名，使用/编辑/删除按钮固定右侧不再被挤出屏幕；手机端编队位置标签可换行（CACHE v137）。 */
/* build 2026-12-16t V3.116 刀账页新增「编队」筛选：列出编队进度里保存的编队1–6（含自定义名称，显示每队编入振数），点选后刀账只展示该编队对应的刀，可与搜索 / 其他筛选叠加、一键清除筛选同步清掉（CACHE v136）。 */
/* build 2026-12-16s V3.115 修更新卡在 96%：SW 清理旧缓存/接管不再阻塞并加超时，安装完成与失败都主动通知页面（先广播再发窗口消息，matchAll 加超时）；页面收到完成后显示刷新按钮（走 hmforce 保证刷到新版），96% 超过 4.5 秒无进展自动给出「点一下刷新升级」兜底，失败提示稍后重试（CACHE v135）。 */
/* build 2026-12-16r V3.114 编队进度：调整队伍顺序按钮从顶部编队栏移到队伍列表旁（桌面为左侧竖栏、手机为队伍上方横栏，周回队伍旁同样可用，保存 / 取消随调序状态切换）（CACHE v134）。 */
/* build 2026-12-16q V3.113 活动记录：买门票默认 99 张可改可删（删除二次确认）、PT 记录严格递增校验并按当前 PT 重排后续每日需打（今日达标本日不需打）、免费门票按 05:00/17:00 发放批次实时计算并按 99 张一组折算购买；编队进度：普图两级选图（1-8 图 → 1-4）、独立调序模式不影响锁定、可保存编队上限 6（使用/改名/删除二次确认）、周回平均按同编队同地图/活动匹配、周回记录按阵容与地图分类展示可编辑/删除（CACHE v133）。 */
/* build 2026-12-16p V3.112 更新与加载提速：资源用 esbuild 压缩（JS/CSS 约小 1/3，发布产物在 .build/）、SW 安装/强更并行写缓存并回传下载进度、SW 更新核对提前到启动时立即发起、云端模板未变化不再重绘整页（CACHE v132）。 */
/* build 2026-12-16o V3.111 活动记录：每日 PT 计划按当前 PT 重排、记录可修改日期时间与 PT、删除加应用内确认；编队进度：免费门票口径统一为剩余天数×每日张数（已过不计）、周回统计去掉经验来源下拉并支持多次周回样本按累计经验÷累计圈数取平均（CACHE v131）。 */
/* build 2026-12-16n V3.110 活动记录：新增「小判计算器」——按活动剩余天数（已过日期不计、含今天）算免费门票，再用（目标 PT − 当前 PT）÷ 每局 PT 算还需买多少张门票与花费小判（CACHE v130）。 */
/* build 2026-12-16m V3.109 编队进度：顶部编辑栏加入「重置」（移出参数区）；每行单独「编辑」进入行编辑（行内保存/取消），锁定/删除在行内直接操作并保存（CACHE v129）。 */
/* build 2026-12-16l V3.108 编队进度：设置区新增「每轮经验」下拉（手动填入 / 获取周回平均值，与周回标签同步）、去掉「目标达成」文字统一显示百分比、预计达成日期仅在按目标等级模式显示（CACHE v128）。 */
/* build 2026-12-16k V3.107 编队进度新增编辑/取消/保存模式：只读查看，点编辑在草稿里修改，保存才写回数据，取消丢弃草稿（CACHE v127）。 */
/* build 2026-12-16j V3.106 编队进度：每行 ⇈ 置顶/▲▼/锁定/删除、目标等级按每振独立计算并拦截低于当前等级、按周回与每日统计日均经验估算预计达成日期（CACHE v126）。 */
/* build 2026-12-16i V3.105 编队进度：位置锁定/调整（一号位队长）、目标等级默认空可单独/同步设置、周回统计按周回圈数算结果并补全输入项（CACHE v125）。 */
/* build 2026-12-16h V3.104 修更新后仍提示「刷新即用」：SW 换代时先比对缓存页面版本与当前页面版本，
   一致就不再弹刷新提示；新增 HM_VER_QUERY 查询缓存页面版本（CACHE v124）。 */
/* build 2026-12-15k 页面拆分：index.html 906KB → 33KB 壳 + app.css + 8 个 JS 模块（data/core/catalog/
   stats/activity/cloud/notice/boot），引用带内容哈希 ?h=。
   SW 支持多资源：未变文件按 URL 精确复用旧缓存（零下载），只下改动的模块；全部就绪才切换，失败保留旧缓存。
   CACHE → v117。 */
/* build 2026-12-16g V3.103 编队进度改版：活动/普图下拉、活动门票与免费门票计算、刀账选刀搜索、周回统计标签。 */
/* build 2026-12-16f V3.102 活动记录删除按钮默认锁定 + 解锁后可删 + 二次确认。 */
/* build 2026-12-16e V3.101 更新提速：公告数据 notice-data.js 按需加载 + 活动样式拆 calc.css；更新包更小。 */
/* build 2026-12-16d 活动记录删除/改活动类型 + 新建可设结束时间（CACHE v120，V3.100）。 */
/* build 2026-12-16c 新功能（毕业统计/编队进度/活动PT）+ 版本 v119；新增 formation.js 模块。 */
/* build 2026-12-16b 空数据云端恢复提速：preconnect + 云端副本秒显 + 空账号口径修正（CACHE v118）。 */
/* build 2026-12-15j 修「越更新越慢 / 更新后加载不进去」：单文件时代每次安装绕 CDN 回源重下整页（906KB），
   失败时新缓存是空的、activate 又删了旧缓存 → 下次打开只能走网络干等整页。
   修法：install 先把任意旧缓存里的页面继承到新 CACHE 做兜底，拉新版加超时且不阻塞；activate 确认有页面才删旧缓存。 */
const PAGE = './';
const PAGE_TIMEOUT = 12000;   /* 拉 index.html 的超时 */
const ASSET_TIMEOUT = 20000;  /* 拉单个资源模块的超时 */

function pageUrl(){ return new URL(PAGE, self.location.href).href; }
function absUrl(u){ try{ return new URL(u, pageUrl()).href; }catch(e){ return u; } }

/* 从页面 HTML 里解析同源 css/js 资源（带 ?h= 内容指纹） */
function parseAssets(html){
  const out = [], seen = {};
  const re = /<(?:script[^>]*\ssrc|link[^>]*\shref)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while((m = re.exec(String(html || '')))){
    const raw = m[1].trim();
    if(!raw || raw.indexOf('data:') === 0) continue;
    if(!/\.(?:js|css)(?:[?#]|$)/i.test(raw)) continue;
    if(/^(?:[a-z]+:)?\/\//i.test(raw)) continue;
    const au = absUrl(raw);
    if(seen[au]) continue;
    seen[au] = 1;
    out.push(au);
  }
  return out;
}

/* 带超时的 fetch（超时即 abort） */
async function fetchT(url, opts, ms){
  const ctl = ('AbortController' in self) ? new AbortController() : null;
  const timer = ctl ? setTimeout(function(){ try{ ctl.abort(); }catch(e){} }, ms) : null;
  const o = Object.assign({}, opts || {});
  if(ctl) o.signal = ctl.signal;
  try{ return await fetch(new Request(url, o)); }
  finally{ if(timer) clearTimeout(timer); }
}

/* 给当前打开的页面发消息（安装进度用；没有页面时静默忽略）。
   安装中的 SW 还没接管页面，clients.matchAll 可能拿不到窗口，所以同时走 BroadcastChannel。 */
async function postClients(msg){
  /* 先广播（不依赖 clients.matchAll，部分手机内置浏览器里 matchAll 可能一直不返回） */
  try{
    if(typeof BroadcastChannel !== 'undefined'){
      const bc = new BroadcastChannel('honmaru-upd');
      bc.postMessage(msg);
      bc.close();
    }
  }catch(e){}
  try{
    const list = await Promise.race([
      self.clients.matchAll({type:'window', includeUncontrolled:true}),
      new Promise(function(r){ setTimeout(function(){ r([]); }, 600); })
    ]);
    (list || []).forEach(function(c){ try{ c.postMessage(msg); }catch(e){} });
  }catch(e){}
}

/* 只保留当前页面 + 当前资源清单里的条目，清掉从旧缓存继承来的旧哈希文件（避免缓存越滚越大） */
async function pruneCache(c, assets){
  try{
    const keep = {};
    keep[pageUrl()] = 1;
    (assets || []).forEach(function(u){ keep[u] = 1; });
    const all = await c.keys();
    await Promise.all(all.map(function(r){
      if(r.url.indexOf('notice-data.js') >= 0) return null;   /* 公告是按需加载的运行时资源，不随版本清理 */
      if(!keep[r.url]) return c.delete(r);
      return null;
    }));
  }catch(e){}
}

self.addEventListener('install', function(e){
  e.waitUntil((async function(){
    try{
    /* ① 回源最新 index.html（带时间戳绕过 CDN 边缘缓存）。拉不到就中止安装，旧 SW/缓存原封不动 */
    const base = pageUrl();
    const ub = base + (base.indexOf('?') >= 0 ? '&' : '?') + '_swbust=' + Date.now();
    await postClients({type:'HM_INSTALL_PROGRESS', pct:4});
    const res = await fetchT(ub, {cache:'reload'}, PAGE_TIMEOUT);
    if(!res || !res.ok || res.type !== 'basic') throw new Error('page fail');
    const html = await res.text();
    const assets = parseAssets(html);
    await postClients({type:'HM_INSTALL_PROGRESS', pct:10});

    /* ② 资源：任意缓存里已有同 URL（内容指纹相同 = 内容相同）的直接复用，零下载；
       没有的才去拉。任一资源失败 → throw 中止安装：不写新缓存、不接管，旧版本原封不动。 */
    const fetched = {}, reuse = {};
    let done = 0;
    const totalAssets = Math.max(1, assets.length);
    await Promise.all(assets.map(async function(u){
      let hit = null;
      try{ hit = await caches.match(new Request(u)); }catch(e){}
      if(hit){ reuse[u] = hit; }
      else{
        const r = await fetchT(u, {}, ASSET_TIMEOUT);
        if(!r || !r.ok || r.type !== 'basic') throw new Error('asset fail: ' + u);
        fetched[u] = r;
      }
      done++;
      await postClients({type:'HM_INSTALL_PROGRESS', pct: 10 + Math.round(done / totalAssets * 82)});
    }));

    /* ③ 页面 + 全部资源都齐了才写入新 CACHE、清掉旧版本条目，再接管（并行写入，省时间） */
    const c = await caches.open(CACHE);
    const puts = [];
    Object.keys(reuse).forEach(function(u){ puts.push(c.put(u, reuse[u].clone())); });
    Object.keys(fetched).forEach(function(u){ puts.push(c.put(u, fetched[u].clone())); });
    await Promise.all(puts);
    await c.put(PAGE, new Response(html, {headers:{'Content-Type':'text/html; charset=utf-8'}}));
    await postClients({type:'HM_INSTALL_PROGRESS', pct:96});
    /* 清理旧哈希条目不再阻塞接管（最多等 2 秒） */
    await Promise.race([
      pruneCache(c, assets),
      new Promise(function(r){ setTimeout(r, 2000); })
    ]);
    await Promise.race([
      self.skipWaiting(),
      new Promise(function(r){ setTimeout(r, 2500); })
    ]);
    await postClients({type:'HM_INSTALL_PROGRESS', pct:100});
    const vm = String(html).match(/HONMARU KEEPER (V[\d.]+)/);
    await postClients({type:'HM_INSTALL_DONE', ver: vm ? vm[1] : ''});
    }catch(err){
      await postClients({type:'HM_INSTALL_FAIL'});
      throw err;
    }
  })());
});

self.addEventListener('activate', function(e){
  e.waitUntil((async function(){
    /* 只有确认新 CACHE 里「页面 + 它引用的全部资源」都齐了，才清旧缓存。
       任何缺失都保留旧缓存不动，绝不删空。 */
    let ok = false;
    try{
      const c = await caches.open(CACHE);
      const page = await c.match(PAGE, {ignoreSearch:true});
      if(page){
        const html = await page.clone().text();
        const assets = parseAssets(html);
        const found = await Promise.all(assets.map(async function(u){
          try{ return !!(await c.match(u)); }catch(e){ return false; }
        }));
        ok = found.every(Boolean);
      }
    }catch(err){ ok = false; }
    if(ok){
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
  e.respondWith(serve(req));
});

/* 后台更新：页面 postMessage 请求 → SW 拉最新页面 + 资源（未变模块直接复用缓存）写缓存，
   全程回执真实进度。完成前页面保持当前内容，完成后由用户点刷新。 */
self.addEventListener('message', function(e){
  const d = e.data || {};
  /* 页面询问当前缓存里的页面版本：用于判断 SW 换代后页面本身是否已是新版，
     是就不必再弹「刷新即用」。 */
  if(d.type === 'HM_VER_QUERY'){
    (async function(){
      let ver = '';
      try{
        const c = await caches.open(CACHE);
        const p = await c.match(PAGE, {ignoreSearch:true});
        if(p){
          const html = await p.clone().text();
          const m = String(html).match(/HONMARU KEEPER (V[\d.]+)/);
          if(m) ver = m[1];
        }
      }catch(err){}
      let list = [];
      try{ list = await self.clients.matchAll({type:'window', includeUncontrolled:true}); }catch(err){}
      list.forEach(function(c){ try{ c.postMessage({type:'HM_CACHE_VER', ver:ver}); }catch(err){} });
    })();
    return;
  }
  if(d.type !== 'HM_FORCE_FETCH') return;
  const clients = self.clients;
  (async function(){
    let list = [];
    try{ list = await clients.matchAll({type:'window', includeUncontrolled:true}); }catch(err){}
    function post(msg){ list.forEach(function(c){ try{ c.postMessage(msg); }catch(err){} }); }
    try{
      post({type:'HM_FETCH_PROGRESS', pct:2});
      const cache = await caches.open(CACHE);
      const base = pageUrl();
      const ub = base + (base.indexOf('?') >= 0 ? '&' : '?') + '_swbust=' + Date.now();
      const res = await fetchT(ub, {cache:'reload'}, 30000);
      if(!res || !res.ok || res.type !== 'basic') throw new Error('fetch fail');
      /* 页面流式读取，进度占 2%–30% */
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
          if(total) post({type:'HM_FETCH_PROGRESS', pct: Math.max(2, Math.min(30, Math.round(got / total * 30)))});
        }
        fresh += dec.decode();
      }else{
        fresh = await res.text();
      }
      /* 资源：同内容哈希已在缓存里的跳过，只下改动的；进度占 32%–98% */
      const assets = parseAssets(fresh);
      let done = 0;
      const fetched = {};
      post({type:'HM_FETCH_PROGRESS', pct:32});
      await Promise.all(assets.map(async function(u){
        let hit = null;
        try{ hit = await cache.match(u); }catch(e){}
        if(!hit){
          const rr = await fetchT(u, {}, 30000);
          if(!rr || !rr.ok || rr.type !== 'basic') throw new Error('asset fail');
          fetched[u] = rr.clone();
        }
        done++;
        post({type:'HM_FETCH_PROGRESS', pct: 32 + Math.round(done / Math.max(1, assets.length) * 66)});
      }));
      post({type:'HM_FETCH_PROGRESS', pct:98});
      /* 全部齐了再写入：先资源（并行）、最后页面；顺手清掉旧版本条目 */
      await Promise.all(Object.keys(fetched).map(function(u){ return cache.put(u, fetched[u]); }));
      await cache.put(PAGE, new Response(fresh, {headers:{'Content-Type':'text/html; charset=utf-8'}}));
      await pruneCache(cache, assets);
      const m = String(fresh).match(/HONMARU KEEPER V[\d.]+/);
      const ver = m ? m[0].replace('HONMARU KEEPER ', '') : '';
      post({type:'HM_FETCH_PROGRESS', pct:100});
      /* changed 交给页面判断：页面用自己正在显示的版本对比 ver */
      post({type:'HM_FORCE_DONE', ver:ver});
    }catch(err){
      post({type:'HM_FORCE_FAIL'});
    }
  })();
});

async function serve(req){
  const cache = await caches.open(CACHE);
  const isPage = req.mode === 'navigate';

  if(isPage){
    /* 独立子页面（如 yusankai.html）不走首页缓存，按自身 URL 精确缓存/取网络 */
    const pagePath = new URL(PAGE, self.location.href).pathname;
    const reqPath = new URL(req.url).pathname;
    if(reqPath !== pagePath && reqPath !== pagePath.replace(/\/+$/, '') + '/index.html'){
      let sub = null;
      try{ sub = await cache.match(req); }catch(err){}
      if(sub) return sub;
      try{
        const res = await fetch(req);
        if(res && res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
      }catch(err){
        return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
          {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
      }
    }
    let hit = null;
    try{ hit = await cache.match(PAGE, {ignoreSearch:true}); }catch(err){}

    /* 强制更新专用：导航带 hmforce= 参数时忽略缓存直接走网络拉最新版，并写回缓存。
       顺手把页面引用的资源也补进缓存（已有同哈希的跳过）。 */
    if(/[?&]hmforce=/.test(req.url)){
      try{
        const res = await fetch(req, {cache:'reload'});
        if(res && res.ok && res.type === 'basic'){
          const html = await res.clone().text();
          await cache.put(PAGE, new Response(html, {headers:{'Content-Type':'text/html; charset=utf-8'}}));
          try{
            const assets = parseAssets(html);
            await Promise.all(assets.map(async function(u){
              let has = null;
              try{ has = await cache.match(u); }catch(e){}
              if(has) return;
              try{
                const r = await fetch(u);
                if(r && r.ok && r.type === 'basic') await cache.put(u, r.clone());
              }catch(e){}
            }));
          }catch(e){}
          return res;
        }
        return res;
      }catch(err){
        if(hit) return hit;
        return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
          {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
      }
    }

    /* 纯缓存优先：命中直接返回，零后台下载，秒开 */
    if(hit) return hit;
    try{
      const res = await fetch(req);
      if(res && res.ok && res.type === 'basic') cache.put(PAGE, res.clone());
      return res;
    }catch(err){
      return new Response('现在打不开，也没有本地缓存。等网络恢复后再试。',
        {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  }

  /* 资源（css/js）：按完整 URL（含 ?h= 内容哈希）精确匹配 */
  let hit = null;
  try{ hit = await cache.match(req); }catch(err){}
  if(hit) return hit;
  try{
    const res = await fetch(req);
    if(res && res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  }catch(err){
    try{
      const dec = await cache.match(req, {ignoreSearch:true});
      if(dec) return dec;
    }catch(e){}
    return new Response('资源加载失败，请检查网络。',
      {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
  }
}
