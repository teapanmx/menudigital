import { isBackendAvailable } from './db.js';

const CHANNEL_NAME = 'hotchos_rincon_realtime';
const listeners = new Set();
let broadcast = null;
let eventSource = null;

function dispatch(event) {
  for (const fn of listeners) {
    try {
      fn(event);
    } catch (err) {
      console.error('Realtime listener error:', err);
    }
  }
}

export function startRealtime(onConnectionChange) {
  // 1. BroadcastChannel for instant multi-tab sync (e.g., Menú tab <-> Cocina tab)
  if ('BroadcastChannel' in window && !broadcast) {
    broadcast = new BroadcastChannel(CHANNEL_NAME);
    broadcast.onmessage = (e) => {
      if (e.data && e.data.type) dispatch({ ...e.data, via: 'broadcast' });
    };
  }

  // 2. Fallback storage event for older WebViews
  window.addEventListener('storage', (e) => {
    if (e.key === CHANNEL_NAME && e.newValue) {
      try {
        const msg = JSON.parse(e.newValue);
        if (msg && msg.type) dispatch({ ...msg, via: 'storage' });
      } catch {
        // ignore
      }
    }
  });

  // 3. Server-Sent Events (SSE) when Node backend is available
  if (isBackendAvailable() && 'EventSource' in window) {
    connectSSE(onConnectionChange);
  } else if (onConnectionChange) {
    onConnectionChange('local');
  }
}

function connectSSE(onConnectionChange) {
  if (eventSource) eventSource.close();
  try {
    eventSource = new EventSource('/api/events');
    eventSource.onopen = () => {
      if (onConnectionChange) onConnectionChange('connected');
    };
    eventSource.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload && payload.type) dispatch({ ...payload, via: 'sse' });
      } catch {
        // ignore ping/malformed
      }
    };
    eventSource.onerror = () => {
      if (onConnectionChange) onConnectionChange('reconnecting');
    };
  } catch {
    if (onConnectionChange) onConnectionChange('local');
  }
}

export function emitRealtime(type, payload = {}) {
  const msg = { type, payload, ts: Date.now() };
  if (broadcast) {
    try {
      broadcast.postMessage(msg);
    } catch {
      // ignore
    }
  }
  try {
    localStorage.setItem(CHANNEL_NAME, JSON.stringify(msg));
  } catch {
    // ignore quota error
  }
}

export function subscribeRealtime(handler) {
  listeners.add(handler);
  return () => listeners.delete(handler);
}
