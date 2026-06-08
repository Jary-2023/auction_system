const { AuctionAssistantSession, AuctionAssistantMessage, Auction, AuctionItem, User } = require('../models');
const { AUCTION_STATUS } = require('../constants');
const { HttpError } = require('../utils/httpError');
const llmConfig = require('../config/llm');

function normalizeBullets(input) {
    const values = Array.isArray(input) ? input : [];
    return values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .slice(0, 6);
}

function resolveAuctionStatusLabel(status) {
    const normalized = String(status || '').toUpperCase();
    if ([AUCTION_STATUS.ACTIVE, AUCTION_STATUS.EXTENDED].includes(normalized)) return '竞拍中';
    if (normalized === AUCTION_STATUS.SOLD) return '已卖出';
    if (normalized === AUCTION_STATUS.FAILED) return '流拍';
    if (normalized === AUCTION_STATUS.CANCELLED) return '已结束';
    return '待开拍';
}

function formatMoney(value) {
    return Number(value || 0).toFixed(2);
}

function buildFallbackSummary(auction, transcriptTexts = []) {
    const item = auction.item || {};
    const bullets = [
        `拍品状态：${resolveAuctionStatusLabel(auction.status)}，当前价 ¥ ${formatMoney(auction.currentPrice || auction.startingPrice)}。`,
        item.specification ? `规格信息：${item.specification}。` : null,
        item.era ? `年代信息：${item.era}。` : null,
        item.source ? `来源信息：${item.source}。` : null,
        transcriptTexts.length ? `最新讲解：${transcriptTexts[transcriptTexts.length - 1]}` : null
    ].filter(Boolean);

    return {
        summary: transcriptTexts.length
            ? transcriptTexts.slice(-2).join('\n')
            : (item.description || `当前拍品为 ${item.name || auction.title}，可结合价格与规格信息快速了解卖点。`),
        bullets: normalizeBullets(bullets)
    };
}

function extractModelText(payload) {
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
        return content.trim();
    }
    if (Array.isArray(content)) {
        return content
            .map((item) => {
                if (typeof item === 'string') {
                    return item;
                }
                if (item && typeof item.text === 'string') {
                    return item.text;
                }
                return '';
            })
            .join('\n')
            .trim();
    }
    return '';
}

function parseSummaryText(text) {
    const normalized = String(text || '').trim();
    if (!normalized) {
        return { summary: '', bullets: [] };
    }

    const lines = normalized
        .split('\n')
        .map((line) => line.replace(/^[\-\d\.\s•]+/, '').trim())
        .filter(Boolean);

    const bullets = lines.slice(0, 6);
    return {
        summary: normalized,
        bullets: normalizeBullets(bullets.length ? bullets : [normalized])
    };
}

function normalizeSessionMessages(messages = []) {
    return messages
        .map((message) => ({
            role: message.role,
            messageType: message.messageType,
            content: message.content
        }))
        .filter((message) => Boolean(message.content));
}

function buildSummaryPrompt(auction, transcriptTexts = []) {
    const item = auction.item || {};
    const latestTranscript = transcriptTexts.slice(-5).join('\n');
    return [
        `当前拍品：${item.name || auction.title || '未命名拍品'}`,
        `拍品描述：${item.description || '无'}`,
        `来源：${item.source || '无'}`,
        `年代：${item.era || '无'}`,
        `规格：${item.specification || '无'}`,
        `拍卖状态：${resolveAuctionStatusLabel(auction.status)}`,
        `当前价格：￥${formatMoney(auction.currentPrice || auction.startingPrice)}`,
        `起拍价：￥${formatMoney(auction.startingPrice)}`,
        latestTranscript ? `最近讲解：\n${latestTranscript}` : '最近讲解：无',
        '请输出中文直播间内容总结纪要，控制在3-5行。',
        '每行只表达一个不同信息点，禁止用不同说法重复拍品编号、状态、起拍价、成交价、信息维度、讲解结论。',
        '如果拍品描述、来源、年代、规格没有公开具体内容，只允许合并说明一次“已登记但未公开具体详情”。',
        '如果近期直播讲解没有有效内容，只说明一次“近期直播讲解暂无有效内容”或等价表达。',
        '不要编造信息，不要输出两段近义复述，不要使用“本次公示”“对应标注”等机械重复表述。'
    ].join('\n');
}

class AuctionAssistantService {
    async generateSummaryWithDoubao(auction, transcriptTexts = []) {
        if (!llmConfig.assistant.enabled || !llmConfig.doubao.enabled || !llmConfig.doubao.apiKey) {
            return null;
        }

        const model = llmConfig.doubao.endpointId || llmConfig.doubao.model;
        if (!model) {
            return null;
        }

        const response = await fetch(`${llmConfig.doubao.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${llmConfig.doubao.apiKey}`
            },
            body: JSON.stringify({
                model,
                temperature: 0.2,
                max_tokens: 280,
                messages: [
                    {
                        role: 'system',
                        content: llmConfig.assistant.systemPrompt
                    },
                    {
                        role: 'user',
                        content: buildSummaryPrompt(auction, transcriptTexts)
                    }
                ]
            })
        });

        if (!response.ok) {
            const text = await response.text();
            throw new Error(`DOUBAO_REQUEST_FAILED ${response.status}: ${text}`);
        }

        const payload = await response.json();
        const text = extractModelText(payload);
        const parsed = parseSummaryText(text);
        if (!parsed.summary) {
            return null;
        }
        return {
            ...parsed,
            source: 'doubao',
            raw: payload
        };
    }

    async answerQuestionWithDoubao(auction, messages, question) {
        if (!llmConfig.assistant.enabled || !llmConfig.doubao.enabled || !llmConfig.doubao.apiKey) {
            return null;
        }

        const model = llmConfig.doubao.endpointId || llmConfig.doubao.model;
        if (!model) {
            return null;
        }

        const item = auction.item || {};
        const history = normalizeSessionMessages(messages)
            .slice(-8)
            .map((message) => `${message.role}/${message.messageType}: ${message.content}`)
            .join('\n');

        const response = await fetch(`${llmConfig.doubao.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${llmConfig.doubao.apiKey}`
            },
            body: JSON.stringify({
                model,
                temperature: 0.2,
                max_tokens: 220,
                messages: [
                    {
                        role: 'system',
                        content: llmConfig.assistant.qaSystemPrompt
                    },
                    {
                        role: 'user',
                        content: [
                            `当前拍品：${item.name || auction.title}`,
                            `拍品描述：${item.description || '无'}`,
                            `来源：${item.source || '无'}`,
                            `年代：${item.era || '无'}`,
                            `规格：${item.specification || '无'}`,
                            `拍卖状态：${resolveAuctionStatusLabel(auction.status)}`,
                            `当前价格：¥${formatMoney(auction.currentPrice || auction.startingPrice)}`,
                            history ? `已有会话：\n${history}` : '已有会话：无',
                            `用户问题：${question}`,
                            '请只基于上述信息回答，不知道就明确说暂无信息。'
                        ].join('\n')
                    }
                ]
            })
        });

        if (!response.ok) {
            const text = await response.text();
            throw new Error(`DOUBAO_QA_REQUEST_FAILED ${response.status}: ${text}`);
        }

        const payload = await response.json();
        return {
            answer: extractModelText(payload) || '暂无可回答的信息。',
            source: 'doubao'
        };
    }

    async ensureSessionForAuction(auctionId) {
        const auction = await Auction.findByPk(auctionId, {
            include: [
                { model: AuctionItem, as: 'item' },
                { model: User, as: 'seller', attributes: ['id', 'username', 'displayName'] }
            ]
        });

        if (!auction) {
            throw new HttpError(404, 'auction not found', 'AUCTION_NOT_FOUND');
        }

        const [session] = await AuctionAssistantSession.findOrCreate({
            where: {
                liveRoomId: auction.liveRoomId,
                auctionId: auction.id
            },
            defaults: {
                liveRoomId: auction.liveRoomId,
                auctionId: auction.id,
                sellerId: auction.sellerId,
                title: auction.item?.name || auction.title,
                status: [AUCTION_STATUS.SOLD, AUCTION_STATUS.FAILED, AUCTION_STATUS.CANCELLED].includes(auction.status) ? 'ENDED' : 'ACTIVE',
                startedAt: auction.startTime || new Date(),
                summary: '',
                summaryBullets: []
            }
        });

        if (!session.summary) {
            const fallback = buildFallbackSummary(auction);
            session.summary = fallback.summary;
            session.summaryBullets = fallback.bullets;
            await session.save();
            await AuctionAssistantMessage.create({
                sessionId: session.id,
                liveRoomId: auction.liveRoomId,
                auctionId: auction.id,
                sellerId: auction.sellerId,
                role: 'assistant',
                messageType: 'summary',
                content: fallback.summary,
                metadata: { bullets: fallback.bullets }
            });
        }

        return { session, auction };
    }

    async closeSessionForAuction(auctionId) {
        const session = await AuctionAssistantSession.findOne({ where: { auctionId: Number(auctionId) } });
        if (!session || session.status === 'ENDED') {
            return session;
        }
        session.status = 'ENDED';
        session.endedAt = session.endedAt || new Date();
        await session.save();
        return session;
    }

    async listSessionsByLiveRoom(liveRoomId, options = {}) {
        const { includeMessages = true, limitMessages = 20 } = options;
        const sessions = await AuctionAssistantSession.findAll({
            where: { liveRoomId: String(liveRoomId) },
            include: [
                {
                    model: Auction,
                    as: 'auction',
                    include: [{ model: AuctionItem, as: 'item' }]
                },
                includeMessages ? {
                    model: AuctionAssistantMessage,
                    as: 'messages',
                    separate: true,
                    limit: limitMessages,
                    order: [['createdAt', 'ASC']]
                } : null
            ].filter(Boolean),
            order: [['createdAt', 'DESC']]
        });

        return sessions.map((session) => serializeSession(session, session.auction, session.messages || []));
    }

    async appendTranscript({ liveRoomId, auctionId, sellerId, content, source = 'manual' }) {
        if (!content || !String(content).trim()) {
            throw new HttpError(400, 'transcript content is required', 'ASSISTANT_TRANSCRIPT_REQUIRED');
        }

        const { session, auction } = await this.ensureSessionForAuction(auctionId);
        const transcriptText = String(content).trim();

        await AuctionAssistantMessage.create({
            sessionId: session.id,
            liveRoomId: String(liveRoomId),
            auctionId: Number(auctionId),
            sellerId: Number(sellerId || auction.sellerId),
            role: 'seller',
            messageType: 'transcript',
            content: transcriptText,
            metadata: { source }
        });

        const recentTranscripts = await AuctionAssistantMessage.findAll({
            where: {
                sessionId: session.id,
                messageType: 'transcript'
            },
            order: [['createdAt', 'ASC']]
        });
        let generated = null;
        try {
            generated = await this.generateSummaryWithDoubao(auction, recentTranscripts.map((item) => item.content));
        } catch (_error) {
            generated = null;
        }

        const fallback = generated || buildFallbackSummary(auction, recentTranscripts.map((item) => item.content));
        session.summary = fallback.summary;
        session.summaryBullets = fallback.bullets;
        await session.save();

        await AuctionAssistantMessage.create({
            sessionId: session.id,
            liveRoomId: String(liveRoomId),
            auctionId: Number(auctionId),
            sellerId: Number(sellerId || auction.sellerId),
            role: 'assistant',
            messageType: 'summary',
            content: fallback.summary,
            metadata: { bullets: fallback.bullets, source: fallback.source || 'fallback' }
        });

        const reloadedSession = await AuctionAssistantSession.findByPk(session.id, {
            include: [
                {
                    model: Auction,
                    as: 'auction',
                    include: [{ model: AuctionItem, as: 'item' }]
                },
                {
                    model: AuctionAssistantMessage,
                    as: 'messages',
                    separate: true,
                    limit: 20,
                    order: [['createdAt', 'ASC']]
                }
            ]
        });

        return serializeSession(reloadedSession, reloadedSession.auction, reloadedSession.messages || []);
    }

    async askQuestion({ liveRoomId, auctionId, userId, question }) {
        if (!question || !String(question).trim()) {
            throw new HttpError(400, 'question is required', 'ASSISTANT_QUESTION_REQUIRED');
        }

        const { session, auction } = await this.ensureSessionForAuction(auctionId);
        const prompt = String(question).trim();

        await AuctionAssistantMessage.create({
            sessionId: session.id,
            liveRoomId: String(liveRoomId),
            auctionId: Number(auctionId),
            sellerId: Number(userId || auction.sellerId),
            role: 'user',
            messageType: 'question',
            content: prompt,
            metadata: {}
        });

        const messages = await AuctionAssistantMessage.findAll({
            where: { sessionId: session.id },
            order: [['createdAt', 'ASC']]
        });

        let answer = null;
        try {
            answer = await this.answerQuestionWithDoubao(auction, messages, prompt);
        } catch (_error) {
            answer = null;
        }

        const replyText = answer?.answer || '当前只能基于已有拍品资料和讲解内容回答，这个问题暂时没有足够信息。';
        await AuctionAssistantMessage.create({
            sessionId: session.id,
            liveRoomId: String(liveRoomId),
            auctionId: Number(auctionId),
            sellerId: Number(userId || auction.sellerId),
            role: 'assistant',
            messageType: 'answer',
            content: replyText,
            metadata: { source: answer?.source || 'fallback' }
        });

        const reloadedSession = await AuctionAssistantSession.findByPk(session.id, {
            include: [
                {
                    model: Auction,
                    as: 'auction',
                    include: [{ model: AuctionItem, as: 'item' }]
                },
                {
                    model: AuctionAssistantMessage,
                    as: 'messages',
                    separate: true,
                    limit: 30,
                    order: [['createdAt', 'ASC']]
                }
            ]
        });

        return serializeSession(reloadedSession, reloadedSession.auction, reloadedSession.messages || []);
    }
}

module.exports = { AuctionAssistantService };
