interface InvoiceFailedTemplateData {
  recipientName?: string;
  organizationName: string;
  amountFormatted?: string;
  gracePeriodEndFormatted: string;
  billingUrl: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function invoiceFailedTemplate(data: InvoiceFailedTemplateData): {
  html: string;
  text: string;
} {
  const greeting = data.recipientName
    ? `Hi ${escapeHtml(data.recipientName)},`
    : 'Hi there,';
  const orgName = escapeHtml(data.organizationName);
  const amountNote = data.amountFormatted
    ? ` (${escapeHtml(data.amountFormatted)})`
    : '';

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f7f8f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f8f9;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <tr><td style="background-color:#C9372C;padding:28px 40px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">AgoraFlow Billing Alert</h1>
        </td></tr>
        <tr><td style="padding:36px;">
          <p style="margin:0 0 16px;color:#172B4D;font-size:15px;">${greeting}</p>
          <p style="margin:0 0 16px;color:#172B4D;font-size:15px;line-height:1.6;">
            A recent subscription payment${amountNote} for <strong>${orgName}</strong> failed.
          </p>
          <p style="margin:0 0 24px;color:#44546F;font-size:14px;line-height:1.6;">
            Your workspace remains active during the grace period until <strong>${escapeHtml(data.gracePeriodEndFormatted)}</strong>.
            Please update your payment method before that date to avoid losing paid plan features.
          </p>
          <a href="${data.billingUrl}" style="display:inline-block;background-color:#0C66E4;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">
            Manage Billing
          </a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  const text = `${greeting}\n\nA recent subscription payment${amountNote} for ${data.organizationName} failed. Update your payment method before ${data.gracePeriodEndFormatted} at: ${data.billingUrl}`;

  return { html, text };
}
