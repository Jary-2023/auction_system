const fs = require('fs');
const path = require('path');
const env = require('./env');

const backendRoot = path.resolve(__dirname, '..', '..');
const localConfigPath = path.join(backendRoot, 'config', 'llm.local.json');
const exampleConfigPath = path.join(backendRoot, 'config', 'llm.example.json');

function readJsonFile(filePath) {
    if (!fs.existsSync(filePath)) {
        return null;
    }

    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (_error) {
        return null;
    }
}

const fileConfig = readJsonFile(localConfigPath) || readJsonFile(exampleConfigPath) || {};

function pick(value, fallback = '') {
    return typeof value === 'string' ? value.trim() : fallback;
}

const provider = pick(process.env.LLM_PROVIDER, fileConfig.provider || 'doubao');
const doubao = fileConfig.doubao || {};
const assistant = fileConfig.assistant || {};

module.exports = {
    provider,
    doubao: {
        enabled: process.env.DOUBAO_ENABLED
            ? process.env.DOUBAO_ENABLED === 'true'
            : Boolean(doubao.enabled),
        apiKey: pick(process.env.DOUBAO_API_KEY, pick(doubao.apiKey)),
        endpointId: pick(process.env.DOUBAO_ENDPOINT_ID, pick(doubao.endpointId)),
        baseUrl: pick(process.env.DOUBAO_BASE_URL, pick(doubao.baseUrl, 'https://ark.cn-beijing.volces.com/api/v3')),
        model: pick(process.env.DOUBAO_MODEL, pick(doubao.model))
    },
    assistant: {
        enabled: process.env.AUCTION_ASSISTANT_ENABLED
            ? process.env.AUCTION_ASSISTANT_ENABLED === 'true'
            : assistant.enabled !== false,
        fallbackSummaryEnabled: process.env.AUCTION_ASSISTANT_FALLBACK_SUMMARY
            ? process.env.AUCTION_ASSISTANT_FALLBACK_SUMMARY === 'true'
            : assistant.fallbackSummaryEnabled !== false,
        systemPrompt: pick(
            process.env.AUCTION_ASSISTANT_SYSTEM_PROMPT,
            pick(
                assistant.systemPrompt,
                '你是拍卖直播间里的竞拍小助手。你的任务是基于拍品资料、当前价格状态、商家讲解文本，生成简洁、可信、不要夸大的中文摘要。不能编造未提供的信息。'
            )
        ),
        qaSystemPrompt: pick(
            process.env.AUCTION_ASSISTANT_QA_SYSTEM_PROMPT,
            pick(
                assistant.qaSystemPrompt,
                '你是拍卖直播间里的竞拍小助手。你只能基于当前拍品资料、当前拍卖状态、会话内已有讲解文本来回答问题，不能编造。回答使用中文，简洁直接。'
            )
        )
    },
    projectConfigPath: localConfigPath,
    nodeEnv: env.nodeEnv
};
