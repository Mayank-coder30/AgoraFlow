'use client';

import { useState, useEffect } from 'react';
import { subscribeSocketChange } from '@/lib/socket';

export function useSocketStatus() {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let cleanupSocket: (() => void) | undefined;

    const unsubscribe = subscribeSocketChange((socket) => {
      cleanupSocket?.();
      cleanupSocket = undefined;

      if (!socket) {
        setConnected(false);
        return;
      }

      setConnected(socket.connected);

      function onConnect() {
        setConnected(true);
      }
      function onDisconnect() {
        setConnected(false);
      }

      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);

      cleanupSocket = () => {
        socket.off('connect', onConnect);
        socket.off('disconnect', onDisconnect);
      };
    });

    return () => {
      cleanupSocket?.();
      unsubscribe();
    };
  }, []);

  return { connected };
}
