<script setup lang="ts">
import type { AdminBlackMoneyPage, AdminBlackMoneyRow, TeamRow } from "@/api/admin";
import type { AdminUserRow } from "@/types/admin";
import { formatDate, formatOrderTime } from "@changmen/client-core/shared/format";
import { computed, onMounted, reactive, ref } from "vue";
import { getAdminBlackMoney, getAdminUsers, getTeams } from "@/api/admin";
import MoneyEvidenceDialog from "@/components/account/MoneyEvidenceDialog.vue";
import AdminLayout from "@/components/admin/AdminLayout.vue";
import { useUserStore } from "@/stores/userStore";
import { ALL_PLATFORMS } from "@/types/userConfig";

const userStore = useUserStore();
const now = new Date();
const month = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
const filters = reactive({ teamId: "", userId: "", provider: "", keyword: "" });
const users = ref<AdminUserRow[]>([]);
const teams = ref<TeamRow[]>([]);
const result = ref<AdminBlackMoneyPage | null>(null);
const loading = ref(false);
const evidenceLogId = ref<number | null>(null);
const error = ref("");
const optionsError = ref("");
const pageIndex = ref(1);
const pageSize = ref(20);
let sequence = 0;
let appliedFilters: Record<string, unknown> = {};

const optionsReady = ref(false);
const groupMode = ref<"user" | "account" | "list">("user");
const canSelectTeam = computed(() => userStore.isAdmin || userStore.hasTeamViews);
const teamTabs = computed(() => {
  const tabs = teams.value.map(({ id, name }) => ({ id, name }));
  if (userStore.isAdmin)
    tabs.push({ id: "__none__", name: "未分组" });
  return tabs;
});

function accountLabel(row: AdminBlackMoneyRow) {
  return `${row.playerName || "账号已移除"} #${row.playerId}`;
}

const groups = computed(() => {
  const columns = new Map<string, { title: string; rows: AdminBlackMoneyRow[] }>();
  const byAccount = groupMode.value === "account";
  for (const row of result.value?.list ?? []) {
    const key = byAccount ? `${row.userId}:${row.playerId}` : row.userId;
    let column = columns.get(key);
    if (!column) {
      const title = byAccount ? accountLabel(row) : row.userName || row.userId;
      column = { title, rows: [] };
      columns.set(key, column);
    }
    column.rows.push(row);
  }
  return columns;
});

const userOptions = computed(() => users.value
  .filter(u => !filters.teamId || (filters.teamId === "__none__" ? !u.teamId : u.teamId === filters.teamId))
  .slice()
  .sort((a, b) => a.userName.localeCompare(b.userName, "zh-CN")));

function canViewEvidence(userId: string) {
  return userStore.isAdmin || users.value.some(u => u.id === userId && !u.readOnly);
}

function onTeamChange() {
  filters.userId = "";
  result.value = null;
  return search();
}

async function load() {
  const seq = ++sequence;
  loading.value = true;
  error.value = "";
  try {
    const data = await getAdminBlackMoney({ ...appliedFilters, pageIndex: pageIndex.value, pageSize: pageSize.value });
    if (seq === sequence)
      result.value = data;
  }
  catch (err) {
    if (seq === sequence) {
      result.value = null;
      error.value = err instanceof Error ? err.message : "查询失败";
    }
  }
  finally {
    if (seq === sequence)
      loading.value = false;
  }
}

function search() {
  appliedFilters = {
    ...filters,
    teamId: canSelectTeam.value ? filters.teamId : "",
    month: month.value,
  };
  pageIndex.value = 1;
  return load();
}

function changePage(page: number, size: number) {
  pageIndex.value = size !== pageSize.value ? 1 : page;
  pageSize.value = size;
  void load();
}

onMounted(async () => {
  const options = await Promise.allSettled([getAdminUsers(), canSelectTeam.value ? getTeams() : Promise.resolve([])]);
  if (options[0].status === "fulfilled")
    users.value = options[0].value;
  if (options[1].status === "fulfilled")
    teams.value = options[1].value;
  if (options.some(item => item.status === "rejected"))
    optionsError.value = "部分筛选选项加载失败，请刷新页面重试；仍可查询记录。";
  filters.teamId = teams.value[0]?.id ?? "";
  optionsReady.value = true;
  await search();
});
</script>

<template>
  <AdminLayout title="黑钱记录" subtitle="查询用户登记的「被黑」资金记录，按原币种汇总">
    <section v-if="!optionsReady" class="admin-card admin-card__empty">
      正在加载筛选选项…
    </section>
    <section v-else class="admin-card">
      <el-tabs v-if="canSelectTeam" v-model="filters.teamId" class="team-tabs" @tab-change="onTeamChange">
        <el-tab-pane v-for="team in teamTabs" :key="team.id" :label="team.name" :name="team.id" />
        <el-tab-pane label="全部团队" name="" />
      </el-tabs>
      <div class="admin-card__toolbar">
        <div class="admin-card__toolbar-left">
          <span class="admin-card__toolbar-label">查询月份</span>
          <el-date-picker v-model="month" type="month" value-format="YYYY-MM" format="YYYY年MM月" placeholder="选择月份" aria-label="查询月份" :clearable="false" size="small" style="width: 160px" @change="search" />
          <el-radio-group v-model="groupMode" size="small" aria-label="显示方式">
            <el-radio-button value="user">
              按用户
            </el-radio-button>
            <el-radio-button value="account">
              按操盘账号
            </el-radio-button>
            <el-radio-button value="list">
              明细列表
            </el-radio-button>
          </el-radio-group>
          <el-select v-model="filters.userId" clearable filterable placeholder="全部用户" aria-label="用户" size="small" style="width: 150px">
            <el-option v-for="u in userOptions" :key="u.id" :label="u.userName" :value="u.id" />
          </el-select>
          <el-select v-model="filters.provider" clearable filterable placeholder="全部平台" aria-label="平台" size="small" style="width: 150px">
            <el-option v-for="provider in ALL_PLATFORMS" :key="provider" :label="provider" :value="provider" />
          </el-select>
          <el-input v-model="filters.keyword" clearable maxlength="200" placeholder="用户 / 账号 / 备注 / 账号ID" aria-label="关键词" size="small" style="width: 240px" @keyup.enter="search" />
        </div>
        <div class="admin-card__toolbar-right">
          <el-button type="primary" size="small" :loading="loading" @click="search">
            查询
          </el-button>
        </div>
      </div>
      <div v-loading="loading" class="admin-card__body">
        <p v-if="optionsError" class="filter-warning">
          {{ optionsError }}
        </p>
        <p v-if="error" class="admin-card__empty admin-card__empty--error" role="alert">
          {{ error }}
        </p>
        <template v-else>
          <div class="black-money-summary" aria-live="polite">
            <span>共 {{ result?.total ?? 0 }} 条记录</span>
            <span v-for="total in result?.totals ?? []" :key="total.currency">{{ total.currency }} {{ Number(total.money).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) }}</span>
          </div>
          <template v-if="groupMode !== 'list'">
            <p v-if="!groups.size" class="admin-card__empty">
              暂无被黑记录
            </p>
            <div v-else :key="groupMode" class="money-columns">
              <section v-for="[key, group] in groups" :key="key" class="money-column">
                <header>
                  <strong>{{ group.title }}</strong>
                  <span>{{ (result?.total ?? 0) > pageSize ? '本页 ' : '' }}{{ group.rows.length }} 条</span>
                </header>
                <article v-for="row in group.rows" :key="row.id">
                  <div class="money-line">
                    <strong>{{ groupMode === 'user' ? accountLabel(row) : row.userName || row.userId }}</strong>
                    <b>{{ row.currency }} {{ row.money.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) }}</b>
                  </div>
                  <div>{{ row.provider }} {{ row.platformName }}</div>
                  <div>账号余额 {{ row.accountBalance == null ? '—' : `${row.accountCurrency} ${row.accountBalance.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}` }}</div>
                  <div v-if="row.balanceUpdatedAt">
                    余额更新 {{ formatOrderTime(row.balanceUpdatedAt) }}
                  </div>
                  <p v-if="row.description">
                    {{ row.description }}
                  </p>
                  <div class="money-line">
                    <span>#{{ row.id }} · {{ formatDate(row.createAt) }}</span>
                    <el-button v-if="canViewEvidence(row.userId)" link type="primary" size="small" @click="evidenceLogId = row.id">
                      查看截图
                    </el-button>
                  </div>
                </article>
              </section>
            </div>
          </template>
          <el-table v-else :data="result?.list ?? []" border size="small" empty-text="暂无被黑记录" row-key="id" style="width: 100%">
            <el-table-column prop="id" label="记录ID" width="90" />
            <el-table-column prop="userName" label="用户" min-width="110" />
            <el-table-column prop="provider" label="平台" min-width="110" />
            <el-table-column prop="platformName" label="平台名称" min-width="110" />
            <el-table-column prop="playerName" label="账号" min-width="130">
              <template #default="{ row }">
                {{ row.playerName || '账号已移除' }}
              </template>
            </el-table-column>
            <el-table-column prop="playerId" label="账号ID" width="90" />
            <el-table-column prop="accountBalance" label="账号余额" min-width="130" align="right">
              <template #default="{ row }">
                {{ row.accountBalance == null ? '—' : `${row.accountCurrency} ${row.accountBalance.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}` }}
              </template>
            </el-table-column>
            <el-table-column prop="balanceUpdatedAt" label="余额最后更新时间" width="175">
              <template #default="{ row }">
                {{ formatOrderTime(row.balanceUpdatedAt) || '—' }}
              </template>
            </el-table-column>
            <el-table-column label="被黑金额" min-width="130" align="right">
              <template #default="{ row }">
                {{ row.currency }} {{ row.money.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) }}
              </template>
            </el-table-column>
            <el-table-column label="登记时间" width="170">
              <template #default="{ row }">
                {{ formatDate(row.createAt) }}
              </template>
            </el-table-column>
            <el-table-column prop="description" label="备注" min-width="220" />
            <el-table-column label="证据" width="100">
              <template #default="{ row }">
                <el-button v-if="canViewEvidence(row.userId)" link type="primary" @click="evidenceLogId = row.id">
                  查看截图
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination class="black-money-pagination" :current-page="pageIndex" :page-size="pageSize" :page-sizes="[20, 50, 100, 200]" :total="result?.total ?? 0" layout="total, sizes, prev, pager, next" @change="changePage" />
        </template>
      </div>
    </section>
  </AdminLayout>
  <MoneyEvidenceDialog :log-id="evidenceLogId" admin @close="evidenceLogId = null" />
</template>

<style scoped>
.team-tabs { padding: 0 16px; }
.team-tabs :deep(.el-tabs__header) { margin-bottom: 0; }
.team-tabs :deep(.el-tabs__item) { height: 44px; font-weight: 600; }
.team-tabs :deep(.el-tabs__content) { display: none; }
.money-columns { display: flex; gap: 12px; align-items: flex-start; overflow-x: auto; padding-bottom: 8px; }
.money-column { flex: 0 0 min(340px, 100%); min-width: 0; box-sizing: border-box; border: 1px solid var(--el-border-color); border-radius: 6px; overflow-wrap: anywhere; }
.money-column header, .money-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.money-column header { padding: 10px 12px; background: var(--el-fill-color-light); }
.money-column header span, .money-line b { white-space: nowrap; }
.money-column article { padding: 12px; border-top: 1px solid var(--el-border-color-lighter); font-size: 12px; line-height: 1.8; color: var(--el-text-color-secondary); }
.money-column p { margin: 4px 0; white-space: pre-wrap; color: var(--el-text-color-regular); }
.money-line strong { font-size: 14px; color: var(--el-text-color-primary); }
.money-line b { color: var(--el-color-danger); font-size: 14px; }

.black-money-summary { display: flex; flex-wrap: wrap; gap: 20px; margin-bottom: 16px; }
.black-money-pagination { margin-top: 16px; justify-content: flex-end; flex-wrap: wrap; }
.filter-warning { color: var(--el-color-warning); margin: 0 0 12px; }
</style>
