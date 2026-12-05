import { el, formatNaira } from '../ui.js';
import { getEvent, createBooking, pay } from '../api.js';

const detail = document.querySelector('#event-detail');
const eventId = new URL(window.location.href).searchParams.get('id');

function dateLabel(value) {
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function tierCard(event, tier) {
  const soldOut = tier.seatsRemaining <= 0;
  const maxQuantity = Math.min(10, tier.seatsRemaining);
  const card = el('article', { className: `tier-card${soldOut ? ' tier-sold-out' : ''}` });
  card.appendChild(el('div', {}, [
    el('div', { className: 'tier-title-row' }, [
      el('h3', { text: tier.name }),
      soldOut
        ? el('span', { className: 'sold-out', text: 'Sold out' })
        : el('span', { className: 'seats-left', text: `${tier.seatsRemaining} seats left` }),
    ]),
    el('p', { className: 'tier-price', text: formatNaira(tier.priceCents) }),
  ]));

  if (!soldOut) {
    const quantityId = `quantity-${tier.id}`;
    const quantityLabel = el('label', { for: quantityId, text: 'Quantity' });
    const select = el('select', { id: quantityId, name: 'quantity' });
    for (let quantity = 1; quantity <= maxQuantity; quantity += 1) {
      select.appendChild(el('option', { value: String(quantity), text: String(quantity) }));
    }
    const button = el('button', { type: 'button', className: 'button' }, 'Choose tickets');
    button.addEventListener('click', () => beginCheckout(event, tier, Number(select.value)));
    card.appendChild(el('div', { className: 'tier-actions' }, [quantityLabel, select, button]));
  } else {
    card.appendChild(el('button', { type: 'button', className: 'button button-disabled', disabled: 'disabled' }, 'Sold out'));
  }
  return card;
}

async function beginCheckout(event, tier, quantity) {
  try {
    const booking = await createBooking({
      tierId: tier.id,
      attendeeName: 'Guest attendee',
      quantity,
    });
    renderCheckout(event, tier, booking);
  } catch (error) {
    showGlobalError(error.message);
  }
}

function showGlobalError(message) {
  const existing = document.querySelector('.checkout-error');
  if (existing) existing.remove();
  detail.prepend(el('p', { className: 'error-message checkout-error', role: 'alert', text: message }));
}

function renderCheckout(event, tier, booking) {
  const checkout = el('section', { className: 'checkout', 'aria-labelledby': 'checkout-title' });
  checkout.appendChild(el('p', { className: 'eyebrow', text: 'Checkout' }));
  checkout.appendChild(el('h2', { id: 'checkout-title', text: 'Complete your booking' }));

  const summary = el('div', { className: 'checkout-summary' }, [
    el('div', {}, [
      el('span', { className: 'muted', text: 'Tickets' }),
      el('strong', { text: `${booking.quantity} x ${tier.name}` }),
    ]),
    el('div', {}, [
      el('span', { className: 'muted', text: 'Total' }),
      el('strong', { text: formatNaira(booking.totalCents) }),
    ]),
  ]);
  const countdown = el('p', { className: 'hold-countdown', 'aria-live': 'polite' });
  let timer = null;
  const updateCountdown = () => {
    const remaining = Math.max(0, booking.holdExpiresAt - Date.now());
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    countdown.textContent = `Seats held for ${minutes}:${String(seconds).padStart(2, '0')}`;
    if (remaining === 0) {
      window.clearInterval(timer);
      countdown.textContent = 'Your seat hold has expired.';
    }
  };
  updateCountdown();
  timer = window.setInterval(updateCountdown, 1000);

  const form = el('form', { className: 'payment-form', novalidate: 'novalidate' });
  const nameLabel = el('label', { for: 'attendee-name', text: 'Name on ticket' });
  const nameInput = el('input', { id: 'attendee-name', name: 'attendeeName', type: 'text', value: 'Guest attendee', required: 'required' });
  const cardLabel = el('label', { for: 'card-number', text: 'Mock card number' });
  const cardInput = el('input', { id: 'card-number', name: 'cardNumber', inputmode: 'numeric', type: 'text', autocomplete: 'off', value: '4242 4242 4242 4242', required: 'required' });
  const expiryLabel = el('label', { for: 'expiry', text: 'Expiry date' });
  const expiryInput = el('input', { id: 'expiry', name: 'expiry', type: 'text', inputmode: 'numeric', placeholder: '12/30', required: 'required' });
  const declineLabel = el('label', { className: 'check-control', for: 'decline-card' }, [
    el('input', { id: 'decline-card', name: 'declineCard', type: 'checkbox' }),
    el('span', { text: 'Simulate a declined card' }),
  ]);
  const error = el('p', { className: 'error-message', role: 'alert' });
  const success = el('p', { className: 'success-message', role: 'status' });
  const payButton = el('button', { type: 'submit', className: 'button payment-button' }, 'Pay now');

  form.append(
    nameLabel, nameInput,
    cardLabel, cardInput,
    expiryLabel, expiryInput,
    declineLabel, error, success, payButton
  );

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    error.textContent = '';
    success.textContent = '';
    payButton.disabled = true;
    payButton.textContent = 'Processing...';
    try {
      const paid = await pay(booking.reference, {
        cardNumber: cardInput.value,
        decline: document.querySelector('#decline-card').checked,
      });
      window.clearInterval(timer);
      countdown.textContent = 'Payment complete';
      success.textContent = `Payment confirmed. Your ticket reference is ${paid.reference}.`;
      payButton.textContent = 'Paid';
    } catch (paymentError) {
      error.textContent = `${paymentError.message} You can try again.`;
      payButton.disabled = false;
      payButton.textContent = 'Try payment again';
    }
  });

  checkout.append(summary, countdown, form);
  detail.replaceChildren(checkout);
  checkout.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function render() {
  if (!eventId) {
    detail.appendChild(el('p', { className: 'error-message', text: 'No event was selected.' }));
    return;
  }
  try {
    const event = await getEvent(eventId);
    document.title = `${event.title} | Seatly`;
    detail.appendChild(el('section', { className: 'event-hero' }, [
      el('p', { className: 'event-city', text: event.city }),
      el('h1', { text: event.title }),
      el('p', { className: 'event-meta', text: `${dateLabel(event.startsAt)} · ${event.venue}` }),
    ]));

    const tiers = el('section', { className: 'tiers-section', 'aria-labelledby': 'tickets-title' });
    tiers.appendChild(el('h2', { id: 'tickets-title', text: 'Choose tickets' }));
    const tierList = el('div', { className: 'tier-list' });
    for (const tier of event.tiers) tierList.appendChild(tierCard(event, tier));
    tiers.appendChild(tierList);
    detail.appendChild(tiers);
  } catch (error) {
    detail.appendChild(el('p', { className: 'error-message', text: error.message }));
  }
}

render();
