import { createApp } from 'vue'
import App from './App.vue'
import './styles/base.css'
import './stores/alerts'
import './stores/notify'
import { watchViewport } from './lib/viewport'
import { embedded } from './lib/embed'

createApp(App).mount('#app')
watchViewport()

// Service worker: кэш оболочки приложения (быстрый повторный запуск, установка на телефон)
// во встроенном окне не нужен: оно ничего не устанавливает и не кэширует про запас
if (import.meta.env.PROD && !embedded && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
