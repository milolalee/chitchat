import { useEffect, useRef, useCallback } from 'react';

const RECONNECT_DELAY = 3000;

export function useWebSocket(url, { onMessage, oaIds = [] } = {}) {
  const ws = useRef(null);
  const reconnectTimer = useRef(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const connect = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) return;

    ws.current = new WebSocket(url);

    ws.current.onopen = () => {
      console.log('[WS] Connected');
      // Subscribe to specific OA channels
      if (oaIds.length > 0) {
        ws.current.send(JSON.stringify({ type: 'subscribe', oa_ids: oaIds }));
      }
    };

    ws.current.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data);
        onMessageRef.current?.(event);
      } catch (_) {}
    };

    ws.current.onclose = () => {
      console.log('[WS] Disconnected — retrying in 3s');
      reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY);
    };

    ws.current.onerror = (err) => {
      console.error('[WS] Error:', err);
      ws.current.close();
    };
  }, [url]); // eslint-disable-line

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      ws.current?.close();
    };
  }, [connect]);
}
