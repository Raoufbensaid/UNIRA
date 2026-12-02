import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import type { Config } from './config';
import { log } from './telemetry';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Mail = { to: string; subject: string; intro: string; action?: { label: string; url: string }; note?: string };

/** Sans SMTP (développement), le message est écrit sur disque : aucun envoi n'est simulé. */
export async function sendMail(config: Config, m: Mail) {
  const text = [m.intro, m.action && `${m.action.label} : ${m.action.url}`, m.note].filter(Boolean).join('\n\n');
  const html = `<!doctype html><body style="margin:0;background:#F4F2ED;color:#111318;font:16px/1.6 Inter,system-ui,sans-serif"><div style="max-width:520px;margin:0 auto;padding:48px 24px"><p style="font-weight:600;letter-spacing:-.025em;font-size:20px">UNIRA</p><p>${esc(m.intro)}</p>${m.action ? `<p><a href="${esc(m.action.url)}" style="display:inline-block;background:#111318;color:#F4F2ED;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(m.action.label)}</a></p>` : ''}${m.note ? `<p style="color:#5b5e68;font-size:14px">${esc(m.note)}</p>` : ''}</div></body>`;
  const message = { from: config.MAIL_FROM, to: m.to, subject: m.subject.replace(/[\r\n]+/g, ' '), text, html };
  if (config.SMTP_URL) { await nodemailer.createTransport(config.SMTP_URL).sendMail(message); return; }
  await mkdir(config.OUTBOX_DIR, { recursive: true });
  await writeFile(join(config.OUTBOX_DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`), JSON.stringify(message, null, 2));
  log('info', 'E-mail écrit dans le dossier de sortie (SMTP non configuré)');
}
