import type { Request, Response } from 'express';
import PortalChatThread from '../models/PortalChatThread.js';
import PortalChatMessage from '../models/PortalChatMessage.js';
import { uploadBufferToCloudinary } from '../config/cloudinary.js';
import { rasterImageToWebpIfNeeded } from '../utils/imageToWebp.js';

export async function uploadMedia(req: Request, res: Response) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'No file.' });
    }

    const companyId = String(req.user.companyId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const userId = String(req.user.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const folder = `ecunga/${companyId}/${userId}`;

    let resourceType: 'auto' | 'image' | 'video' | 'raw' = 'auto';
    if (req.file.mimetype.startsWith('image/')) resourceType = 'image';
    else if (req.file.mimetype.startsWith('video/')) resourceType = 'video';
    else if (req.file.mimetype === 'application/pdf') resourceType = 'raw';

    let uploadBuffer = req.file.buffer;
    let storedFormat = 'original';
    if (resourceType === 'image') {
      const { buffer: webpBuf, format } = await rasterImageToWebpIfNeeded(uploadBuffer, req.file.mimetype);
      uploadBuffer = webpBuf;
      storedFormat = format;
    }

    const result = await uploadBufferToCloudinary(uploadBuffer, {
      folder,
      resourceType,
      public_id: req.file.mimetype === 'application/pdf'
        ? `${(req.file.originalname || 'document').replace(/\.[^/.]+$/, '')}_${Date.now()}.pdf`
        : undefined,
    });
    if (!result) throw new Error('Cloudinary returned no upload result.'); // same 500 path as before

    res.status(201).json({
      url: result.secure_url,
      secure_url: result.secure_url,
      publicId: result.public_id,
      resourceType: result.resource_type || resourceType,
      format: storedFormat,
      bytes: result.bytes || uploadBuffer.length,
      originalName: req.file.originalname || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Upload to Cloudinary failed.' });
  }
}

export async function listMediaLibrary(req: Request, res: Response) {
  try {
    const userId = String(req.user.id);
    const threads = await PortalChatThread.find({
      companyId: req.user.companyId,
      participantIds: userId,
    })
      .select('_id')
      .lean();
    const threadIds = threads.map((t) => t._id);
    if (!threadIds.length) {
      return res.json({ items: [] });
    }

    const limit = Math.min(Number(req.query.limit) || 60, 120);
    const messages = await PortalChatMessage.find({
      threadId: { $in: threadIds },
      companyId: req.user.companyId,
      deletedAt: null,
      'media.0': { $exists: true },
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const items = [];
    for (const m of messages) {
      for (const med of m.media || []) {
        items.push({
          messageId: m._id,
          threadId: m.threadId,
          url: med.url,
          resourceType: med.resourceType,
          originalName: med.originalName || '',
          createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : '',
        });
      }
    }

    res.json({ items: items.slice(0, limit) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load media library.' });
  }
}
