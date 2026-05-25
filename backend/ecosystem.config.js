module.exports = {
    apps: [
        {
            name: 'auction-backend',
            script: './index.js',
            cwd: './backend',
            instances: 1,
            exec_mode: 'fork',
            autorestart: true,
            watch: false,
            max_memory_restart: '512M',
            env: {
                NODE_ENV: 'development'
            },
            env_test: {
                NODE_ENV: 'test'
            },
            env_production: {
                NODE_ENV: 'production'
            }
        }
    ]
};
