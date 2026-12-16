import { createApp } from './app.js';
import { readConfig } from './config.js';

const config = readConfig();
const app = await createApp(config);

app.listen(config.PORT, '0.0.0.0', () => {
	console.log(`Фолио запущен на порту ${ config.PORT }`);
});
