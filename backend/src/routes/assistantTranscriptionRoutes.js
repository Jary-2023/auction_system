const express = require('express');
const { requireAuth, requireMerchantAdmin } = require('../middleware/auth');

function createAssistantTranscriptionRoutes({ assistantTranscriptionService }) {
    const router = express.Router();

    router.post('/transcriptions', requireAuth, requireMerchantAdmin, express.raw({
        type: () => true,
        limit: '25mb'
    }), async (req, res, next) => {
        try {
            const contentType = req.headers['content-type'] || '';
            const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
            const boundary = match?.[1] || match?.[2];
            if (!boundary) {
                return res.status(400).json({
                    error: {
                        code: 'MULTIPART_BOUNDARY_REQUIRED',
                        message: 'multipart/form-data boundary is required',
                        details: null
                    }
                });
            }

            const result = parseMultipartBuffer(req.body, boundary);
            const transcription = await assistantTranscriptionService.transcribeAudio(result);
            res.json(transcription);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

function parseMultipartBuffer(body, boundary) {
    const marker = Buffer.from(`--${boundary}`);
    const fileToken = Buffer.from('name="file"');
    const filenameToken = /filename="([^"]+)"/i;
    const typeToken = /content-type:\s*([^\r\n]+)/i;
    const parts = [];
    let searchFrom = 0;

    while (searchFrom < body.length) {
        const start = body.indexOf(marker, searchFrom);
        if (start === -1) break;
        const next = body.indexOf(marker, start + marker.length);
        if (next === -1) break;
        parts.push(body.subarray(start + marker.length + 2, next - 2));
        searchFrom = next;
    }

    for (const part of parts) {
        if (part.indexOf(fileToken) === -1) continue;
        const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
        if (headerEnd === -1) continue;
        const headerText = part.subarray(0, headerEnd).toString('utf8');
        const fileName = headerText.match(filenameToken)?.[1] || 'audio.webm';
        const contentType = headerText.match(typeToken)?.[1]?.trim() || 'audio/webm';
        const buffer = part.subarray(headerEnd + 4);
        return { buffer, fileName, contentType };
    }

    throw new Error('audio file part not found');
}

module.exports = { createAssistantTranscriptionRoutes };
