<script setup lang="ts">
import type { PlatformId } from "@/types/esport";
import { betPlatformIds } from "@changmen/venue-browser/adapter/registry";
import { ElMessage } from "element-plus";
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import PlatformIcon from "@/components/platform/PlatformIcon.vue";
import PmBookSettings from "./PmBookSettings.vue";
import {
  normalizeValueBetSoftPlatforms,
  VALUE_BET_SOFT_CANDIDATES,
} from "@/extensions/valueBet/evConfig";
import { useUserStore } from "@/stores/userStore";
import {
  ARB_FAIL_AUTO_SELL_AVAILABLE,
  createDefaultValueBetSoftPlatforms,
  isArbAllowedPlatformOn,
  normalizeArbAllowedPlatforms,
  toggleArbAllowedPlatform,
} from "@/types/extensionPrefs";

const user = useUserStore();
const { extensionPrefs } = storeToRefs(user);
const saving = ref(false);
const arbFailAutoSellAvailable = ARB_FAIL_AUTO_SELL_AVAILABLE;
const evSoftPlatformOptions = VALUE_BET_SOFT_CANDIDATES;
const arbPlatformOptions = betPlatformIds();

// 与界面 Tab 同款：热更新 / 旧内存态缺字段时补齐
if (!Array.isArray(extensionPrefs.value.valueBetSoftPlatforms)) {
  extensionPrefs.value.valueBetSoftPlatforms = createDefaultValueBetSoftPlatforms();
}
else {
  extensionPrefs.value.valueBetSoftPlatforms = normalizeValueBetSoftPlatforms(
    extensionPrefs.value.valueBetSoftPlatforms,
  );
}
if (extensionPrefs.value.arbAllowedPlatforms === undefined) {
  extensionPrefs.value.arbAllowedPlatforms = null;
}
else {
  extensionPrefs.value.arbAllowedPlatforms = normalizeArbAllowedPlatforms(
    extensionPrefs.value.arbAllowedPlatforms,
  );
}
extensionPrefs.value.arbExecutionMode ??= "normal";
extensionPrefs.value.pmRayNoHedge ??= false;
extensionPrefs.value.obSingleBetMoney ??= 0;
extensionPrefs.value.lowOddsSingleHigherCProbabilityOnly ??= false;
extensionPrefs.value.singleLeg9999MaxPerMap ??= 1;
extensionPrefs.value.singleLeg9999Makeup ??= false;
extensionPrefs.value.lowOddsSingleMakeup ??= false;
extensionPrefs.value.singleLeg9999HigherCProbabilityOnly ??= false;
extensionPrefs.value.pmFokPreflightMode ??= "legacy";
if (!extensionPrefs.value.rayLateRejectAutoMakeup) {
  extensionPrefs.value.rayLateRejectAutoMakeup = {
    enabled: false,
  };
}

const arbFailAutoSellTip = computed(() =>
  arbFailAutoSellAvailable
    ? "开：双边套利中 PM/PF 腿已成交、对侧拒单且未能补单（或补单随后放弃）时，自动市价卖掉该预测市场腿。默认关闭；不做止盈，仅风控减仓。9999 单边不触发。"
    : "暂不可开启（与补单 prune 叠加有误卖敞口风险，验证后再放开）。功能保留，开关锁定为关。",
);

function isEvSoftOn(platform: PlatformId): boolean {
  return extensionPrefs.value.valueBetSoftPlatforms.includes(platform);
}

function toggleEvSoft(platform: PlatformId) {
  const cur = extensionPrefs.value.valueBetSoftPlatforms;
  const sharp = extensionPrefs.value.valueBet?.sharp;
  if (cur.includes(platform)) {
    const remaining = cur.filter(p => p !== platform);
    if (remaining.length === 0)
      return;
    if (sharp && remaining.every(p => p === sharp))
      return;
    extensionPrefs.value.valueBetSoftPlatforms = normalizeValueBetSoftPlatforms(remaining);
    return;
  }
  extensionPrefs.value.valueBetSoftPlatforms = normalizeValueBetSoftPlatforms([...cur, platform]);
}

function isArbAllowedOn(platform: PlatformId): boolean {
  return isArbAllowedPlatformOn(extensionPrefs.value.arbAllowedPlatforms, platform);
}

function toggleArbAllowed(platform: PlatformId) {
  extensionPrefs.value.arbAllowedPlatforms = toggleArbAllowedPlatform(
    extensionPrefs.value.arbAllowedPlatforms,
    platform,
    arbPlatformOptions,
  );
}

async function save() {
  saving.value = true;
  try {
    await user.saveExtensionPrefs();
    ElMessage.success("保存成功");
  }
  catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "保存失败");
  }
  finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="extensions-tab">
    <section class="extensions-tab__panel execution-mode">
      <div class="execution-mode__header">
        <div>
          <h3 class="extensions-tab__heading">对冲下注模式</h3>
          <p class="execution-mode__subtitle">套利触发后，选择双腿或单腿提交</p>
        </div>
        <el-radio-group v-model="extensionPrefs.arbExecutionMode" aria-label="对冲下注模式">
          <el-radio-button value="normal">普通模式</el-radio-button>
          <el-radio-button value="lowOddsSingle">LOS</el-radio-button>
          <el-radio-button value="obSingle">含 OB 仅下 OB</el-radio-button>
        </el-radio-group>
      </div>
      <div v-if="extensionPrefs.arbExecutionMode === 'lowOddsSingle'" class="execution-mode__details">
        <div class="execution-mode__intro">
          <span class="execution-mode__name">Low Odds Single</span>
          <div class="execution-mode__rules" aria-label="LOS 提交规则">
            <span>双腿预检</span><span>只下低赔腿</span><span>每盘口 1 次</span><span>{{ extensionPrefs.lowOddsSingleMakeup ? '成交后按上下沿补单' : '不补单' }}</span>
          </div>
        </div>
        <div class="execution-mode__filter">
          <div>
            <span class="execution-mode__filter-label">仅下 C 行高胜率方</span>
            <p class="execution-mode__filter-desc">低赔腿与 C 行高胜率方向一致才提交，否则跳过。</p>
            <p id="los-c-filter-help" class="execution-mode__filter-note">参考当前盘口 C 行的赛前胜率；数据缺失或胜率相同时跳过。</p>
          </div>
          <el-switch
            v-model="extensionPrefs.lowOddsSingleHigherCProbabilityOnly"
            aria-label="LOS 仅下C行高胜率方"
            aria-describedby="los-c-filter-help"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
        </div>
        <details class="execution-mode__more">
          <summary>更多规则</summary>
          <p>金额沿用原计划，两腿赔率相同时跳过。被 C 行筛选跳过不消耗盘口次数。</p>
          <p>盘口次数按当前浏览器及用户保留，刷新不重置，不跨设备共享。LOS 暂不与 PM GTC 或 9999 单边组合。</p>
        </details>
      </div>
      <div v-else-if="extensionPrefs.arbExecutionMode === 'obSingle'" class="execution-mode__details">
        <div class="execution-mode__intro">
          <span class="execution-mode__name">含 OB 仅下 OB</span>
          <div class="execution-mode__rules" aria-label="OB 单边提交规则">
            <span>双腿预检</span><span>只下 OB</span><span>不补单</span>
          </div>
        </div>
        <p>选中的套利组合包含 OB 时，两腿预检通过后仅提交 OB，对冲腿按配置跳过。不含 OB 时按普通模式执行。</p>
        <el-form label-position="left" label-width="100px" aria-label="仅下 OB 金额配置">
          <el-form-item label="买入金额">
            <el-input-number v-model="extensionPrefs.obSingleBetMoney" :min="0" :step="10" :precision="2" controls-position="right" class="extensions-tab__num" aria-label="仅下OB买入金额" />
            <span class="extensions-tab__unit">元；0 = 沿用参数配置的买入金额</span>
          </el-form-item>
        </el-form>
        <p>沿用参数配置的金额模式，按两边赔率分配，OB 使用本腿金额；随机买入开启时优先使用随机区间。高利润加仓、账号比例及取整仍生效。</p>
        <p>下注次数和间隔沿用现有设置，不套用 LOS 的每盘口一次和 C 行筛选。</p>
        <p>这是套利信号触发的 OB 单边下注，存在单边敞口。含 OB 时不与 9999 单边组合，两腿均须有可用账号。</p>
      </div>
      <p v-else class="execution-mode__normal-note">按原有下注设置执行。</p>
    </section>
    <section class="extensions-tab__panel" aria-labelledby="arb-pair-filter-heading">
      <h3 id="arb-pair-filter-heading" class="extensions-tab__heading">对冲组合</h3>
      <el-form label-position="left" label-width="190px">
        <el-form-item label="PM 和 RAY 不对冲">
          <el-switch
            v-model="extensionPrefs.pmRayNoHedge"
            aria-label="PM 和 RAY 不对冲"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
        </el-form-item>
      </el-form>
      <p class="extensions-tab__section-desc">开启后，自动套利、连线和机会通知排除 PM 与 RAY 互相对冲；两者仍可与其它场馆配对。默认关闭，已有订单和补单继续处理。</p>
    </section>
    <section class="extensions-tab__panel" aria-labelledby="single-leg-makeup-heading">
      <h3 id="single-leg-makeup-heading" class="extensions-tab__heading">9999 / LOS 单边补单</h3>
      <el-form label-position="left" label-width="210px">
        <el-form-item label="9999 订单启用上下沿补单">
          <el-switch v-model="extensionPrefs.singleLeg9999Makeup" aria-label="9999 订单启用上下沿补单" inline-prompt active-text="开" inactive-text="关" />
        </el-form-item>
        <el-form-item label="LOS 订单启用上下沿补单">
          <el-switch v-model="extensionPrefs.lowOddsSingleMakeup" aria-label="LOS 订单启用上下沿补单" inline-prompt active-text="开" inactive-text="关" />
        </el-form-item>
      </el-form>
      <p class="extensions-tab__section-desc">对当前已加载及后续成交的订单，突破上下沿后逐笔交给现有补单队列。同盘口按顺序处理，不覆盖已有补单；金额、账号比例、确认和取消沿用原补单规则。参数位于「参数配置 → 补单配置」，客户端须保持在线。</p>
      <p v-if="(extensionPrefs.singleLeg9999Makeup || extensionPrefs.lowOddsSingleMakeup) && (!user.config.makeUp || !extensionPrefs.makeupOddsBand.enabled)" role="status">单边补单已暂停：请同时开启自动补单和补单上下沿。已提交订单仍继续确认。</p>
    </section>
    <section class="extensions-tab__panel single-leg-9999" aria-labelledby="single-leg-9999-heading">
      <h3 id="single-leg-9999-heading" class="extensions-tab__heading">9999 单边设置</h3>
      <p class="extensions-tab__section-desc">由账号买入比例 9999 触发。普通流程按账号比例生效；LOS 不叠加；含 OB 仅下 OB 模式下，含 OB 的组合不叠加，不含 OB 时按原规则执行。</p>
      <el-form label-position="left" label-width="158px" class="single-leg-9999__form" aria-label="9999 单边配置">

        <el-form-item>
          <template #label>
            <el-tooltip
              placement="top"
              :show-after="200"
              popper-class="extensions-tab-tip"
              content="开：9999 本侧参与预检（失败整笔不下，本侧仍不下单）。关：跳过预检，仅对侧下单。"
            >
              <span class="extensions-tab__tip-label">9999 单边预检</span>
            </el-tooltip>
          </template>
          <el-switch
            v-model="extensionPrefs.singleLeg9999Precheck"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
        </el-form-item>

        <el-form-item>
          <template #label>
            <el-tooltip
              placement="top"
              :show-after="200"
              popper-class="extensions-tab-tip"
              content="开：真下单腿用参数配置的正EV金额；预检腿仍用套利计划额。关：仍用套利拆分金额。"
            >
              <span class="extensions-tab__tip-label">9999 用正EV金额</span>
            </el-tooltip>
          </template>
          <el-switch
            v-model="extensionPrefs.singleLeg9999UseValueBetMoney"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
        </el-form-item>

        <el-form-item>
          <template #label>
            <el-tooltip
              placement="top"
              :show-after="200"
              popper-class="extensions-tab-tip"
              content="开：9999 真下单腿只允许当前盘口 C 行赛前概率较高的一方。C 行取 PM 登记开赛前 1 小时历史价格；无有效数据或概率相同时跳过，不消耗同图次数。默认关闭。"
            >
              <span class="extensions-tab__tip-label">9999 仅下C行高胜率方</span>
            </el-tooltip>
          </template>
          <el-switch
            v-model="extensionPrefs.singleLeg9999HigherCProbabilityOnly"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
        </el-form-item>

        <el-form-item>
          <template #label>
            <el-tooltip
              placement="top"
              :show-after="200"
              popper-class="extensions-tab-tip"
              content="同一比赛同一地图最多触发几笔 9999 单边真下单。默认 1 次；独立于 EV 自动下注次数。"
            >
              <span class="extensions-tab__tip-label">9999 同图次数</span>
            </el-tooltip>
          </template>
          <el-input-number
            v-model="extensionPrefs.singleLeg9999MaxPerMap"
            class="extensions-tab__num"
            :min="1"
            :max="20"
            :step="1"
            :precision="0"
            controls-position="right"
          />
          <span class="extensions-tab__unit">次</span>
        </el-form-item>
      </el-form>
    </section>
    <section class="extensions-tab__panel extensions-tab__venues">
      <h3 class="extensions-tab__heading">
        场馆参与
      </h3>

      <div class="venue-block">
        <div class="venue-block__head">
          <el-tooltip
            placement="top"
            :show-after="200"
            popper-class="extensions-tab-tip"
            content="哪些场馆参与 EV 下注。基准馆在界面 Tab，不会作为 EV 目标。至少保留一个。"
          >
            <span class="extensions-tab__tip-label">EV 软盘</span>
          </el-tooltip>
          <span class="venue-block__hint">点击切换</span>
        </div>
        <div class="venue-chips" role="group" aria-label="EV 下注场馆">
          <button
            v-for="p in evSoftPlatformOptions"
            :key="`ev-${p}`"
            type="button"
            class="venue-chip"
            :class="{ 'venue-chip--on': isEvSoftOn(p) }"
            :aria-pressed="isEvSoftOn(p)"
            @click="toggleEvSoft(p)"
          >
            <PlatformIcon :platform="p" />
            <span class="venue-chip__name">{{ p }}</span>
          </button>
        </div>
      </div>

      <div class="venue-block venue-block--arb">
        <div class="venue-block__head">
          <el-tooltip
            placement="top"
            :show-after="200"
            popper-class="extensions-tab-tip"
            content="哪些场馆参与自动套利。连线展示与补单不受影响。至少保留一个。"
          >
            <span class="extensions-tab__tip-label">自动套利</span>
          </el-tooltip>
          <span class="venue-block__hint">点击切换</span>
        </div>
        <div class="venue-chips" role="group" aria-label="自动套利场馆">
          <button
            v-for="p in arbPlatformOptions"
            :key="`arb-${p}`"
            type="button"
            class="venue-chip"
            :class="{ 'venue-chip--on': isArbAllowedOn(p) }"
            :aria-pressed="isArbAllowedOn(p)"
            @click="toggleArbAllowed(p)"
          >
            <PlatformIcon :platform="p" />
            <span class="venue-chip__name">{{ p }}</span>
          </button>
        </div>
      </div>
    </section>

    <section class="extensions-tab__panel">
      <div class="extensions-tab__section-head">
        <div>
          <h3 class="extensions-tab__heading">预检方式</h3>
          <p class="extensions-tab__section-desc">
            经典预检沿用现有检查流程；动态复核预检检查最新盘口的限价与足额深度，并保留锁盘和赛况复核。
            保存后对新的预检尝试生效，进行中的预检沿用原配置。
          </p>
        </div>
        <span class="extensions-tab__badge">changmen 扩展</span>
      </div>
      <el-form label-position="left" label-width="190px">
        <el-form-item label="预检方式">
          <el-radio-group v-model="extensionPrefs.pmFokPreflightMode" aria-label="预检方式">
            <el-radio-button value="legacy">经典预检（默认）</el-radio-button>
            <el-radio-button value="optimized">动态复核预检</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <PmBookSettings />
    </section>

    <section class="extensions-tab__panel extensions-tab__ray-reject">
      <div class="extensions-tab__section-head">
        <div>
          <h3 class="extensions-tab__heading">
            RAY 延迟拒单保护
          </h3>
          <p class="extensions-tab__section-desc">
            独立订单监控持续核对至终态；发现拒单后可交给现有补单策略处理。
          </p>
        </div>
        <span class="extensions-tab__badge">changmen 扩展</span>
      </div>

      <el-form label-position="left" label-width="190px">
        <el-form-item>
          <template #label>
            <el-tooltip
              placement="top"
              :show-after="200"
              popper-class="extensions-tab-tip"
              content="RAY 订单在原拒单检测结束后才变为拒单时，自动交给现有补单队列。补单金额、赔率、上下沿、账号选择和重试规则全部沿用参数配置；默认关闭。"
            >
              <span class="extensions-tab__tip-label">延迟拒单后自动补单</span>
            </el-tooltip>
          </template>
          <el-switch
            v-model="extensionPrefs.rayLateRejectAutoMakeup.enabled"
            :disabled="user.config.makeUp !== true"
            inline-prompt
            active-text="开"
            inactive-text="关"
          />
          <span class="extensions-tab__setting-note">沿用现有补单策略</span>
        </el-form-item>
      </el-form>

      <p v-if="user.config.makeUp !== true" class="extensions-tab__ray-warning">
        请先在参数配置中开启“自动补单”；订单监控仍会继续同步场馆状态。
      </p>
    </section>

    <div class="extensions-tab__cols">


      <div class="extensions-tab__panel">
        <el-form label-position="left" label-width="158px">
          <h3 class="extensions-tab__heading">
            高利润加仓
          </h3>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="implied 达阈值时两腿注码同乘；对冲比例不变。默认关闭。"
              >
                <span class="extensions-tab__tip-label">启用加仓</span>
              </el-tooltip>
            </template>
            <el-switch
              v-model="extensionPrefs.stakeScaleByProfit.enabled"
              inline-prompt
              active-text="开"
              inactive-text="关"
            />
          </el-form-item>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="1.05 = 利润 ≥ 5% 时触发加仓。"
              >
                <span class="extensions-tab__tip-label">利润阈值</span>
              </el-tooltip>
            </template>
            <el-input-number
              v-model="extensionPrefs.stakeScaleByProfit.minImplied"
              class="extensions-tab__num"
              :min="1.01"
              :max="2"
              :step="0.01"
              :precision="2"
              controls-position="right"
            />
          </el-form-item>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="例如 2 = 注码 ×2。"
              >
                <span class="extensions-tab__tip-label">金额倍数</span>
              </el-tooltip>
            </template>
            <el-input-number
              v-model="extensionPrefs.stakeScaleByProfit.multiplier"
              class="extensions-tab__num"
              :min="1.1"
              :max="10"
              :step="0.1"
              :precision="1"
              controls-position="right"
            />
          </el-form-item>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="开：触发加仓时，预检/下注按 Plan 金额换算，不乘账号比例系数。关：仍按账号比例配置缩放（默认）。"
              >
                <span class="extensions-tab__tip-label">加仓忽略账号比例</span>
              </el-tooltip>
            </template>
            <el-switch
              v-model="extensionPrefs.stakeScaleByProfit.skipAccountRateOnScale"
              inline-prompt
              active-text="开"
              inactive-text="关"
            />
          </el-form-item>

          <h3 class="extensions-tab__heading extensions-tab__heading--next">
            套利失败减仓
          </h3>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                :content="arbFailAutoSellTip"
              >
                <span class="extensions-tab__tip-label">自动卖 PM/PF</span>
              </el-tooltip>
            </template>
            <el-switch
              v-model="extensionPrefs.arbFailAutoSell.enabled"
              :disabled="!arbFailAutoSellAvailable"
              inline-prompt
              active-text="开"
              inactive-text="关"
            />
          </el-form-item>

          <h3 class="extensions-tab__heading extensions-tab__heading--next">
            提前锁利
          </h3>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="仅对「两边都是预测市场（PM/PF）」的未结套利生效：两边同时市价卖出，同卖净利 ≥ 锁定利润 × (1+额外%) 才触发。庄+预测市场不会触发（避免打单边）。默认关闭。"
              >
                <span class="extensions-tab__tip-label">启用提前锁利</span>
              </el-tooltip>
            </template>
            <el-switch
              v-model="extensionPrefs.arbEarlyLockSell.enabled"
              inline-prompt
              active-text="开"
              inactive-text="关"
            />
          </el-form-item>

          <el-form-item>
            <template #label>
              <el-tooltip
                placement="top"
                :show-after="200"
                popper-class="extensions-tab-tip"
                content="双边同卖净利相对锁定利润至少再多出的百分比。0 = 刚好 ≥ 锁定即两边同卖；10 = 至少多 10%。"
              >
                <span class="extensions-tab__tip-label">额外利润(%)</span>
              </el-tooltip>
            </template>
            <el-input-number
              v-model="extensionPrefs.arbEarlyLockSell.minExtraProfitPct"
              class="extensions-tab__num"
              :min="0"
              :max="500"
              :step="1"
              :precision="0"
              controls-position="right"
            />
          </el-form-item>
        </el-form>
      </div>
    </div>

    <div class="flex flex-center extensions-tab__save">
      <el-button type="primary" class="am-icon-save" size="large" :loading="saving" @click="save">
        &nbsp;保存
      </el-button>
    </div>
  </div>
</template>

<style scoped>
.extensions-tab {
  min-width: min(780px, 92vw);
}

.extensions-tab__panel.execution-mode,
.extensions-tab__panel.single-leg-9999 {
  margin-bottom: 16px;
  padding: 18px 20px;
}

.execution-mode__header,
.execution-mode__intro,
.execution-mode__filter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.execution-mode__header .extensions-tab__heading { margin-bottom: 6px; }
.execution-mode__subtitle,
.execution-mode__normal-note,
.execution-mode__filter-desc,
.execution-mode__filter-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.execution-mode__normal-note { margin-top: 14px; }
.execution-mode__header :deep(.el-radio-button__inner) { min-width: 96px; }
.execution-mode__details {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.execution-mode__intro { flex-wrap: wrap; gap: 10px; }
.execution-mode__name { font-size: 13px; font-weight: 600; color: var(--el-text-color-primary); }
.execution-mode__rules { display: flex; flex-wrap: wrap; gap: 6px; }
.execution-mode__rules span {
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  font-size: 11px;
  color: var(--el-text-color-regular);
}
.execution-mode__filter {
  margin-top: 14px;
  padding: 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.execution-mode__filter :deep(.el-switch) { flex-shrink: 0; }
.execution-mode__filter-label { display: block; margin-bottom: 4px; font-size: 13px; font-weight: 500; }
.execution-mode__filter-note { margin-top: 3px; font-size: 11px; }
.execution-mode__more { margin-top: 12px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
.execution-mode__more summary { width: fit-content; cursor: pointer; }
.execution-mode__more p { margin: 6px 0 0; }

@media (max-width: 600px) {
  .execution-mode__header { align-items: flex-start; flex-direction: column; gap: 12px; }
  .extensions-tab__panel.execution-mode,
  .extensions-tab__panel.single-leg-9999 { padding: 16px; }
}


.single-leg-9999__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 24px;
  margin-top: 14px;
}

.extensions-tab__cols > .extensions-tab__panel:only-child {
  grid-column: 1 / -1;
}

.extensions-tab__venues {
  margin-bottom: 16px;
  padding-bottom: 14px;
}

.extensions-tab__ray-reject {
  margin: 16px 0;
  padding-bottom: 14px;
  border-color: color-mix(in srgb, var(--el-color-primary) 34%, var(--el-border-color-lighter));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--el-color-primary) 5%, var(--el-fill-color-blank)),
    var(--el-fill-color-blank)
  );
}

.extensions-tab__section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.extensions-tab__section-desc {
  margin: -4px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.extensions-tab__badge {
  flex: 0 0 auto;
  padding: 3px 8px;
  border: 1px solid var(--el-color-primary-light-5);
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  line-height: 16px;
}

.extensions-tab__setting-note {
  margin-left: 10px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.extensions-tab__ray-warning {
  margin: 0 0 0 190px;
  color: var(--el-color-warning);
  font-size: 12px;
  line-height: 1.5;
}

.extensions-tab__cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  align-items: start;
}

.extensions-tab__panel {
  margin: 0;
  padding: 14px 16px 6px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
  box-sizing: border-box;
}

.extensions-tab__heading {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--el-text-color-primary);
}

.extensions-tab__heading--next {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-extra-light);
}

.extensions-tab__tip-label {
  display: inline-block;
  max-width: 100%;
  cursor: help;
  border-bottom: 1px dashed var(--el-border-color);
  line-height: 1.3;
}

.extensions-tab__tip-label--muted {
  cursor: default;
  border-bottom: none;
  color: var(--el-text-color-secondary);
}

.venue-block {
  margin-top: 4px;
}

.venue-block--arb {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-extra-light);
}

.venue-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-bottom: 8px;
  min-height: 28px;
}

.venue-block__hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.venue-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.venue-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 5px 10px 5px 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
  transition: border-color 0.12s ease, background-color 0.12s ease, color 0.12s ease;
}

.venue-chip:hover {
  border-color: var(--el-color-primary-light-5);
}

.venue-chip--on {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.venue-chip :deep(.provider-icon) {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.venue-chip__name {
  font-weight: 500;
}

.extensions-tab__panel :deep(.el-form-item) {
  margin-bottom: 10px;
}

.extensions-tab__panel :deep(.el-form-item__label) {
  justify-content: flex-start;
  line-height: 32px;
  height: auto;
  padding-right: 12px;
  color: var(--el-text-color-regular);
}

.extensions-tab__panel :deep(.el-form-item__content) {
  justify-content: flex-start;
  min-width: 120px;
}

.extensions-tab__num {
  width: 120px;
}

.extensions-tab__unit {
  margin-left: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.extensions-tab__save {
  margin-top: 16px;
}

@media (max-width: 900px) {
  .extensions-tab {
    min-width: 0;
  }

  .extensions-tab__cols {
    grid-template-columns: 1fr;
  }

  .extensions-tab__ray-warning {
    margin-left: 0;
  }
}
</style>

<style>
.extensions-tab-tip {
  max-width: 360px;
  line-height: 1.5;
  white-space: normal;
}
</style>
