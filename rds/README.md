# @changmen/db

物理目录为仓库根 `rds/`，与前端 `client/`、后端 `server/` 分离。公开包名保持不变；SQL 维护独立于应用发布执行。

PostgreSQL / RDS **数据层唯一入口**。业务代码只 `import` 本包，不直连 `rds/*_store.js`。

## 使用方

| 包 | 典型用途 |
|----|----------|
| `server/backend` | `Client_*` / `API_*` 读写 orders、profiles、platform_* |
| `server/match/matcher` | `client_matches` 合并写入 |
| `server/collectors/*` | `writePlatformMatches`、PM sport 列 |
| `server/value-bet` | 订单与赔率查询 |
| 运维脚本 | `ensurePgPoolReady`、`getPgPool` |

## 目录

[changmen 扩展] `collector_contracts.d.ts` 维护现有 JS facade 中采集器使用的接口子集，由采集器显式引用。比分及历史价结构复用 `@changmen/api-contract`；这份声明不代表整个 DB 包已迁移为 TypeScript。

| 路径 | 内容 |
|------|------|
| `index.js` | 对外 API（re-export impl + 工具） |
| `impl_rds.js` | RDS facade |
| `rds/*_store.js` | 分表 store（orders、auth、client_matches、platform_*…） |
| `pg_pool.js` / `resolve_database_url.js` | 连接池与 URL 解析 |
| `runtime_schema.js` | 只读运行结构观察、指纹、请求合并与缓存 |
| `admin_maintenance.js` | 管理报表的三条只读查询；backend 通过公开子入口读取原始结果并完成报表组装 |
| `maintenance/profile_repairs.js` | 三份历史账号修复脚本的数据操作；公开接口不暴露连接池，SQL 留在数据层，后台保留日志、参数与缓存刷新 |
| `maintenance/` | 结构检查、初始化编排、观察表维护、目标迁移、结构统一及持久备份，以及对应维护测试；backend 旧入口已退役 |
| `maintenance/legacy/` | 从 backend 分两批迁入的 140 个数据库诊断/迁移/事故修复/归档脚本；保留原执行参数与默认行为及已核对的历史资源位置 |
| `order_link_filter.js` | LinkID / 套利链过滤 |
| `assets/migrations/` | 44 个有效迁移 SQL 的主文件；历史 SQL 内容/checksum 不变 |
| `assets/schema-baseline.json` | 结构核验基线主文件 |
| `maintenance/assets.mjs` | 维护代码统一按自身包位置读取资产，不回退 backend 路径 |
| `assets/archive/` | 不参与有效迁移的历史 SQL；目前保留已退役的 `002_prune_pg_cron.sql` |

[changmen 扩展] 队伍存取直接使用 `@changmen/match-identity`，不再引用 server/match 实现；身份领域包已直接声明。维护逻辑、SQL、结构基线与维护测试均归本包，backend 原有 44 份资产副本和 7 个维护入口已删除，初始化、只读核验及显式维护语义保持不变。批次记录见 [源码隔离记录](../docs/SOURCE_FILE_ISOLATION_20261017.md)。

`check-rds-schema.mjs` 与 `apply-rds-schema.mjs` 位于本包 `maintenance/`，可直接执行；backend npm 命令直接执行此处文件。默认命令只读，只有显式 `--initialize` 可初始化空库，已有业务表仍拒绝初始化。导入这些模块不加载 `.env` 或打开连接。

[changmen 扩展] SQL 和结构基线现由本包 `assets/` 提供。在只有 DB/shared/storage、没有 `server/backend` 或浏览器依赖的干净安装中，已验证资产读取、只读核验、显式初始化、拒绝重放、观察表维护及结构统一检查。独立命令通过环境变量提供数据库配置，原 backend 宿主的配置加载与错误提示保持兼容；这不是生产发布或任意 npm 目录布局认证。

44 个有效 SQL 与基线 JSON 共 45 份主资产，既有迁移保留原历史 checksum，旧 backend 副本不得恢复。仓库根执行只读文件核验：

```text
node scripts/verification/rds-assets.mjs --check
```

`--check` 核验完整主资产、历史 checksum 和旧资产缺席，不写文件、不连接数据库；原 `--sync` 生成功能已退役。`002_prune_pg_cron.sql` 原字节归档，不进入有效迁移清单。固定旧消费者的 Git 历史快照与 551 项 FOK 清单保留，按显式历史取证命令执行；日常验证按改动范围选择。

结构专项脚本统一位于 `maintenance/`：`apply-sport-matcher-033.mjs`、`verify-team-provider-ids.mjs`、`apply-client-certificate-schema.mjs`、`check-migration-tables.mjs`。两个 apply 命令只在显式维护时执行；表引用检查 `node rds/maintenance/check-migration-tables.mjs` 只读源码和 SQL，不连接数据库。旧 backend 路径已删除。

## 环境变量

`DATABASE_URL` 或 `DATABASE_URL_PUBLIC` / `DATABASE_URL_INTERNAL` 由宿主环境提供；原 backend 宿主仍兼容 `server/backend/.env`。独立维护验证通过环境注入，不复制凭据文件。

本地 JSON / esport 凭证路径见 [`@changmen/storage`](../server/storage/README.md)，非本包职责。

相关：[server/README.md](../server/README.md) · [docs/DATA_STORAGE.md](../docs/DATA_STORAGE.md) · [workspace 总览](../docs/WORKSPACE_LAYOUT.md)

### 跨部门只读授权

已有库通过显式迁移流程执行 `047_team_view_permissions.sql`，再发布服务。迁移按登录名和部门名称匹配（忽略大小写），只对唯一匹配的现有账号和部门写入授权。缺失或重名时不授予权限。空库后续创建账号时请在用户管理的“只读部门”中配置。不要手动重复执行初始化 SQL，以免重新授予已经撤销的权限。

发布后核对 GB14 对应 CW，GB12 对应 CW 和 KK。原有角色和所属部门不变。若账号已是管理员或是目标部门的团队长，既有管理权不会被只读授权覆盖。接收授权的用户刷新页面更新菜单，后端按每次查询重新读取授权。

```sql
SELECT u.user_name, u.role, u.is_admin, own.name AS own_department, t.name AS read_department
FROM users u
LEFT JOIN teams own ON own.id = u.team_id
LEFT JOIN user_team_view_permissions v ON v.user_id = u.id
LEFT JOIN teams t ON t.id = v.team_id
WHERE lower(u.user_name) IN ('gb14', 'gb12')
ORDER BY 1, 5;
```
