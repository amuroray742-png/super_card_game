import { createApp } from 'vue'
import AdminApp from './AdminApp.vue'
import { GAME_TITLE } from '../../core/config/game-terms.ts'
import './admin.css'

document.title = GAME_TITLE + ' · 运营后台'
createApp(AdminApp).mount('#app')
