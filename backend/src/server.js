import 'dotenv/config';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp(config);

app.listen(config.port, () => {
  console.log(`SoleSyndicate API listening on http://localhost:${config.port}`);

  // Only the services that have a key are listed. A missing optional key just stays quiet:
  // the server answers 503 for that service and the website carries on without it.
  const services = [
    ['Gemini', config.gemini.apiKey],
    ['Roboflow', config.roboflow.apiKey],
    ['Sneaker Database', config.sneakerDb.apiKey],
    ['Resale (Apify)', config.resale.token],
  ];
  for (const [name, key] of services) {
    if (key) console.log(`  ${name}:`.padEnd(22) + 'configured');
  }
  console.log(`  Allowed origins:`.padEnd(22) + config.corsOrigins.join(', '));
});