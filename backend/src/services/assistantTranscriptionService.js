const env = require('../config/env');
const { HttpError } = require('../utils/httpError');

function extractText(payload) {
    if (!payload) return '';
    if (typeof payload.text === 'string') return payload.text.trim();
    if (Array.isArray(payload.segments)) {
        return payload.segments.map((segment) => String(segment?.text || '')).join('').trim();
    }
    if (Array.isArray(payload.results)) {
        return payload.results.map((segment) => String(segment?.text || segment?.sentence || '')).join('').trim();
    }
    return '';
}

class AssistantTranscriptionService {
    async transcribeAudio({ buffer, fileName = 'audio.webm', contentType = 'audio/webm' }) {
        if (!buffer || !buffer.length) {
            throw new HttpError(400, 'audio file is required', 'ASSISTANT_AUDIO_REQUIRED');
        }

        const formData = new FormData();
        const blob = new Blob([buffer], { type: contentType || 'audio/webm' });
        formData.append('file', blob, fileName);
        formData.append('model', env.funAsrModel);
        formData.append('response_format', 'verbose_json');

        let response;
        try {
            response = await fetch(`${env.funAsrBaseUrl}/v1/audio/transcriptions`, {
                method: 'POST',
                body: formData,
            });
        } catch (error) {
            throw new HttpError(502, `FunASR service is unavailable: ${error.message}`, 'FUNASR_UNAVAILABLE');
        }

        const text = await response.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = { rawText: text };
        }

        if (!response.ok) {
            throw new HttpError(502, data?.error?.message || 'FunASR transcription failed', 'FUNASR_TRANSCRIBE_FAILED');
        }

        return {
            text: extractText(data),
            raw: data,
        };
    }
}

module.exports = {
    AssistantTranscriptionService,
};
