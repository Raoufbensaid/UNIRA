import { cleanup, createRuntime, log, pushMailChange, report, revertMailChange, runAutomation, span, startTelemetry, syncIntegration, tick, type ActionJobData, type SyncJobData } from '@unira/engine';
import { Queue, Worker } from 'bullmq';

const rt = createRuntime();
await startTelemetry(rt.config, 'worker');
const options = { connection: rt.redis, prefix: rt.prefix };

const sync = new Worker<SyncJobData>('sync', (job) => syncIntegration(rt, job.data.integrationId, job.data.reason), { ...options, concurrency: 8, lockDuration: 120_000 });
const actions = new Worker<ActionJobData>('actions', (job) => span('action', { type: job.data.type }, async () => {
  const d = job.data;
  if (d.type === 'automation') await runAutomation(rt, d.automationId, d.triggerKey, d.subject);
  else await pushMailChange(rt, d.emailId, d.change);
}), { ...options, concurrency: 8 });
actions.on('failed', (job) => {
  if (job?.data.type === 'mail-update' && job.attemptsMade >= (job.opts.attempts ?? 1)) revertMailChange(rt, job.data.emailId, job.data.change).catch((e) => report(e));
});

const clock = new Queue('clock', options);
await clock.upsertJobScheduler('tick', { every: 60_000 }, { name: 'tick', opts: { removeOnComplete: true, removeOnFail: 50 } });
await clock.upsertJobScheduler('cleanup', { pattern: '17 3 * * *' }, { name: 'cleanup', opts: { removeOnComplete: true, removeOnFail: 50 } });
const timer = new Worker('clock', (job) => (job.name === 'cleanup' ? cleanup(rt) : tick(rt)), options);

for (const w of [sync, actions, timer]) {
  w.on('failed', (job, e) => report(e, { queue: w.name, attempt: job?.attemptsMade ?? 0 }));
  w.on('error', (e) => report(e, { queue: w.name }));
}
log('info', 'Worker prêt');

const stop = async () => { await Promise.all([sync.close(), actions.close(), timer.close()]); await clock.close(); await rt.close(); process.exit(0); };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
