import type { Request, Response } from 'express';
import { isDatabaseReady } from '../config/database.js';
import ContactInquiry from '../models/ContactInquiry.js';
import { emailContactInquiryToAdmins, sendContactConfirmationEmail } from '../services/email/marketing.emails.js';
import { isNonEmptyString } from '../utils/validation.js';

export async function submitContactInquiry(req: Request, res: Response) {
  try {
    const { firstName, lastName, email, industry, message } = req.body || {};

    if (!isNonEmptyString(firstName, 120) || !isNonEmptyString(lastName, 120)) {
      return res.status(400).json({ error: 'First and last name are required.' });
    }
    if (!isNonEmptyString(email, 254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'A valid work email is required.' });
    }
    if (!isNonEmptyString(message, 8000)) {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const ind = typeof industry === 'string' ? industry.trim().slice(0, 120) : '';

    if (isDatabaseReady()) {
      const inquiry = await ContactInquiry.create({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        industry: ind,
        message: message.trim(),
      });

      const inquiryPayload = {
        firstName: inquiry.firstName,
        lastName: inquiry.lastName,
        email: inquiry.email,
        industry: inquiry.industry,
        message: inquiry.message,
        createdAt: inquiry.createdAt,
      };

      // Send confirmation email (don't block response if email fails)
      sendContactConfirmationEmail({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
      }).catch(err => {
        console.error('Failed to send contact confirmation email:', err);
      });

      emailContactInquiryToAdmins(inquiryPayload).catch(err => {
        console.error('Failed to send contact inquiry admin notification:', err);
      });
      
      return res.status(201).json({ ok: true, persisted: true });
    }

    return res.status(201).json({ ok: true, persisted: false });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not send your message. Try again later.' });
  }
}
