# Privacy text for the game server with accounts (DRAFT, not published)

The game server runs on the owner's staging box only; players do not reach it (inventory section G). This is the text `/privacy/` will carry for it **at the cutover** (NEXT 18 h6). The keeper's step 7 checks it against the rows then, moves it onto the page, and deletes this file. Until then `/privacy/` states live flows only (the manager's ruling, 29.11).

Each sentence ends with the inventory row it rests on, in `[brackets]`. The brackets are for the keeper; they are not shown on the page. Where the controller's name or a contact is needed, the text says `OPEN, the manager supplies`. Written 2026-11-29 from `develop` at `d89b4a1e`; the sentences say what the code does on that date.

---

## If you make an account on the game server

**What we ask for.** To make an account you give an email address, or you sign in with Google or Discord. You choose a character name. You type your date of birth once. [SV-1, SV-2, SV-4, SV-5]

**What we keep.**
- Your email address (or your Google or Discord identity number), the character name, the country we worked out from your address when you signed up, a yes for "age check passed", and the dates the account was made, closed and erased. [SV-1, SV-2]
- Your game: where you are, what you carry, the movement credit, and a private number the server uses for your world. [SV-6]
- A record of every action and movement your character reports, and of every gold change, each with its time. It lets the server prove that a score is honest. When an update changes the rules or the map, the record also keeps a copy of your game as it stood that day, without your name. [SV-7]
- Your name and your score on the weekly boards. [SV-8]

**What we do not keep.** Your date of birth is read once to check your age and is then thrown away. [SV-1, SV-5] The address your computer has on the internet is used to pick the right age limit for your country and to stop floods of sign-in tries; it is not stored with your account. [SV-10]

**Who sees it.** Other players see your character name and your place on a board. [SV-1, SV-8] The person who runs the server sees everything above. [SV-1, SV-6, SV-7] When you sign in with Google or Discord, they learn that you signed in to this game. [SV-4]

**Your email.** We send you one message, to sign in: a link that works once, for 15 minutes. We do not send anything else to it. [SV-9, SV-4] Until the server is open to players the message is written into the server's own log instead of being sent. [SV-9]

**Cookies.** We set a cookie to keep you signed in (30 days), two short ones while you sign in or sign up (10 and 30 minutes), and, if you are too young, a one-day cookie so the browser cannot try again at once. All four are needed for the sign-in to work; none tracks you. [SV-3, SV-4, SV-5]

**How long.**
- The email link and the sign-in steps last minutes. [SV-4]
- A signed-in session lasts 30 days. [SV-3]
- When you close your account you have 30 days to change your mind. After that, your email address, your sign-in identities, your game state, your session and your board entries are removed. A bare record of the account stays, with its number, the country and the dates. [SV-1, SV-2, SV-6, SV-8]
- **The action record and the gold record are not deleted** when you leave. They carry your account number, and the first action of a character carries the character name. The copies of your game kept in the action record stay with it. [SV-7] *(This is gap F3. Do not publish this sentence until the manager has ruled on it: it is the sentence the law will test.)*
- A nightly copy of the database is kept for 14 days; a copy made before you left still holds you until it ages out. [SV-11]
- The web server's log of sign-in requests (your address, the time, the page, your browser) is kept as long as the host's own rotation keeps it. [SV-12] *(Gap F5: the figure is `OPEN, the manager supplies`; do not publish until it is set.)*

**Your rights.** You can ask to see what we hold about you, to correct it, or to delete it. Write to `OPEN, the manager supplies` (the contact form, #996). [SV-1 to SV-8]

**Children.** The account form asks for your date of birth and refuses an account under 13, or under the higher age of your country, and points to the demo, which needs no account. [SV-5] *(Whether the game is "directed at children" is a question for a lawyer, LAW_MAP lawyer list 4.)*

**Where it is.** The database is on the owner's own server, not in a cloud service. Resend sends the sign-in email when the server is open to players. [SV-9, processors section]

**Who is responsible.** `OPEN, the manager supplies` (name, address, contact).

---

## Not yet to say

- Nothing about other players seeing you move [SV-14]: the relay is off. Before it is switched on, this page says what players near you see of you, and what it keeps.
- Anything about Discord's own rules or Google's: they have their own policies; the page links them. [SV-4]
- The staging box's disk, firewall and backups location: the page says only what the rows say.
