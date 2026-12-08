import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requirePlatformAdmin } from '../middleware/platformAdmin.js';
import { requireCloudinary } from '../middleware/cloudinary.js';
import {
  campaignUpload,
  contactReplyUpload,
  handleOptionalMultipartUpload,
  handleUpload,
  partnerLogoUpload,
} from '../middleware/upload.js';
import * as adminController from '../controllers/admin.controller.js';

/** /api/admin — platform back-office (platform-tenant admins only). */
const router = Router();

router.use(requireAuth, requireRoles('admin'), requirePlatformAdmin);

// ===== CONTACT INQUIRIES =====
router.get('/contact-inquiries', adminController.listContactInquiries);
router.get('/contact-inquiries/:id', adminController.getContactInquiry);
router.delete('/contact-inquiries/:id', adminController.deleteContactInquiry);
router.patch('/contact-inquiries/:id/read', adminController.markContactInquiryRead);
// Accepts JSON (preferred) or multipart/form-data when raw files are attached.
router.post(
  '/contact-inquiries/:id/reply',
  handleOptionalMultipartUpload(contactReplyUpload.array('files', 5), 'Upload error.'),
  adminController.replyToContactInquiry
);

// ===== NEWSLETTER SUBSCRIPTIONS =====
router.get('/newsletter-subscriptions', adminController.listNewsletterSubscriptions);
router.get('/newsletter-subscriptions/:id', adminController.getNewsletterSubscription);
router.delete('/newsletter-subscriptions/:id', adminController.deleteNewsletterSubscription);
router.get('/newsletter-subscriptions-export', adminController.exportNewsletterSubscriptions);

// ===== NEWS CAMPAIGNS =====
router.get('/news-campaigns/audience', adminController.getCampaignAudience);
router.get('/news-campaigns', adminController.listNewsCampaigns);
router.post(
  '/news-campaigns/upload',
  requireCloudinary,
  handleUpload(campaignUpload.single('file')),
  adminController.uploadCampaignAttachment
);
router.post('/news-campaigns/preview', adminController.previewNewsCampaign);
router.post('/news-campaigns', adminController.createNewsCampaign);
router.post('/news-campaigns/:id/send', adminController.sendCampaign);

// ===== TRUSTED PARTNERS (homepage logos) =====
router.get('/trusted-partners', adminController.listTrustedPartners);
router.post(
  '/trusted-partners/upload',
  requireCloudinary,
  handleUpload(partnerLogoUpload.single('file')),
  adminController.uploadTrustedPartnerLogo
);
router.post('/trusted-partners', adminController.createTrustedPartner);
router.patch('/trusted-partners/:id', adminController.updateTrustedPartner);
router.delete('/trusted-partners/:id', adminController.deleteTrustedPartner);

export default router;
