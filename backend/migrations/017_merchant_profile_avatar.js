module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('MerchantProfiles', 'avatarUrl', {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: ''
        });
    }
};

