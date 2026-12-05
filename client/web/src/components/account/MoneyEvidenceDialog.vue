<script setup lang="ts">
import { ref, watch } from "vue";
import { getMoneyLogEvidence } from "@/api/moneyEvidence";

const props = defineProps<{ logId: number | null; admin?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
let sequence = 0;
watch(() => [props.logId, props.admin] as const, async ([id, admin]) => {
  const seq = ++sequence;
  source.value = null;
  error.value = "";
  loading.value = !!id;
  if (!id)
    return;
  try {
    const result = await getMoneyLogEvidence(id, admin);
    if (seq === sequence)
      source.value = result;
  }
  catch (err) {
    if (seq === sequence)
      error.value = err instanceof Error ? err.message : "截图加载失败";
  }
  finally {
    if (seq === sequence)
      loading.value = false;
  }
}, { immediate: true });
</script>

<template>
  <el-dialog :model-value="!!logId" title="账户黑钱截图" width="min(900px, 94vw)" append-to-body @update:model-value="emit('close')">
    <div v-loading="loading" class="evidence-content">
      <p v-if="error" role="alert">
        {{ error }}
      </p>
      <img v-else-if="source" :src="source" alt="账户黑钱截图证据">
      <el-empty v-else-if="!loading" description="此历史记录尚未提交截图" />
    </div>
  </el-dialog>
</template>

<style scoped>
.evidence-content { min-height: 140px; text-align: center; }
.evidence-content img { max-width: 100%; max-height: 75vh; object-fit: contain; }
</style>
