const fs = require('fs');
const path = require('path');
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');

function createUploadRoutes() {
    const router = express.Router();
    const uploadDir = path.resolve(__dirname, '..', '..', 'uploads');

    if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
    }

    router.post('/image', requireAuth, requireAdmin, async (req, res, next) => {
        try {
            const { fileName, contentType, base64Data } = req.body || {};
            if (!fileName || !base64Data) {
                throw new HttpError(400, 'fileName and base64Data are required', 'UPLOAD_INVALID');
            }

            const extension = path.extname(fileName) || '.png';
            const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`;
            const filePath = path.join(uploadDir, safeName);
            const normalized = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;

            fs.writeFileSync(filePath, Buffer.from(normalized, 'base64'));

            res.status(201).json({
                fileName: safeName,
                contentType: contentType || 'image/png',
                url: `/uploads/${safeName}`
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = { createUploadRoutes };
