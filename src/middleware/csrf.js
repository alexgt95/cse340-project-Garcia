import { randomBytes } from 'node:crypto';

// Generates a one-time CSRF token per form render, stored in the session.
// The form includes it as a hidden field; on POST, the middleware checks it
// and deletes it so it can never be replayed.

const csrfToken = (req, res, next) => {
    const token = randomBytes(32).toString('hex');
    req.session.csrfToken = token;
    res.locals.csrfToken = token;
    next();
};

const csrfCheck = (req, res, next) => {
    const sent = req.body?._csrf;
    const stored = req.session.csrfToken;

    delete req.session.csrfToken;

    if (!sent || !stored || sent !== stored) {
        const err = new Error('Invalid or expired form submission. Please try again.');
        err.status = 403;
        return next(err);
    }

    // Generate a fresh token in case the controller re-renders the form (validation error)
    const fresh = randomBytes(32).toString('hex');
    req.session.csrfToken = fresh;
    res.locals.csrfToken = fresh;

    next();
};

export { csrfToken, csrfCheck };
