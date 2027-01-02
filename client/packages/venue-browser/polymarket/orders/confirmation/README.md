# PM 成交确认

这里回答原订单是否存在成交证据、POST/成交快照记录了多少金额；市场最终赛果和兑付由 `orders/history/orderMarketSettlement.ts` 等模块处理。

| 文件 | 职责 |
|---|---|
| `tradeLookup.ts` | 按当前账号、原 orderId、买卖方向及原有状态规则选择成交证据；唯一 BUY taker FAILED 仅在调用方明确开启时暴露 |
| `fillResolution.ts` | 完整 POST 微单位金额优先；缺少完整回执时核对累计成交；delayed SELL 沿用原重试次数和间隔 |
| `orderFillReader.ts` | 有成交 ID 时按 ID 精查（最多四并发）。字段省略、null 或空数组时按市场完整分页，精确匹配 maker/taker 原单号。分页未完成（上限 50 页）、原单变化或已确认份额不符时不返回金额 |
| `legOutcome.ts` | 沿用买入腿的结果编排、未知提交恢复、后台 Job、超时策略及供绑定的订单构造 |
| `marketDelay.ts` | 既有市场延迟参数读取与轮询选项 |
| `pmHeartbeat.ts` | 既有心跳管理 |
| `../facts/tradeReader.ts` | 同步和确认共用的成交读取；账号路由和签名仍交给 `pmGetTrades`，沿用五页上限 |
| `../facts/orderDisplayCurrency.ts` | 单独提供原有展示/保存阶段币种转换，不加载历史同步入口 |
| `../facts/orderFillTotals.ts` | 纯快照累计名义金额核对：原单、市场、资产、买卖方向、tradeId/bucket 去重、逐腿金额及总份额；不使用均价反推金额 |
| `../../fok/orderSettlement.ts` / `settlementJob.ts` | 既有 WS/REST 核验、撤单、延迟重试及后台 Job；本批只调整成交查询的依赖入口 |

`tradeLookup` 和 `fillResolution` 已通过 `@changmen/venue-browser/polymarket/orders/confirmation/...` 显式导出。原 `history/orders.ts` 中相同函数和常量继续导出同一实现，调用方接口保持一致；没有另一套版本兜底实现。

FOK 核验、买入腿确认、未知提交恢复和手动卖出直接引用确认模块。POST 合成订单与市场预检直接引用币种和赛果计算模块，不再经历史订单调度入口取得 helper。依赖边界测试递归检查相对路径、PM 包入口及动态 import，拒绝重新触达历史调度、已有订单加载、同步标记和市场后台读取。

严格读取失败或非列表响应继续抛错，不能伪装成“查无成交”；普通订单同步沿用非严格读取失败时的空列表行为。没有增加独立连接、缓存、订单写入、余额刷新或下单重发。

第六轮拆分保留了原有行为；第七轮累计金额修复后遵循以下契约：

- `CONFIRMED` / `MATCHED` / `MINED` / `RETRYING` 的既有状态筛选保持不变；不把这些标签都解释为链上最终确认。
- `tradeLookup` 的证据查询仍返回首个满足条件的快照，供原订单存在性和 FOK 证据判断使用。金额补查使用 `orderFillReader`，优先按关联 ID 精查。缺少 ID 时查该市场的全部成交页，只接受 `taker_order_id` 或 `maker_orders[].order_id` 与原单一致的记录。
- 通用金额 helper 仍优先读取有效 POST 回执；FOK 卖出财务记账另外核对实际净回款，见下文。POST 与 GET 的单位转换分别沿用原规则。
- delayed SELL 仍只在两次尝试之间等待，成功后立即停止。只有全部关联成交、资产/市场/方向、前后订单快照和总份额核对一致才返回累计金额；缺数据、错误响应、重复冲突、份额不符或查询中订单变化都继续待核实。
- 手动卖出不再用限价、买入价或 0.01 占位估算回款写账，也不把恢复日志中的单笔成交当作整单金额。部分 POST 回款不能和另一份未核实数量拼成完整成交。已有份额但金额未齐时返回 `pending`，沿用既有 closing 与自动续查，不生成盈亏 patch，不解除原卖单锁。
- FOK 的核验耗尽判定及主动撤单规则没有移植到 GTC；GTC 的部分成交、撤单后已成交份额和恢复状态仍由其原模块管理。

按 [Manage Orders](https://docs.polymarket.com/trading/manage-orders) 和 [Get trades](https://docs.polymarket.com/api-reference/trade/get-trades) 处理可选的 `associate_trades`。两条查询路径都要去重并复核原单的累计成交量。分页截断、证据冲突或原单数量变化时，留待下一次核对。

### 历史卖单恢复

订单列表加载后，Web 端从会话及原浏览器的提交日志恢复未完成的卖出。按用户、账号和钱包核对归属，对当前列表中没有的买单，按原买单号批量读取。若上次保存未收到回执，先从服务器核对原卖单号与卖出事件，已经入账的直接结束。恢复不重新提交卖出，也不根据相近的时间、市场或份额猜测买卖关联。

已知撮合的原卖单直接查询完整成交及钱包净回款。对历史流水优先查询首次成交前两分钟至末次成交后一小时，交易哈希未齐时再扩大范围。卖出事件优先使用 PM 的成交时间，其次使用原提交时间。若浏览器已丢失原买卖关联，单凭买单不能安全恢复。

通用金额 helper 的累计结果仍为 USDC 成交名义金额，不等于钱包净入账；金额接口原 lookback 参数位置保留，但补查已不依赖时间窗。

买卖手续费核对复用 `pmActivity` 中同一套 activity 解析、钱包/市场/资产匹配、交易哈希去重及原币金额汇总；买单原有入口仍调用 BUY 方向，卖单使用 SELL 方向。BUY 费用为实扣减名义金额，SELL 费用为名义金额减实收，不另查当前费率重算费用。

2026-11-15 起，FOK 卖出记账另经 `orderSellCash` 核对净回款：即使 POST 已给出完整金额，也必须按原单全部关联的 `CONFIRMED` 成交及交易哈希，核对 SELL activity 的钱包、市场、资产和逐交易份额，回款直接取 `usdc_size` 合计，不再次按费率扣费。净回款用于卖单回款、买单累计回款、卖出事件与已实现盈亏；显示成交价仍取撮合名义金额/份额。后续 CLOB 同步按已绑定卖单保存的原币成本及已实现盈亏保留回款，不能用毛成交额覆盖净回款。流水缺失、尚未确认、查询失败或同交易份额无法准确归属时保留原卖单 `pending` 并自动续查，不生成财务 patch，不解除锁或重发。卖出预估保持原口径。GTC 原有净回款核对流程保持独立。

直接测试包括 `adapter/polymarket/tests/orders/{tradeLookup,fillResolution,orderFillTotals,orderConfirmationBoundary}.test.ts` 和 `submission/pmManualSell.amounts.test.ts`；Web closing 测试验证金额待核实期间不保存、不释放锁、不重发，随后用同一原卖单的完整结果保存。新增源文件继续受冻结保护，原冻结清单与历史证据不修改。
