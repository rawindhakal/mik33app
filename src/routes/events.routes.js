import { Router } from 'express';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import * as E from '../events.js';

export const eventsRouter = Router();
eventsRouter.use(authRequired);

const handle = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof E.EventError) return res.status(e.status).json({ error: e.message });
    console.error('[events]', e);
    res.status(500).json({ error: 'Something went wrong' });
  }
};
const view = (ev, user) => ({ event: E.eventView(ev, user), updates: E.eventUpdates(ev.id) });

eventsRouter.get('/', handle((req) => ({ events: E.listEvents(req.user, req.query), categories: E.CATEGORIES })));
eventsRouter.post('/', writeLimiter, handle((req) => view(E.createEvent(req.user, req.body || {}), req.user)));
eventsRouter.get('/tickets/mine', handle(async (req) => ({ tickets: await E.myTickets(req.user.id) })));

eventsRouter.get('/feed', handle((req) => E.eventFeed(req.user, req.query)));

eventsRouter.get('/:id', handle((req) => {
  const ev = E.getEvent(req.params.id);
  if (!ev) throw new E.EventError('Event not found', 404);
  return view(ev, req.user);
}));
eventsRouter.patch('/:id', writeLimiter, handle((req) => view(E.updateEvent(req.user, req.params.id, req.body || {}), req.user)));
eventsRouter.post('/:id/cancel', writeLimiter, handle((req) => view(E.cancelEvent(req.user, req.params.id), req.user)));

eventsRouter.post('/:id/interest', writeLimiter, handle((req) => E.toggleInterest(req.user, req.params.id)));
eventsRouter.post('/:id/promote', writeLimiter, handle((req) => view(E.promoteEvent(req.user, req.params.id, req.body?.days), req.user)));
eventsRouter.post('/:id/hide', writeLimiter, handle((req) => E.hideEvent(req.user, req.params.id)));
eventsRouter.post('/:id/tap', writeLimiter, handle((req) => E.adTap(req.user, req.params.id)));

eventsRouter.post('/:id/tickets', writeLimiter, handle(async (req) => {
  const ticketId = E.buyTicket(req.user, req.params.id, req.body?.tierId);
  E.sendTicketEmail(ticketId); // the ticket is theirs even if the mail server is slow
  const [ticket] = (await E.myTickets(req.user.id)).filter((t) => t.id === ticketId);
  return { ticket };
}));
eventsRouter.post('/:id/tickets/email', writeLimiter, handle(async (req) => E.resendTicket(req.user, req.params.id)));
eventsRouter.delete('/:id/tickets', writeLimiter, handle((req) => ({ refunded: E.cancelMyTicket(req.user, req.params.id) })));

eventsRouter.get('/:id/dashboard', handle((req) => E.dashboard(req.user, req.params.id)));
eventsRouter.get('/:id/attendees.csv', handle((req, res) => {
  const csv = E.attendeesCsv(req.user, req.params.id);
  res.type('text/csv').setHeader('Content-Disposition', `attachment; filename="event-${Number(req.params.id)}-attendees.csv"`);
  res.send(csv);
}));
eventsRouter.post('/:id/checkin', handle((req) => E.checkIn(req.user, req.params.id, req.body?.code)));
eventsRouter.post('/:id/checkin/undo', writeLimiter, handle((req) => E.undoCheckIn(req.user, req.params.id, req.body?.ticketId)));
eventsRouter.post('/:id/staff', writeLimiter, handle((req) => E.addStaff(req.user, req.params.id, req.body?.username)));
eventsRouter.delete('/:id/staff/:userId', writeLimiter, handle((req) => E.removeStaff(req.user, req.params.id, req.params.userId)));
eventsRouter.post('/:id/updates', writeLimiter, handle((req) => E.postUpdate(req.user, req.params.id, req.body?.message)));
eventsRouter.post('/:id/rate', writeLimiter, handle((req) => E.rateEvent(req.user, req.params.id, req.body?.stars)));
