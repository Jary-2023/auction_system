const { AuditLog } = require('../models');

async function writeAuditLog({ actorUserId = null, action, targetType = '', targetId = '', detail = {}, transaction = null }) {
    return AuditLog.create({
        actorUserId,
        action,
        targetType,
        targetId: String(targetId || ''),
        detail: JSON.stringify(detail || {})
    }, {
        transaction
    });
}

module.exports = { writeAuditLog };
