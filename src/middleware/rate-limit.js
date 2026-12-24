import { rateLimit } from 'express-rate-limit';

const isTest = process.env.NODE_ENV === 'test';

const loginAttempts = new Map();

const loginLimiter = (req, res, next) => {
    if (isTest || req.method !== 'POST') return next();

    const key = req.ip;
    const now = Date.now();
    const window = 15 * 60 * 1000; // 15 minutes
    const maxAttempts = 10;

    let record = loginAttempts.get(key);
    if (!record || now - record.start > window) {
        record = { start: now, count: 0 };
        loginAttempts.set(key, record);
    }

    record.count++;

    if (record.count > maxAttempts) {
        res.status(429);
        return res.render('errors/error', {
            title: 'Too Many Attempts',
            status: 429,
            message: 'Too many login attempts. Please wait 15 minutes.',
            stack: null,
        });
    }

    next();
};

const formLimiter = isTest
    ? (_req, _res, next) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: 'Too many submissions. Please wait 15 minutes.',
    });

export { loginLimiter, formLimiter };
