import { createApp } from './app.js';
import { smsReady } from './sms.js';

if (process.env.NODE_ENV === 'production' && !smsReady) {
  console.error('Login codes are only printed to the terminal. Set up sms.js before running in production.');
  process.exit(1);
}

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT || 4000);
createApp({ file: process.env.DB_FILE || 'koode.db', demo }).listen(port, '0.0.0.0', () => {
  console.log(`Koode server on port ${port}${demo ? ' (demo: sample riders on)' : ''}`);
  console.log('Login codes will be printed here.');
});
