# Testing checklist (run on your live site)
Before delivery these flows passed in a local simulation (Chromium, with a stand-in for D1).
They have NOT been run on real Cloudflare, on a real iPhone or Android phone, in Safari, or with R2.

- [ ] Deploy succeeds and the home page shows four services
- [ ] /admin setup works; log out and log in again
- [ ] In a private window, /api/admin/projects returns "unauthorized"
- [ ] Add a category: it appears on Services with its own form
- [ ] Edit, deactivate and delete a category (one with projects is archived)
- [ ] Send a request with a PDF and a photo near 5 MB; note the reference number
- [ ] Find it in Projects with search and filters; download both files and open them
- [ ] Change status; check history; mark as delivered
- [ ] Enter amounts; check margin on the project and Overview
- [ ] Upload completed work, add a note, delete a test project
- [ ] Edit homepage text and contacts in all three languages; add a portfolio item with an image
- [ ] Send a contact message and read it in the dashboard
- [ ] Check English, Kurdish and Arabic on iPhone, Android and a computer
- [ ] Ask a native speaker to proofread the Kurdish and Arabic wording
