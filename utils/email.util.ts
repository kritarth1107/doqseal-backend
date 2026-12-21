import { Resend } from 'resend';
import axios from 'axios';
import config from '../config/app.config';

const resend = new Resend(config.email.resendApiKey);

const DEFAULT_FROM =
  process.env.EMAIL_FROM?.trim() ||
  'DoqSeal Security <security@mail.doqseal.com>';
const BRAND_NAME = 'DoqSeal';
const BRAND_LOGO_URL = 'https://app.doqseal.com/doqseal-logo.png';
const BRAND_TAGLINE = 'Secure Document Intelligence';
const CURRENT_YEAR = new Date().getFullYear();

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: any[];
}

export interface EmailWrapperOptions {
  preheaderText?: string;
  showLogo?: boolean;
  footerText?: string;
}

/**
 * Builds an email-client-safe HTML email wrapper with table-based layout and inline CSS.
 * Works reliably across Gmail, Outlook, Apple Mail, and mobile clients.
 */
export function buildEmailWrapper(
  bodyContent: string,
  options: EmailWrapperOptions = {}
): string {
  const { preheaderText, showLogo = true, footerText } = options;

  const preheaderHtml = preheaderText
    ? `<div style="display:none;font-size:1px;color:#F4F5F7;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preheaderText}&#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847; &#8199;&#65279;&#847;</div>`
    : '';

  const logoHtml = showLogo
    ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        <tr>
          <td align="center" style="padding-bottom:24px;">
            <img src="${BRAND_LOGO_URL}" alt="${BRAND_NAME}" height="32" style="height:32px;width:auto;display:block;border:0;" />
          </td>
        </tr>
      </table>`
    : '';

  const footer = footerText || `&copy; ${CURRENT_YEAR} ${BRAND_NAME} &middot; ${BRAND_TAGLINE}`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>${BRAND_NAME}</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#F4F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;">
  ${preheaderHtml}
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F4F5F7;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <!-- Main Card -->
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;background-color:#FFFFFF;border-radius:12px;border:1px solid #E5E7EB;">
          <tr>
            <td style="padding:40px 40px 32px 40px;">
              ${logoHtml}
              ${bodyContent}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:0 40px 32px 40px;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="border-top:1px solid #E5E7EB;padding-top:24px;">
                    <p style="margin:0 0 8px 0;font-size:13px;line-height:20px;color:#6B7280;text-align:center;">${footer}</p>
                    <p style="margin:0;font-size:12px;line-height:18px;color:#9CA3AF;text-align:center;">Sent by ${BRAND_NAME} Security</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Builds the OTP code box with a clean, easy-to-read design.
 */
export function buildOtpCodeBox(otp: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0">
          <tr>
            <td style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:20px 32px;">
              <span style="font-family:'SF Mono',SFMono-Regular,Consolas,'Liberation Mono',Menlo,Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0F172A;display:block;text-align:center;">${otp}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

/**
 * Builds a primary action button for emails.
 */
export function buildActionButton(text: string, url: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0">
          <tr>
            <td style="background-color:#0F172A;border-radius:8px;">
              <a href="${url}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">${text}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

export class EmailUtil {
  private static useMsg91(): boolean {
    return Boolean(process.env.MSG91_API_KEY);
  }

  private static parseFromAddress(from?: string): { name: string; email: string } {
    const fromAddress = from || DEFAULT_FROM;
    const match = fromAddress.match(/^(.*?)<([^>]+)>$/);

    if (match) {
      return {
        name: match[1].trim() || BRAND_NAME,
        email: match[2].trim(),
      };
    }

    return {
      name: BRAND_NAME,
      email: fromAddress,
    };
  }

  private static async sendViaMsg91(options: SendEmailOptions): Promise<void> {
    const apiKey = process.env.MSG91_API_KEY;
    if (!apiKey) {
      throw new Error('MSG91_API_KEY not configured');
    }

    const { name, email } = this.parseFromAddress(options.from);
    const recipients = (Array.isArray(options.to) ? options.to : [options.to]).map(
      (recipient) => ({
        to: [{ email: recipient, name: '' }],
      })
    );

    const payload: Record<string, unknown> = {
      recipients,
      from: { name, email },
      domain: process.env.MSG91_DOMAIN || 'mail.doqseal.com',
      subject: options.subject,
    };

    if (process.env.MSG91_TEMPLATE_ID) {
      payload.template_id = process.env.MSG91_TEMPLATE_ID;
      payload.variables = {
        subject: options.subject,
        body: options.html || options.text || '',
      };
    } else {
      payload.body = options.html || options.text || '';
    }

    await axios.post('https://control.msg91.com/api/v5/email/send', payload, {
      headers: {
        accept: 'application/json',
        authkey: apiKey,
        'content-type': 'application/json',
      },
      timeout: 15_000,
    });

    const recipientStr = Array.isArray(options.to) ? options.to.join(', ') : options.to;
    console.log(`📩 Email sent successfully via MSG91 to ${recipientStr}`);
  }

  private static async sendViaResend(options: SendEmailOptions): Promise<void> {
    const fromAddress = options.from || DEFAULT_FROM;

    const { data, error } = await resend.emails.send({
      from: fromAddress,
      to: options.to,
      subject: options.subject,
      text: options.text || '',
      html: options.html as string,
      cc: options.cc,
      bcc: options.bcc,
      attachments: options.attachments,
    });

    if (error) {
      throw error;
    }

    const recipientStr = Array.isArray(options.to) ? options.to.join(', ') : options.to;
    console.log(`📩 Email sent successfully via Resend to ${recipientStr}. ID: ${data?.id}`);
  }

  /**
   * General-purpose email sender using MSG91 when configured, otherwise Resend.
   */
  public static async sendEmail(options: SendEmailOptions): Promise<void> {
    try {
      if (this.useMsg91()) {
        await this.sendViaMsg91(options);
      } else {
        await this.sendViaResend(options);
      }
    } catch (error) {
      const provider = this.useMsg91() ? 'MSG91' : 'Resend';
      console.error(`❌ Error sending email via ${provider}:`, error);
      throw error;
    }
  }

  /**
   * Pre-configured utility for sending a formatted OTP email.
   */
  public static async sendOTPEmail(
    to: string,
    otp: string,
    context: string = 'Verification'
  ): Promise<void> {
    const contextLower = context.toLowerCase();
    const preheaderText = `Your DoqSeal ${contextLower} code is ${otp} — valid for 10 minutes.`;

    const bodyContent = `
      <h1 style="margin:0 0 20px 0;font-size:22px;font-weight:700;color:#0F172A;text-align:center;">Sign-in verification code</h1>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">Hello,</p>
      <p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">Use the following code to complete your ${contextLower} to DoqSeal.</p>
      ${buildOtpCodeBox(otp)}
      <p style="margin:0 0 20px 0;font-size:14px;line-height:22px;color:#6B7280;text-align:center;">This code expires in <strong style="color:#374151;">10 minutes</strong>.</p>
      <p style="margin:0;font-size:13px;line-height:20px;color:#9CA3AF;text-align:center;font-style:italic;">If you didn't request this code, you can safely ignore this email — no action is needed.</p>
    `;

    const html = buildEmailWrapper(bodyContent, { preheaderText });

    const text = [
      `Your DoqSeal ${context} Code`,
      '',
      'Hello,',
      '',
      `Use the following code to complete your ${contextLower} to DoqSeal:`,
      '',
      `    ${otp}`,
      '',
      'This code expires in 10 minutes.',
      '',
      "If you didn't request this code, you can safely ignore this email — no action is needed.",
      '',
      `© ${CURRENT_YEAR} DoqSeal · Secure Document Intelligence`,
      'Sent by DoqSeal Security',
    ].join('\n');

    return this.sendEmail({
      to,
      subject: `Your DoqSeal ${context} code`,
      html,
      text,
      from: DEFAULT_FROM,
    });
  }

  /**
   * Sends a team/organisation invitation email.
   */
  public static async sendTeamInviteEmail(params: {
    to: string;
    organisationName: string;
    role: string;
    acceptUrl: string;
    expiresAt: Date;
  }): Promise<void> {
    const { to, organisationName, role, acceptUrl, expiresAt } = params;
    const expiryDate = expiresAt.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const preheaderText = `You've been invited to join ${organisationName} on DoqSeal.`;

    const bodyContent = `
      <h1 style="margin:0 0 20px 0;font-size:22px;font-weight:700;color:#0F172A;text-align:center;">You're invited!</h1>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">You have been invited to join</p>
      <p style="margin:0 0 24px 0;font-size:18px;font-weight:600;line-height:28px;color:#0F172A;text-align:center;">${organisationName}</p>
      <p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">as a <strong style="color:#0F172A;">${role}</strong>.</p>
      ${buildActionButton('Accept Invitation', acceptUrl)}
      <p style="margin:0;font-size:13px;line-height:20px;color:#9CA3AF;text-align:center;">This invitation expires on ${expiryDate}.</p>
    `;

    const html = buildEmailWrapper(bodyContent, { preheaderText });

    const text = [
      `You've been invited to join ${organisationName}`,
      '',
      `You have been invited to join ${organisationName} as a ${role}.`,
      '',
      `Accept invitation: ${acceptUrl}`,
      '',
      `This invitation expires on ${expiryDate}.`,
      '',
      `© ${CURRENT_YEAR} DoqSeal · Secure Document Intelligence`,
      'Sent by DoqSeal Security',
    ].join('\n');

    return this.sendEmail({
      to,
      subject: `You've been invited to join ${organisationName}`,
      html,
      text,
      from: DEFAULT_FROM,
    });
  }

  /**
   * Sends an envelope signing invitation email.
   */
  public static async sendSigningInviteEmail(params: {
    to: string;
    signerName: string;
    envelopeTitle: string;
    message?: string;
    signingUrl: string;
  }): Promise<void> {
    const { to, signerName, envelopeTitle, message, signingUrl } = params;
    const preheaderText = `Please sign: ${envelopeTitle}`;

    const messageHtml = message
      ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:16px 0 24px 0;">
          <tr>
            <td style="background-color:#F8FAFC;border-radius:8px;padding:16px;">
              <p style="margin:0;font-size:14px;line-height:22px;color:#374151;font-style:italic;">"${message}"</p>
            </td>
          </tr>
        </table>`
      : '';

    const bodyContent = `
      <h1 style="margin:0 0 20px 0;font-size:22px;font-weight:700;color:#0F172A;text-align:center;">Document ready for signature</h1>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">Hello ${signerName},</p>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#374151;text-align:center;">You have been asked to sign:</p>
      <p style="margin:0 0 16px 0;font-size:17px;font-weight:600;line-height:26px;color:#0F172A;text-align:center;">"${envelopeTitle}"</p>
      ${messageHtml}
      ${buildActionButton('Review & Sign Document', signingUrl)}
      <p style="margin:0;font-size:13px;line-height:20px;color:#9CA3AF;text-align:center;">Click the button above to review the document and add your signature.</p>
    `;

    const html = buildEmailWrapper(bodyContent, { preheaderText });

    const text = [
      `Please sign: ${envelopeTitle}`,
      '',
      `Hello ${signerName},`,
      '',
      `You have been asked to sign "${envelopeTitle}".`,
      message ? `\n"${message}"\n` : '',
      `Open this link to review and sign: ${signingUrl}`,
      '',
      `© ${CURRENT_YEAR} DoqSeal · Secure Document Intelligence`,
      'Sent by DoqSeal Security',
    ].join('\n');

    return this.sendEmail({
      to,
      subject: `Please sign: ${envelopeTitle}`,
      html,
      text,
      from: DEFAULT_FROM,
    });
  }
}

export default EmailUtil;
