import { ensureEnglishFields } from './translateContent';
import { getGitHubFile, type Env } from './runtime';
import { publishContent, readLiveContent } from './contentStore';

export async function translateLatestContent(env: Env) {
  const live = await readLiveContent(env);
  let content: Record<string, unknown>;
  if (live) {
    content = live.content;
  } else {
    const file = await getGitHubFile(env, 'public/site-data.json');
    if (!file) throw new Error('site-data.json not found');
    content = JSON.parse(file.content) as Record<string, unknown>;
  }
  const report = await ensureEnglishFields(env, content, live?.content || null);
  if (report.translated) {
    await publishContent(env, content);
  }
  if ((report.translated || report.failed || report.pending) && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: `گزارش ترجمه سایت\nترجمه‌شده: ${report.translated}\nناموفق: ${report.failed}\nدر انتظار: ${report.pending}` }),
      });
    } catch { /* The translation remains saved even if notification fails. */ }
  }
  return report;
}
