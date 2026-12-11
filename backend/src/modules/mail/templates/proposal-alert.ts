interface ProposalAlertTemplateData {
  recipientName?: string;
  organizationName: string;
  headline: string;
  proposalTitle: string;
  summaryLine: string;
  ctaLabel: string;
  ctaUrl: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function proposalAlertTemplate(data: ProposalAlertTemplateData): {
  html: string;
  text: string;
} {
  const greeting = data.recipientName
    ? `Hi ${escapeHtml(data.recipientName)},`
    : 'Hi there,';

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f7f8f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f8f9;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <tr><td style="background-color:#0C66E4;padding:28px 40px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">AgoraFlow</h1>
        </td></tr>
        <tr><td style="padding:36px;">
          <p style="margin:0 0 12px;color:#626F86;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">${escapeHtml(data.organizationName)}</p>
          <p style="margin:0 0 16px;color:#172B4D;font-size:15px;">${greeting}</p>
          <h2 style="margin:0 0 12px;color:#172B4D;font-size:18px;font-weight:600;">${escapeHtml(data.headline)}</h2>
          <p style="margin:0 0 8px;color:#172B4D;font-size:15px;font-weight:500;">${escapeHtml(data.proposalTitle)}</p>
          <p style="margin:0 0 24px;color:#44546F;font-size:14px;line-height:1.6;">${escapeHtml(data.summaryLine)}</p>
          <a href="${data.ctaUrl}" style="display:inline-block;background-color:#0C66E4;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">
            ${escapeHtml(data.ctaLabel)}
          </a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  const text = `${greeting}\n\n[${data.organizationName}] ${data.headline}: ${data.proposalTitle}\n${data.summaryLine}\n\n${data.ctaLabel}: ${data.ctaUrl}`;

  return { html, text };
}
