const path = require('path');
const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const { UploadedImage } = require('../models');

function createUploadRoutes() {
    const router = express.Router();

    router.post('/image', requireAuth, requireMerchantAdmin, async (req, res, next) => {
        try {
            const { fileName, contentType, base64Data } = req.body || {};
            if (!fileName || !base64Data) {
                throw new HttpError(400, 'fileName and base64Data are required', 'UPLOAD_INVALID');
            }

            const extension = path.extname(fileName) || '.png';
            const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`;
            const normalized = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
            const buffer = Buffer.from(normalized, 'base64');

            if (!buffer.length) {
                throw new HttpError(400, 'image payload is empty', 'UPLOAD_EMPTY');
            }

            await UploadedImage.create({
                storageKey: safeName,
                originalFileName: fileName,
                contentType: contentType || 'image/png',
                sizeBytes: buffer.length,
                data: buffer
            });

            res.status(201).json({
                fileName: safeName,
                contentType: contentType || 'image/png',
                url: `/api/uploads/image/${safeName}`
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/image/:storageKey', async (req, res, next) => {
        try {
            const image = await UploadedImage.findOne({
                where: { storageKey: req.params.storageKey }
            });

            if (!image) {
                throw new HttpError(404, 'image not found', 'IMAGE_NOT_FOUND');
            }

            res.setHeader('Content-Type', image.contentType || 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.send(image.data);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createUploadRoutes };
