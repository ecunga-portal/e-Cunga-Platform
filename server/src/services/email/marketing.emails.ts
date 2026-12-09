import { sendMail } from './transport.js';
import { getPlatformAdminNotifyTargets } from '../platformTenant.service.js';
import {
  MAIL_PRODUCT_NAME,
  buildEmailDocument,
  clientPathUrl,
  emailDetailCard,
  emailParagraph,
  escapeHtml,
  mailSubjectPrefix,
} from './layout.js';

/** A ready-to-send admin notification. */
interface AdminNotification {
  subject: string;
  html: string;
  text: string;
}

/** Contact-form fields read by the admin notification and the confirmation email. */
export interface ContactInquiryEmailData {
  firstName?: string | null;
  lastName?: string | null;
  email: string;
  industry?: string | null;
  message?: string | null;
  createdAt?: Date | string | number | null;
}

export interface NewsletterSubscriberEmailData {
  email: string;
  source?: string | null;
  subscribedAt?: Date | string | number | null;
}

/**
 * Merge platform admin emails with MAIL_SUPPORT_EMAIL fallback (deduplicated).
 */
export async function resolveAdminNotifyEmails() {
  const targets = await getPlatformAdminNotifyTargets();
  const emails = new Set(
    targets.map((t) => String(t.email || '').trim().toLowerCase()).filter(Boolean)
  );

  const support = String(process.env.MAIL_SUPPORT_EMAIL || '').trim().toLowerCase();
  if (support) emails.add(support);

  return [...emails];
}

async function notifyAdmins({ subject, html, text }: AdminNotification) {
  const recipients = await resolveAdminNotifyEmails();
  if (!recipients.length) {
    console.warn('[marketingNotifications] No admin notify targets configured.');
    return;
  }
  for (const email of recipients) {
    await sendMail({ to: email, subject, html, text });
  }
}

/**
 * Notify admins when someone submits the contact form.
 */
export async function emailContactInquiryToAdmins(inquiry: ContactInquiryEmailData) {
  const { firstName, lastName, email, industry, message, createdAt } = inquiry;
  const fullName = `${firstName} ${lastName}`.trim();
  const subject = `${mailSubjectPrefix()} New contact inquiry — ${fullName}`;

  const card = emailDetailCard([
    ['Name', escapeHtml(fullName)],
    ['Email', escapeHtml(email)],
    ['Industry', escapeHtml(industry || 'Not specified')],
    ['Submitted', escapeHtml(createdAt ? new Date(createdAt).toLocaleString() : new Date().toLocaleString())],
    ['Message', escapeHtml(message || '').replace(/\n/g, '<br/>')],
  ]);

  const html = buildEmailDocument({
    preheader: `Contact from ${fullName}`,
    headline: 'New contact inquiry',
    accent: 'neutral',
    bodyHtml: `${emailParagraph(
      `Someone submitted the public contact form on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong>.`
    )}${card}`,
    ctaLabel: 'View inquiries',
    ctaPath: '/app/admin/contact-inquiries',
    footerLine: `${MAIL_PRODUCT_NAME} · administrator notification`,
    includeForgotPasswordLink: false,
  });

  const text = `New contact inquiry from ${fullName} (${email}).\nIndustry: ${industry || 'Not specified'}\n\n${message}\n\nReview: ${clientPathUrl('/app/admin/contact-inquiries')}`;

  await notifyAdmins({ subject, html, text });
}

/**
 * Notify admins when someone subscribes to the newsletter.
 */
export async function emailNewNewsletterSubscriberToAdmins({ email, source, subscribedAt }: NewsletterSubscriberEmailData) {
  const subject = `${mailSubjectPrefix()} New newsletter subscriber — ${email}`;

  const card = emailDetailCard([
    ['Email', escapeHtml(email)],
    ['Source', escapeHtml(source || 'website_footer')],
    ['Subscribed', escapeHtml(subscribedAt ? new Date(subscribedAt).toLocaleString() : new Date().toLocaleString())],
  ]);

  const html = buildEmailDocument({
    preheader: `New subscriber: ${email}`,
    headline: 'New newsletter subscriber',
    accent: 'neutral',
    bodyHtml: `${emailParagraph(
      `A visitor subscribed to the newsletter on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong>.`
    )}${card}`,
    ctaLabel: 'View subscribers',
    ctaPath: '/app/admin/newsletter-subscriptions',
    footerLine: `${MAIL_PRODUCT_NAME} · administrator notification`,
    includeForgotPasswordLink: false,
  });

  const text = `New newsletter subscriber: ${email}\nSource: ${source || 'website_footer'}\n\nReview: ${clientPathUrl('/app/admin/newsletter-subscriptions')}`;

  await notifyAdmins({ subject, html, text });
}

export async function sendContactConfirmationEmail(contactData: ContactInquiryEmailData) {
  const { firstName, email } = contactData;
  
  const subject = 'We received your message - e-Cunga Portal';
  
  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; background-color: #f4f4f5; }
    .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; }
    .header { background: linear-gradient(135deg, #692751 0%, #8b3a62 100%); padding: 40px 20px; text-align: center; }
    .logo { color: #ffffff; font-size: 28px; font-weight: 800; letter-spacing: -0.5px; margin: 0; }
    .content { padding: 40px 30px; }
    .greeting { font-size: 24px; font-weight: 600; color: #1e293b; margin: 0 0 20px 0; }
    .message { font-size: 16px; color: #475569; margin: 0 0 20px 0; line-height: 1.7; }
    .cta-button { display: inline-block; padding: 14px 32px; background-color: #692751; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 10px 0; }
    .footer { background-color: #f8fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0; }
    .footer-text { font-size: 14px; color: #64748b; margin: 5px 0; }
    .contact-info { margin: 20px 0; padding: 20px; background-color: #f8fafc; border-radius: 8px; border-left: 4px solid #692751; }
    .contact-info h3 { margin: 0 0 12px 0; color: #1e293b; font-size: 16px; }
    .contact-info p { margin: 8px 0; color: #475569; font-size: 14px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo">e-Cunga Portal</h1>
    </div>
    
    <div class="content">
      <h2 class="greeting">Hello ${firstName}!</h2>
      
      <p class="message">
        Thank you for reaching out to e-Cunga Portal. We have received your message and our team will review it shortly.
      </p>
      
      <p class="message">
        We typically respond within 1-2 business days. One of our team members will get back to you at <strong>${email}</strong> with a detailed response to your inquiry.
      </p>
      
      <div class="contact-info">
        <h3>In the meantime, here's how you can reach us:</h3>
        <p><strong>📧 Email:</strong> hello.ecunga@gmail.com</p>
        <p><strong>📞 Phone:</strong> +250 781 975 074</p>
        <p><strong>💬 WhatsApp:</strong> +250 781 975 074</p>
        <p><strong>📍 Location:</strong> Kigali, Rwanda</p>
      </div>
      
      <p class="message">
        If you need immediate assistance, feel free to contact us directly via phone or WhatsApp.
      </p>
      
      <center>
        <a href="https://ecunga.com" class="cta-button">Visit Our Website</a>
      </center>
    </div>
    
    <div class="footer">
      <p class="footer-text"><strong>e-Cunga Portal</strong></p>
      <p class="footer-text">Smart procurement and inventory management for healthcare and businesses</p>
      <p class="footer-text">Kigali, Rwanda</p>
      <p class="footer-text" style="margin-top: 15px;">
        © ${new Date().getFullYear()} e-Cunga Portal. All rights reserved.
      </p>
    </div>
  </div>
</body>
</html>
  `;

  const text = `
Hello ${firstName}!

Thank you for reaching out to e-Cunga Portal. We have received your message and our team will review it shortly.

We typically respond within 1-2 business days. One of our team members will get back to you at ${email} with a detailed response to your inquiry.

In the meantime, here's how you can reach us:
📧 Email: hello.ecunga@gmail.com
📞 Phone: +250 781 975 074
💬 WhatsApp: +250 781 975 074
📍 Location: Kigali, Rwanda

If you need immediate assistance, feel free to contact us directly via phone or WhatsApp.

Visit our website: https://ecunga.com

---
e-Cunga Portal
Smart procurement and inventory management for healthcare and businesses
Kigali, Rwanda
© ${new Date().getFullYear()} e-Cunga Portal. All rights reserved.
  `;

  return sendMail({ to: email, subject, text, html });
}

export async function sendNewsletterWelcomeEmail(email: string) {
  const subject = 'Welcome to e-Cunga Portal Newsletter!';
  
  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; background-color: #f4f4f5; }
    .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; }
    .header { background: linear-gradient(135deg, #692751 0%, #8b3a62 100%); padding: 40px 20px; text-align: center; }
    .logo { color: #ffffff; font-size: 28px; font-weight: 800; letter-spacing: -0.5px; margin: 0; }
    .content { padding: 40px 30px; }
    .greeting { font-size: 24px; font-weight: 600; color: #1e293b; margin: 0 0 20px 0; }
    .message { font-size: 16px; color: #475569; margin: 0 0 20px 0; line-height: 1.7; }
    .benefits { margin: 25px 0; padding: 20px; background-color: #f8fafc; border-radius: 8px; border-left: 4px solid #692751; }
    .benefits h3 { margin: 0 0 15px 0; color: #1e293b; font-size: 16px; }
    .benefits ul { margin: 0; padding-left: 20px; }
    .benefits li { margin: 8px 0; color: #475569; font-size: 14px; }
    .cta-button { display: inline-block; padding: 14px 32px; background-color: #692751; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 10px 0; }
    .footer { background-color: #f8fafc; padding: 30px; text-align: center; border-top: 1px solid #e2e8f0; }
    .footer-text { font-size: 14px; color: #64748b; margin: 5px 0; }
    .unsubscribe { font-size: 12px; color: #94a3b8; margin-top: 15px; }
    .unsubscribe a { color: #64748b; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo">e-Cunga Portal</h1>
    </div>
    
    <div class="content">
      <h2 class="greeting">Welcome to Our Newsletter! 🎉</h2>
      
      <p class="message">
        Thank you for subscribing to the e-Cunga Portal newsletter! You're now part of our community and will receive the latest updates, insights, and features directly to your inbox.
      </p>
      
      <div class="benefits">
        <h3>Here's what you can expect:</h3>
        <ul>
          <li><strong>Product Updates:</strong> Be the first to know about new features and improvements</li>
          <li><strong>Industry Insights:</strong> Tips and best practices for procurement and inventory management</li>
          <li><strong>Exclusive Content:</strong> Access to webinars, case studies, and success stories</li>
          <li><strong>Special Offers:</strong> Early access to promotions and partner benefits</li>
        </ul>
      </div>
      
      <p class="message">
        We're committed to sending you valuable, relevant content. Our newsletters typically go out twice a month, so you won't be overwhelmed with emails.
      </p>
      
      <center>
        <a href="https://ecunga.com" class="cta-button">Explore e-Cunga Portal</a>
      </center>
      
      <p class="message" style="margin-top: 30px; font-size: 14px; color: #64748b;">
        Have questions or feedback? We'd love to hear from you! Reply to this email or contact us at hello.ecunga@gmail.com
      </p>
    </div>
    
    <div class="footer">
      <p class="footer-text"><strong>e-Cunga Portal</strong></p>
      <p class="footer-text">Smart procurement and inventory management for healthcare and businesses</p>
      <p class="footer-text">Kigali, Rwanda</p>
      <p class="unsubscribe">
        You received this email because you subscribed to our newsletter.<br>
        If you wish to unsubscribe, please <a href="mailto:hello.ecunga@gmail.com?subject=Unsubscribe">contact us</a>.
      </p>
      <p class="footer-text" style="margin-top: 15px;">
        © ${new Date().getFullYear()} e-Cunga Portal. All rights reserved.
      </p>
    </div>
  </div>
</body>
</html>
  `;

  const text = `
Welcome to Our Newsletter!

Thank you for subscribing to the e-Cunga Portal newsletter! You're now part of our community and will receive the latest updates, insights, and features directly to your inbox.

Here's what you can expect:
• Product Updates: Be the first to know about new features and improvements
• Industry Insights: Tips and best practices for procurement and inventory management
• Exclusive Content: Access to webinars, case studies, and success stories
• Special Offers: Early access to promotions and partner benefits

We're committed to sending you valuable, relevant content. Our newsletters typically go out twice a month, so you won't be overwhelmed with emails.

Have questions or feedback? We'd love to hear from you! Reply to this email or contact us at hello.ecunga@gmail.com

Visit our website: https://ecunga.com

---
e-Cunga Portal
Smart procurement and inventory management for healthcare and businesses
Kigali, Rwanda

You received this email because you subscribed to our newsletter.
If you wish to unsubscribe, please contact us at hello.ecunga@gmail.com

© ${new Date().getFullYear()} e-Cunga Portal. All rights reserved.
  `;

  return sendMail({ to: email, subject, text, html });
}
