import { randomUUID } from 'node:crypto';

const logger = (req, res, next) => {
    const start = Date.now();
    req.id = randomUUID();

    res.on('finish', () => {
        const entry = {
            id: req.id,
            ts: new Date().toISOString(),
            method: req.method,
            path: req.originalUrl,
            status: res.statusCode,
            ms: Date.now() - start,
            ip: req.ip,
        };
        process.stdout.write(JSON.stringify(entry) + '\n');
    });

    next();
};

export { logger };
