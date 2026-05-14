import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

function logErrorObject(label: string, err: any) {
  try {
    if (err instanceof Error) {
      console.error(label, err);
      return;
    }
    // Try to get useful properties
    const serialized = JSON.stringify(err, Object.getOwnPropertyNames(err) as any, 2);
    console.error(label, serialized, err);
  } catch (e) {
    console.error(label, err);
  }
}

window.addEventListener('error', (ev) => {
  logErrorObject('Global error:', ev.error || ev.message || ev);
});
window.addEventListener('unhandledrejection', (ev) => {
  logErrorObject('Unhandled rejection:', ev.reason || ev);
});

bootstrapApplication(App, appConfig).catch((err) => logErrorObject('Bootstrap failed:', err));
