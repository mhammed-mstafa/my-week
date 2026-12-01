import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import './v2.css';

createApp(App).use(createPinia()).mount('#root');
