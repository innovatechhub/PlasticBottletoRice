// How residents reach the barangay admin, shown in Help and when something goes wrong.
// Set REACT_APP_HELP_CONTACT when building, e.g.
// "Call or text Kagawad Reyes at 0917 123 4567, or visit the barangay hall (Mon to Fri, 8 AM to 5 PM)."
export const HELP_CONTACT = String(process.env.REACT_APP_HELP_CONTACT || "").trim();
