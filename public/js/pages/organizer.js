import { el } from '../ui.js';
import { addTier, createEvent, getOrganizerEvents, publishEvent } from '../api.js';
import { getSession, renderAuthenticatedNavigation } from '../session.js';

const message = document.querySelector('#organizer-message');
const eventsMessage = document.querySelector('#events-message');
const list = document.querySelector('#owned-events');
const session = getSession();

function renderEvents(events) {
  list.replaceChildren();
  eventsMessage.textContent = events.length
    ? `${events.length} event${events.length === 1 ? '' : 's'}`
    : 'Create your first event to get started.';

  for (const event of events) {
    const card = el('article', { className: 'owned-event-card' }, [
      el('div', {}, [
        el('p', { className: 'event-city', text: `${event.city} · ${event.status}` }),
        el('h3', { text: event.title }),
        el('p', { className: 'event-meta', text: `${event.venue} · ${new Date(event.startsAt).toLocaleString()}` }),
        el('p', { className: 'event-meta', text: `${event.tiers.length} ticket tier(s)` }),
      ]),
    ]);
    const controls = el('div', { className: 'owned-event-controls' });

    if (event.status === 'DRAFT') {
      const tierForm = el('form', { className: 'inline-tier-form' });
      const nameId = `tier-name-${event.id}`;
      const priceId = `tier-price-${event.id}`;
      const capacityId = `tier-capacity-${event.id}`;
      tierForm.append(
        el('label', { for: nameId, text: 'Tier name' }),
        el('input', { id: nameId, name: 'name', type: 'text', required: 'required' }),
        el('label', { for: priceId, text: 'Price (naira)' }),
        el('input', { id: priceId, name: 'price', type: 'number', min: '0', step: '1', required: 'required' }),
        el('label', { for: capacityId, text: 'Capacity' }),
        el('input', { id: capacityId, name: 'capacity', type: 'number', min: '1', step: '1', required: 'required' }),
        el('button', { className: 'button button-small', type: 'submit' }, 'Add tier')
      );
      tierForm.addEventListener('submit', async (submitEvent) => {
        submitEvent.preventDefault();
        const form = submitEvent.currentTarget;
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          await addTier(event.id, {
            name: form.elements.name.value,
            priceCents: Math.round(Number(form.elements.price.value) * 100),
            capacity: Number(form.elements.capacity.value),
          });
          await load();
        } catch (error) {
          eventsMessage.textContent = error.message;
          button.disabled = false;
        }
      });
      controls.appendChild(tierForm);
      if (event.tiers.length > 0) {
        const publishButton = el('button', { type: 'button', className: 'button' }, 'Publish event');
        publishButton.addEventListener('click', async () => {
          publishButton.disabled = true;
          try {
            await publishEvent(event.id);
            await load();
          } catch (error) {
            eventsMessage.textContent = error.message;
            publishButton.disabled = false;
          }
        });
        controls.appendChild(publishButton);
      }
    } else {
      controls.appendChild(el('span', { className: 'booking-status status-paid', text: 'Published' }));
    }
    card.appendChild(controls);
    list.appendChild(card);
  }
}

async function load() {
  eventsMessage.textContent = 'Loading your events…';
  try {
    const result = await getOrganizerEvents();
    renderEvents(result.events);
  } catch (error) {
    eventsMessage.textContent = error.message;
  }
}

document.querySelector('#event-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  message.textContent = 'Creating event…';
  button.disabled = true;
  try {
    const startsAt = new Date(form.elements.startsAt.value);
    await createEvent({
      title: form.elements.title.value,
      city: form.elements.city.value,
      venue: form.elements.venue.value,
      startsAt: startsAt.toISOString(),
    });
    form.reset();
    message.textContent = 'Draft created. Add at least one tier before publishing.';
    await load();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

const createEventCard = document.querySelector('.create-event-card');
if (session) {
  renderAuthenticatedNavigation('organizer', session.user);
}
if (!session) {
  eventsMessage.textContent = 'Sign in with an organizer account to manage events.';
  createEventCard.hidden = true;
} else if (session.user.role !== 'organizer') {
  eventsMessage.textContent = 'This page is for organizer accounts.';
  createEventCard.hidden = true;
} else {
  load();
}
