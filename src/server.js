import 'dotenv/config';
import { createApp } from './app.js';

const app = createApp();

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`Freylin backend listening on http://localhost:${PORT}`);
});
