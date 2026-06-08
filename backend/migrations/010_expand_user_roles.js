async function getPostgresRoleColumnInfo(queryInterface) {
    const [rows] = await queryInterface.sequelize.query(`
        SELECT
            data_type,
            udt_name,
            column_default
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'Users'
          AND column_name = 'role'
        LIMIT 1
    `);

    return rows[0] || null;
}

async function postgresTypeExists(queryInterface, typeName) {
    const [rows] = await queryInterface.sequelize.query(
        `
            SELECT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = :typeName
                  AND n.nspname = current_schema()
            ) AS "exists"
        `,
        {
            replacements: { typeName }
        }
    );

    return Boolean(rows[0]?.exists);
}

async function migratePostgresRoleColumn(queryInterface, targetValuesSql, valueMappingCaseSql, defaultValue) {
    await queryInterface.sequelize.query(`
        DO $$
        BEGIN
            CREATE TYPE "enum_Users_role" AS ENUM (${targetValuesSql});
        EXCEPTION
            WHEN duplicate_object THEN NULL;
        END $$;
    `);

    await queryInterface.sequelize.query(`
        ALTER TABLE "Users"
        ALTER COLUMN "role" DROP DEFAULT,
        ALTER COLUMN "role" TYPE "enum_Users_role"
        USING (
            ${valueMappingCaseSql}
        )::"enum_Users_role",
        ALTER COLUMN "role" SET NOT NULL,
        ALTER COLUMN "role" SET DEFAULT '${defaultValue}';
    `);
}

module.exports = {
    up: async ({ context: queryInterface, Sequelize }) => {
        const dialect = queryInterface.sequelize.getDialect();

        if (dialect === 'postgres') {
            const roleColumn = await getPostgresRoleColumnInfo(queryInterface);
            const currentTypeName = roleColumn?.udt_name;
            const isEnumColumn = roleColumn?.data_type === 'USER-DEFINED';
            const hasLegacyEnum = currentTypeName === 'enum_Users_role' && await postgresTypeExists(queryInterface, 'enum_Users_role');

            if (hasLegacyEnum) {
                await queryInterface.sequelize.query(`
                    ALTER TYPE "enum_Users_role" RENAME TO "enum_Users_role_old";
                `);
                await queryInterface.sequelize.query(`
                    CREATE TYPE "enum_Users_role" AS ENUM ('user', 'merchant_admin', 'platform_admin');
                `);
                await queryInterface.sequelize.query(`
                    ALTER TABLE "Users"
                    ALTER COLUMN "role" DROP DEFAULT,
                    ALTER COLUMN "role" TYPE "enum_Users_role"
                    USING (
                        CASE
                            WHEN "role"::text = 'admin' THEN 'merchant_admin'
                            ELSE "role"::text
                        END
                    )::"enum_Users_role",
                    ALTER COLUMN "role" SET DEFAULT 'user';
                `);
                await queryInterface.sequelize.query(`
                    DROP TYPE "enum_Users_role_old";
                `);
                return;
            }

            await queryInterface.sequelize.query(`
                UPDATE "Users"
                SET "role" = 'merchant_admin'
                WHERE "role" = 'admin'
            `);

            await migratePostgresRoleColumn(
                queryInterface,
                `'user', 'merchant_admin', 'platform_admin'`,
                `
                    CASE
                        WHEN "role"::text = 'admin' THEN 'merchant_admin'
                        ELSE "role"::text
                    END
                `,
                'user'
            );

            if (isEnumColumn && currentTypeName && currentTypeName !== 'enum_Users_role') {
                const oldTypeExists = await postgresTypeExists(queryInterface, currentTypeName);
                if (oldTypeExists) {
                    await queryInterface.sequelize.query(`DROP TYPE IF EXISTS "${currentTypeName}"`);
                }
            }

            return;
        }

        await queryInterface.changeColumn('Users', 'role', {
            type: Sequelize.ENUM('user', 'merchant_admin', 'platform_admin'),
            allowNull: false,
            defaultValue: 'user'
        });
        await queryInterface.sequelize.query(`
            UPDATE Users
            SET role = 'merchant_admin'
            WHERE role = 'admin'
        `);
    },

    down: async ({ context: queryInterface, Sequelize }) => {
        const dialect = queryInterface.sequelize.getDialect();

        if (dialect === 'postgres') {
            const roleColumn = await getPostgresRoleColumnInfo(queryInterface);
            const currentTypeName = roleColumn?.udt_name;
            const isEnumColumn = roleColumn?.data_type === 'USER-DEFINED';
            const hasCurrentEnum = currentTypeName === 'enum_Users_role' && await postgresTypeExists(queryInterface, 'enum_Users_role');

            if (hasCurrentEnum) {
                await queryInterface.sequelize.query(`
                    ALTER TYPE "enum_Users_role" RENAME TO "enum_Users_role_old";
                `);
                await queryInterface.sequelize.query(`
                    CREATE TYPE "enum_Users_role" AS ENUM ('admin', 'user');
                `);
                await queryInterface.sequelize.query(`
                    ALTER TABLE "Users"
                    ALTER COLUMN "role" DROP DEFAULT,
                    ALTER COLUMN "role" TYPE "enum_Users_role"
                    USING (
                        CASE
                            WHEN "role"::text = 'merchant_admin' THEN 'admin'
                            WHEN "role"::text = 'platform_admin' THEN 'admin'
                            ELSE "role"::text
                        END
                    )::"enum_Users_role",
                    ALTER COLUMN "role" SET DEFAULT 'user';
                `);
                await queryInterface.sequelize.query(`
                    DROP TYPE "enum_Users_role_old";
                `);
                return;
            }

            await queryInterface.sequelize.query(`
                UPDATE "Users"
                SET "role" = 'admin'
                WHERE "role" IN ('merchant_admin', 'platform_admin')
            `);

            await migratePostgresRoleColumn(
                queryInterface,
                `'admin', 'user'`,
                `
                    CASE
                        WHEN "role"::text = 'merchant_admin' THEN 'admin'
                        WHEN "role"::text = 'platform_admin' THEN 'admin'
                        ELSE "role"::text
                    END
                `,
                'user'
            );

            if (isEnumColumn && currentTypeName && currentTypeName !== 'enum_Users_role') {
                const oldTypeExists = await postgresTypeExists(queryInterface, currentTypeName);
                if (oldTypeExists) {
                    await queryInterface.sequelize.query(`DROP TYPE IF EXISTS "${currentTypeName}"`);
                }
            }

            return;
        }

        await queryInterface.changeColumn('Users', 'role', {
            type: Sequelize.ENUM('admin', 'user'),
            allowNull: false,
            defaultValue: 'user'
        });
        await queryInterface.sequelize.query(`
            UPDATE Users
            SET role = 'admin'
            WHERE role IN ('merchant_admin', 'platform_admin')
        `);
    }
};
