// Swarm's notifications (Dec 28, 2026): shows what the site sends (lib/hub/bagAlerts.ts) and opens the page it is about.
// It answers no request of any page, so it can never hand out an old one.
self.addEventListener("push", (event) => {
  let note = {};
  try {
    note = event.data.json();
  } catch {
    // an empty message still has to show something
  }
  event.waitUntil(
    self.registration.showNotification(note.title || "Swarm", {
      body: note.body || "",
      tag: note.tag || "swarm",
      icon: "/brand/swarm/icons/app-icon-192.png",
      badge: "/brand/swarm/icons/badge-96.png",
      data: { url: note.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const asked = event.notification.data && event.notification.data.url;
  const url = typeof asked === "string" && /^\/[a-z]/.test(asked) ? asked : "/portfolio";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
      const here = open.find((c) => new URL(c.url).pathname === url);
      return here ? here.focus() : self.clients.openWindow(url);
    }),
  );
});
