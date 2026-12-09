import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
import { expect, it } from "vitest";
import { accountEditGroups, executableAccountSource, originalAccountDialog, originalAccountFunctions, originalAccountScript } from "./__tests__/accountEditOriginal";

const { restorePmAccountConnectionSource } = createRequire(import.meta.url)(join(process.cwd(), "../../scripts/verification/pm-account-connection.mjs"));
const deletionSlot = `      <template v-if="canDelete" #after-pause>
        <el-button type="danger" size="small" :disabled="saving" @click="confirmRemove">
          删除账号
        </el-button>
      </template>
`;
const readCurrent = (file: string) => readFileSync(join(process.cwd(), "src/components/account", file), "utf8").replaceAll("\r\n", "\n");
const read = (file: string): string => {
  let source = readCurrent(file);
  if (file === "accountEditSave.ts") {
    // The new success timestamp is covered by save/refresh behavior tests.
    source = source.replace(/^.*balanceUpdatedAt:.*\n/gm, "");
  }
  if (file === "AccountEditDialog.vue") {
    // Keep the historical extraction proof scoped to existing code. The new deletion
    // handler is exercised through the compiled component in the wiring tests.
    source = source.replace('import { ElMessage, ElMessageBox } from "element-plus";\n', "")
      .replace(/\nconst canDelete = computed\([\s\S]*?\n}\n/, "\n")
      .replace(deletionSlot, "");
  }
  return restorePmAccountConnectionSource("client/web/src/components/account/" + file,
    source.replaceAll('"@changmen/venue-browser/polymarket"', '"@changmen/venue-browser/adapter/polymarket"'));
};
const tree = (source: string) => ts.createSourceFile("account.ts", source, ts.ScriptTarget.Latest, true);
const undoAccess = (source: string) => source.replaceAll("ctx.form", "form");
const undoCancel = (source: string) => source.replaceAll("polymarketEditor.cancelPending();",
  "polyAsyncOpSeq += 1; polyGenerating.value = false; polyDerivingAddresses.value = false;");

it("preserves all 37 extracted function bodies including validation, DTOs, await order and error handling", () => {
  let count = 0;
  for (const [module, names] of Object.entries(accountEditGroups)) {
    const ast = tree(read(module + ".ts")), functions = new Map<string, string>();
    const visit = (node: ts.Node) => {
      if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node.getText(ast));
      ts.forEachChild(node, visit);
    };
    visit(ast);
    for (const name of names) {
      expect(executableAccountSource(undoAccess(functions.get(name)!)), name)
        .toBe(executableAccountSource(originalAccountFunctions.get(name)!));
      count++;
    }
  }
  expect(count).toBe(37);
});

it("preserves every wallet/OB state initializer and keeps counters within each editor instance", () => {
  const old = tree(originalAccountScript);
  for (const [module, prefix] of [["polymarketAccountEditor", "poly"], ["predictFunAccountEditor", "pf"], ["obSportAccountEditor", "sportObForm"]]) {
    const nodes = old.statements.filter(ts.isVariableStatement).filter(n =>
      n.declarationList.declarations.some(d => d.name.getText(old).startsWith(prefix)));
    const next = tree(read(module + ".ts"));
    const factory = next.statements.find(ts.isFunctionDeclaration)!;
    const variables = factory.body!.statements.filter(ts.isVariableStatement);
    for (const node of nodes) {
      const name = node.declarationList.declarations[0]!.name.getText(old);
      const moved = variables.find(n => n.declarationList.declarations[0]?.name.getText(next) === name)!;
      expect(executableAccountSource(moved.getText(next)), name).toBe(executableAccountSource(node.getText(old)));
    }
  }
});

it("preserves existing handlers, watchers, props and template/styles outside the new deletion slot", () => {
  const dialog = read("AccountEditDialog.vue"), script = dialog.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1];
  const next = tree(script), moved = new Set<string>(Object.values(accountEditGroups).flat());
  const functions = next.statements.filter(ts.isFunctionDeclaration);
  expect(functions.map(n => n.name!.text).sort()).toEqual([...originalAccountFunctions.keys()].filter(n => !moved.has(n)).sort());
  for (const node of functions)
    expect(executableAccountSource(undoCancel(node.getText(next))), node.name!.text)
      .toBe(executableAccountSource(originalAccountFunctions.get(node.name!.text)!));
  const watchers = (source: string) => {
    const ast = tree(source);
    return ast.statements.filter(ts.isExpressionStatement).map(n => n.getText(ast)).filter(s => s.startsWith("watch("))
      .map(s => executableAccountSource(undoCancel(s)));
  };
  expect(watchers(script)).toEqual(watchers(originalAccountScript));
  expect(dialog.slice(dialog.indexOf("</script>"))).toBe(originalAccountDialog.slice(originalAccountDialog.indexOf("</script>")));
  const schema = originalAccountScript.match(/const props = defineProps<([\s\S]*?)>\(\);/)![1];
  const nextSchema = read("accountEditContext.ts").match(/export interface AccountEditDialogProps ([\s\S]*?)\n\nexport interface/)![1];
  const printSchema = (source: string) => {
    const ast = tree("type Props = " + source);
    return ts.createPrinter({ removeComments: true }).printFile(ast);
  };
  expect(printSchema(nextSchema)).toBe(printSchema(schema));
  expect(script).toContain("get form() { return form; }");
});

it("places the deletion slot immediately after the pause switch and removes the card deletion entry", () => {
  const panel = read("AccountEditPanel.vue");
  expect(readCurrent("AccountEditDialog.vue")).toContain(deletionSlot);
  expect(panel).toMatch(/v-model="form\.pause"[\s\S]*?\/\>\s*<slot name="after-pause" \/>/);
  expect(read("AccountCard.vue")).not.toContain("confirmRemove");
  expect(read("AccountCard.vue")).not.toContain('title="注销"');
  expect(read("AccountBar.vue")).not.toContain("@remove");
});
