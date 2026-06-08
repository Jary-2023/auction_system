const { UserAddress } = require('../models');
const { HttpError } = require('../utils/httpError');

async function listAddresses(userId) {
    return UserAddress.findAll({
        where: { userId },
        order: [['isDefault', 'DESC'], ['createdAt', 'DESC']]
    });
}

async function createAddress(userId, payload) {
    const receiverName = String(payload?.receiverName || '').trim();
    const receiverPhone = String(payload?.receiverPhone || '').trim();
    const detailAddress = String(payload?.detailAddress || '').trim();

    if (!receiverName || !receiverPhone || !detailAddress) {
      throw new HttpError(400, 'receiverName, receiverPhone and detailAddress are required', 'ADDRESS_INVALID');
    }

    if (payload?.isDefault) {
        await UserAddress.update({ isDefault: false }, { where: { userId } });
    }

    return UserAddress.create({
        userId,
        receiverName,
        receiverPhone,
        province: String(payload?.province || '').trim(),
        city: String(payload?.city || '').trim(),
        district: String(payload?.district || '').trim(),
        detailAddress,
        isDefault: Boolean(payload?.isDefault)
    });
}

module.exports = {
    listAddresses,
    createAddress
};
