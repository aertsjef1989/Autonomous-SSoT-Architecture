import 'server-only';
import { stripEmEnDashes } from '@/lib/press/cv-schema';

export async function sendTelegramJobCard(input: {
  jobId: string;
  company: string;
  title: string;
  location: string;
  fitScore: number;
  track: string;
  hasBeneluxBonus: boolean;
  applyUrl: string;
  cvSignedUrl?: string;
  honestGapsNote?: string;
}) {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatId = (process.env.TELEGRAM_OWNER_ID ?? '').trim();
  if (!token || !chatId) return null;

  const lines = [
    `*${input.fitScore}% Match* | ${input.track}${input.hasBeneluxBonus ? ' | Benelux +15' : ''}`,
    `*${stripEmEnDashes(input.company)}* - ${stripEmEnDashes(input.title)}`,
    `Location: ${stripEmEnDashes(input.location)}`,
    input.honestGapsNote ? `Gap check: ${stripEmEnDashes(input.honestGapsNote)}` : '',
    input.cvSignedUrl ? `[Download Tailored PDF](${input.cvSignedUrl})` : '',
    `[Open Application](${input.applyUrl})`,
  ].filter(Boolean);

  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: lines.join('\n'),
      parse_mode: 'Markdown',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Applied', callback_data: `career:apply:${input.jobId}` },
            { text: 'Skip', callback_data: `career:skip:${input.jobId}` },
          ],
          [
            { text: 'Draft HM DM', callback_data: `career:dm:${input.jobId}` },
            { text: 'Regen CV', callback_data: `career:regen:${input.jobId}` },
          ],
        ],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok ? res.json() : null;
}

export async function sendDay7GhostingNudge(input: {
  applicationId: string;
  company: string;
  title: string;
  appliedAtIso: string;
}) {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatId = (process.env.TELEGRAM_OWNER_ID ?? '').trim();
  if (!token || !chatId) return null;

  const text = [
    `*Day-7 Follow-Up Nudge*`,
    `*${stripEmEnDashes(input.company)}* - ${stripEmEnDashes(input.title)}`,
    `Applied on ${input.appliedAtIso.slice(0, 10)} with no reply yet.`,
  ].join('\n');

  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Draft Follow-Up', callback_data: `career:followup:${input.applicationId}` }],
        ],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok ? res.json() : null;
}

export async function sendCareerTelegramText(text: string): Promise<boolean> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatId = (process.env.TELEGRAM_OWNER_ID ?? '').trim();
  if (!token || !chatId) return false;

  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: stripEmEnDashes(text).slice(0, 4000),
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}
