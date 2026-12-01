import { validationResult, matchedData } from 'express-validator';
import { getAllServices } from '../models/services.js';
import {
    NEXT_STATUSES, TIME_SLOTS,
    getAppointmentsForClient, getAllAppointments, getAppointmentById, getAppointmentHistory,
    createAppointment, changeAppointmentStatus
} from '../models/appointments.js';

// Stylists and admins run the workflow; clients only book and cancel their own
const isStaff = (user) => ['stylist', 'admin'].includes(user.role);

const accessDenied = () => {
    const err = new Error('Access Denied');
    err.status = 403;
    return err;
};

// The buttons this user gets for this appointment right now
const actionsFor = (appointment, user) =>
    NEXT_STATUSES[appointment.status].filter((status) => isStaff(user) || status === 'cancelled');

// ── Booking ────────────────────────────────────────────────────

const renderBookingForm = async (res, { status = 200, values = {}, errors = {} } = {}) => {
    const services = await getAllServices();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString('en-CA');
    res.status(status).render('book', {
        title: 'Book an Appointment', services, timeSlots: TIME_SLOTS, tomorrow, values, errors
    });
};

// GET /book   (?service_id=3&hair_length=mid comes from "Book this service" buttons)
const showBooking = (req, res) => renderBookingForm(res, { values: req.query });

// POST /book   (clients only)
const processBooking = async (req, res) => {
    const result = validationResult(req);
    if (!result.isEmpty()) {
        return renderBookingForm(res, { status: 400, values: req.body, errors: result.mapped() });
    }

    const id = await createAppointment(req.session.user.id, matchedData(req));
    req.flash('success', 'Your appointment was requested. We will confirm it soon.');
    res.redirect(`/appointments/${id}`);
};

// ── Appointments ───────────────────────────────────────────────

// GET /appointments: clients see their own; stylists and admins see everyone's
const showAppointments = async (req, res) => {
    const user = req.session.user;

    if (!isStaff(user)) {
        const appointments = await getAppointmentsForClient(user.id);
        return res.render('appointments/list', {
            title: 'My Appointments', appointments, staff: false, statuses: [], selectedStatus: ''
        });
    }

    // ?status=requested filters the list; anything unknown shows all
    const statuses = Object.keys(NEXT_STATUSES);
    const selected = statuses.includes(req.query.status) ? req.query.status : null;
    const appointments = await getAllAppointments(selected);
    res.render('appointments/list', {
        title: 'Appointments', appointments, staff: true, statuses, selectedStatus: selected ?? ''
    });
};

// GET /appointments/:id
const showAppointment = async (req, res, next) => {
    const appointment = await getAppointmentById(req.params.id);
    if (!appointment) return next();

    const user = req.session.user;
    if (!isStaff(user) && appointment.client_id !== user.id) return next(accessDenied());

    const history = await getAppointmentHistory(appointment.id);
    res.render('appointments/detail', {
        title: `Appointment #${appointment.id}`,
        appointment,
        history,
        actions: actionsFor(appointment, user)
    });
};

// POST /appointments/:id/status
const processStatusChange = async (req, res, next) => {
    const appointment = await getAppointmentById(req.params.id);
    if (!appointment) return next();

    const user = req.session.user;
    const here = `/appointments/${appointment.id}`;

    // Clients may only cancel, and only their own appointments
    if (!isStaff(user) && (appointment.client_id !== user.id || req.body.status !== 'cancelled')) {
        return next(accessDenied());
    }

    const result = validationResult(req);
    if (!result.isEmpty()) {
        req.flash('error', result.array()[0].msg);
        return res.redirect(here);
    }

    // The workflow decides which moves are possible (e.g. no "completed" after "cancelled")
    const { status, note } = matchedData(req);
    if (!NEXT_STATUSES[appointment.status].includes(status)) {
        req.flash('error', `A ${appointment.status} appointment can't be marked ${status}.`);
        return res.redirect(here);
    }

    const changed = await changeAppointmentStatus(appointment.id, appointment.status, status, user.id, note);
    if (changed) {
        req.flash('success', `The appointment is now ${status}.`);
    } else {
        req.flash('error', 'Someone else updated this appointment a moment ago. Please check it again.');
    }
    res.redirect(here);
};

export { showBooking, processBooking, showAppointments, showAppointment, processStatusChange };