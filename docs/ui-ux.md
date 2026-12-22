# UI / UX

How the Doxa web app looks and behaves, for each of its users. Code in `front/`; technical details in [frontend.md](frontend.md).

## Design principles

1. **One screen per role.** Each person lands on the page of his job after sign-in and only sees what he acts on: the manager his requests, the DRH what waits for her decision, the evaluator his interviews.
2. **The process leads the interface.** Buttons only appear when the action is possible (Approve only on requests waiting for the DRH, Write Report only on confirmed interviews, Publish only once the profile and the channels are approved). The rules are checked again by the API.
3. **Decisions leave a reason.** Asking for details, denying a request, returning a profile, preselecting or refusing candidates and the final decision all require a short reason. It is shown to the person concerned and kept in the history.
4. **The person decides, the AI advises.** AI suggestions are shown next to the candidates with their score and reasons, but only the recruiter's Yes / NO changes an application, and only the DRH records a hiring decision.
5. **Clear feedback.** Every action shows the API's message on failure (in French, with the missing fields), and the screen reloads from the API after success, so what is shown is always what is saved.

## Visual identity

| Element | Value | Where |
| --- | --- | --- |
| Accent | Coral `#ea6345` (also `#ee6148`, `#f15e47`) | Main buttons, active tabs, avatars, score bars, the brand |
| Deep blue | `#033a67` (also `#436696`, `#425c86`) | Titles of the recruiter and manager pages, dialog titles |
| Bright blue | `#1a6dff` | Links and secondary highlights |
| Text | `#111827` (titles), `#4b5563` and `#6b7280` (body, labels) | Everywhere |
| Lines and backgrounds | `#e5e7eb`, `#9ca3af`, white cards | Tables, cards, inputs |
| Status colours | Green (accepted, approved), red (refused), orange (waiting, disagreement), grey (draft, neutral) | Status pills and tags |
| Fonts | Poppins / Inter (landing, manager, recruiter), Gotham → Montserrat (brand headings), Roboto (DRH and evaluator dashboards), Playfair Display (landing accents) | Loaded from Google Fonts in `index.html` |
| Shapes | Rounded cards (≈18 px), pill buttons and tags, soft shadows | All dashboards |

The dashboards share one layout: **left sidebar** (avatar, name and role of the signed-in user, tabs, Log out) and a **main area** with a title, a subtitle and a white card holding the table or the list. Dialogs open over a dimmed background and close with ×, a click outside or Escape (report view).

## Users and their journeys

### Nassim, department manager

1. **Requests**: a table with position, posts, date, status and evaluation column; filters All / Approved / Pending / Refused with counters; search; 5 rows per page.
2. **Add new request**: a 3-step form with a progress stepper.
   - Step 1: job title, department (from his account), cities with the number of posts (add or remove a city), desired start date.
   - Step 2: why he hires, responsibilities (one per line), minimum experience.
   - Step 3: essential skills and skills the company can teach.
   - Submit saves and sends to HR; if something is missing, the form says what and keeps the draft.
3. **Returned request**: the row shows "Pending details" with **Edit and send**; the form opens with HR's question at the top.
4. **Grid** (approved requests): criteria proposed from the job profile; each has a level (click to switch Essential / Trainable) and a weight from 1 to 5 (− / +). Add or delete criteria, then **Save grid**. Once interviews are planned the grid is shown read-only with a notice.
5. **Candidate** tab: evaluated candidates with their average score; **Report** shows each criterion with a bar, its weight and every evaluator's comment; **Opinion** records his verdict.

### Samira, HR director (DRH)

1. **Requests**: same table; requests waiting for her are tagged *Pending* and open on click to show the full request (reason, missions, cities, experience, start date, skills) with **Approve**, **Ask for details** and **Deny**. The last two open a dialog that requires a message.
2. **Waiting for your approval**: a box above the table lists the job profiles and search channels the recruiter sent, each with **Approve** and **Return** (with a reason).
3. **Candidates**: name, offer, status and score; **Resume** opens the CV, **Report** shows the scores, **Decision** opens the decision dialog:
   - the recruiter's recommendation and both opinions (HR and manager), with an agreement tag (*Both agree to accept*, *Disagreement*…);
   - her own verdict and comment;
   - on disagreement or missing information: **Request a complementary evaluation** with what to check;
   - the final decision: city of the post (with its number of posts), a reason, **Accept** or **Refuse**. If the city is full, the API refuses and the message tells her to choose another city.

### Inès, recruiter

1. **Offer and channels**: choose an approved request. A status line shows each step (profile, channels, offer) and HR's reasons when something was returned.
   - Before approval: job title, essential and trainable skills, qualifications, search channels (agency name when "Recruitment firm" is ticked), why these channels → **Send to HR for approval**.
   - Once HR approved both: offer text, conditions and required documents (CV always required) → **Publish the offer**.
2. **Applications**: choose a published offer. Each new application has **NO** and **Yes** buttons and **Documents** (opens the files, lists the missing ones). After choosing, one reason and **Confirm** apply all the choices. Already processed applications show their status (Kept, Refused, Hired).
3. **Your specialized agent**: the AI suggestions for the waiting applications, best score first, with the verdict and the reasons.

### Mehdi, Lina, Yacine, Amel, evaluators

1. **My interviews**: candidate, interview type, date, place and offer, with a status pill (Pending, Waiting for candidate, To reschedule, Cancelled, Done).
2. **Write Report** (confirmed interviews only): the criteria the coordinator gave him, each with its weight, a score from 1 to 5 and a short comment; an overall opinion; a link to the CV. **Save draft** keeps it; **Submit** checks that everything is filled, then locks it.
3. **Submitted Reports**: searchable table; **Report** shows his scores per criterion and his overall opinion.

### Karim, evaluation coordinator

A preview of the AI scheduling assistant (manual or automatic planning). It becomes functional with the interview scheduler service.

## Wording

- **Statuses shown to users**: Draft, Pending, Pending details, Approved, Refused (requests); Not sent yet, Waiting for HR approval, Returned by HR, Approved by HR (profile and channels); Waiting for decision, Accepted, Refused (candidates); Pending, Done… (interviews).
- **Interface language**: English labels; messages coming from the API are in French; the landing page switches between French and English.
- **Dates**: French format (`22/12/2026`, `mar. 22 déc., 10:00`).

## Accessibility

- Dialogs use `role="dialog"`, `aria-modal` and a label; close buttons have an `aria-label`.
- Errors use `role="alert"`, confirmations `role="status"`, so screen readers announce them.
- Toggle buttons (Yes / NO, tabs, filters) use `aria-pressed` or `aria-current`.
- Form fields have visible labels; disabled buttons explain the state through the surrounding text.
- Layouts adapt below 900 px, 720 px and 620 px.

## Known UX gaps

- The notification bells are not connected yet (the API already provides notifications).
- The chatbots and the scheduling assistant are mock-ups until the AI services are merged.
- Accounts are created by HR: there is no self sign-up or password reset in the interface.
- The screens were connected to the API on the last day; browser testing by the team is in progress.
