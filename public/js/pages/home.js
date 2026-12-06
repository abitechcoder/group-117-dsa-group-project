import { el, formatNaira } from '../ui.js';
import { listEvents } from '../api.js';
import { getSession, renderAuthenticatedNavigation } from '../session.js';

const list = document.querySelector('#event-list');
const count = document.querySelector('#result-count');
const searchInput = document.querySelector('#search');
const cityInput = document.querySelector('#city');
const maxPriceInput = document.querySelector('#max-price');
const sortInput = document.querySelector('#sort');
const availableInput = document.querySelector('#available');
count.textContent = 'Loading events…';

const session = getSession();
if (session?.user) {
  renderAuthenticatedNavigation('discover', session.user);
}

function dateLabel(value) {
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

function renderEvents(events) {
  list.replaceChildren();
  count.textContent = `${events.length} event${events.length === 1 ? '' : 's'}`;

  if (events.length === 0) {
    list.appendChild(el('p', { className: 'empty-state', text: 'No events match those filters.' }));
    return;
  }

  for (const event of events) {
    const soldOut = event.totalSeatsRemaining <= 0;
    const card = el('article', { className: 'event-card' }, [
      el('div', { className: 'event-card-accent' }),
      el('div', { className: 'event-card-body' }, [
        el('p', { className: 'event-city', text: event.city }),
        el('h3', { text: event.title }),
        el('p', { className: 'event-meta', text: `${dateLabel(event.startsAt)} · ${event.venue}` }),
        el('div', { className: 'event-card-footer' }, [
          el('div', {}, [
            el('span', { className: 'muted', text: 'From' }),
            el('strong', { text: formatNaira(event.cheapestPriceCents) }),
            ...(
              soldOut
                ? []
                : [
                    el('span', {
                      className: 'seats-left',
                      text: `${event.totalSeatsRemaining} ticket${event.totalSeatsRemaining === 1 ? '' : 's'} left`,
                    }),
                  ]
            ),
          ]),
          soldOut
            ? el('span', { className: 'sold-out', text: 'Sold out' })
            : el('a', { className: 'button button-small', href: `/event.html?id=${encodeURIComponent(event.id)}` }, 'View event'),
        ]),
      ]),
    ]);
    list.appendChild(card);
  }
}

async function load() {
  count.textContent = 'Loading events…';
  const maxPriceNaira = maxPriceInput.value.trim();
  const criteria = {
    q: searchInput.value,
    city: cityInput.value,
    maxPriceCents: maxPriceNaira === '' ? undefined : Math.round(Number(maxPriceNaira) * 100),
    onlyAvailable: availableInput.checked,
  };

  try {
    const result = await listEvents(criteria, sortInput.value);
    renderEvents(result.events);
  } catch (error) {
    count.textContent = '';
    list.replaceChildren(el('p', { className: 'error-message', text: error.message }));
  }
}

for (const input of [searchInput, cityInput, maxPriceInput, sortInput, availableInput]) {
  input.addEventListener(input.type === 'search' ? 'input' : 'change', load);
}

load();
