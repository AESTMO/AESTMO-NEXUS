# Aestmo Attendance
Opens at nexus.aestmo.com/attendance/ and inside the Windows and Android apps (`attendance-apps/`). Separate from Nexus: own login, own cloud project (aestmo-attendance).
No staff data, face data or passwords are stored here. `firestore.rules` is the copy of the live access rules; change both together.
After any change raise `version.json` build: open apps then show "Update ready", and the scan tablet updates itself at night.
