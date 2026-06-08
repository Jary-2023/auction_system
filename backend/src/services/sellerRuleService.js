const catalog = require('../config/sellerRuleCatalog.json');

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

function getSellerRuleCatalog() {
    return catalog;
}

function listAvailableItemCategories() {
    return Array.from(new Set([
        ...catalog.primaryCategories
            .map((category) => String(category?.primaryCategory || '').trim())
            .filter(Boolean),
        '其他'
    ])).map((name) => ({ name }));
}

function listAllRuleEntries() {
    return catalog.primaryCategories.flatMap((category) => category.entries.map((entry) => ({
        primaryCategory: category.primaryCategory,
        qualificationRequirements: category.qualificationRequirements,
        ...entry
    })));
}

function findCategoryRule({ primaryCategory, secondaryCategory }) {
    const normalizedPrimary = normalizeText(primaryCategory);
    const normalizedSecondary = normalizeText(secondaryCategory);

    for (const category of catalog.primaryCategories) {
        if (normalizeText(category.primaryCategory) !== normalizedPrimary) {
            continue;
        }

        const entry = category.entries.find((item) => normalizeText(item.secondaryCategory) === normalizedSecondary);
        if (!entry) {
            continue;
        }

        return {
            primaryCategory: category.primaryCategory,
            qualificationRequirements: category.qualificationRequirements,
            ...entry
        };
    }

    return null;
}

function findSpecialMerchantRule(merchantType) {
    const normalizedType = normalizeText(merchantType);
    return catalog.specialMerchantTypes.find((item) => normalizeText(item.merchantType) === normalizedType) || null;
}

function buildApplicationQuote({ merchantType, primaryCategory, secondaryCategory }) {
    const specialRule = findSpecialMerchantRule(merchantType);
    const categoryRule = primaryCategory && secondaryCategory
        ? findCategoryRule({ primaryCategory, secondaryCategory })
        : null;

    const depositAmount = specialRule?.depositAmount ?? categoryRule?.depositAmount ?? 0;
    const serviceRate = categoryRule?.serviceRate ?? null;

    return {
        merchantType: merchantType || '',
        primaryCategory: primaryCategory || '',
        secondaryCategory: secondaryCategory || '',
        depositAmount,
        serviceRate,
        serviceRateDisplay: serviceRate === null ? (specialRule?.serviceRateNote || '待定') : `${(serviceRate * 100).toFixed(1)}%`,
        qualificationRequirements: [
            ...new Set([
                ...(catalog.baseConditions || []),
                ...(specialRule?.qualificationRequirements || []),
                ...(categoryRule?.qualificationRequirements || [])
            ])
        ],
        matchedBy: specialRule ? 'special_merchant' : (categoryRule ? 'category_rule' : 'none')
    };
}

module.exports = {
    getSellerRuleCatalog,
    listAvailableItemCategories,
    listAllRuleEntries,
    findCategoryRule,
    findSpecialMerchantRule,
    buildApplicationQuote
};
