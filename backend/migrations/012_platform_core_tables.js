async function up({ context, Sequelize }) {
    const { DataTypes } = Sequelize;

    async function createTable(name, definition) {
        await context.createTable(name, {
            id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
            ...definition,
            createdAt: { type: DataTypes.DATE, allowNull: false },
            updatedAt: { type: DataTypes.DATE, allowNull: false }
        });
    }

    await createTable('MerchantProfiles', {
        userId: { type: DataTypes.INTEGER, allowNull: false, unique: true, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        storeName: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        companyName: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        contactName: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        contactPhone: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        licenseNumber: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        reviewStatus: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' }
    });
    await createTable('PaymentOrders', {
        orderId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Orders', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        buyerId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        paymentChannel: { type: DataTypes.STRING, allowNull: false, defaultValue: 'mock_gateway' },
        externalPaymentNo: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        paidAt: { type: DataTypes.DATE, allowNull: true }
    });
    await createTable('DepositLedgers', {
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        orderId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Orders', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        type: { type: DataTypes.STRING, allowNull: false },
        amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        balanceAfter: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        note: { type: DataTypes.STRING, allowNull: false, defaultValue: '' }
    });
    await createTable('WalletLedgers', {
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        orderId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Orders', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        paymentOrderId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'PaymentOrders', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        type: { type: DataTypes.STRING, allowNull: false },
        amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
        note: { type: DataTypes.STRING, allowNull: false, defaultValue: '' }
    });
    await createTable('UserAddresses', {
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        receiverName: { type: DataTypes.STRING, allowNull: false },
        receiverPhone: { type: DataTypes.STRING, allowNull: false },
        province: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        city: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        district: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        detailAddress: { type: DataTypes.STRING, allowNull: false },
        isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
    });
    await createTable('Shipments', {
        orderId: { type: DataTypes.INTEGER, allowNull: false, unique: true, references: { model: 'Orders', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        courierCompany: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        trackingNo: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        shippedAt: { type: DataTypes.DATE, allowNull: true },
        deliveredAt: { type: DataTypes.DATE, allowNull: true }
    });
    await createTable('AfterSaleRequests', {
        orderId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Orders', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        buyerId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'refund' },
        reason: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        resolution: { type: DataTypes.TEXT, allowNull: true }
    });
    await createTable('AfterSaleEvidences', {
        afterSaleRequestId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'AfterSaleRequests', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        fileUrl: { type: DataTypes.STRING, allowNull: false },
        fileType: { type: DataTypes.STRING, allowNull: false, defaultValue: 'image' }
    });
    await createTable('Notifications', {
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        title: { type: DataTypes.STRING, allowNull: false },
        content: { type: DataTypes.TEXT, allowNull: false },
        type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'system' },
        isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
    });
    await createTable('AuditLogs', {
        actorUserId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        action: { type: DataTypes.STRING, allowNull: false },
        targetType: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        targetId: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
        detail: { type: DataTypes.TEXT, allowNull: false, defaultValue: '{}' }
    });
    await createTable('Roles', {
        code: { type: DataTypes.STRING, allowNull: false, unique: true },
        name: { type: DataTypes.STRING, allowNull: false }
    });
    await createTable('Permissions', {
        code: { type: DataTypes.STRING, allowNull: false, unique: true },
        name: { type: DataTypes.STRING, allowNull: false }
    });
    await createTable('RolePermissions', {
        roleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Roles', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        permissionId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Permissions', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' }
    });
    await createTable('UserRoles', {
        userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
        roleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'Roles', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' }
    });
    await createTable('RiskEvents', {
        userId: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'Users', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' },
        category: { type: DataTypes.STRING, allowNull: false },
        level: { type: DataTypes.STRING, allowNull: false, defaultValue: 'medium' },
        detail: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' }
    });
    await createTable('ContentReviewTasks', {
        entityType: { type: DataTypes.STRING, allowNull: false },
        entityId: { type: DataTypes.STRING, allowNull: false },
        reviewType: { type: DataTypes.STRING, allowNull: false, defaultValue: 'manual' },
        status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
        comment: { type: DataTypes.TEXT, allowNull: true }
    });

    await context.addIndex('RolePermissions', ['roleId', 'permissionId'], { unique: true, name: 'role_permissions_unique' });
    await context.addIndex('UserRoles', ['userId', 'roleId'], { unique: true, name: 'user_roles_unique' });
}

module.exports = { up };
