'use strict';

module.exports = {
    async up({ context: queryInterface, Sequelize }) {
        const table = await queryInterface.describeTable('SettlementStatements');

        if (!table.businessKey) {
            await queryInterface.addColumn('SettlementStatements', 'businessKey', {
                type: Sequelize.STRING,
                allowNull: true
            });
        }

        const indexes = await queryInterface.showIndex('SettlementStatements');
        const hasBusinessKeyIndex = indexes.some((item) => String(item.name || '').toLowerCase() === 'settlement_statements_business_key');
        if (!hasBusinessKeyIndex) {
            await queryInterface.addIndex('SettlementStatements', ['businessKey'], {
                unique: true,
                name: 'settlement_statements_business_key'
            });
        }
    }
};
