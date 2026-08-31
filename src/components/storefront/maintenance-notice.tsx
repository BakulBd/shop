import { Wrench } from 'lucide-react';

export function MaintenanceNotice({ message }: { message: string }) {
  return (
    <div role="status" className="border-b bg-warning/12 text-warning-foreground dark:text-warning">
      <div className="container flex items-center gap-2 py-2.5 text-sm">
        <Wrench className="size-4 shrink-0" aria-hidden="true" />
        <p>{message || 'We are performing scheduled maintenance. Some features may be unavailable.'}</p>
      </div>
    </div>
  );
}
