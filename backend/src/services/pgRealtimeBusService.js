const { Client } = require('pg');
const env = require('../config/env');
const { sequelize, PgRealtimeBroadcast } = require('../models');

const CHANNEL = 'pg_realtime_bus';

class PgRealtimeBusService {
    constructor() {
        this.enabled = sequelize.getDialect() === 'postgres' && env.socketPgBusEnabled;
        this.nodeId = env.pgNodeId;
        this.listener = null;
        this.dispatch = null;
    }

    async start(dispatch) {
        this.dispatch = dispatch;
        if (!this.enabled || this.listener || !env.databaseUrl) {
            return;
        }
        this.listener = new Client({ connectionString: env.databaseUrl });
        await this.listener.connect();
        this.listener.on('notification', (message) => {
            this.handleNotification(message).catch(() => {});
        });
        await this.listener.query(`LISTEN ${CHANNEL}`);
    }

    async stop() {
        if (this.listener) {
            await this.listener.end().catch(() => {});
            this.listener = null;
        }
    }

    async publish(event) {
        if (!this.enabled) {
            return;
        }
        const row = await PgRealtimeBroadcast.create({
            topic: event.topic,
            eventName: event.eventName,
            roomName: event.roomName || null,
            targetUserId: event.targetUserId || null,
            originNodeId: this.nodeId,
            payload: event.payload || {}
        });
        await sequelize.query('SELECT pg_notify(:channel, :payload)', {
            replacements: {
                channel: CHANNEL,
                payload: JSON.stringify({ id: row.id, originNodeId: this.nodeId })
            }
        });
    }

    async handleNotification(message) {
        if (!this.dispatch) {
            return;
        }
        const payload = JSON.parse(message.payload || '{}');
        if (!payload.id || payload.originNodeId === this.nodeId) {
            return;
        }
        const row = await PgRealtimeBroadcast.findByPk(payload.id);
        if (!row) {
            return;
        }
        await this.dispatch(row.toJSON());
    }
}

module.exports = { PgRealtimeBusService };
