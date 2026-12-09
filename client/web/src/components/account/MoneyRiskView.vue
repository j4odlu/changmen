<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { getPlayerOrder } from "@/api/chat";
import { executeMoneyRisk } from "@/shared/moneyRisk";
import { useAccountStore } from "@/stores/accountStore";

const props = defineProps<{
  playerId: number;
}>();

const accountStore = useAccountStore();
const info = ref<Awaited<ReturnType<typeof getPlayerOrder>>>();
const tags = computed(() => info.value ? executeMoneyRisk({
  MoneyLog: info.value.logs ?? [],
  Orders: info.value.orders ?? [],
  Balance: accountStore.findAccount(props.playerId)?.balance,
}) : []);

onMounted(async () => {
  try {
    info.value = await getPlayerOrder({ playerId: props.playerId });
  }
  catch {
    info.value = undefined;
  }
});
</script>

<template>
  <div class="tags">
    <fieldset>
      <legend>风险标签</legend>
      <div class="flex flex-wrap gap-10">
        <el-tag
          v-for="(tag, idx) in tags"
          :key="idx"
          size="large"
          effect="dark"
          :type="tag.level"
        >
          {{ tag.Name }}
        </el-tag>
      </div>
    </fieldset>
  </div>
</template>
