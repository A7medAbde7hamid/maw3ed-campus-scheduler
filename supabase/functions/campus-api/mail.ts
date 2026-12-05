// Transactional email through Brevo's HTTP API. Supabase blocks the SMTP ports a
// function would need, so HTTP is the only way out of the function. Without a
// key nothing is sent and nothing breaks: the in-app notification stays the
// record of the event, and the caller reports how many emails actually went.
const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

// How many recipients one action may email, and how many sends run at once. A
// publish for one group stays well inside Brevo's daily allowance; the cap keeps
// a whole-college publish from spending it in a single request.
export const MAIL_BATCH_LIMIT = 120;
const CONCURRENCY = 5;

const apiKey = () => (Deno.env.get("BREVO_API_KEY") ?? "").trim();

export function mailConfigured() {
  return apiKey().length > 0;
}

export const mailSender = {
  email: (Deno.env.get("MAIL_SENDER_EMAIL") ?? "a7medabde7hamid@gmail.com").trim(),
  name: (Deno.env.get("MAIL_SENDER_NAME") ?? "مَوعد").trim(),
};

export type MailRecipient = { email: string; name?: string | null };

// Plain, RTL, one column: it has to read correctly in Gmail and Outlook, and it
// carries no tracking pixel and no remote assets.
export function mailBody(title: string, body: string, link: string, linkLabel: string) {
  return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#f7fbf8;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #d5e3db;border-radius:12px;padding:22px">
    <p style="margin:0 0 14px;font-size:13px;color:#1f6b52;font-weight:bold">مَوعد · كلية حلوان التكنولوجية الدولية</p>
    <h1 style="margin:0 0 10px;font-size:18px;color:#14392c">${title}</h1>
    <p style="margin:0 0 18px;font-size:14px;color:#2b3330;line-height:1.7">${body}</p>
    <p style="margin:0 0 18px"><a href="${link}" style="background:#1f6b52;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:13px;display:inline-block">${linkLabel}</a></p>
    <p style="margin:0;font-size:11px;color:#6b7a72">وصلتك هذه الرسالة لأن بريدك مسجّل في مَوعد. لو مش متوقعها، تجاهلها.</p>
  </div>
</div>`;
}

async function sendOne(to: MailRecipient, subject: string, html: string): Promise<boolean> {
  try {
    const response = await fetch(BREVO_URL, {
      method: "POST",
      headers: { "api-key": apiKey(), "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: mailSender, to: [{ email: to.email, ...(to.name ? { name: to.name } : {}) }], subject, htmlContent: html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 200);
      console.error("campus-api: brevo send failed", response.status, detail);
      return false;
    }
    return true;
  } catch (error) {
    console.error("campus-api: brevo send error", String(error));
    return false;
  }
}

// Sends up to MAIL_BATCH_LIMIT messages and returns how many the provider
// accepted. A failure is logged and counted, never thrown: email must not undo a
// schedule step that already saved.
export async function sendMail(recipients: MailRecipient[], subject: string, html: string) {
  if (!mailConfigured() || !recipients.length) return 0;
  const list = recipients.slice(0, MAIL_BATCH_LIMIT);
  let sent = 0;
  for (let index = 0; index < list.length; index += CONCURRENCY) {
    const slice = list.slice(index, index + CONCURRENCY);
    const results = await Promise.all(slice.map((to) => sendOne(to, subject, html)));
    sent += results.filter(Boolean).length;
  }
  if (recipients.length > list.length) console.warn("campus-api: mail batch capped", recipients.length, list.length);
  return sent;
}
