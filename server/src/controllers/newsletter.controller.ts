import type { Request, Response } from 'express';
import { isDatabaseReady } from '../config/database.js';
import NewsletterSubscription from '../models/NewsletterSubscription.js';
import { emailNewNewsletterSubscriberToAdmins, sendNewsletterWelcomeEmail } from '../services/email/marketing.emails.js';
import { isValidEmail } from '../utils/validation.js';

// Subscribe to newsletter
export async function subscribe(req: Request, res: Response) {
  try {
    const { email } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }

    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Database not ready. Please try again later.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if already subscribed
    const existing = await NewsletterSubscription.findOne({ email: normalizedEmail });
    
    if (existing) {
      if (existing.status === 'active') {
        return res.status(200).json({ 
          ok: true, 
          message: 'You are already subscribed to our newsletter.' 
        });
      } else {
        // Reactivate subscription
        existing.status = 'active';
        existing.subscribedAt = new Date();
        existing.unsubscribedAt = undefined;
        await existing.save();
        
        // Send welcome email
        sendNewsletterWelcomeEmail(normalizedEmail).catch(err => {
          console.error('Failed to send newsletter welcome email:', err);
        });

        emailNewNewsletterSubscriberToAdmins({
          email: normalizedEmail,
          source: existing.source || 'website_footer',
          subscribedAt: existing.subscribedAt,
        }).catch(err => {
          console.error('Failed to send newsletter subscriber admin notification:', err);
        });

        return res.status(200).json({ 
          ok: true, 
          message: 'Welcome back! Your subscription has been reactivated.' 
        });
      }
    }

    // Create new subscription
    await NewsletterSubscription.create({
      email: normalizedEmail,
      status: 'active',
      source: 'website_footer'
    });

    // Send welcome email (don't block response if email fails)
    sendNewsletterWelcomeEmail(normalizedEmail).catch(err => {
      console.error('Failed to send newsletter welcome email:', err);
    });

    emailNewNewsletterSubscriberToAdmins({
      email: normalizedEmail,
      source: 'website_footer',
      subscribedAt: new Date(),
    }).catch(err => {
      console.error('Failed to send newsletter subscriber admin notification:', err);
    });

    return res.status(201).json({ 
      ok: true, 
      message: 'Successfully subscribed! Check your email for confirmation.' 
    });
  } catch (err) {
    console.error('Newsletter subscription error:', err);
    return res.status(500).json({ 
      error: 'Could not process subscription. Please try again later.' 
    });
  }
}

// Unsubscribe from newsletter
export async function unsubscribe(req: Request, res: Response) {
  try {
    const { email } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }

    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Database not ready. Please try again later.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const subscription = await NewsletterSubscription.findOne({ email: normalizedEmail });

    if (!subscription) {
      return res.status(404).json({ error: 'Email not found in our subscription list.' });
    }

    if (subscription.status === 'unsubscribed') {
      return res.status(200).json({ 
        ok: true, 
        message: 'You are already unsubscribed.' 
      });
    }

    subscription.status = 'unsubscribed';
    subscription.unsubscribedAt = new Date();
    await subscription.save();

    return res.status(200).json({ 
      ok: true, 
      message: 'Successfully unsubscribed from our newsletter.' 
    });
  } catch (err) {
    console.error('Newsletter unsubscribe error:', err);
    return res.status(500).json({ 
      error: 'Could not process unsubscription. Please try again later.' 
    });
  }
}
