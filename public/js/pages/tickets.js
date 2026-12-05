import { el, formatNaira } from '../ui.js';
import { cancelBooking, listBookings, pay } from '../api.js';
import { getSession, renderAuthenticatedNavigation } from '../session.js';

const message = document.querySelector('#tickets-message');
const list = document.querySelector('#ticket-list');
const session = getSession();

function renderBookings(bookings) {
  list.replaceChildren();
  message.textContent = bookings.length
    ? `${bookings.length} booking${bookings.length === 1 ? '' : 's'}`
    : 'You do not have any bookings yet.';

  for (const booking of bookings) {
    const card = el('article', { className: 'ticket-card' }, [
      el('div', {}, [
        el('p', { className: 'eyebrow', text: booking.reference }),
        el('h2', { text: booking.eventTitle || `Event ${booking.eventId}` }),
        el('p', { className: 'event-meta', text: `${booking.quantity} ticket(s) · ${formatNaira(booking.totalCents)}` }),
        el('span', { className: `booking-status status-${booking.status}`, text: booking.status }),
      ]),
    ]);

    if (booking.status === 'pending') {
      const actions = el('div', { className: 'ticket-actions' });
      const payButton = el('button', { type: 'button', className: 'button' }, 'Pay now');
      payButton.addEventListener('click', async () => {
        payButton.disabled = true;
        try {
          await pay(booking.reference);
          await load();
        } catch (error) {
          message.textContent = error.message;
          payButton.disabled = false;
        }
      });
      const cancelButton = el('button', { type: 'button', className: 'button button-secondary' }, 'Cancel booking');
      cancelButton.addEventListener('click', async () => {
        cancelButton.disabled = true;
        try {
          await cancelBooking(booking.reference);
          await load();
        } catch (error) {
          message.textContent = error.message;
          cancelButton.disabled = false;
        }
      });
      actions.append(payButton, cancelButton);
      card.appendChild(actions);
    }
    list.appendChild(card);
  }
}

async function load() {
  message.textContent = 'Loading your tickets…';
  try {
    const result = await listBookings();
    renderBookings(result.bookings);
  } catch (error) {
    message.textContent = error.message;
  }
}

if (!session) {
  message.textContent = 'Sign in as an attendee to view your tickets.';
  list.appendChild(el('a', { className: 'button', href: '/login.html?next=%2Ftickets.html' }, 'Sign in'));
} else if (session.user.role !== 'attendee') {
  message.textContent = 'This page is for attendee accounts.';
} else {
  renderAuthenticatedNavigation('tickets', session.user);
  load();
}
