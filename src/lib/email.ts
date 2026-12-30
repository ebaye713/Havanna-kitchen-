/**
 * Optional server-side transactional email sender for driver invites.
 * Uses Resend HTTP API when RESEND_API_KEY and EMAIL_FROM are set in server secrets.
 * If not configured, gracefully reports { sent: false, reason: 'not_configured' }
 * so the Admin Console can display the one-time expiring invite link directly.
 */
export interface InviteEmailResult {
  sent: boolean;
  reason?: 'not_configured' | 'send_failed';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendDriverInviteEmail(params: {
  to: string;
  driverName: string;
  inviteUrl: string;
  expiresHours: number;
}): Promise<InviteEmailResult> {
  const apiKey = process.env['RESEND_API_KEY']?.trim();
  const fromEmail = process.env['EMAIL_FROM']?.trim();

  if (!apiKey || !fromEmail) {
    return { sent: false, reason: 'not_configured' };
  }

  const safeName = escapeHtml(params.driverName);
  const safeUrl = escapeHtml(params.inviteUrl);

  const html = `
    <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; color: #171412; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="font-family: Georgia, serif; font-size: 26px; margin-bottom: 12px;">
        Havanna's <span style="color: #C49A45;">KITCHEN</span>
      </h1>
      <p style="font-size: 15px; line-height: 1.6;">Hello ${safeName},</p>
      <p style="font-size: 15px; line-height: 1.6;">
        An administrator has invited you as a delivery driver for Havanna's KITCHEN in Ikom.
        Use the secure link below to set your password and activate your account.
      </p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #C2521F; color: #F8F3EC; text-decoration: none; font-weight: 600; padding: 12px 22px; border-radius: 6px;">
          Set Driver Password
        </a>
      </p>
      <p style="font-size: 13px; color: #5C5147; line-height: 1.5;">
        This single-use link expires in ${params.expiresHours} hours. If you did not expect this invitation, please ignore this email.
      </p>
    </div>
  `;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: "You're invited as a Havanna's KITCHEN driver",
        html,
      }),
    });

    if (!res.ok) {
      console.error('Driver invite email provider returned status:', res.status);
      return { sent: false, reason: 'send_failed' };
    }
    return { sent: true };
  } catch (err) {
    console.error('Failed to send driver invite email:', err);
    return { sent: false, reason: 'send_failed' };
  }
}
