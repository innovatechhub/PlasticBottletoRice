// Notifications have no link field, so admin links come from the titles the app
// itself creates (see services/localStore.js). Unknown titles get no link.
const LINKS = {
  "Bottle Storage Full": "/admin/storage",
  "Bottle Storage Cleared": "/admin/storage",
  "Out of Rice": "/admin/storage",
  "Rice Stock Insufficient": "/admin/storage",
  "Rice Restocked": "/admin/storage",
  "Large Redemption Request": "/admin/logs",
  "Rice Not Confirmed": "/admin/logs?type=redeem",
  "Resident Added": "/admin/users",
  "Resident Removed": "/admin/users",
  // Titles used before residents were called residents.
  "New Household Added": "/admin/users",
  "Household Removed": "/admin/users",
};

export function notificationLink(notification) {
  if (notification?.type === "dispense" && notification.residentName) {
    return `/admin/logs?type=redeem&q=${encodeURIComponent(notification.residentName)}`;
  }
  return LINKS[notification?.title] || null;
}
