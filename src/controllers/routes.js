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
router.get('/', showHome);
router.get('/services', showServices);
router.get('/services/:slug', showServiceDetail);

// Reviews: clients write them; the author or an admin can delete one
router.post('/services/:slug/reviews', requireRole('client'), reviewRules, processReview);
router.post('/reviews/:id/delete', requireLogin, processDeleteReview);

// Appointments: anyone sees the booking page, clients book,
// clients cancel their own, stylists and admins confirm/complete/cancel any
router.get('/book', showBooking);
router.post('/book', requireRole('client'), bookingRules, processBooking);
router.get('/appointments', requireLogin, showAppointments);
router.get('/appointments/:id', requireLogin, showAppointment);
router.post('/appointments/:id/status', requireLogin, statusRules, processStatusChange);

// Contact form
router.get('/contact', showContact);
router.post('/contact', contactRules, processContact);

// Accounts
router.get('/register', showRegister);
router.post('/register', registerRules, processRegister);
router.get('/login', showLogin);
router.post('/login', loginRules, processLogin);
router.get('/logout', processLogout);
router.get('/account', requireLogin, showAccount);

// Admin only: one sub-router, guarded once, mounted at /admin
const admin = Router();
admin.use(requireRole('admin'));
admin.param('id', numericId);

admin.get('/', showDashboard);
admin.post('/users/:id/role', roleRules, processRoleChange);

admin.get('/messages', showMessages);
admin.post('/messages/:id/status', messageStatusRules, processMessageStatus);

admin.get('/services', showAdminServices);
admin.get('/services/new', showNewService);
admin.post('/services', serviceRules, processNewService);
admin.get('/services/:id/edit', showEditService);
admin.post('/services/:id', serviceRules, processEditService);
admin.post('/services/:id/delete', processDeleteService);

admin.get('/categories', showAdminCategories);
admin.post('/categories', categoryRules, processNewCategory);
admin.post('/categories/:id', categoryRules, processEditCategory);
admin.post('/categories/:id/delete', processDeleteCategory);

router.use('/admin', admin);

export default router;