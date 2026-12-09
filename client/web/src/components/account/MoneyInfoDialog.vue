<script setup lang="ts">
import type { CurrencyCode } from "@/shared/currency";
import { isValidLossAmount } from "@changmen/shared/money_log_config";
import { ElMessage, ElMessageBox } from "element-plus";
import { computed, ref, watch } from "vue";
import { getMoneyLog, saveMoneyLogWithResult } from "@/api/esport";
import { getMoneyLogEvidence } from "@/api/moneyEvidence";
import { Currency, MONEY_CURRENCIES } from "@/shared/currency";

/** 对齐 A8 bundle `MoneyInfoView`（lDe） */
const props = defineProps<{
  open: boolean;
  playerId: number;
  logId?: number;
  mode?: "funding" | "loss";
}>();

const emit = defineEmits<{ close: []; saved: [accountDeleted: boolean] }>();
const isNewLoss = computed(() => !props.logId && form.value.Type === "Lose");
const saveLabel = computed(() => isNewLoss.value ? "账户被黑，删除账号" : "保存");

const typeLabels = computed(() => {
  const labels: Record<string, string> = {};
  if (props.mode === "loss") {
    labels.Lose = "被黑";
  }
  else {
    labels.Recharge = "充值";
    labels.Withdraw = "提现";
  }
  return labels;
});

const visible = ref(false);
const loading = ref(false);
const saving = ref(false);
const readingEvidence = ref(false);
const evidencePreview = ref("");
const storedEvidence = ref("");
const newEvidence = ref<string | undefined>();
let loadSequence = 0;
let selectionSequence = 0;

let form = ref({
  ID: 0,
  UserID: 0,
  PlayerID: 0,
  Currency: Currency.CNY as CurrencyCode,
  Type: "Recharge" as "Recharge" | "Withdraw" | "Lose",
  Money: 0 as number | string,
  Description: "",
  IsAuto: 0 as 0 | 1,
  CreateAt: Date.now(),
});

const isAutoSwitch = computed({
  get: () => form.value.IsAuto === 1,
  set: (v: boolean) => {
    form.value.IsAuto = v ? 1 : 0;
  },
});

const moneyInput = computed({
  get: () => form.value.Money,
  set: (value: string | number) => {
    const number = Number.parseFloat(String(value));
    form.value.Money = form.value.Type === "Lose" || Number.isNaN(number) ? value : number;
  },
});

const canSave = computed(() => (form.value.Type === "Lose" ? isValidLossAmount(form.value.Money) : !!form.value.Money)
  && !loading.value && !saving.value && !readingEvidence.value
  && (form.value.Type !== "Lose" || !!(newEvidence.value || storedEvidence.value)));

const createAtModel = computed({
  get: () => new Date(form.value.CreateAt),
  set: (v: Date) => {
    form.value.CreateAt = v?.getTime?.() ?? Date.now();
  },
});

watch(
  () => props.open,
  (open) => {
    visible.value = open;
  },
  { immediate: true },
);

watch(
  () => [props.open, props.logId, props.playerId, props.mode] as const,
  async ([open, logId, playerId]) => {
    const seq = ++loadSequence;
    ++selectionSequence;
    readingEvidence.value = false;
    if (!open) {
      loading.value = false;
      return;
    }
    evidencePreview.value = "";
    storedEvidence.value = "";
    newEvidence.value = undefined;
    loading.value = true;
    try {
      form.value.PlayerID = playerId;
      if (logId) {
        const row = await getMoneyLog(logId);
        if (seq !== loadSequence)
          return;
        if (!row) {
          ElMessage.error("记录不存在");
          visible.value = false;
          return;
        }
        form.value = {
          ID: row.ID ?? row.logId ?? logId,
          UserID: 0,
          PlayerID: playerId,
          Currency: (row.Currency ?? row.currency ?? Currency.CNY) as CurrencyCode,
          Type: (row.Type ?? row.type ?? "Recharge") as typeof form.value.Type,
          Money: Number(row.Money ?? row.money) || 0,
          Description: row.Description ?? row.description ?? row.Remark ?? "",
          IsAuto: (row.IsAuto ?? row.isAuto ?? 0) as 0 | 1,
          CreateAt: Number(row.CreateAt ?? row.createAt) || Date.now(),
        };
        if (form.value.Type === "Lose") {
          const evidence = await getMoneyLogEvidence(logId);
          if (seq !== loadSequence)
            return;
          storedEvidence.value = evidence || "";
          evidencePreview.value = storedEvidence.value;
        }
      }
      else {
        form.value = {
          ID: 0,
          UserID: 0,
          PlayerID: playerId,
          Currency: Currency.CNY,
          Type: props.mode === "loss" ? "Lose" : "Recharge",
          Money: 0,
          Description: "",
          IsAuto: 0,
          CreateAt: Date.now(),
        };
      }
    }
    catch (error) {
      if (seq === loadSequence) {
        ElMessage.error(error instanceof Error ? error.message : "加载资金记录失败");
        visible.value = false;
      }
    }
    finally {
      if (seq === loadSequence)
        loading.value = false;
    }
  },
  { immediate: true },
);

function onDescriptionChange() {
  const c = /\d+sec|\d+s$/i;
  if (
    form.value.Type === "Withdraw"
    && form.value.Description
    && c.test(form.value.Description)
  ) {
    form.value.IsAuto = 1;
  }
}

function onClosed() {
  emit("close");
}

function selectEvidence(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file)
    return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024) {
    ElMessage.error("请选择不超过1MB的 PNG、JPG 或 WebP 截图");
    return;
  }
  const seq = loadSequence;
  const selection = ++selectionSequence;
  readingEvidence.value = true;
  const reader = new FileReader();
  reader.onload = () => {
    if (seq !== loadSequence || selection !== selectionSequence)
      return;
    newEvidence.value = String(reader.result || "");
    evidencePreview.value = newEvidence.value;
    readingEvidence.value = false;
  };
  reader.onerror = () => {
    if (seq === loadSequence && selection === selectionSequence) {
      readingEvidence.value = false;
      ElMessage.error("截图读取失败，请重新选择");
    }
  };
  reader.readAsDataURL(file);
}

async function save() {
  if (!canSave.value)
    return;
  const sequence = loadSequence;
  const shouldDelete = isNewLoss.value;
  const payload = {
    logId: props.logId,
    playerId: props.playerId,
    type: form.value.Type,
    createAt: form.value.CreateAt,
    currency: form.value.Currency,
    description: form.value.Description,
    money: form.value.Money,
    isAuto: form.value.IsAuto === 1,
    evidenceDataUrl: form.value.Type === "Lose" ? newEvidence.value : undefined,
    ...(shouldDelete ? { deleteAccountAfterSave: true } : {}),
  };
  saving.value = true;
  try {
    if (shouldDelete) {
      try {
        await ElMessageBox.confirm("保存后账户将自动删除，是否确认账户被黑？", "账户被黑", {
          confirmButtonText: "确认保存并删除账户",
          cancelButtonText: "取消",
          type: "warning",
        });
      }
      catch { return; }
    }
    if (sequence !== loadSequence || !props.open)
      return;
    const result = await saveMoneyLogWithResult(payload);
    if (sequence !== loadSequence)
      return;
    if (result.saved) {
      if (shouldDelete && !result.accountDeleted)
        ElMessage.warning("记录已保存，但账号删除未获确认，请刷新账号列表核实");
      else
        ElMessage.success(result.accountDeleted ? "被黑记录已保存，账户已自动删除" : "保存成功");
      visible.value = false;
      emit("saved", result.accountDeleted);
      emit("close");
    }
  }
  finally { saving.value = false; }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="`${logId ? '编辑' : '添加'}${mode === 'loss' ? '被黑' : '充提'}记录`"
    width="480"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="!saving"
    @closed="onClosed"
  >
    <el-form :disabled="loading || saving">
      <el-row>
        <el-col :span="12">
          <el-form-item label="币种:">
            <el-radio-group v-model="form.Currency">
              <el-radio-button v-for="c in MONEY_CURRENCIES" :key="c" :label="c" :value="c">
                {{ c }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="类型:">
            <el-radio-group v-model="form.Type">
              <el-radio-button
                v-for="(label, key) in typeLabels"
                :key="key"
                :label="label"
                :value="key"
              >
                {{ label }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="金额:">
        <el-input v-model="moneyInput" class="money-item">
          <template #prepend>
            {{ typeLabels[form.Type] }} {{ form.Currency }}
          </template>
          <template #append>
            <el-date-picker
              v-model="createAtModel"
              type="datetime"
              placeholder="充提时间"
              style="width: 100%"
            />
          </template>
        </el-input>
      </el-form-item>

      <div class="flex flex-middle" style="gap: 10px">
        <el-form-item label="备注:" class="flex-1">
          <el-input v-model="form.Description" @change="onDescriptionChange" />
        </el-form-item>
        <el-form-item v-if="form.Type === 'Withdraw'" class="isAuto">
          <el-switch
            v-model="isAutoSwitch"
            size="large"
            inline-prompt
            active-text="秒出"
            inactive-text="秒出"
            style="--el-switch-on-color: #13ce66; --el-switch-off-color: #ccc"
          />
        </el-form-item>
      </div>

      <el-form-item v-if="form.Type === 'Lose'" label="账户黑钱截图:" required>
        <div class="money-evidence">
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="上传账户黑钱截图" :disabled="loading || saving" @change="selectEvidence">
          <p>必填，支持 PNG、JPG、WebP，单张不超过1MB。</p>
          <p v-if="logId && !evidencePreview">
            此历史记录尚无截图，保存前请补充。
          </p>
          <img v-if="evidencePreview" :src="evidencePreview" alt="待提交的账户黑钱截图">
        </div>
      </el-form-item>
      <el-form-item>
        <el-button
          class="am-icon-save"
          type="primary"
          style="width: 100%"
          :disabled="!canSave"
          :loading="saving"
          @click="save"
        >
          {{ saveLabel }}
        </el-button>
      </el-form-item>
    </el-form>
  </el-dialog>
</template>

<style scoped>
.money-evidence { width: 100%; }
.money-evidence p { margin: 6px 0; font-size: 12px; color: var(--el-text-color-secondary); }
.money-evidence img { display: block; max-width: 100%; max-height: 220px; margin-top: 8px; object-fit: contain; }
</style>
