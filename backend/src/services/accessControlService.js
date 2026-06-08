const { Permission, Role, User, UserRole, sequelize } = require('../models');

async function ensureAclTablesExist() {
    const queryInterface = sequelize.getQueryInterface();
    const tables = await queryInterface.showAllTables();
    const normalized = new Set(
        tables.map((entry) => {
            if (typeof entry === 'string') {
                return entry.toLowerCase();
            }
            if (entry && typeof entry === 'object' && entry.tableName) {
                return String(entry.tableName).toLowerCase();
            }
            return String(entry).toLowerCase();
        })
    );

    const required = ['roles', 'permissions', 'rolepermissions', 'userroles'];
    const missing = required.filter((name) => !normalized.has(name));

    if (missing.length > 0) {
        throw new Error(
            `ACL tables missing: ${missing.join(', ')}. Run database migrations before starting the service.`
        );
    }
}

async function ensureDefaultPermissions() {
    await ensureAclTablesExist();

    const permissions = [
        ['order.manage', '订单管理'],
        ['finance.view', '财务查看'],
        ['user.manage', '用户管理'],
        ['review.manage', '审核管理']
    ];

    for (const [code, name] of permissions) {
        // eslint-disable-next-line no-await-in-loop
        await Permission.findOrCreate({ where: { code }, defaults: { code, name } });
    }

    const roles = [
        ['merchant_admin', '商家管理员'],
        ['platform_admin', '平台管理员']
    ];

    for (const [code, name] of roles) {
        // eslint-disable-next-line no-await-in-loop
        await Role.findOrCreate({ where: { code }, defaults: { code, name } });
    }
}

async function getUserRoles(userId) {
    const user = await User.findByPk(userId, {
        include: [{ model: Role, as: 'roles' }]
    });
    return user?.roles || [];
}

async function assignRole(userId, roleCode, options = {}) {
    const role = await Role.findOne({
        where: { code: roleCode },
        transaction: options.transaction
    });
    if (!role) {
        return null;
    }

    return UserRole.findOrCreate({
        where: {
            userId,
            roleId: role.id
        },
        defaults: {
            userId,
            roleId: role.id
        },
        transaction: options.transaction
    });
}

module.exports = {
    ensureDefaultPermissions,
    getUserRoles,
    assignRole
};
