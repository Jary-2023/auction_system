const { primaryCategories = [] } = require('../config/sellerRuleCatalog.json');

const DEFAULT_CATEGORY = '其他';

const CATEGORY_OPTIONS = Array.from(new Set([
    ...primaryCategories
        .map((category) => String(category?.primaryCategory || '').trim())
        .filter(Boolean),
    DEFAULT_CATEGORY
]));

const CATEGORY_ALIASES = new Map([
    [DEFAULT_CATEGORY, DEFAULT_CATEGORY],
    ['未分类', DEFAULT_CATEGORY],
    ['鏈垎绫?', DEFAULT_CATEGORY],
    ['閺堫亜鍨庣猾?', DEFAULT_CATEGORY],
    ...CATEGORY_OPTIONS.map((category) => [category, category])
]);

function normalizeCategory(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) {
        return DEFAULT_CATEGORY;
    }

    return CATEGORY_ALIASES.get(text) || text;
}

module.exports = {
    CATEGORY_OPTIONS,
    DEFAULT_CATEGORY,
    normalizeCategory,
};
