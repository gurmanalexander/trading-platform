<script setup lang="ts">
import Icon from './Icon.vue'
import { alertPops, closeAllPops, closePop, takePop } from '../stores/alerts'
import { setSymbol } from '../stores/app'
import { learn } from '../stores/tips'
import { locale, t } from '../lib/i18n'

// Сработавшие оповещения — окнами справа внизу, как в TradingView: сами не исчезают.
// Щелчок по окну открывает монету на активном графике, крестик просто закрывает
function open(id: number) {
  const p = takePop(id)
  if (!p) return
  setSymbol(p.ref)
  learn('alert-pop')
}
const time = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })
</script>

<template>
  <div v-if="alertPops.length" class="pops" aria-live="assertive">
    <button v-if="alertPops.length > 1" type="button" class="pops-all" @click="closeAllPops">{{ t('Закрыть все') }}</button>
    <div v-for="p in alertPops" :key="p.id" class="pop" role="alert">
      <button type="button" class="pop-main" :title="t('Открыть {symbol}', { symbol: p.ref.symbol })" @click="open(p.id)">
        <span class="pop-head">
          <Icon name="bell" :size="15" />
          <b>{{ p.title }}</b>
          <span class="pop-time">{{ time(p.at) }}</span>
        </span>
        <span class="pop-text">{{ p.text }}</span>
      </button>
      <button type="button" class="btn sm pop-x" :title="t('Закрыть')" :aria-label="t('Закрыть')" @click="closePop(p.id)"><Icon name="x" :size="14" /></button>
    </div>
  </div>
</template>

<style scoped>
.pops {
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 101;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  width: min(360px, calc(100vw - 24px));
}
.pops-all {
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  color: var(--muted);
  font-size: 12px;
}
.pops-all:hover {
  color: var(--text);
}
.pop {
  position: relative;
  width: 100%;
  background: var(--panel);
  border: 1px solid var(--border);
  border-left: 3px solid var(--warn);
  border-radius: 8px;
  box-shadow: var(--shadow);
  animation: pop-in 0.18s ease-out;
}
.pop-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 10px 36px 10px 12px;
  text-align: left;
  color: var(--text);
  border-radius: 8px;
}
.pop-main:hover {
  background: var(--hover);
}
.pop-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pop-head .icon {
  color: var(--warn);
  flex: none;
}
.pop-head b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pop-time {
  margin-left: auto;
  color: var(--muted);
  font-size: 11px;
}
.pop-text {
  color: var(--text);
  overflow-wrap: anywhere;
}
.pop-x {
  position: absolute;
  top: 6px;
  right: 6px;
  color: var(--muted);
}
@keyframes pop-in {
  from {
    transform: translateY(8px);
    opacity: 0;
  }
}
@media (max-width: 719px) {
  .pops {
    right: 12px;
    bottom: calc(70px + env(safe-area-inset-bottom));
  }
}
</style>
