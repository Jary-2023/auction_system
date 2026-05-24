const { createServer } = require('./src/server');

createServer().catch((error) => {
    console.error('Failed to start backend:', error);
    process.exit(1);
});
