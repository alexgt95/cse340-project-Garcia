import { Router } from 'express';
import { showHome } from './home.js';
import { showServices, showServiceDetail, processReview, processDeleteReview } from './services.js';
import {
    showBooking, processBooking, showAppointments, showAppointment, processStatusChange
} from './appointments.js';
import { showContact, processContact } from './contact.js';
import { showRegister, processRegister, showLogin, processLogin, processLogout, showAccount } from './accounts.js';
import {
    showDashboard, processRoleChange, showMessages, processMessageStatus,
    showAdminServices, showNewService, processNewService,
    showEditService, processEditService, processDeleteService,
    showAdminCategories, processNewCategory, processEditCategory, processDeleteCategory
} from './admin.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { loginLimiter, formLimiter } from '../middleware/rate-limit.js';
import { csrfToken, csrfCheck } from '../middleware/csrf.js';
import {
    contactRules, registerRules, loginRules, serviceRules, categoryRules, reviewRules,
    bookingRules, statusRules, messageStatusRules, roleRules
} from '../middleware/validation/forms.js';

const router = Router();

// :id must be a whole number; anything else ("abc") skips to the 404 page.
// router.param only covers routes on its own router, so both routers use it.
const numericId = (req, res, next, id) => (/^\d{1,9}$/.test(id) ? next() : next('route'));
router.param('id', numericId);

// Public pages
router.get('/', csrfToken, showHome);
router.get('/services', showServices);
router.get('/services/:slug', csrfToken, showServiceDetail);

router.post('/services/:slug/reviews', requireRole('client'), csrfCheck, reviewRules, processReview);
router.post('/reviews/:id/delete', requireLogin, csrfCheck, processDeleteReview);

router.get('/book', csrfToken, showBooking);
router.post('/book', requireRole('client'), csrfCheck, bookingRules, processBooking);
router.get('/appointments', requireLogin, showAppointments);
router.get('/appointments/:id', requireLogin, csrfToken, showAppointment);
router.post('/appointments/:id/status', requireLogin, csrfCheck, statusRules, processStatusChange);

router.get('/contact', csrfToken, showContact);
router.post('/contact', csrfCheck, formLimiter, contactRules, processContact);

router.get('/register', csrfToken, showRegister);
router.post('/register', csrfCheck, formLimiter, registerRules, processRegister);
router.get('/login', csrfToken, showLogin);
router.post('/login', csrfCheck, loginLimiter, loginRules, processLogin);
router.get('/logout', processLogout);
router.get('/account', requireLogin, showAccount);

// Admin only: one sub-router, guarded once, mounted at /admin
const admin = Router();
admin.use(requireRole('admin'));
admin.param('id', numericId);

admin.get('/', csrfToken, showDashboard);
admin.post('/users/:id/role', csrfCheck, roleRules, processRoleChange);

admin.get('/messages', csrfToken, showMessages);
admin.post('/messages/:id/status', csrfCheck, messageStatusRules, processMessageStatus);

admin.get('/services', csrfToken, showAdminServices);
admin.get('/services/new', csrfToken, showNewService);
admin.post('/services', csrfCheck, serviceRules, processNewService);
admin.get('/services/:id/edit', csrfToken, showEditService);
admin.post('/services/:id', csrfCheck, serviceRules, processEditService);
admin.post('/services/:id/delete', csrfCheck, processDeleteService);

admin.get('/categories', csrfToken, showAdminCategories);
admin.post('/categories', csrfCheck, categoryRules, processNewCategory);
admin.post('/categories/:id', csrfCheck, categoryRules, processEditCategory);
admin.post('/categories/:id/delete', csrfCheck, processDeleteCategory);

router.use('/admin', admin);

export default router;