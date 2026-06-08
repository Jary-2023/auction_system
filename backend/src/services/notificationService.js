const { Notification } = require('../models');

async function createNotification({ userId, title, content, type = 'system' }) {
    return Notification.create({
        userId,
        title,
        content,
        type
    });
}

async function listNotifications(userId) {
    return Notification.findAll({
        where: { userId },
        order: [['createdAt', 'DESC']]
    });
}

async function markNotificationRead(notificationId, userId) {
    const notification = await Notification.findOne({
        where: {
            id: notificationId,
            userId
        }
    });
    if (!notification) {
        return null;
    }
    notification.isRead = true;
    await notification.save();
    return notification;
}

module.exports = {
    createNotification,
    listNotifications,
    markNotificationRead
};
