import { validationResult, matchedData } from 'express-validator';
import { getAllServices, getServiceBySlug, getCategories } from '../models/services.js';
import { getReviewsForService, getAverageRating, getReviewById, saveReview, deleteReview } from '../models/reviews.js';

// GET /services  and  /services?category=color
const showServices = async (req, res) => {
    const categories = await getCategories();

    // The query string is user input: only accept a category that really exists
    const selected = categories.find((category) => category.slug === req.query.category);

    const services = await getAllServices(selected?.slug);
    res.render('services', {
        title: 'Services',
        services,
        categories,
        selectedCategory: selected?.slug ?? ''
    });
};

const renderServiceDetail = async (req, res, service, { status = 200, values, errors = {} } = {}) => {
    const cursor = req.query.cursor ? Number(req.query.cursor) : null;
    const [reviewPage, stats] = await Promise.all([
        getReviewsForService(service.id, cursor),
        getAverageRating(service.id)
    ]);
    const myReview = reviewPage.rows.find((review) => review.user_id === req.session.user?.id);

    res.status(status).render('service-detail', {
        title: service.name,
        service,
        reviews: reviewPage.rows,
        average: stats.average,
        reviewCount: stats.total,
        hasMore: reviewPage.hasMore,
        nextCursor: reviewPage.nextCursor,
        myReview,
        values: values ?? myReview ?? {},
        errors
    });
};

// GET /services/:slug  (e.g. /services/balayage)
const showServiceDetail = async (req, res, next) => {
    const service = await getServiceBySlug(req.params.slug);

    // No service with that slug: hand a 404 to the global error handler
    if (!service) {
        const err = new Error('Service Not Found');
        err.status = 404;
        return next(err);
    }

    await renderServiceDetail(req, res, service);
};

// POST /services/:slug/reviews  (clients only, see routes.js)
const processReview = async (req, res, next) => {
    const service = await getServiceBySlug(req.params.slug);
    if (!service) return next();

    const result = validationResult(req);
    if (!result.isEmpty()) {
        return renderServiceDetail(req, res, service, { status: 400, values: req.body, errors: result.mapped() });
    }

    const { rating, comment } = matchedData(req);
    await saveReview(service.id, req.session.user.id, rating, comment);

    req.flash('success', 'Thank you! Your review was saved.');
    res.redirect(`/services/${service.slug}#reviews`);
};

// POST /reviews/:id/delete  (logged in; only the author or an admin)
const processDeleteReview = async (req, res, next) => {
    const review = await getReviewById(req.params.id);
    if (!review) return next();

    // Being logged in isn't enough: this review must be yours (or you're an admin)
    const user = req.session.user;
    if (review.user_id !== user.id && user.role !== 'admin') {
        const err = new Error('Access Denied');
        err.status = 403;
        return next(err);
    }

    await deleteReview(review.id);
    req.flash('success', 'The review was deleted.');
    res.redirect(`/services/${review.service_slug}#reviews`);
};

export { showServices, showServiceDetail, processReview, processDeleteReview };