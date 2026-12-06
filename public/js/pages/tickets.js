import { el, formatNaira } from '../ui.js';
import { createQrSvgElement } from '../qr.js';
import {
  acceptWaitlistOffer,
  cancelBooking,
  listBookings,
  listWaitlistOffers,
  pay,
  previewCancellation,
} from '../api.js';
import { getSession, renderAuthenticatedNavigation } from '../session.js';

const message = document.querySelector('#tickets-message');
const list = document.querySelector('#ticket-list');
const session = getSession();
let countdownTimers = [];

function clearCountdowns() {
  for (const timer of countdownTimers) window.clearInterval(timer);
  countdownTimers = [];
}

function renderBookings(bookings, offers) {
  clearCountdowns();
  list.replaceChildren();
  message.textContent = bookings.length
    ? `${bookings.length} booking${bookings.length === 1 ? '' : 's'}`
    : offers.length ? 'You do not have any bookings yet. You have a waitlist offer below.' : 'You do not have any bookings yet.';

  for (const booking of bookings) {
    const card = el('article', { className: 'ticket-card' }, [
      el('div', {}, [
        el('p', { className: 'eyebrow', text: booking.reference }),
        el('h2', { text: booking.eventTitle || `Event ${booking.eventId}` }),
        el('p', { className: 'event-meta', text: `${booking.quantity} ticket(s) · ${formatNaira(booking.totalCents)}` }),
        el('span', { className: `booking-status status-${booking.status}`, text: booking.status }),
      ]),
    ]);

    if (booking.status === 'paid' && booking.ticketToken) {
      const qrBox = el('div', { className: 'ticket-qr' }, [
        createQrSvgElement(booking.ticketToken, {
          size: 140,
          label: `QR code for booking ${booking.reference}`,
        }),
        el('code', { className: 'ticket-code', text: booking.ticketToken }),
      ]);
      card.appendChild(qrBox);
    }

    if (booking.status === 'pending' || booking.status === 'paid') {
      const actions = el('div', { className: 'ticket-actions' });
      if (booking.status === 'pending') {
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
        actions.appendChild(payButton);
      }
      const cancelButton = el('button', { type: 'button', className: 'button button-secondary' }, 'Cancel booking');
      cancelButton.addEventListener('click', async () => {
        cancelButton.disabled = true;
        try {
          const preview = await previewCancellation(booking.reference);
          const confirmed = window.confirm(
            `Cancel this booking? Refund: ${formatNaira(preview.refundCents)}.`
          );
          if (!confirmed) {
            cancelButton.disabled = false;
            return;
          }
          await cancelBooking(booking.reference);
          await load();
        } catch (error) {
          message.textContent = error.message;
          cancelButton.disabled = false;
        }
      });
      actions.appendChild(cancelButton);
      card.appendChild(actions);
    }
    list.appendChild(card);
  }

  for (const offer of offers) {
    const card = el('article', { className: 'ticket-card waitlist-offer' }, [
      el('div', {}, [
        el('p', { className: 'eyebrow', text: 'Waitlist offer' }),
        el('h2', { text: offer.eventTitle }),
        el('p', {
          className: 'event-meta',
          text: `${offer.quantity} x ${offer.tierName} · ${formatNaira(offer.priceCents)}`,
        }),
      ]),
    ]);
    const countdown = el('p', { className: 'hold-countdown', 'aria-live': 'polite' });
    const acceptButton = el('button', { type: 'button', className: 'button' }, 'Accept offer');
    let timer = null;
    const updateCountdown = () => {
      const remaining = Math.max(0, Date.parse(offer.expiresAt) - Date.now());
      const minutes = Math.floor(remaining / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      countdown.textContent = remaining
        ? `Offer expires in ${minutes}:${String(seconds).padStart(2, '0')}`
        : 'This offer has expired.';
      acceptButton.disabled = remaining === 0;
      if (remaining === 0 && timer !== null) window.clearInterval(timer);
    };
    updateCountdown();
    timer = window.setInterval(updateCountdown, 1000);
    countdownTimers.push(timer);
    acceptButton.addEventListener('click', async () => {
      acceptButton.disabled = true;
      try {
        await acceptWaitlistOffer(offer.id);
        await load();
      } catch (error) {
        message.textContent = error.message;
        acceptButton.disabled = false;
      }
    });
    card.append(countdown, acceptButton);
    list.appendChild(card);
  }
}

async function load() {
  message.textContent = 'Loading your tickets…';
  try {
    const [result, waitlistResult] = await Promise.all([listBookings(), listWaitlistOffers()]);
    renderBookings(result.bookings, waitlistResult.offers);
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
