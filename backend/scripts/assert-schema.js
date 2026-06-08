const { sequelize } = require('../src/models');
const { assertCriticalSchema } = require('../src/services/schemaIntegrityService');

async function main() {
    try {
        await assertCriticalSchema(sequelize);
        console.log(JSON.stringify({
            ok: true,
            message: 'critical schema is ready'
        }, null, 2));
    } finally {
        await sequelize.close();
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
