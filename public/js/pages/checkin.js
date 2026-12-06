import { checkInTicket, listEvents } from '../api.js';
import { getSession, renderAuthenticatedNavigation } from '../session.js';
import { el } from '../ui.js';

const authMessage = document.querySelector('#checkin-auth-message');
const panel = document.querySelector('#checkin-panel');
const form = document.querySelector('#checkin-form');
const eventSelect = document.querySelector('#checkin-event');
const codeInput = document.querySelector('#checkin-code');
const resultBox = document.querySelector('#checkin-result');
const scanButton = document.querySelector('#scan-qr-button');
const video = document.querySelector('#qr-video');

const session = getSession();

function showResult(ok, title, detail) {
  resultBox.replaceChildren(
    el('div', { className: ok ? 'success-message' : 'error-message' }, [
      el('strong', { text: title }),
      detail ? el('p', { text: detail }) : null,
    ])
  );
}

async function loadEvents() {
  try {
    const data = await listEvents({}, 'date');
    for (const event of data.events || []) {
      eventSelect.appendChild(el('option', { value: event.id, text: `${event.title} (${event.city})` }));
    }
  } catch {
    // Optional filter; ignore if events cannot be loaded.
  }
}

async function submitToken(token) {
  const eventId = eventSelect.value || undefined;
  try {
    const res = await checkInTicket({ token, eventId });
    showResult(
      true,
      `Admitted: ${res.reference}`,
      `${res.quantity} ticket(s) checked in at ${res.checkedInAt}`
    );
    codeInput.value = '';
    codeInput.focus();
  } catch (error) {
    showResult(false, `Rejected (${error.code || 'ERROR'})`, error.message);
  }
}

function setupCameraScanner() {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    return;
  }
  scanButton.hidden = false;
  let stream = null;
  let scanning = false;

  const stopCamera = () => {
    scanning = false;
    video.hidden = true;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    scanButton.textContent = 'Scan with camera';
  };

  scanButton.addEventListener('click', async () => {
    if (scanning) {
      stopCamera();
      return;
    }
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream;
      await video.play();
      video.hidden = false;
      scanning = true;
      scanButton.textContent = 'Stop camera';

      const tick = async () => {
        if (!scanning) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0 && codes[0].rawValue) {
            codeInput.value = codes[0].rawValue;
            stopCamera();
            await submitToken(codeInput.value);
            return;
          }
        } catch {
          // Continue scanning frames.
        }
        window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
    } catch {
      stopCamera();
      showResult(false, 'Camera unavailable', 'Paste the ticket code manually instead.');
    }
  });
}

if (!session) {
  authMessage.replaceChildren(
    'Sign in with a staff account to check in tickets. ',
    el('a', { className: 'button', href: '/login.html?next=%2Fcheckin.html' }, 'Sign in')
  );
} else if (session.user.role !== 'staff') {
  renderAuthenticatedNavigation('checkin', session.user);
  authMessage.textContent = 'Staff role is required to access door check-in.';
} else {
  renderAuthenticatedNavigation('checkin', session.user);
  panel.hidden = false;
  loadEvents();
  setupCameraScanner();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const token = codeInput.value.trim();
    if (!token) return;
    await submitToken(token);
  });
}
