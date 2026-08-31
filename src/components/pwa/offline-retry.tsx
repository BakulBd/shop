'use client';

import * as React from 'react';
import { RefreshCw, Wifi } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * Retry, plus an automatic reload the moment the connection returns — so
 * someone who walks back into signal does not have to notice and tap.
 */
export function OfflineRetry() {
  const [online, setOnline] = React.useState(true);

  React.useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', () => window.location.reload());
    window.addEventListener('offline', update);
    return () => window.removeEventListener('offline', update);
  }, []);

  return (
    <div className="mt-6 flex flex-col items-center gap-3">
      <Button onClick={() => window.location.reload()}>
        <RefreshCw className="size-4" />
        Try again
      </Button>
      {online && (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <Wifi className="size-3.5" aria-hidden="true" />
          Connection is back — reloading
        </p>
      )}
    </div>
  );
}
