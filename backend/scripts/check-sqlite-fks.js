const { sequelize } = require('../src/models');

async function main() {
    if (sequelize.getDialect() !== 'sqlite') {
        console.log('This check only runs for SQLite.');
        process.exit(0);
    }

    const [rows] = await sequelize.query('PRAGMA foreign_key_check;');
    if (!rows.length) {
        console.log('OK: no SQLite foreign key violations found.');
        process.exit(0);
    }

    console.log('Foreign key violations detected:');
    rows.forEach((row, index) => {
        console.log(
            `${index + 1}. table=${row.table}, rowid=${row.rowid}, parent=${row.parent}, fkIndex=${row.fkid}`,
        );
    });

    process.exit(1);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
