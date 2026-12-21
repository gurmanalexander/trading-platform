<script setup lang="ts">
import { computed } from 'vue'
import Dropdown from './Dropdown.vue'
import type { DrawingsLayer } from '../chart/drawings'
import { fmtQty, fmtUsd, positionSize, riskOf } from '../chart/position'
import type { Drawing } from '../stores/drawings'
import { app, toast } from '../stores/app'
import { learn } from '../stores/tips'
import { t } from '../lib/i18n'

// Объём позиции по риску, как в окне «Длинная / Короткая позиция» TradingView: депозит и риск (в % или $)
// задаются прямо у позиции. Не заданы у неё — берутся из настроек «Вид и размер позиции».
const props = defineProps<{ layer: DrawingsLayer; d: Drawing }>()

const size = computed(() => positionSize(props.d, app.risk))
const r = computed(() => riskOf(props.d, app.risk))
const inUsd = computed(() => !!(r.value.usd && r.value.usd > 0))
const own = computed(() => !!props.d.risk)
const label = computed(() =>
  size.value ? t('Объём {qty} · {notional} · риск {risk}', { qty: fmtQty(size.value.qty), notional: fmtUsd(size.value.notional), risk: fmtUsd(size.value.risk) }) : t('объём?'),
)

function num(e: Event): number {
  const v = parseFloat((e.target as HTMLInputElement).value.replace(',', '.').replace(/\s/g, ''))
  return isFinite(v) && v >= 0 ? v : 0
}
function setDeposit(e: Event) {
  props.layer.setRisk({ deposit: num(e) })
  learn('pos-risk')
}
function setRisk(e: Event) {
  const v = num(e)
  props.layer.setRisk(inUsd.value ? { usd: v } : { pct: Math.min(100, v), usd: 0 })
  learn('pos-risk')
}
/** % ↔ $: сумма риска сохраняется — пересчитываем из одного в другое */
function setUnit(usd: boolean) {
  if (usd === inUsd.value) return
  const risk = size.value?.risk ?? 0
  if (usd) props.layer.setRisk({ usd: risk > 0 ? +risk.toFixed(2) : 10 })
  else props.layer.setRisk({ usd: 0, ...(r.value.deposit > 0 && risk > 0 ? { pct: +((risk / r.value.deposit) * 100).toFixed(3) } : {}) })
}
/** Эти депозит и риск — для всех позиций: в настройки, а у позиции своё снимается */
function makeDefault() {
  app.risk = { deposit: r.value.deposit, pct: r.value.pct, usd: r.value.usd ?? 0 }
  props.layer.setRisk(null)
  toast(t('Депозит и риск сохранены для всех позиций'))
}
</script>

<template>
  <Dropdown align="left">
    <template #trigger="{ toggle }">
      <button class="btn sm pr-btn" :class="{ muted: !size }" data-test="pos-risk" :title="t('Объём по риску: депозит и риск этой позиции')" @click="toggle">
        {{ label }}<span v-if="own" class="pr-own">•</span>
      </button>
    </template>
    <div class="pr" @keydown.stop>
      <div class="menu-title">{{ t('Объём по риску') }}</div>
      <label class="pr-row">
        <span>{{ t('Депозит, $') }}</span>
        <input class="field" inputmode="decimal" :value="r.deposit || ''" :placeholder="t('например, 1000')" @change="setDeposit" />
      </label>
      <label class="pr-row">
        <span>{{ t('Риск') }}</span>
        <input class="field" data-test="pos-risk-value" inputmode="decimal" :value="inUsd ? r.usd : r.pct" @change="setRisk" />
        <span class="pr-unit">
          <button type="button" class="chip" :class="{ on: !inUsd }" @click="setUnit(false)">%</button>
          <button type="button" class="chip" data-test="pos-risk-usd" :class="{ on: inUsd }" @click="setUnit(true)">$</button>
        </span>
      </label>
      <p v-if="size" class="muted pr-sum">
        {{ t('Количество {qty} · объём {notional} · на стопе −{risk}', { qty: fmtQty(size.qty), notional: fmtUsd(size.notional), risk: fmtUsd(size.risk) }) }}
      </p>
      <p v-else class="muted pr-sum">{{ t('Задайте депозит и риск в % или сразу риск в $ — появится количество') }}</p>
      <div class="pr-actions">
        <button v-if="own" type="button" class="btn sm" @click="layer.setRisk(null)">{{ t('Как в настройках') }}</button>
        <button type="button" class="btn sm" @click="makeDefault">{{ t('Для всех позиций') }}</button>
      </div>
    </div>
  </Dropdown>
</template>

<style scoped>
.pr-btn {
  font-size: 12px;
}
.pr-own {
  color: var(--accent);
  margin-left: 3px;
}
.pr {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px 10px;
  width: 280px;
}
.pr-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pr-row > span:first-child {
  flex: 1;
}
.pr-row .field {
  width: 90px;
  height: 28px;
}
.pr-unit {
  display: flex;
  gap: 2px;
}
.pr-sum {
  margin: 0;
  font-size: 12px;
}
.pr-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.menu-title {
  font-weight: 600;
}
.chip {
  height: 28px;
  min-width: 30px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid var(--border);
  color: var(--muted);
}
.chip:hover {
  color: var(--text);
}
.chip.on {
  color: var(--sel);
  border-color: var(--sel-border);
  background: var(--sel-bg);
}
</style>
