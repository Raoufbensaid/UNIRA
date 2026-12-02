import { createRuntime, log, startTelemetry } from '@unira/engine';
import { createApp } from './app';

const rt = createRuntime();
await startTelemetry(rt.config, 'api');
const { app, close } = await createApp(rt);
await app.listen(rt.config.API_PORT);
log('info', 'API prête', { port: rt.config.API_PORT });
const stop = async () => { await close(); await rt.close(); process.exit(0); };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
