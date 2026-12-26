# OUST Live Quiz

Live multiple-choice quizzes for Obour University for Science and Technology (OUST). Runs on GitHub Pages and Supabase, with no server of your own.

**Open it:** https://xxxxx-man99999.github.io/Quiz-dock-OUST-Version/

## Features
- Students join with a PIN, name and student ID.
- Live questions with a timer, speed-based score and leaderboard.
- Results download as CSV.
- Doctors generate questions with Gemini from PDF, Word, PowerPoint, text files or images, then review them.
- Doctor and admin sign-in with password and face check.
- Admin panel to add and remove doctors and reset face data.

## How to use
- **Admin:** sign in, verify your face, add doctors.
- **Doctor:** sign in, verify your face, write or generate questions, press **Create PIN**, then **Start**.
- **Student:** enter the PIN on the home page.

## Stack
| Part | Used for |
|---|---|
| `index.html` | Student and live quiz screens |
| `staff.js` | Sign-in, face check, admin panel, question generation |
| Supabase | Auth, database, Realtime, Edge Function `oust` |
| Gemini API | Question generation (`GEMINI_API_KEY` stored in Supabase secrets) |
| face-api | Face matching in the browser |

The database schema and Edge Function live in the Supabase project and are not yet stored in this repository.

## Limits
- The face check has no liveness detection, so a photo may pass it. Treat it as an extra step on top of the password.
- Face data is stored as numbers, not photos. Ask each doctor for consent.
- Scanned PDFs are read from up to 20 pages spread across the file. Old `.doc` and `.ppt` files are not supported.

## Credits
Based on [QuizDock](https://github.com/quizdock/quizdock) by François Chaussin and contributors, under the [MIT License](LICENSE).
