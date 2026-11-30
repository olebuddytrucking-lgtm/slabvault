self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // A fetch handler is part of what makes the app installable.
  // Requests stay on the network so sign-in, checkout and the dashboard stay current.
});
