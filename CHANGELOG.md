# Changelog

All notable changes to QuizDock are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com); versions follow
[Semantic Versioning](https://semver.org). Generated from conventional commits.

## [0.26.3] - 2027-01-01

### Bug Fixes

- The preview is in the quiz's menu, as in the list *(editor)*
- A picture revealed progressively is never sharp ahead of time on a phone *(live)*

### Documentation

- Going back without a loss and a diagnostic archive in the backlog *(specs)*

### Contributors

- Francois Chaussin

## [0.26.2] - 2026-12-31

### Bug Fixes

- The update's message is one line, without a full stop inside *(admin)*

### Documentation

- A minor is for the features of the quizzes themselves *(release)*

### Features

- How to go back is on the page, and qd rollback goes back to the previous release *(admin)*
- How many versions behind, the fixes that adds up to, and their notes open *(admin)*
- A Versions page, with the update, the way back and every release's notes *(admin)*

### Contributors

- Francois Chaussin

## [0.26.1] - 2026-12-31

### Bug Fixes

- The same new file uploaded twice at once, as a new installation does, goes through *(media)*
- A setting's value stays on its line *(look)*
- The projection fills a UHD screen as it does a full HD one *(live)*
- The avatars of a ranking stand in a line, whatever the rank's width *(live)*
- The first click in the form is no longer lost as the questions fold *(editor)*

### Dependencies

- Glob, minimatch and js-yaml past their advisories *(deps)*

### Documentation

- Every screen again, with the themes, the interface and the results *(screenshots)*
- Themes, interface, history and an answer's points photographed too *(screenshots)*
- The developer notes as the code is, examples on a documentation address
- Images lead somewhere, only the features that matter *(readme)*

### Features

- A font of our own by default, and how it is set, for the interface and for a quiz theme *(look)*
- The podium takes more room than the list beside it *(live)*
- Every operation of an answer's points is played, rankings drawn from shared pieces *(live)*
- The scores stand at the foot of the podium's steps *(live)*
- After the podium, the others come one by one, faster and faster *(live)*
- The podium takes its time, and points are added up in front of everyone *(live)*
- The standings beside the podium on any landscape screen, avatars over the steps *(live)*
- The footer stands on the hosts' and administrators' pages, no longer under the lists *(home)*

### Refactor

- Sizes in the text's own unit everywhere, never in pixels, and a test that says so *(live)*

### Contributors

- Francois Chaussin

## [0.26.0] - 2026-12-31

### Bug Fixes

- A slide's clock is its own from the start, and tells what a pause leaves of its sound *(live)*
- A theme's emptied name comes back, and nothing says it is saving *(ui)*
- A quiz a selection names by both its addresses is one line of it *(store)*
- A step's preview is not pinned at first on a phone *(editor)*
- A theme's last change is never lost, a refused setting says so in its window *(ui)*
- A takedown holds whatever an author calls their repository *(store)*
- A community quiz's page says its origin as its card, under the Quizzes tab *(ui)*
- Ws 8.23.4, two denial-of-service advisories *(deps)*

### Documentation

- The screenshots of the lists, the heads and the editor as they are

### Features

- The timeline's name is the menu of its view, apart from the tools *(editor)*
- Crops at nine places, for a background too; a slide's countdown live *(editor)*
- Playing alone has a gamepad for icon, everywhere it is offered *(ui)*
- Play alone beside Present for a selection too, on its card and its page *(ui)*
- Play alone beside Present, and the project's store quizzes named by their account *(ui)*
- One head for every page about one thing, its parts shared with the lists *(ui)*
- Lobbies, sessions, administration and home on the lists' common model *(ui)*
- The store on the lists' common model *(ui)*
- The selections and the themes on the lists' common model *(ui)*
- One bar, one card and one page size for the lists, My quizzes first *(ui)*
- An address says its repository, an account may have several collections *(store)*

### Refactor

- A corner is named by its two edges, no text of its own *(i18n)*

### Contributors

- Francois Chaussin

## [0.25.0] - 2026-12-30

### Bug Fixes

- The file for a collection unzips as a folder, and says itself on its forge *(store)*
- The locale check reads the languages where they are listed *(i18n)*
- The reset takes the visitors' selections and themes too *(demo)*
- The Download button uses the word already translated *(store)*
- No empty space under the PIN while there is nothing to say *(home)*
- The picture of a selection is no longer said to be unused *(media)*
- A new installation gets the shared media of the sample quizzes again *(samples)*
- A quiz nobody touched no longer reads as changed *(store)*
- The PIN field no longer explains when it is checked *(home)*
- What the host has of a selection is asked for with the list, not after its pictures *(store)*
- A quiz without a format version no longer hides its whole collection *(store)*
- Four defects of the fixes before, found in a second review *(store)*
- Eleven defects found in review, each with the test that shows it *(store)*
- A shipped quiz newer than the published one shows and updates first *(store)*
- A quiz's preview fits the window, whatever stands above it *(frontend)*
- The publish window opens on its title, not on an open list of languages *(editor)*
- Translators stand among the changelog's contributors *(release)*
- The administration no longer says "instance" *(i18n)*
- The preview's bar keeps every button whole on a laptop *(editor)*
- A Bearer token must be for QuizDock's own client *(auth)*
- No "instance" on the hosts' and participants' screens, the store says Local *(i18n)*

### Build

- Bump softprops/action-gh-release *(deps)*

### Documentation

- The captures go to the translators too *(releasing)*
- Every capture taken again, with the store and the selections *(screenshots)*
- The store and its selections, in the README and the gallery
- What is built of the selections in the store *(specs)*
- A selection may have a picture of its own, else its fan *(specs)*
- Selections in the store, a list of references to quizzes *(specs)*
- The size limit speaks of the publish window *(settings)*
- Publishing from one window, and what a store sorts a quiz by *(specs)*
- What is delivered or fixed said as such, in the specs and the dated audits
- No link that scrolls the page *(readme)*
- Playing alone and remote, imports, the bench's release, the home page's links *(readme)*
- Every screen taken again, as in 0.24, and matching *(screenshots)*
- Matching pictured, a database of its own for the captures *(screenshots)*

### Features

- A podium has its standings beside it, on the projection and the console *(live)*
- A selection has a language; a quiz or a selection may be in several, or say none
- A community quiz links to its folder in the collection, and has a Download button *(store)*
- Each text linked to one capture in Weblate *(screenshots)*
- The home page, the store and the selections, and the captures for Weblate *(screenshots)*
- One's own published selection is opened from the store, not installed *(store)*
- A selection is published where a quiz is, this server's store included *(store)*
- A selection is published in the community store, with a picture of its own *(store)*
- An installed selection is updated with its quizzes, never to an older version *(store)*
- Selections among the store's quizzes, installed with the quizzes they lack *(store)*
- The server reads a store's selections and installs one from the host's quizzes *(store)*
- Each quiz once, a shipped one as the project publishes it *(store)*
- The installer and the setup ask for the store, and say what a like sends *(store)*
- A host likes a community quiz, counted by its store *(store)*
- The footer says it in one phrase again: something wrong, or missing? tell us *(home)*
- A selection played alone, by its host or from the home page *(solo)*
- The invitation to star QuizDock is in the footer, on its one line *(home)*
- The invitation to star QuizDock is in sight, no longer in the feedback window *(home)*
- From the store once a quiz is installed, and from My quizzes *(publish)*
- The page scrolls section by section, no longer in a frame inside it *(home)*
- A new installation has sample quizzes to play alone from the start *(home)*
- An installed quiz is updated to the store's new version, on request *(store)*
- Another host's draft waits to be ready before it shows *(quizzes)*
- One main action in words on every list, always in the same place *(frontend)*
- The origin is a filter: built-in, local, official, community *(store)*
- A quiz's language on its picture, wherever quizzes are listed *(frontend)*
- A quiz installs in one word, then opens from its card *(store)*
- The update notice says whom its command is for, and links to the other ways *(admin)*
- The app says it is loading, at first and from page to page *(frontend)*
- A quiz has a category, not a topic *(store)*
- A card in two lines, its author, licence and date on its page *(store)*
- Four filters on one line, each choice with what the others leave *(store)*
- Filter by topic, difficulty and audience, no longer by a wall of tags *(store)*
- Publish from one window, a switch for each place a quiz goes to *(editor)*
- Any language, the host's for a new quiz, and a check that the text matches *(quizzes)*
- A topic, an audience and a difficulty, from closed lists *(quizzes)*
- A draft is marked as ready, publish is for the places a quiz goes to *(editor)*
- One broad tag each, no more pile of them in the store *(samples)*
- One sample in several languages, the Solar System in the sixteen *(samples)*
- The list opens on the host's language, the others one click away *(store)*
- The Solar System *(samples)*
- Swedish released, translated by Daniel Nylander *(i18n)*
- One main action, what the quiz's status calls for next *(editor)*
- A complete copy arrives ready to present *(store)*

### Refactor

- Two functions only their tests called are gone *(game)*
- A list of types nothing reads any more is gone *(contracts)*
- Placing the media is all that is left of the layouts of blocks *(editor)*
- Everything known of languages is said once, in the contracts *(i18n)*
- One way to start a solo game, one page before it, one nickname field *(solo)*
- The Solar System lives in the store's repository, not in the application *(samples)*

### Contributors

- Francois Chaussin
- Daniel Nylander (Swedish)
- dependabot[bot]

## [0.24.0] - 2026-12-26

### ⚠️ Breaking changes

> [!WARNING]
> Read before upgrading.
> - **The messages say a question by its interaction alone**

### Bug Fixes

- The error on too many answers can be translated *(l10n)*
- A screen reader hears the verdict the phone shows *(a11y)*
- A phone fetches again a sound the network cut, and unlocks before it loads *(live)*
- Matching keeps the item it offers when it is tapped *(live)*
- An imported question keeps its no points, a theme replaced at import is said *(editor)*
- A lobby closed from the open lobbies page offers to keep what was played *(game)*
- Rollback goes back to the release left, on an instance that follows latest *(cli)*
- A phone's sound is unlocked by a silence the pages' policy allows *(live)*
- The timeline's Add fits a phone, in one word *(editor)*
- Patched parse5, es-toolkit, hono and semver *(deps)*
- An exported item is titled by its question alone *(export)*
- Lenient texts take no typo up to 3 characters *(game)*
- The review's findings on the items and the candidate view *(qti)*
- Closest wins reads decimals as decimals *(game)*
- A lone closest answer is graded by its relative error, not ranked first of one *(game)*

### Build

- The QTI 3 engine, patched to load in the CommonJS backend *(deps)*

### Dependencies

- Bump the actions group with 2 updates *(deps)*

### Documentation

- In French, everyone is addressed as vous, the participant included *(l10n)*
- The captures show an address reserved for documentation *(screenshots)*
- Every page checked against the code, the outdated statements out
- An interaction and its four entries
- Each interaction in its own module *(spec)*
- An interaction's own fields
- An interaction's own fields, declared once *(spec)*
- The matching question, and what a new interaction cost
- The match, the answer model's lot 5, to validate *(specs)*
- What an import does of an item it cannot say exactly, an inactive question for later *(specs)*
- The editor by interaction and QTI in and out, the answer model's lot 4, to validate *(specs)*
- The live contract's plan, the answer model's lot 3, to validate *(specs)*
- The storage plan of the answer model's lot 2, to validate *(specs)*
- The answer model's row takes the next number, 27 *(specs)*
- XAPI noted to come, no standard for a live session *(specs)*
- The answer model rewritten on QTI 3, its engine behind an adapter *(specs)*
- The scale of a lone ranked answer *(specs)*
- Several-part responses and server-side grading code moved to later *(specs)*
- Auto pace, not remote, is what leaves no one to mark *(specs)*
- Grading by operators, the host's marking, a lone ranked answer *(specs)*
- The answer key as JSON, statistics read the frozen answers *(specs)*
- Draft the answer model (responses, interactions, grading) *(specs)*

### Features

- Columns stack on a narrow slide, and in the editor's fields *(slides)*
- The home page lists the quizzes to play alone by default *(solo)*
- Joining first, the hosts' way in at the top, one line at the bottom *(home)*
- The quizzes to play alone by batches, every sample on a demo *(home)*
- Six samples to play alone on a public demo's home page *(demo)*
- The host says where participants play, and their default lobby settings *(live)*
- The demo banner closes, for the tab's visit *(demo)*
- An interaction's own settings reach the screens *(live)*
- Matching on the live screens and in the editor *(questions)*
- Matching, two lists whose items go in pairs, on the server *(questions)*
- A quiz's questions as a QTI 3 package, for another tool *(export)*
- Read QTI 2.1 and 2.2 packages, brought to QTI 3 on their way in *(import)*
- A QTI 3 package becomes a quiz, with a report *(import)*
- The messages say a question by its interaction alone *(live)*
- The screens draw a question from its interaction *(live)*
- How a question is answered, and what is right, said from its item *(live)*
- Questions read from their items, games graded on them *(qti)*
- Every question stored with its item, beside its columns *(qti)*
- A question read back from its item, nothing lost *(qti)*
- Every question graded by the QTI engine, behind its adapter *(qti)*

### Refactor

- Each interaction in its own module *(questions)*
- An interaction declares its own fields *(questions)*
- One entry per QTI interaction, in place of the answer mode *(steps)*
- The backend reads capabilities, never a question type's name; lot 0 inventory *(steps)*

### Contributors

- Francois Chaussin
- dependabot[bot]

## [0.23.0] - 2026-12-22

### Features

- Quizzes offered to play alone, listed on the home page *(home)*
- Play a quiz alone *(live)*
- Reports go to the registry's tracker, takedowns leave a quiz out *(store)*

### Security

- Mysql2 3.25+, past the SQL injection under NO_BACKSLASH_ESCAPES (GHSA-f763-mv98-7rv9) *(security)*
- Vite 6.4.6, past the dev server remote code execution (GHSA-p4f5-76q4-ffq7) *(security)*

### Contributors

- Francois Chaussin

## [0.22.0] - 2026-12-16

### Bug Fixes

- A shipped sample keeps its tags, for the store's tag filter *(store)*
- One colour per element kind, the same in every timeline *(editor)*
- A restore point taken back stays readable by the operator's group *(admin)*

### Documentation

- The store in one list, its admin switch, the new samples *(screenshots)*
- An MCP connector that reads and edits quizzes, and a library search in the media picker *(specs)*
- Plugins wait for a version stable for several weeks *(specs)*
- Plugins, a display added by choice in a named slot of a live screen *(specs)*
- A plugin API among the candidate features, for options outside the core *(specs)*
- Where to ask about the store *(readme)*
- The store opened, its first source the samples *(specs)*
- The store's road ticked where it stands, 0.21.0 included *(specs)*
- The store and the What's new card said in the settings registry *(settings)*

### Features

- Four new countries, Brazil, Czechia, Estonia and Portugal, for the new languages *(samples)*
- One list for the instance's quizzes and the community's, each with its origin *(store)*
- The catalogue, not the store: nothing is sold *(i18n)*
- Restore points in the administration, listed, deleted, downloaded and taken back *(admin)*
- Restore points, and ./quizdock rollback back to the release an upgrade left *(cli)*
- A What's new card shows the running release's highlights to hosts and administrators
- The store replaces templates, catalogue and bank in the English wording *(i18n)*

### Reverts

- The store again, not the catalogue *(i18n)*

### Contributors

- Francois Chaussin

## [0.21.0] - 2026-12-15

### Bug Fixes

- No empty seat band in the phone menu of a demo *(frontend)*
- Offline, init keeps the deployment files already in place, as upgrade does *(cli)*
- The numeric tolerance shown as one string *(l10n)*
- Accepted answers listed as the language writes a choice *(l10n)*
- Participant, never player, in the English interface *(l10n)*
- Whole sentences, and units and colons the language writes *(l10n)*
- The import origin migration ships its down.sql and can be replayed *(import)*
- A source without a homepage or an issues page is listed *(store)*
- A quiz without a date is listed, not its whole source refused *(store)*
- The community page reads a quiz of any version, as the import does *(store)*

### Documentation

- Retaken on the redesigned editor and console *(screenshots)*
- The img-src comment says what the Markdown renderer keeps *(backend)*
- Bring the contributor docs and env examples in step with dev
- The glossary page becomes the translation guide, the words live on Weblate *(l10n)*
- One string per sentence, units through Intl, generic actions from common *(contributing)*
- Pictures, and the store browsed in the app only *(store)*
- What the trial at scale showed *(store)*
- The action's schemas merged into the store's main *(store)*
- Lots 4.2 and 4.4 ticked, what the trial found *(store)*
- Lots 4.1, 4.3 and the store page ticked *(store)*
- The road to opening as agreed, the template renamed quizdock-store-collection *(store)*

### Features

- The language sign (文A) marks the language switch and its menu row *(frontend)*
- Release Czech (cs) *(i18n)*
- The same file imported again opens the untouched copy, not a second quiz *(import)*
- A quiz's picture may be WebP, the lighter format for a photograph *(store)*
- Each published sample carries its preview.png *(samples)*
- A quiz's picture on its card, read through the instance *(store)*
- A store on the operator's own network, by QUIZ_STORE_PRIVATE_HOSTS *(store)*
- The samples publishable to a store as they are, by a script *(samples)*
- The samples laid out by the layouts, a hint or a 50:50 on a few questions *(samples)*
- A template's card read from any version, its slide's own picture drawn *(store)*
- A 50:50 takes half the question's points by default *(hints)*

### Contributors

- Francois Chaussin
- Marián Hlaváč

## [0.20.1] - 2026-12-14

### Bug Fixes

- A hint's sound or video gives the quiz a sound, so the screens ask for it *(game)*
- A slide is marked with its icon in the quiz's flow, never an empty box *(editor)*

### Features

- A release announces itself in a sentence, read from the opening of its notes *(admin)*
- Back to the type's defaults joins Clear all on the preview's head *(editor)*
- The editor's head in two lines, nothing put away *(editor)*
- Full answer capture leaves the editor, chosen in the lobby *(editor)*
- The three columns are panes of one height, one head and one line *(editor)*
- The preview's head holds Clear all and Add; a pick shows its tab *(editor)*
- The layout is chosen before its media; Clear goes to the Element tab *(editor)*
- The fields' card has two tabs, the step's and its element's *(editor)*
- The editor's head drops its Preview link, the step's own preview in sight *(editor)*
- A step's fields are a card of their own; its layout and flow are fields *(editor)*
- A step is edited in columns, its preview and timeline held in sight *(editor)*
- The timeline's playhead stands on the preview's moment *(editor)*
- The preview outlines what the form writes, on the moment that shows it *(editor)*
- The preview's outlines in two tones, seen on any background *(editor)*
- The preview's background goes to its fold, the part clicked stays outlined *(editor)*
- A part of the preview, clicked, goes to the field that writes it *(editor)*
- One "Add a step" button opens a modal for the type, the layout and the first words *(editor)*

### Contributors

- Francois Chaussin

## [0.20.0] - 2026-12-13

### Bug Fixes

- The lobby's controls stay in sight, a slide's mark reads, themes keep their names *(console)*
- Complete pt-PT and pt-BR with the keys added on dev since #307 *(i18n)*
- Review pass — register, slide, join, typographic apostrophes *(it)*
- Say partecipanti, keep lobby as sala, typographic quotes *(it)*
- The theme editor names its effects as the console does *(themes)*
- A custom time's up sound plays in full when the time runs out *(sounds)*
- The console fits a phone's width once the quiz starts *(console)*
- The two migrations without a down, and the audio columns kept *(db)*
- The refusal of a step a bundle cannot hold has its text *(i18n)*
- Archive a game whose quiz lost a question while it was played *(game)*
- A quiz's sequence is written by one writer at a time *(db)*
- Projecting from another device, the hint says device too *(i18n)*
- Only a sound is said to stretch the question *(editor)*
- The saved music errors said in every language *(i18n)*
- The answers music no longer plays on under the reveal's *(game)*
- Before starting scrolls under its title *(game)*
- Before starting, one list instead of two tabs *(game)*
- The readiness line keeps the primary action on its row *(game)*
- The room keeps the music channel's level *(game)*
- The music's add button says audio, as the editor does *(game)*
- The music panel as seen in the console *(game)*

### Documentation

- The layouts' comment says how a slide's layout is drawn *(contracts)*
- How a stored snapshot is versioned and read *(live)*
- The states and the media wait as the engine has them *(live)*
- The step tables take over by expand and contract *(specs)*
- An element kind says who triggers it and who sees it *(specs)*
- The step model is bundle 11, the 50:50 keeping bundle 10 *(specs)*
- Picture answers choose their arrangement, mirrored on the phone *(specs)*
- One step model for questions and slides, with registries of types, elements and layouts *(specs)*
- The console as it is now; screenshots at 1456 px
- Nothing deleted without the administrator, a list to review *(media)*
- The loudness target, a setting of the room *(media)*
- The room's audio settings, in one place *(media)*
- The music by period is customized in the console *(media)*
- The background music by period, from the game sounds and the music modes *(media)*
- The idea box gains a solo mode with an auto host and the rest of #288 *(roadmap)*

### Features

- Add Portuguese (pt-PT and pt-BR) *(i18n)*
- The question's picture stays, sharp, at the reveal *(live)*
- A slide takes a layout and is written zone by zone *(editor)*
- Version 11 carries a slide's layout with its zones *(bundle)*
- A slide stores its layout and what its zones hold *(slides)*
- A slide's layout holds its zones, drawn by the blocks it lays out *(contracts)*
- Version 11 writes a quiz as its steps *(bundle)*
- A game's snapshot carries the version of its shape *(game)*
- Registries of step types, element kinds and layouts, with named rules *(contracts)*
- Columns up to the top, a transport bar, the question as the room sees it *(console)*
- A slot in the top bar for the page's own tabs; live lobbies in the menu on a phone *(nav)*
- The hint and the 50:50 have their own effects *(sounds)*
- The timeline's add button says what it does *(editor)*
- Clearing empties the whole timeline, hint and 50:50 too *(editor)*
- The 50:50 shows on its struck answers alone *(game)*
- The preview stands on the 50:50 too, its answers struck *(editor)*
- Unused media deleted only once an administrator confirms *(admin)*
- The join padlock in green while open, in red once closed *(game)*
- The screens' language, a lobby setting live during a quiz *(game)*
- The step list moves a step by its handle or its menu *(editor)*
- The preview's tools on its title line *(editor)*
- The quiz settings summaries on a justified grid *(editor)*
- The quiz settings, one modal with a tab a group *(editor)*
- Who hears and the sound level, the lobby's settings *(game)*
- The room's music and effects at one loudness *(game)*
- Save the room's music under a name, and pick it again *(game)*
- A Music tab, and every channel's level on the Audio tab *(game)*
- A volume button beside the room settings, with the projection's meter *(game)*
- Hear a sound or play a video before picking it *(media)*
- Customize the music by period, row by row *(game)*
- The music by period, from the lobby to the podium *(game)*
- When the background track plays, chosen per room (musicMode) *(game)*
- A 50:50 strikes the wrong answers the author picks, with its own start and penalty *(hints)*
- The question's preview stands on its reading, answers, hint or answer *(editor)*

### Refactor

- The form, the properties and the previews ask the answer mode's registries *(editor)*
- The phone's control and the reveal come from the answer mode's registry *(live)*
- An element kind is shown and edited from its registry *(frontend)*
- The screens and the editor read a type's capabilities, not its name *(frontend)*
- A sequence step is named in one place *(game)*
- A step's phases are read from its type, one way into a step *(game)*
- The engine reads one position, a step and its phase *(game)*
- The engine reads one sequence of steps *(game)*
- Questions and slides are stored as steps and elements *(db)*
- One path and one event for the hint family *(game)*
- Grade and reveal by answer mode, not by type name *(game)*
- One colour per question type, shared by the timelines and the outline *(ui)*

### Contributors

- Francois Chaussin
- ramoneees
- Marián Hlaváč (Czech)
- kahntrazt (Polish)
- Marián Hlaváč

## [0.19.0] - 2026-12-07

### Bug Fixes

- The PIN, the settings' tabs and selects stay within a narrow screen *(console)*
- A closed tooltip no longer widens the page into a horizontal scroll *(ui)*
- Visible scrollbars on the dark themes *(ui)*
- The passphrase migration's down.sql clears the hashes *(seat)*
- The outline animations out of the qd- branding namespace *(console)*
- The live outline row breathes, not only its icon *(console)*
- The cast icon for projecting from another computer *(console)*
- Fill the quiz variables on template thumbnails *(templates)*

### Documentation

- Retake them with the Edit button, the flow's elements and the outline's icons *(screenshots)*
- Retaken for the console tabs and outline, and the editor *(screenshots)*
- A locked host seat for a public instance, then Authelia *(roadmap)*

### Features

- The outline's steps sit on a faint ground, slightly apart, tighter on short screens *(console)*
- The outline shows each step's picture, video or sound at the end of its line *(console)*
- The quiz's flow places each step's media, hint and explanation in time *(editor)*
- The outline's questions show their type's icon, as the editor's *(console)*
- Each question in the list shows its type's icon *(editor)*
- Narrow cards keep their buttons' icons; publishing reads as ready *(quizzes)*
- An explicit Edit button on each own quiz's card *(quizzes)*
- The outline says what its rows do, paused or running *(console)*
- The outline's live step breathes, and stands still when paused *(console)*
- Settings tabs keep the tallest tab's height, capped *(console)*
- The room settings in tabs, audio, effects and transitions *(console)*
- The live preview starts open and pinned *(editor)*
- A passphrase locks the host seat, for a local mode reached from the internet *(seat)*
- A throwaway trial starts set up with SETUP_WIZARD=skip, as the Render button does *(setup)*
- The admin token opens the wizard, which knows an instance reached from the internet *(setup)*

### Security

- Minimatch 11.0.10, past the proto key cache bypass *(security)*

### Contributors

- Francois Chaussin

## [0.18.1] - 2026-12-07

### Bug Fixes

- A missing sample stops the run with its name, not on an undefined *(live-check)*

### Build

- Bump i18next from 26.3.1 to 26.3.4 (#296) *(deps)*
- Bump the actions group across 1 directory with 3 updates *(deps)*

### Documentation

- The one-click Render button under the links *(readme)*

### Performance

- An avatar change sends the roster to the screens and its player only *(game)*
- Who comes and goes to the screens only, the count to the phones *(game)*

### Security

- Terser 5.51.4, past the sourcesContent leak of input sourcemaps *(security)*
- Engine.io 6.6.13, ws 8.23 and cross-spawn 7.1, past their DoS and Windows injections *(security)*

### Contributors

- Francois Chaussin
- dependabot[bot]
- Gabriel Machado Lunardi (Portuguese (Brazil))
- lutfullahkabalak

## [0.18.0] - 2026-11-23

### Bug Fixes

- The locale check reads the released languages; a key kept for a translation in progress *(i18n)*
- The intro slide without the question count; the catalogue test reads no sample content *(samples)*
- The lobby listing switch is in the console's header *(admin)*
- No media deleted while the database holds a newer release's data *(media)*
- The lobby's language setting names the interface, the quiz keeps its own *(console)*
- The media upload zone always shown, above the files' filters *(admin)*
- The quiz's flow shows the media on top, the hint and explanation below *(editor)*
- "Question" for the question's text, in English *(editor)*
- The speech bubble for the explanation in a step's timeline too *(editor)*
- A speech bubble for a question's explanation in the quiz's flow *(editor)*
- No "ready" asked while the host has not picked the next quiz *(player)*
- The console hears who is ready while no quiz is picked *(lobby)*
- A rule between the PIN and its share icon *(console)*
- Opening to newcomers as a padlock beside the tabs *(console)*
- The centre never scrolls sideways *(console)*
- Hints and reveals on the phones, time taken moves the clock on *(game)*
- The answers' marks and colours follow the quiz's theme *(editor)*
- One way to remove an element, and media kept in their place *(editor)*

### Documentation

- The readme's slides and rich text as they are; the media block points to the layouts
- Slide layouts — the add bar reduced, one rich text field, variables in prompts *(specs)*
- The rich text bar, the slide's add bar reduced *(screenshots)*
- Slide layouts; the intro slide found by its {title} *(screenshots)*
- New console and editor, timeline and hints; hints in five samples *(screenshots)*
- Hints, the timeline, framed pictures and listed lobbies; release candidate tags
- Statuses brought up to date *(specs)*
- The rollback window counts minors, a patch adds no migration *(specs)*
- Rollback tried on Prisma 7, lot 0 groundwork *(specs)*
- Rollback weighed against Prisma's tooling, lot 4 after Prisma 8 *(specs)*
- Rollback leaves ghosts, schema deprecation in the versioning policy *(specs)*
- Rollback assessed in the admin, restore points kept by upgrade, lots *(specs)*
- Version rollback brief *(specs)*
- The translation staging, for translators to see their work *(readme)*
- Remote participants no longer marked experimental
- One editor for every step *(specs)*
- Hints — penalty on the answers after the hint, no floor *(specs)*
- How a question's picture is shown *(specs)*
- List view and per-type default durations *(specs)*
- Question timeline layout and editing decisions *(specs)*
- Question timeline and hints briefs *(specs)*
- Pdd-kit state on 2026-11-18 *(dev)*

### Features

- The players count says whether newcomers get in *(console)*
- One rich text field, variables in questions too; archiving asks first *(editor)*
- Variables picked from a heading's or a text's bar, the quiz's shown filled *(editor)*
- A slide's media is its timeline's, placed by a media block; ready-made layouts *(editor)*
- The migrations since the hints undo and run again, checked in the CI *(db)*
- The app takes the screen's whole width, capped on UHD screens *(ui)*
- The PIN opens the invitation in the lobby too, its address a link in a new tab *(console)*
- "Fix a translation" leads to Weblate *(home)*
- List the open lobbies on the home page *(live)*
- The quiz's secondary settings on one line, each group in its modal *(editor)*
- The slides of the quiz's flow show their media too *(editor)*
- The quiz's flow reads each question's number, type and marks *(editor)*
- A share icon on the PIN and beside the projection window *(console)*
- Autoplay beside the primary action *(console)*
- The lobby settings folded, each with its current setting *(console)*
- A video or a sound in the hint *(hints)*
- The bottom bar under the stage, the projection's buttons on the right *(console)*
- The lobby's settings behind a gear, the phase in the status *(console)*
- The outline beside the stage, the room's settings where they act *(console)*
- The bottom bar under the stage on very wide screens *(console)*
- The room's controls where they belong, wider screens *(console)*
- A picture in the hint, with or without words *(hints)*
- A slide's media placed and framed as a question's *(slides)*
- The whole quiz on a timeline, its length estimated *(editor)*
- A text hint on a question, revealed to the room for part of its points *(hints)*
- The right answer and its explanation on the timeline *(editor)*
- Each step type's default timing, and a way back to it *(editor)*
- A list view of a step's timeline *(editor)*
- Frame, crop and reveal a question's picture *(editor)*
- Edit a step's media on its timeline, and lay out its picture *(editor)*
- A read-only timeline of the question's and the slide's media *(editor)*

### Performance

- Coalesce the lobby readiness to one send per 100 ms per room *(game)*

### Refactor

- One sortable row for answers, pictures and slide blocks *(editor)*
- One set of sound fields for every step *(editor)*
- One frame and one preview for every step's form *(editor)*
- Share how long a slide is held for its media *(contracts)*
- Move the slide's block editor and display time out of its form *(editor)*
- Move the answer sections and the preview out of the question form *(editor)*
- Split the question form's model, media and timing *(editor)*

### Security

- Effect 3.22.5, past the ReDoS of its template literals *(security)*

### Contributors

- lutfullahkabalak
- Francois Chaussin

## [0.17.2] - 2026-11-16

### Bug Fixes

- A silent return that cannot loop, across tabs, back to its page (#282) *(auth)*
- The answers wear the quiz theme's marks and colours *(console)*

### Dependencies

- Bump the actions group with 2 updates (#289) *(deps)*
- Bump the actions group with 2 updates *(deps)*

### Features

- A Render blueprint for a one-click trial instance
- A Render blueprint for a one-click trial instance
- Resume sign-in through the OIDC provider *(auth)*
- The standings set the top three apart and fit the screen (#281) *(projection)*

### Security

- Hono, @hono/node-server, fast-xml-parser, glob, minimatch; nestjs-zod 5.6 *(security)*

### Contributors

- Francois Chaussin
- dependabot[bot]
- lutfullahkabalak (Turkish)
- Priit Jõerüüt (Estonian)
- Lütfullah Kabalak

## [0.17.1] - 2026-11-01

### Bug Fixes

- The full setup with Authentik, chosen at init *(setup)*
- The back channel names the provider by its public address *(auth)*
- Tokens told apart by the standards, not by their claims *(auth)*
- The roles are the client's, in the ID token *(keycloak)*

### Documentation

- How players are ranked, ties included *(scoring)*

### Contributors

- Francois Chaussin

## [0.17.0] - 2026-10-31

### Bug Fixes

- Audio, not sound, in the settings' descriptions *(admin)*
- Audio and effects in every other language *(i18n)*
- Audio for the media, effects for the game's own sounds *(i18n)*
- One word for the lobby in every language *(i18n)*
- A quieter opening countdown, its ring above the instruction *(player)*
- Vitest 4.1.12, and @vitest/mocker with it (tests only) *(deps)*
- Break quiz score ties by cumulative answer time (#264) *(game)*
- Keep the mobile participant frame within the viewport (#268) *(player)*
- The MCP SDK 1.32, Zod 4.6, multer, body-parser, qs and vite patched (#272) *(deps)*

### Dependencies

- Bump the actions group across 1 directory with 2 updates *(deps)*

### Documentation

- The screens again, lobby and audio *(screenshots)*
- The screens again, with the bounded participant frame *(screenshots)*

### Features

- Animate the countdown before answers open (#270) *(player)*

### Contributors

- Francois Chaussin
- lutfullahkabalak
- Priit Jõerüüt (Estonian)
- dependabot[bot]

## [0.16.0] - 2026-10-14

### Bug Fixes

- The answers in the app's own order, true green and false red *(samples)*
- The console previews the projection and a phone in the room's language *(web)*
- A standings row has its own band, seen at 0 points in dark mode *(web)*
- The console shares a link alone, the projection's too *(web)*
- Templates and community cards are built as a quiz's in My quizzes *(web)*
- A hovered card no longer hides its buttons' own hover *(web)*
- A theme's line and card are built as a quiz's in My quizzes *(web)*
- The themes' bar sorts, and sits as the other tabs' do *(web)*
- The themes' Accessible chip sits under the search bar *(web)*
- The themes' filters are My quizzes' own *(web)*
- The selections' filters are My quizzes' own *(web)*
- A selection's whole line hovers, as a quiz's in My quizzes *(web)*
- A selected selection line's pace and Autostart sit under its title *(web)*
- The main action of a shared quiz stays last, and green *(web)*

### Documentation

- The interface in light and dark *(screenshots)*
- The screens of 0.16 *(screenshots)*
- Selections, delivered on dev *(specs)*
- Selections, settled *(specs)*
- Presenting a shared quiz, delivered on dev *(specs)*
- Presenting a shared quiz, settled *(specs)*
- Selections and presenting a shared quiz, drafted *(specs)*
- The audit of 2026-10-03, and what it left open *(security)*

### Features

- Each shipped theme marks its answers its own way *(themes)*
- Nine more countries to discover *(samples)*
- A selection's lines show their quiz's first step *(web)*
- The lobby's settings in two tabs, and the console under the top bar as any page *(web)*
- A selection's fan is a hand of cards that spreads on hover *(web)*
- A selection is pictured as a fan of its first three quizzes *(web)*
- A selection's page is laid out as the quiz editor *(web)*
- A selection's sharing sits at the right of its name and description *(web)*
- A selection line's drag handle shows on hover *(web)*
- A selection's lines behave as the quiz editor's steps *(web)*
- A selection's quizzes reorder by drag or arrows, and open from their menu *(web)*
- Selections — their pages, the console's queue, saving a room as one *(web)*
- Selections, launched into a room and saved from one *(live)*
- The two actions on a shared quiz read on two lines *(web)*
- Presenting another host's shared quiz comes first, copying it second *(web)*
- Present another host's shared quiz, keeping nothing *(web)*
- Another host's shared quiz can be presented, keeping nothing *(live)*

### Contributors

- Francois Chaussin

## [0.15.0] - 2026-10-13

### Bug Fixes

- Branding/override.css keeps the last word over the instance's look *(web)*
- The live check empties only its own bank *(tools)*
- The quiz list shows each quiz's first step, its main action at the right *(web)*
- The shipped themes take Classic's settled yellow *(themes)*
- White text on every answer; High contrast is the accessible theme *(themes)*
- The shipped palette keeps a true yellow, with black text *(themes)*
- The reveal effect plays for the players who found the answer *(themes)*
- Only the host makes a screen the room's projection *(live)*
- Each language's own plural forms, as Weblate writes them *(i18n)*
- The error code too_few renamed not_enough *(i18n)*
- The Estonian files back as Weblate wrote them *(i18n)*
- Let the locale check accept translations in progress *(i18n)*
- Tinypool 2.2.0, under vitest (tests only) *(deps)*
- Seroval 1.6.8, proxy-addr 2.0.8, source-map-js 1.2.2 *(deps)*

### Build

- Bump actions/setup-node *(deps)*

### Dependencies

- Jose 6, Nest 11.2, vitest 4, the overrides pruned *(deps)*

### Documentation

- The screens of 0.15 *(screenshots)*
- The interface languages, and who picks which, in every README
- No size budget for the shipped themes' assets *(specs)*
- Light or dark, lot 3 of theming complete *(look)*
- The instance's look, lot 2 of theming complete *(look)*
- Lot 1 of theming complete *(specs)*
- The previews and the console's sounds *(themes)*
- Two more lot 1 points done *(specs)*
- What lot 1 built, the spec keeps what is left *(themes)*
- Theming, quiz themes, bundle v8, instance look, dark mode *(specs)*
- Link the translation discussion *(readme)*
- Invite translators to Weblate, with its badge and status chart *(readme)*
- The demo GIF films the console, the big screen and a phone *(screenshots)*

### Features

- Themes open as templates do, as cards or a list *(web)*
- Anyone picks the interface's language *(web)*
- The top bar's Quizzes holds the quizzes, templates and themes *(web)*
- Db:roles gives an existing install database roles of its own *(quizdock)*
- A theme carries a licence, set in its editor *(themes)*
- Dark mode, per device or forced by the instance *(look)*
- Branding and interface spaces, showcase backgrounds *(look)*
- The instance's look, kept and served *(look)*
- The console hears the quiz theme's sounds in its preview *(themes)*
- Every step preview shows the quiz's theme *(themes)*
- The themes' pages, the quiz's theme and a step's background *(themes)*
- An icon bank, seasonal pictures, two accessible themes *(themes)*
- Shipped themes on one palette made for white text *(themes)*
- Bundle version 8 and the theme bundle *(themes)*
- Animal glyphs for Classic, letters or numbers for any theme *(themes)*
- Options come green first, then red *(editor)*
- The live screens show the quiz in its theme *(themes)*
- A step lays its background as its style says *(themes)*
- Every device gets the quiz's theme, frozen with the game *(themes)*
- Theme library API, sanitised icons and fonts *(themes)*
- The classic theme keeps white text on every slot *(themes)*
- Quiz theme contracts, shipped themes and accessibility checks *(themes)*
- Six more languages — German, Hindi, Italian, Japanese, Polish, Russian *(i18n)*
- The Docker Hub pull counter, read every night *(demo-stats)*
- The demo's audience for anyone, as JSON at /stats *(demo-stats)*

### Contributors

- Francois Chaussin
- Priit Jõerüüt (Estonian)
- dependabot[bot]

## [0.14.1] - 2026-10-05

### Bug Fixes

- The projection window on the first row, the views on the second *(console)*
- A stopped quiz's report says which questions were played *(history)*
- A template is copied with its media on the public demo *(demo)*
- The home page says what the demo does now, and links to the documentation *(demo)*
- The host role reads Quiz host in English, never a hosting server *(i18n)*

### Documentation

- Media wording

### Features

- Sessions, the history by gathering: one line per room, its standings one page *(history)*
- The results one click away, from the library and when the room closes *(history)*
- The public demo counts its audience, with no cookie and no personal data *(demo)*
- The public demo shows its administration, read-only *(demo)*

### Contributors

- Francois Chaussin

## [0.14.0] - 2026-10-05

### Bug Fixes

- Checks sign in whatever the language; screenshots pass the standings step *(tools)*
- The preview's button says Pin, not Pin to the top *(editor)*
- The console sees who is ready in a lobby whose first step has no media *(live)*
- Patched brace-expansion, form-data, browserslist and esbuild in the dev tooling *(deps)*
- In the next quiz's lobby, the feedback is on the previous quiz *(player)*
- A long quiz title is cut, the PIN alone in the lobby, menus stay in the window *(console)*
- The settings' warnings are settings to review, not ones that contradict each other *(i18n)*
- The home says the instance is not fully set up yet *(i18n)*
- The dev Keycloak takes localhost:15173 back too, beside the device address *(dev)*
- The transport in the header; the window holds the console, the side column scrolls *(console)*
- One layout for every band, guards for long names, titles and addresses *(projection)*
- Standings down to the bottom band; one-line bands on a narrow screen *(projection)*
- The room's standings from the top, the invitation centred beside them *(projection)*
- A crowded room fits the screen; no participants' list beside the standings *(projection)*
- A portrait projection stacks its lobby; a start that finds the host gone frees Start *(live)*
- The console's transport above the outline; fixes from the audit since v0.13.2 *(live)*
- Previews at the projection's 16:9, the side column kept in every view *(console)*
- Stop a quiz, leave or close the room — one verb each, set in the glossary *(i18n)*
- A true or false question starts with True and False in the quiz's language (#197) *(editor)*
- Orval 8.39 and vitest 3.2, out of their critical advisories; API client regenerated in a container (#205) *(deps)*

### Build

- Bump the actions group across 1 directory with 12 updates (#203) *(deps)*
- Bump markdown-it from 14.2.0 to 14.3.2 (#202) *(deps)*
- Bump baseline-browser-mapping from 2.10.34 to 2.11.27 (#201) *(deps)*

### Documentation

- Taken again for the release *(screenshots)*
- What to check before tagging, the tools' scripts included *(release)*
- Four small gaps of the live game recorded as technical debt *(dev)*
- The standings during a live game, for the presenter and the projection (#198) *(spec)*

### Features

- Global media dropped in, bulk actions, unused files, a sticky filter bar *(admin)*
- The navigation as tabs, no group labels; the quiz's pace first in the settings *(admin)*
- Ready and remote on the avatars, status columns, salle d'attente in French *(live)*
- The host looks back from a paused question; Resume brings it back *(live)*
- The reading window runs red stripes, the clock still; no fading in a pause *(live)*
- No Tab to switch views, a wider side column, the projection window at the row's end *(console)*
- The answer shown for, its auto value, answer choices, and a preview that stays *(editor)*
- The next quiz is always picked in the room's lobby (#198) *(live)*
- The host's interface language, the quiz's or the room's for the audience (#209) *(i18n)*
- Live standings on the console, the next quiz's countdown, standings by the lobby (#198) *(live)*
- Standings after each reveal, every score for the host, next quiz on its own (#198) *(live)*

### Contributors

- Francois Chaussin
- dependabot[bot]
- lutfullahkabalak

## [0.13.2] - 2026-10-03

### ⚠️ Breaking changes

> [!WARNING]
> Read before upgrading.
> - **Download the latest quizdock script before upgrading (curl -fsSLO https://raw.githubusercontent.com/quizdock/quiz-dock/main/quizdock): the copy you have does not fetch the Compose files. On a first upgrade with it, an existing install gets the release's files as <file>.new; compare and adopt them (mv), or Keycloak and the hardening of this release stay out.**

### Bug Fixes

- The dev backend gets the instance's name, language, logo and feedback link *(dev)*
- The player's screen says what happens, and which answer was right *(a11y)*
- The console's view tabs have a name on a small screen *(a11y)*
- What was fetched ahead for a step that never came is let go *(live)*
- One move of the sequence at a time *(editor)*
- The join address the host chose stays when the PIN panel opens again *(console)*
- Sharing over plain http shows the link to copy *(console)*
- Blocked site data no longer breaks the podium or local sign-in *(web)*
- The reveal's "your answer" is what was sent *(live)*
- Numbers, dates and plurals as the instance's language says them *(i18n)*
- Validation messages for zod 4's codes *(i18n)*
- A field's error is announced as it appears *(a11y)*
- The media file picker is reached by the keyboard *(a11y)*
- The ⋯ menus work with the keyboard; Escape closes only what it is meant for *(a11y)*
- An answer that is not JSON keeps its status *(web)*
- A reading again that fails keeps the open editor *(editor)*
- A double click adds one slide, creates one quiz *(editor)*
- Discarded changes stay discarded *(editor)*
- Images from the lockfile as committed, their code read-only to the app *(docker)*
- Every response says nosniff and keeps its address to itself *(app)*
- An image is shown only for a media id *(markdown)*
- A host's media added to the instance's leaves its declared original behind *(media)*
- A bundle's description is bounded as the editor's is *(import)*
- A picture of more than 40 megapixels is refused *(media)*
- The form beside a file is bounded *(upload)*
- An MP4 is read box by box, up to a bound *(media)*
- A stranger can no longer keep the setup wizard locked *(admin)*
- The host seat is local mode's only *(auth)*
- Refusals of rights are audited a few per account and window *(admin)*
- A socket sends within a budget, joins once, and readies only real steps *(game)*
- Wrong PINs are counted per IPv6 /64, not per address *(game)*
- An e-mail is kept only as the provider vouches for it, and never locks an account out *(auth)*
- An expired host seat shows as free on the accounts page *(admin)*
- After a restart, a room whose host is gone still ends *(game)*
- Calls to the provider give up after 5 s, and a renewal frees only its own lock *(auth)*
- Migrations make no request to Prisma's telemetry *(docker)*
- A stop closes the server cleanly; qd commands leave the media clean-up alone *(app)*
- An upload limit above 64 MB can be changed again *(admin)*
- The single image serves its icon and manifest at the root (#189) *(app)*
- A large room's results are kept *(game)*
- Local mode, the actions open once the token is given *(admin)*
- An answer given while the connection is down is not lost *(live)*
- A refused request gets its refusal as its answer *(live)*
- Another room's page gets a socket of its own *(live)*
- A row's dialog stays on its quiz or account when the list is reordered *(admin)*
- A poll turned into another type is worth points again *(editor)*
- A played quiz or question can be deleted *(quizzes)*
- 26.7.5, and a stricter example realm *(keycloak)*
- A media is served only as a type the upload recognises *(media)*
- An ID token is not taken as an access token *(auth)*
- Names and comments typed by a client lose their control characters *(game)*
- An answer is checked before it is graded *(game)*
- The same-origin check covers every path, whatever its case *(auth)*

### Build

- Pnpm 11.28.3, pinned by its hash

### Documentation

- The notices say a coming quizdock release will move an existing install's roles *(db)*
- Comments that described what the code no longer does *(code)*
- The OpenAPI document declares its bearer scheme, and says 201 where a route creates *(api)*
- What Redis holds, how often the update check asks, when a demo resets *(settings)*
- The developer docs say what the code does now
- An operation note's text is what the web shows *(contracts)*
- One way to report a vulnerability, the one that works *(security)*

### Features

- Every empty zone says so with EmptyState, its icon and its text *(ui)*
- The Tab key cycles the views only once the host turns it on *(console)*
- Save a question without closing it, Cmd/Ctrl+S, save before switching (#195) *(editor)*
- Open a quiz by clicking its title (#196) *(admin)*
- Over HTTPS the session cookies are bound to the host; Health says what weakens sign-in *(auth)*
- A new install's QuizDock owns its database, not the PostgreSQL server *(db)*
- A new full install gives Keycloak its own database role *(keycloak)*
- Passwords left to their default are said, never refused *(doctor)*
- An install whose Compose files are older than its image is told so *(admin)*
- Upgrade brings the release's Compose files too, never over an edited one *(quizdock)*
- /health/ready says whether the database and Redis answer *(health)*

### Performance

- The editor, the history, the catalogue and the administration load when opened *(web)*
- Media go into the bundle as they are *(export)*

### Refactor

- Every keyboard shortcut goes through react-hotkeys-hook *(ui)*
- Drop game:created, which nothing listens to; the validate route is documented *(game)*
- One list of the routes served at the root, for the server and its OpenAPI document *(app)*
- Quiz.visibility, never read nor written, dropped *(data)*
- Code nothing calls any more, removed

### Contributors

- Francois Chaussin
- lutfullahkabalak
- drpalmer68

## [0.13.1] - 2026-10-02

### Bug Fixes

- The empty history names the checkbox as the console shows it *(web)*
- The database, Redis and the app come back after a reboot *(compose)*
- A standalone instance follows QUIZDOCK_TAG *(cli)*
- The page says the instance's language, not French *(web)*
- The demo seat never expires; the proxy warning names no nginx *(settings)*
- The setup token works once and expires 24 hours after it was created *(web)*

### Documentation

- The Docker Hub overview is docker/README.md *(releasing)*
- The Documentation moves to quizdock.github.io; READMEs for GitHub and Docker Hub
- The community catalogue in the self-hosting guides, six languages in the glossary
- The web administration, settings changed from it, community quizzes, the dev accounts *(readme)*
- Every screen shot again, the administration's pages among them *(screenshots)*

### Features

- The invitation address set from a phone test; the update from Health *(admin)*
- Init asks whether administrators may change settings from the browser *(cli)*
- The environment reference as data, rendered by the website *(settings)*
- An invitation to star QuizDock on GitHub, beside the feedback links *(web)*
- A newer release announced in the administration and by quizdock status *(admin)*

### Contributors

- Francois Chaussin

## [0.13.0] - 2026-10-02

### Bug Fixes

- Answer the application's own pages only *(api)*
- Audit — menus never clipped, the media page in its layout, a11y *(web)*
- Audit bugs — one way to run an operation, pages that keep their data *(web)*
- Audit bugs — settings read on use, imports, timeouts, last admin *(admin)*
- Security audit — tokens, secrets, export, errors *(admin)*
- The quizzes' row menu behind the vertical ellipsis, as everywhere *(web)*
- The quick setup forces no answer *(web)*
- The administration opens on the quizzes, the instance's settings after *(web)*
- A setting's history in the administration's units *(web)*
- Pass GAME_ALL_ANSWERED_DELAY_MS to the backend *(compose)*
- An unreadable PORT falls back to 3000 *(app)*
- An unreadable IMPORT_MAX_BYTES falls back to 50 MiB *(quizzes)*
- Report the authentication mode the backend runs in *(health)*
- Make community access opt-in and reuse verified quiz previews *(store)*
- Keep DNS lookup within download deadline *(store)*

### Documentation

- The pages and the API on one origin *(upgrading)*
- Changing settings, presets and quizzes from the administration *(self-hosting)*
- The configuration warnings and what doctor checks *(self-hosting)*
- Generate the environment reference and .env.example *(self-hosting)*

### Features

- Health and setting issues said in the page's language *(admin)*
- Accounts, health and audit as pages, not command output *(web)*
- Empty zones of the administration as placeholders with an icon *(web)*
- The administration in the top bar, beside the app's pages *(web)*
- Statistics — the last twelve months of use *(admin)*
- Statistics, the administration's home — what is played right now *(admin)*
- The administration's media, a detail panel beside the list *(web)*
- The administration's quizzes, a real list *(web)*
- The quick setup, first step of the setup wizard *(web)*
- Presets become the quick setup of a new instance *(admin)*
- The look of the instance — palette and answer themes *(web)*
- Answer themes *(admin)*
- The instance's palette, served as a stylesheet *(admin)*
- The phone test of the invitation addresses, again from the Health page *(web)*
- The setup wizard *(web)*
- The setup of a fresh instance, behind a setup token *(admin)*
- Change the settings, apply presets, manage quizzes *(web)*
- Presets on independent axes *(admin)*
- Change settings and manage quizzes as an operation *(admin)*
- The administration, reading *(web)*
- The admin API, and the media page through the runner *(admin)*
- Qd runs every command through the runner *(cli)*
- Administrative operations, the runner and the audit *(admin)*
- /config.js comes from the backend in every setup *(app)*
- Report configuration problems at start and in qd doctor *(admin)*
- The settings registry and the service that resolves it *(admin)*
- An icon, a home-screen manifest, long cache for built files, screen kept on in games (#181) *(app)*
- The community store in Turkish *(i18n)*
- Add optional community catalogue *(store)*

### Refactor

- Audit — indexes, one read per game, cleanups, risky paths tested *(admin)*
- The administration's tables on DataTable *(web)*
- The settings injected into the administration's classes *(admin)*
- The operations' results typed once, in contracts *(admin)*
- Themes out of the administration's scope *(admin)*
- Read the environment through the settings registry *(backend)*

### Contributors

- Francois Chaussin
- lutfullahkabalak

## [0.12.0] - 2026-10-01

### Bug Fixes

- The big screen on a phone is the stage, fitted — no piled-up bands (#170) *(player)*
- The filter bars fit a phone — one shared filter field (#168) *(ui)*
- Form controls inherit the base size, no focus zoom on phones (#164) *(ui)*
- The sample-media container runs as node, with no healthcheck *(tools)*

### Documentation

- The connector is experimental (#166) *(mcp)*
- The sample quizzes, the Kahoot import and Turkish *(readme)*
- Every screen shot again on the reworked UI, and a new demo GIF *(screenshots)*

### Features

- Picture placement on the projection, room played quizzes, quiz filters, English Türkiye (#171)
- A motion layer under the live screens (#169) *(live)*
- A full preset with a bundled Keycloak (#149) *(self-hosting)*
- A local connector to validate and import quizzes (experimental) (#153) *(mcp)*
- A demo stack, and the screenshots and demo GIF taken on it *(tools)*
- The shared account starts with the sample quizzes in its bank *(demo)*
- Three sample quizzes with media and every question type *(samples)*

### Contributors

- Francois Chaussin
- lutfullahkabalak

## [0.11.0] - 2026-09-30

### Bug Fixes

- Engine.io 6.6.11 — GHSA-2gc4-cqfq-p2gv (protocol revision mismatch DoS) *(deps)*
- Refresh Turkish translations for dev UI *(i18n)*
- Avoid Turkish suffixes on host names *(i18n)*
- Bound each archive inflater chunk *(import)*
- The app's one pagination *(reviews)*
- The peek's socket specs expect the room it now names; an unnamed room says null *(join)*
- A menu that drops down opens from vertical dots *(ui)*
- The room's name is the page heading again *(projection)*
- Every error code the server can send has its text, and a test keeps it so *(i18n)*
- What sits on a question or slide background stays readable, whatever the background *(live)*
- The question background covers the whole screen, answering included *(player)*

### Documentation

- A CONTRIBUTING guide and a PR template — pull requests go to dev
- The UI system — rules and the three-lot rework settled in review *(specifications)*

### Features

- Add Turkish locale *(i18n)*
- A question may last up to 240 s, as in Kahoot *(questions)*
- A Kahoot sheet opens as a draft to finish, its report in the editor *(import)*
- Support Kahoot spreadsheet templates *(import)*
- The console controls all of the projection's sound (#150) *(sound)*
- Instance media — labelled filters, actions in the preview, delete says why not *(admin)*
- State and players first, Close the room… apart, Resume as the main action *(rooms)*
- Sortable tables, dates in the interface's language, a way to a first session *(history)*
- A profile in plain words, one menu everywhere, the seat released with Undo *(account)*
- Who joins what, ready at the thumb, and a way on at every end *(phone)*
- Sign in in one step, and never a dead end *(auth)*
- One way into a room — six boxes, the room named at the 6th digit *(join)*
- A quiz's status has one colour everywhere; a read-only quiz says No questions yet *(ui)*
- The slide form validates like the question, empty blocks flagged, removal undone *(editor)*
- The card opens the quiz, one action in view, the rest in ⋮ *(dashboard)*
- A media's alt text and credit are saved with the form *(editor)*
- A stable frame — the title saves itself, the rare actions in ⋯ *(editor)*
- The question form puts the answers first, with a live preview *(editor)*
- A question's clock stands at its full time *(preview)*
- The room's own screens — projection or phone, the answer on request *(preview)*
- A template's page is the quiz preview, fed by the import itself *(templates)*
- Permissive validation — drafts save what holds, publishing asks for completeness *(editor)*
- A fixed frame — where the game is and how to join on top, the room's state below *(projection)*
- One frame for every phase — state on top, the step in the centre, the quiz aside *(console)*
- The host's outline carries the slides, so it shows every step *(live)*
- Foundations of the UI system — field contrast, tokens only, titles, notices, no dead end *(ui)*

### Contributors

- Francois Chaussin
- lutfullahkabalak

## [0.10.0] - 2026-09-28

### Benchmarks

- Several rooms at once measured, the series sampled a second time *(perf)*
- Several rooms at once, and a results file per measure *(bench)*
- Additional information on the execution context, the resources allocated *(perf)*
- Each measure of the day with its code, its machine, its method and its limits *(perf)*
- The benchmark's full setup, next to its figures *(perf)*
- The benchmark measured cold, one room holds about 1500 players *(perf)*
- The answer count's coalescing measured, warm and indicative *(perf)*
- The sizing series and the A/B of the load benchmark in one script *(bench)*
- A --rich quiz, as long as the editor lets questions be *(load)*
- Draft roadmap of the live engine's performance *(perf)*
- Benchmark a live game from 10 to 700 players *(load)*

### Bug Fixes

- The console's chrono shows the pause sign, as the screens do *(console)*
- Time the host adds while resuming is kept *(game)*
- One question clock for the screen, the phones and the console *(live)*
- No new session when the language changes or the Projection tab opens *(live)*
- A saved or deleted element releases every media it held *(media)*
- A copy named in its own language, made whole or not at all *(quizzes)*
- The background field follows its value after a draft is discarded *(editor)*
- A page that cannot load says why, not "not found" or nothing *(ui)*
- What the account may do follows a change of identity at once *(auth)*
- Failed actions say so instead of failing silently *(ui)*
- A question's options keep distinct keys after a reload *(editor)*
- Saving the title no longer writes back the old language *(editor)*
- A question's background only while the question is on screen *(projection)*
- Countdowns stop ticking once their deadline is past *(live)*
- Adjusting the time no longer resets an order being put together *(player)*
- The Tab key moves the focus again, switching views only from the page *(console)*
- A phone that leaves can join again, and no connection leaks *(live)*
- Load override.css after the app's stylesheet *(branding)*
- A catalogue index that survives a crash and two shares at once *(store)*
- Answer database errors with their meaning, and stop pg's overlap warning *(api)*
- Check every place an author puts a media in, in one way *(media)*
- Keep the room's players and answers right under concurrency *(game)*

### Documentation

- The thanks name Anthropic's GitHub account and Claude Code *(readme)*
- The release is 0.10.0, not 0.9.1
- The rooms table only, and the results directory introduced *(readme)*
- The benchmarks in the changelog, a performance summary in the README
- Ready for 0.9.1 — its changelog, version examples, upgrade note, thanks
- The answer count coalesced, the sounds off in a new room, the measures to redo cold
- The benchmark after the lots, and a sizing page for operators
- What each lot fixed, the profile of the engine, and the unreleased changes
- Record the decisions taken on the audit's open points *(audit)*
- Code audit of backend and frontend, to decide lot 4 *(audit)*

### Features

- A new room's game sounds are off, the host turns on the ones they want *(game)*
- Hooks on the live screens for an instance's override.css *(branding)*
- Tokens for the answers' colours, warning, podium and typeface *(theme)*
- The live pages say when their connection is lost *(live)*

### Performance

- The room's answer count sent at most every 100 ms, not on every answer *(game)*
- The instance's language alone downloaded, not all five *(frontend)*
- A game's snapshot parsed once, not on every answer *(game)*
- A joining device's preload reads its own record only *(game)*
- The join page's peek reads the game once *(game)*
- One definition of where a media is used, the library 100 times faster *(media)*
- The auth guard writes the user only when something changed *(auth)*
- Walk keys with SCAN, never KEYS *(redis)*

### Refactor

- The console's repeated blocks written once *(console)*
- One hook for a room device's media, projection and phone alike *(live)*
- One PIN form for the home page and the join page *(join)*
- Where the device follows from, worked out once *(player)*
- One draft hook and one action bar for the question and slide forms *(editor)*
- The editor's five small pickers on Segmented *(editor)*
- One Modal for the four native dialogs *(frontend)*
- One checkbox field, label and hint, for six places *(frontend)*
- The slide being edited previewed by slideShowOf *(editor)*
- One helper for a library media's address *(frontend)*
- The session's 29 events, taken on and off from one table *(live)*
- One encoding for the room and game hashes, field names checked *(game)*
- One reader of the live players, answers and snapshot *(game)*
- The questions-only reorder and the samples route marked deprecated *(api)*
- One host guard, and a player's own room only *(game)*
- Small duplicates and misplaced comments from the audit *(backend)*
- One check that a quiz is within reach, one "readable by" *(quizzes)*
- One way to write a question's and a slide's content *(quizzes)*
- Split timers, results and steps out of the engine *(game)*

### Contributors

- Claude

## [0.9.0] - 2026-09-27

### ⚠️ Breaking changes

> [!WARNING]
> Read before upgrading.
> - **An OIDC_ISSUER ending in `/` while the provider's issuer does not (or the reverse) no longer signs in: set it to the provider's issuer, as the backend log and `quizdock doctor` point out.**

### Bug Fixes

- An image choice keeps the projection's usual layout *(live)*
- A picture's description arriving late overwrites nothing *(editor)*
- No image added from the Markdown editor *(editor)*
- No image to upload in an answer's explanation *(editor)*
- A new quiz's intro slide comes first, before its question *(quiz)*
- The ding back at 880 Hz, its low-pass down to 300 Hz *(sounds)*
- The ding down to 300 Hz, as chosen by ear *(sounds)*
- The ding down to A5 (880 Hz) *(sounds)*
- A gentler ding — lower, softer attack, faint strike *(sounds)*
- The ding's low-pass tames it for real *(sounds)*
- Every device keeps to the room's instant while it plays *(media)*
- Each device starts ahead by its output latency, heard together *(media)*
- The waveform follows the sound as heard, not as decoded *(media)*
- A phone in the room shows the slide's background, one waveform on the console *(slides)*
- No fullscreen on the big screen shown in a participant's page *(live)*
- A new question starts at 0 answers — its first answer gets its tick *(live)*
- A question's media a second after it shows, replays in the same room, tiles and ticks *(live)*
- The tick's description, plainly *(live)*
- Answer tiles at line-height 1em *(live)*
- Tighter answer tiles, a track from the answers' opening, the focus on a typed answer *(live)*
- The time bar turns amber then red on every screen; the last answer gets its tick *(live)*
- The sounds hint — the track makes way for a question's sound, then comes back *(live)*
- The sounds hint says the track stops under a question's own sound *(live)*
- No track under a question with its own sound, and no sidechain *(media)*
- A fade in of a few milliseconds, just the click off the attack *(media)*
- The format guide writes the version it needs; a hidden waveform through the database *(bundle)*
- The transport holds its locks through a pause, and works without a projection *(live)*
- The console's waveform follows the sound, the screen's sound button top left *(live)*
- A refused answer is never shown as saved, and the server says why *(live)*
- Room, quiz, session — one word for each level *(i18n)*
- No way out to another PIN from a room's podium *(live)*
- Ask a phone for sound until its media elements are claimed *(live)*
- Smoother French for the remote presence hint *(i18n)*
- Compare the OIDC issuer exactly, trailing slash included *(auth)*
- A manager reads another host's quiz, and a failed save says so *(editor)*
- Start a quiz in the instance language, and let the author change it *(quiz)*
- Bound the archive on the bytes actually unpacked *(import)*

### Documentation

- The 0.7 and 0.8 notes out of the top *(readme)*
- Ready for 0.9.0 — upgrade between two games, version examples, unreleased
- Every screen shot again, the new ones and each question type *(screenshots)*
- The 0.7 and 0.8 notes out of the top *(readme)*
- Image choice in the feature list and unreleased
- The 2026-09-27 batch listed, video and sound no longer experimental
- Media on slides, as arbitrated — blocks, a video background, one sound at a time *(spec)*
- The game's sounds in the feature list and unreleased
- Closing a quiz mid-way in unreleased *(changelog)*
- The track and the mixers' mutes in the feature list
- The room's sounds, the track and the mixers in unreleased *(changelog)*
- The console transport, the hidden waveform and the bank's views listed
- The fades of the audio routing *(spec)*
- The format guide and the chatbot prompt in unreleased *(changelog)*
- The projection on a device, Ready! and the game's sounds in the feature list
- The sound button and the mixers in unreleased *(changelog)*
- The game's sounds in unreleased *(changelog)*
- The audio mixer in unreleased *(changelog)*
- Ready in the lobby in unreleased *(changelog)*
- The projection on a participant's device in unreleased *(changelog)*
- The room on screen in unreleased *(changelog)*
- The next quiz's picker is a small index *(ui)*
- The room in history in unreleased *(changelog)*
- The playlist goes to a later Programme, out of the room *(spec)*
- The room's standings in unreleased *(changelog)*
- The next quiz in the room in unreleased *(changelog)*
- Game sequencing by events, and the engine split, after the room *(roadmap)*
- The room layer in unreleased *(changelog)*
- The multi-quiz room brief, from the model to the ordered pull requests *(spec)*
- One answer grid in unreleased *(changelog)*
- Exact OIDC issuer in unreleased *(changelog)*
- Unreleased before the release *(changelog)*
- The licence, tags and language of a quiz in the feature list
- The refactoring plan for the game gateway tests *(dev)*
- #91 is merged *(spec)*
- The community store brief, from the model to the road to opening *(spec)*
- Unreleased after merging the store prerequisites *(changelog)*
- The image retention policy for Docker Hub (proposal) *(releasing)*
- Manager read-only view in unreleased *(changelog)*
- Export for publication in unreleased *(changelog)*
- Quiz language in unreleased *(changelog)*
- Bundle JSON Schema in unreleased *(changelog)*
- Bounded import archive in unreleased *(changelog)*
- The licence and the tags are set in the quiz settings *(bundle)*
- Licence and tags of a quiz in unreleased *(changelog)*
- The README no longer opens on the 0.8 breaking change
- The README no longer opens on the 0.8 breaking change
- The 0.8 breaking change at the top of the README
- The README warns OIDC deployments about the 0.8 breaking change
- Breaking changes in a warning box, impossible to miss *(changelog)*
- The README and the CLI guide at 0.8, the media library as what is new

### Features

- The pictures on the phone in the room too *(player)*
- Name a picture answer by its alt, in the history, the CSV and the templates *(history)*
- Answer an image choice — the pictures at a distance, the shapes in the room *(player)*
- Project an image choice — the pictures fill the screen, the reveal keeps them *(live)*
- Write an image choice — pictures, their alt, 2 or 4, one or several right *(editor)*
- Play the image choice as the choice it is scored as *(game)*
- Image choice type, its rules and bundle version 6 *(questions)*
- Offer to move an image of the prompt to the question's media *(editor)*
- Answer shapes drawn in SVG, a softer ding, a wider label column *(ui)*
- The grid shows each quiz's first slide, fetched once in view *(quizzes)*
- Archived quizzes out of the list by default *(quizzes)*
- Filter by owner, and by several statuses at once *(quizzes)*
- Wrong answers greyed in the step preview and its settings *(quiz)*
- The read-only view as the editor lays it out, with each step's settings *(quiz)*
- The read-only view shows each step as it will show *(quiz)*
- Spinners and skeletons while pages load *(ui)*
- Share a quiz with the instance's other hosts *(quiz)*
- A new quiz starts from a draft — an intro slide and a question *(quiz)*
- Variables in a slide's text, filled wherever it shows *(slides)*
- The space bar pauses the game, a bin removes a participant *(console)*
- A softer ding, generic names for the effect slots *(sounds)*
- One second after a media by default for a new quiz *(quiz)*
- A slide's video and sound, set like a question's media (#125) *(slides)*
- Video and sound on slides — model, engine, bundle v5 (#125) *(slides)*
- Each answer's tick slightly higher or lower — no machine gun *(live)*
- Everyone answered, the reveal a second later — the last tick apart from the gong *(live)*
- Each room effect says when it plays *(live)*
- The room's effects in one compact list — a sample for each, a preview here *(live)*
- A ding as a question starts; no gong from the last question's end *(live)*
- A countdown on the last five seconds, the gong on zero, a new gong *(live)*
- Close the quiz mid-way and pick the next one, the room kept *(live)*
- A mute per channel on the room's mixer, for every screen *(live)*
- The room's sounds — built in, or a sound of the library with the editor's picker *(live)*
- The track makes way for a question's sound and comes back; a mute per channel *(media)*
- The track keeps its place, a sidechain makes way for the quiz, tapered faders *(media)*
- Fades on every start and stop — the host's transport, the samples, the track *(media)*
- My quizzes and the templates — filters, a list or a grid, richer items *(ui)*
- A waveform hidden from the screens, still on the console — manifest v4 *(media)*
- The host steers the question's media from the console *(live)*
- The participant's lobby — an avatar draft, a ready button that breathes *(live)*
- A format guide from the importer, and a chatbot prompt to bring a quiz in *(bundle)*
- A sound button, and a mixer for the room and for each device *(live)*
- The game's sounds — a tick, a gong, a background track *(live)*
- An audio mixer — every source into a bus, then the master *(media)*
- "Ready!" in the lobby, and one count for the host *(live)*
- The projection on a participant's own device *(live)*
- A room of its own name, not the quiz's *(live)*
- The next quiz picked from a small index of the host's quizzes *(live)*
- A searchable picker for the room's next quiz *(live)*
- The room on the console, the projection and the phones *(live)*
- Ratings and sound follow the room's quizzes *(game)*
- A session played in a room shows its room *(history)*
- The room's standings, summed over its quizzes *(game)*
- The next quiz in the same room, the players still in *(game)*
- The question fits the screen, the clock as a bar *(live)*
- One answer grid on the projection and the phone *(live)*
- Export a quiz for publication to a community store *(editor)*
- Publish the manifest as a JSON Schema, one file per version *(bundle)*
- Set the licence and the tags of a quiz *(editor)*

### Refactor

- One step preview for every page, its content centred *(quiz)*
- The room under its PIN, each game under its own id *(game)*

### Contributors

- fchaussin

## [0.8.0] - 2026-09-25

### ⚠️ Breaking changes

> [!WARNING]
> Read before upgrading.
> - **OIDC configuration changed (OIDC_SESSION_SCOPE removed; new OIDC_INTERNAL_URL, OIDC_CLIENT_SECRET, TRUST_PROXY; everyone signs in again), see <https://github.com/quizdock/quiz-dock/blob/main/docs/self-hosting/upgrade-oidc-session.md>**

### Bug Fixes

- A fresh install starts: the templates folder belongs to the app *(docker)*
- Quizdock init writes the new OIDC settings *(cli)*
- Keep the session alive through a long game; words for the new errors *(auth)*
- Say why a sign-in failed in the log; a stable Keycloak issuer in dev *(auth)*
- The template page draws its slides as the stage does *(store)*
- A template card draws its first slide as the stage does *(store)*
- The OIDC session survives a new tab *(auth)*
- The wrong-PIN window opens with SET NX, on any Redis version *(game)*
- An original uploaded again is reused, not converted into a duplicate *(media)*
- The administration page says when an action on the instance media fails *(media)*
- Keep file names as typed, and a library entry kept for past results *(media)*
- Judge a conversion on the tracks that play, and word what the codecs throw *(media)*
- Adopting older files never holds up the clean-up, nor empties a restored volume *(media)*

### Documentation

- Unreleased changes *(changelog)*
- The sample quizzes wait in the templates *(auth)*
- Unreleased changes, with the OIDC upgrade notes *(changelog)*
- Upgrade notes for the OIDC session held by the backend *(auth)*
- The session held by the backend, OIDC_INTERNAL_URL and TRUST_PROXY *(auth)*
- Unreleased changes *(changelog)*
- Player view with the answer tiles pinned at the bottom *(screenshots)*
- One commented .env example per setup: standalone, local, OIDC
- The preview in plain words
- The README in the words of the people who use it
- Participant access, safeguards, CSP and preview in the README; new screenshots
- A technical debt register, starting with the OIDC tokens in the browser
- The media library in the README (and on Docker Hub), new screenshots
- Name the multi-arch builder instead of making it the default *(releasing)*
- Media library and in-browser converter *(spec)*

### Features

- No token in the browser any more, the session is a cookie *(auth)*
- The backend holds the OIDC session, the browser a cookie (BFF) *(auth)*
- Name the proxies allowed to speak for the client (TRUST_PROXY) *(security)*
- Answer tiles pinned to the bottom, up to four per row *(player)*
- Free libraries under open licences for every kind by default *(media)*
- A Content-Security-Policy on every page *(security)*
- The OIDC session shared by the tabs or per tab (OIDC_SESSION_SCOPE) *(auth)*
- Navigation above the stage, questions in 16:9 like the projection *(preview)*
- "remember my choice" in the launch dialog, set in the profile *(live)*
- Close or reopen the game to newcomers during play *(live)*
- Launch dialog for participant access, lobby lock, docs *(live)*
- Open access for participants, lobby lock, wrong-PIN limit *(game)*
- Account preferences, remembered wherever one signs in *(users)*
- An empty state like the editor's when no template is shared *(templates)*
- Invite bug reports, feature ideas, translation fixes and questions *(home)*
- One file list with Global, list or grid, and a preview *(media)*
- Sizes in pixels, and media the instance provides to every host *(media)*
- An administration page for the instance's media *(media)*
- The author's library, credits, and free libraries to look in *(media)*
- Convert every media in the browser to one format per kind *(media)*
- Store each file once, named after its SHA-256 *(media)*
- An hourly job deletes unused media and stray files *(media)*

### Performance

- Read every media's uses once per admin page, not once per media *(media)*

### Security

- The image runs on Debian 13, without the Debian 12 base's OpenSSL CVEs *(security)*

### Contributors

- fchaussin

## [0.7.1] - 2026-09-24

### Documentation

- My quizzes and the shared templates; the Docker Hub overview follows main *(screenshots)*
- New in 0.7, video and sound, right under the pitch *(readme)*

### Features

- One shared host account instead of a 5-minute seat *(demo)*

### Contributors

- fchaussin

## [0.7.0] - 2026-09-24

### ⚠️ Breaking changes

> [!WARNING]
> Read before upgrading.
> - **Sound files are no longer accepted. Audio could be attached to a question but no screen has ever played it, so it is refused at the door until that gets a proper design (#42). A quiz that already carries a sound keeps it in the database — nothing was deleted — but a bundle carrying one is refused as a whole, including a bundle exported from an older version. Sorry for the disruption if you were relying on it.**

### Bug Fixes

- The preload notice speaks of a tech-savvy participant *(console)*
- The preload notice names the real risk: a malicious participant *(console)*
- No pause button while the room waits for media *(console)*
- The lobby folds the address help and shares the link *(console)*
- A screen attaching at the reveal gets the session's audio target *(live)*
- The playback effect follows the position key it reads *(live)*
- The Markdown toolbar floats instead of pushing the field *(editor)*
- The sound unlock speaks of the session in Chinese, as the glossary does *(i18n)*
- The sweep spares a video or sound held outside a question slot *(media)*
- The description reads as a paragraph again *(editor)*
- A payload without a count is not a rating *(editor)*
- The reviews state really sits beside the switch *(editor)*
- A question resumed during its reading delay kept its full length *(game)*
- A taken copy starts its publication counter at zero (#39) *(store)*

### Documentation

- No version numbers ahead; finishing touches and hardening ship as patches *(roadmap)*
- The folded editor, the lobby with sound, joining in the room or remote *(screenshots)*
- V0.7.0 is video and sound; finishing touches and hardening move one step *(roadmap)*
- The folded editor, the lobby's sound first, upgrade examples at 0.7.0
- Listen first, the common start and the server clock
- Video, sound and remote participants, announced as experimental
- The last phase 4 error messages move to the idea box *(specs)*
- Phase 4 decisions on presence, default target and preloading *(specs)*
- Phase 4 brings remote players, preloading and media readiness *(specs)*
- Embedded videos move to the idea box *(specs)*
- A dedicated media brief, with microphone recording in the idea box *(specs)*
- Microphone recording moves to the backlog *(roadmap)*
- A dedicated guide for audio and video *(self-hosting)*
- Say plainly that sound files are suspended, and apologise *(media)*

### Features

- Who hears the sound comes first in the lobby settings *(console)*
- Every fold starts closed; the status bar keeps its card *(editor)*
- The status bar lines up with the title *(editor)*
- Sound settings on their own row, under the feedback *(editor)*
- Question media fold as one, visual and sound as groups *(editor)*
- Open, the sound settings read on one line *(editor)*
- Fold secondary settings, group each domain *(editor)*
- Listen first, then answer — the timer starts when the media ends *(media)*
- Every device starts a question's media on the same instant *(live)*
- Every screen reads the server's clock *(live)*
- The room waits a moment for the devices still loading a question's media *(live)*
- A playhead on the waveform, the same on every screen *(live)*
- Each question picks how thick its waveform is drawn *(editor)*
- The host sees which devices have loaded the next question's media *(live)*
- Every device fetches the next question's media ahead, from the lobby on *(live)*
- A remote participant's phone plays the question's video and sound *(live)*
- Each quiz, question and session says who hears the sound *(media)*
- A player says whether they play in the room or remotely *(live)*
- The projection asks for sound as soon as it opens *(live)*
- An interrupted media resumes a second early; the host can restart it *(live)*
- Each quiz picks the level its sounds play at *(media)*
- A question lasts as long as its media, plus a pause *(live)*
- Carry a question's video and sound (bundle version 3) *(bundle)*
- Play the question's video and sound on the projection *(live)*
- Pick an image or a video, and a sound, for a question *(editor)*
- Accept MP4 video and MP3 sound, checked by their content *(media)*
- Give a question a visual slot and an audio slot *(media)*
- Tell a media file by its bytes, not its name *(contracts)*
- Serve byte ranges so Safari can play a video *(media)*
- Each form bar says what it is saving *(editor)*
- An empty bank offers both ways to start *(dashboard)*
- Read a template as a grid, numbered and even (#39) *(store)*
- The samples live in the library instead of being handed out (#39) *(store)*
- A gallery of templates, and a preview to decide on (#39) *(store)*
- An account holds a set of roles, so managing and hosting cumulate *(auth)*
- The interface follows the roles, and an account has a page *(ui)*
- Admin manages the instance, it does not host it (RG-14) *(auth)*
- A page for running sessions, the menu is just the door *(live)*
- A top bar that fits a phone — logo only, burger below md *(ui)*
- The bank is a bank, and running sessions follow the host *(dashboard)*
- Accept images only until sound has somewhere to play (#42) *(media)*
- Alternative text, because the image is sometimes the question *(media)*
- Share a quiz as a template, browse and take copies (#39) *(store)*
- A catalogue of shared templates, on disk and offline (#39) *(store)*
- Hand a quiz over to another account with quiz:transfer *(cli)*

### Refactor

- A quiz description is plain text *(editor)*

### Contributors

- fchaussin

## [0.6.0] - 2026-09-22

### Bug Fixes

- The phone shows the nickname the server actually kept *(live)*
- Show the question image to participants and on the projection (#41) *(live)*
- The notice must not promise an account a guest does not have (#38) *(game)*

### Documentation

- Point the upgrade examples at 0.6.0
- The revision counter describes what the code does today *(specs)*
- No catalogue on a demo instance (#39) *(specs)*
- Write down how quizzes are shared, by copy (#39) *(specs)*
- Finish the guide split, specify roles and personalised tracking (#38)
- Split the operator guide, group the variables by theme *(self-hosting)*
- Translate the contributor docs, the ADRs and the specifications

### Features

- Link the project site from the demo limitations *(demo)*
- List on the home page what a demo instance does not do *(demo)*
- Add personalised tracking and the chosen display name (#38) *(game)*
- Authenticate participants too under AUTH_MODE=oidc (#38) *(auth)*
- Point OIDC_NAME_CLAIM at the claim carrying the display name (#38) *(auth)*
- Make `host` an assignable role, not only a derived one (#38) *(auth)*
- Take the header logo in any web format, add APP_LOGO_URL *(brand)*

### Refactor

- Stop exposing quiz.visibility, which describes nothing (#39) *(api)*

### Contributors

- fchaussin

## [0.5.1] - 2026-09-21

### Bug Fixes

- :latest no longer overwritten by the standalone image; non-root everywhere *(docker)*
- Prisma 7.10 drops hono/valibot, overrides for qs and body-parser *(deps)*
- Bake the schema engine matching the runtime so migrate works offline *(docker)*

### Documentation

- The standalone scan raises the npm alerts until the next release *(security)*
- Audit of the 48 code-scanning alerts — :latest was the standalone image *(security)*
- A 15-second GIF of a session on the big screen under the pitch *(readme)*
- One row of badges, main features first, local vs OIDC table, six screenshots *(readme)*
- Local mode vs OIDC mode among the features *(readme)*
- Link to the public demo instance *(readme)*

### Features

- Update tranditional chinese translations *(i18n)*

### Contributors

- fchaussin
- noeFly
- Francois Chaussin

## [0.5.0] - 2026-09-20

### Bug Fixes

- The admin CLI boots again — its context imports RedisModule *(cli)*
- Cap a seat taken before the guard at startup; local-mode hint no longer says demo *(demo)*
- A server install keeps the proxy-resolved origin as invitation address; remembered and LAN candidates only apply on localhost *(control)*
- Option removal confirmation checks the text only *(editor)*
- A quiz in play cannot be deleted; a session whose quiz vanished still ends; polls show no verdict *(live)*
- Screens attaching at a reveal get the question; option tiles pair up (container query on the wrapper); projection timer on one line; Resume vs Back to live *(live)*
- Help state declared before use *(control)*
- Sessions survive a server restart — timers re-armed from Redis, sockets re-attach on reconnect *(live)*
- One avatar everywhere — the server's seed once the game runs, podium rows keep it on reconnect *(live)*
- Accepted answers joined with a translated separator, not a hard-coded French 'ou' *(live)*
- Slides stretch to their container, halo is the design default *(live)*
- Resolve zh-TW straight to en, never through zh *(i18n)*
- Never provision an anonymous local identity, serve /config.js publicly *(auth)*
- Keep the OIDC session alive and log out at the provider *(auth)*

### Documentation

- Fix the Keycloak realm link; index and README mention the CLI quiz export / import
- Local mode and demo mode are two different things *(demo)*
- Phone views composed into landscape images — one format for every shot *(screenshots)*
- Editor after the status-bar rework *(screenshots)*
- Features, screenshots in journey order, scoring and live-session notes, config knobs
- Credit the zh-TW contributor in the glossary *(i18n)*
- Glossary — every interface term in the five locales, and the wording decisions *(i18n)*

### Features

- Quiz:list, quiz:export and quiz:import on the same services as the API (#20) *(cli)*
- The manifest carries the store fields (slug, revision, tags, license…) *(bundle)*
- The SPA learns of the demo from GET /auth/config, not config.js *(demo)*
- Public instance guards — 5-minute host seat, no uploads, hourly reset *(demo)*
- Running sessions of the quiz replace the single-session bar; options are removed with a trash icon and a confirmation *(editor)*
- Invitation address anticipates the runtime — bare LAN IPs composed with the page's scheme/port, environment-aware help, setups table in the docs *(control)*
- Help on the invitation address — why it matters and where to find the machine's IP *(control)*
- The host picks the invitation address (public URL, LAN IP, this page, or any address) *(live)*
- Show the project version (release tag) instead of the wire contract's *(frontend)*
- The reveal shows the answers with the participant's own pick (or typed / ordered answer) *(player)*
- URLs read like the interface; Tab cycles the console views; join fields autofocus *(routes)*
- Extend the host seat for a chosen duration, or release it, from the user menu *(auth)*
- Console / Projection / Participant tabs replace the breadcrumb *(control)*
- Ordering answers by drag and drop (pointer, touch, keyboard), arrows kept as fallback *(player)*
- Per-type scoring variants and a fixed points mode *(scoring)*
- Host seat countdown and renewal in the topbar *(auth)*
- Form edits follow the editor in a running session, substance stays frozen *(live)*
- Host navigates back over played steps (question reveals, slides) and resumes *(live)*
- Answer rules shown with the question on the projection and the phone *(live)*
- Text outline on by default for slides and questions
- Import a bundle from the dashboard, export from the editor *(frontend)*
- Portable bundle export / import (quiz.json + media/, zipped) *(quizzes)*
- Qd command inside both images *(cli)*
- Quizdock operator script (init, up, backup, restore, upgrade) + guide *(cli)*
- Admin CLI shipped in the image (doctor, seat, users, samples, purge) *(cli)*
- Make the local host seat an intentional, expiring claim *(auth)*
- Resolve the JWKS through OIDC discovery and stick to the standards *(auth)*
- Enforce the host role and add a zero-config local host seat *(auth)*

### Contributors

- Francois Chaussin
- fchaussin

## [0.4.2] - 2026-09-16

### Bug Fixes

- Zh-TW nickname typo (匿稱 → 暱稱) *(i18n)*

### Documentation

- Mention zh-TW in index.ts header and .env.example

### Features

- Add missing zh-TW keys (machine-assisted, native review welcome) *(i18n)*

### Contributors

- Francois Chaussin

## [0.4.1] - 2026-09-16

### Bug Fixes

- Load zh-TW dashboard namespace from the right folder *(i18n)*

### Documentation

- Add zh-TW as avaliable language in docs files

### Features

- Add zh-TW translations *(i18n)*
- Describe the selected question type's behaviour under the type select *(editor)*
- Navigation shells for host, participant and projection
- Document title per route ("<page> · <app name>") *(frontend)*
- Running-sessions badge on each quiz card *(dashboard)*
- Form drafts in localStorage, persistent nickname, capture confirm on the console
- Text block size — S 20 / M 30 / L 40 px on the stage *(slides)*

### Contributors

- Francois Chaussin
- noeFly

## [0.4.0] - 2026-09-16

### Bug Fixes

- Portal + fixed overlay instead of <dialog> top layer *(drawer)*
- Reopen modally after a hot reload, hide the grip on the side sheet *(drawer)*

### Documentation

- Absolute link in the upgrading note (Docker Hub renders the README) *(readme)*
- Upgrading procedure (auto migrations, backup, no rollback), engine knobs, release checklist
- README features cover slides, rich text, explanations, backgrounds; drop the stale Docker Hub overview copy
- Document the 0.x version bump rule *(release)*

### Features

- Confirm before deleting a question or a slide *(editor)*
- Status bar replaces the folded settings box *(editor)*
- Collapsible sequence rail and foldable slide preview *(editor)*
- Per-block text alignment, centred by default *(slides)*
- Backgrounds for slides and questions, gradient generator, column splits
- Block composer replaces title/body/layout *(slides)*
- Inline images, text contrast over covers, display-time semantics *(slides)*
- Layouts and full-surface rendering *(slides)*
- Master/detail builder, in-place title, option pairs, feedback page *(editor)*
- Drag-and-drop ordering, unsaved-edit guard, mobile drawer *(editor)*
- Content slides in the quiz sequence (quiz_item kind=slide)
- Per-question reveal delay in auto mode (question.reveal_delay_s)
- Answer explanation shown at reveal (question.answer_explanation)
- WYSIWYG editor for Markdown fields, with source toggle *(frontend)*
- Render restricted Markdown in text fields *(frontend)*

### Security

- Remediate transitive HIGH/CRITICAL CVEs, scan before audit gate *(security)*

### Contributors

- Francois Chaussin
- fchaussin

## [0.3.2] - 2026-06-24

### Security

- Remediate transitive CVEs + add Trivy/pnpm-audit scanning *(security)*

### Contributors

- fchaussin

## [0.3.1] - 2026-06-24

### Bug Fixes

- Exclude /config.js from OpenAPI (asset, not an API endpoint) *(api)*

### Documentation

- One-container (:standalone) quickstart + split user/integrator docs
- Detailed configuration, branding & OIDC guide
- Add join/avatar + player-review + podium shots; emoji-fixed; rating feature
- Add 1024x768 screenshots gallery to README
- Add a full badge row (release, CI, docker, stack, i18n) *(readme)*
- Add Docker Hub repository overview (ready to paste)

### Features

- All-in-one :standalone image (one-command beginner use) *(deploy)*

### Contributors

- fchaussin

## [0.3.0] - 2026-06-24

### Bug Fixes

- Block answering during the read delay so every answer counts *(player)*
- Center modal ConfirmDialog *(ui)*
- Enable Vite polling so WSL2 bind-mount edits hot-reload *(dev)*
- Stop Questions overlapping the sidebar on desktop *(editor)*
- Hoist Questions above Diffusion/Avis on small screens, stop horizontal overflow *(editor)*
- Tooltip no longer sticks after click; hover-delay + keyboard-only focus *(ui)*
- Rating no longer hangs on a missing ack; backend tsc watch polling
- Manuel/auto tooltips were clipped; add Démarrer tooltip *(control)*
- Editor 2-col layout was clipped by the shell width cap *(frontend)*
- Freeze the countdown on pause across all three surfaces *(frontend)*
- Reveal lisible pour ordre/texte (intitulés, valeurs acceptées) *(frontend)*
- Écran joueur — énoncé, chrono, multi-réponses, types numérique/texte/ordre *(frontend)*
- Join joueur sur le socket du hook (pas un 2ᵉ socket) *(frontend)*
- Convergence REVEAL sur les connectés en attente, pas hlen(réponses) *(game)*

### Documentation

- Docker hub run instructions (pull image) + build option
- Add Multiavatar player avatars feature *(readme)*
- Rewrite for GitHub + Docker Hub; logo, features, self-host *(readme)*
- Clarify registry/namespace (Docker Hub account vs GHCR alt) *(releasing)*
- Add RELEASING.md (Docker Hub publishing plan)
- Site is live at quizdock.github.io *(brand)*
- Add brand & hosting notes (surfaces, GitHub Pages, org reservation) *(brand)*
- I18n plan + canonical glossary (session/participant/animateur) *(adr)*
- Cadrage de la partie live + avatar au backlog *(specs)*
- Changelog — boucle de jeu complète + partage PIN/QR (v0.3.0 en cours)
- Changelog — scoring + session create/join + ports 1xxxx (v0.3.0 en cours)

### Features

- Real QuizDock icon as default app logo; show app name in header *(brand)*
- Single all-in-one image (NestJS serves the SPA) *(deploy)*
- Add English, Spanish & Simplified Chinese; env-driven instance language *(i18n)*
- Rename live-quizz -> QuizDock *(brand)*
- Rename roux-quizz -> live-quizz + runtime white-label *(brand)*
- Wire per-field validation translation (honor structured codes) *(i18n)*
- Phase 3 — backend emits only tokens, front owns the dictionary *(i18n)*
- Phase 2 — extract all UI strings + apply glossary *(i18n)*
- Phase 2 — extract dashboard + confirm-dialog, apply glossary *(i18n)*
- Phase 1 — synchronous i18next infra (react-i18next, FR) *(i18n)*
- Score-bar ranking list at reveal (top 10), podium kept for the end *(live)*
- Icon-only save button for the avatar *(avatar)*
- Randomizable, persisted player avatars propagated live *(avatar)*
- Host can ban a player for a duration (RG-12) *(game)*
- Standings between questions, final ranking, player rank + avatars *(live)*
- Sticky-bottom join QR + PIN during phone-answer questions *(screen)*
- Full-capture consent toggle in the lobby before start (SFD 3.1) *(game)*
- Per-participant drill-down + CSV exports (phase 3) *(sessions)*
- Owner-only history of archived games (phase 2 — consultation) *(sessions)*
- Archive finished sessions with results (phase 1 — capture) *(game)*
- Enlarge result/end icons, sticky-bottom answer zone with scrollable prompt *(player)*
- Guard end-game with warning + confirm modal, expose pause during a live question *(control)*
- Textarea prompts, responsive sidebar, scrollable feedback, relocated delete *(editor)*
- Auto-advance countdown + progress bar on the reveal *(control)*
- Show the correct answer (green outline) to the host live *(control)*
- Prominent current-question panel during a live question *(control)*
- Stop a game from the dashboard list and the control lobby *(game)*
- End-of-game rating UI — player stars + owner Avis card *(frontend)*
- End-of-game player rating (Likert + comment), owner-only read *(feedback)*
- Quiz title + description in recap, tooltips on actions/QR *(control)*
- Editor desktop layout — settings sidebar + questions main *(frontend)*
- Control console as a pacing dashboard (mode/pause/chrono/outline) *(frontend)*
- Manual/auto pacing, pause, live chrono adjust + control outline *(game)*
- Bouton « Présenter » en vert (variante success) *(frontend)*
- Éditeur — « Enregistrer » réactif au dirty + modal de confirmation custom *(frontend)*
- Builder réorganisé + panneau d'accès (contrôle/projection/invitation) *(frontend)*
- Endpoint REST GET /games/mine + panneau « parties en cours » (§6.2) *(game)*
- Écrans live — console hôte, projeté, client apprenant (§10.3) *(frontend)*
- Fondation live client — socket dédoublonné, hook d'état, chrono *(frontend)*
- Replay complet à l'attache — roster du lobby + answer:count courant *(game)*
- Hôte déconnecté — pause HOST_DISCONNECTED, reprise et fin auto (§7) *(game)*
- Sémantique live de rattachement — late join, spectateur, reconnexion, host:attach *(game)*
- Message de partage enrichi (PIN + lien cliquable) ; docs à jour *(frontend)*
- Home rejoindre fonctionnel, /join en Card, bouton Partager (PIN+QR) *(frontend)*
- Partage de partie par PIN + QR code depuis l'éditeur et la liste (P3-FRONT-1) *(frontend)*
- Reveal personnel + leaderboard + host:reveal/next/end + podium (P3-BACK-7/8) *(game)*
- Player:submit — timing serveur, unicité, scoring branché (P3-BACK-5) *(game)*
- Machine à états — host:start, question:start, timer→reveal atomique (P3-BACK-4/5) *(game)*
- Série neutre sur questions sans points + filtre WS error typé *(game)*
- Session create + join sur état Redis (P3-BACK-2/3) *(game)*
- Fonction de scoring pure + grading par type + golden tests 100% (P3-BACK-6) *(game)*
- Fondation temps réel — gateway Socket.IO /game + Redis + contrat WS typé (P3-BACK-1) *(game)*

### Refactor

- De-specialize education vocabulary -> generic *(brand)*
- Semantic color tokens over Bootstrap-style "success" *(frontend)*

### Contributors

- fchaussin

## [0.2.0] - 2026-06-12

### Documentation

- Changelog v0.2.0 (Builder + Auth)

### Features

- Flux de connexion OIDC (Authorization Code + PKCE) (P2-FRONT-1) *(frontend)*
- Endpoint public GET /auth/config (découverte du mode par la SPA) *(auth)*
- Intègre les icônes lucide-react (+ specs) *(frontend)*
- Plein écran + responsive sur l'aperçu (fondation live v0.3.0) *(frontend)*
- Passe UI shadcn/ui + Tailwind v4 *(frontend)*
- Réordonnancement des questions dans l'éditeur *(frontend)*
- Upload média dans le formulaire de question *(frontend)*
- Bouton Aperçu → prévisualisation du quiz en nouvel onglet (P2-FRONT-4) *(frontend)*
- Formulaire de question par type (ajout/édition) (P2-FRONT-3) *(frontend)*
- Shell de l'éditeur de quiz — méta, cycle de vie, liste (P2-FRONT-3) *(frontend)*
- Fondation builder — router, auth locale, tableau de bord (P2-FRONT-1) *(frontend)*
- Upload sur volume local servi par le backend (P2-BACK-5) *(media)*
- Endpoint de duplication de quiz (P2-BACK-2) *(quizzes)*
- Endpoints CRUD questions/options + validation par type (P2-BACK-3/4) *(questions)*
- Endpoints CRUD quiz + cycle de vie + validation Zod (P2-BACK-2/6) *(quizzes)*
- Abstraction AuthProvider (none/keycloak) + guard + provisioning (P1-BACK-3) *(auth)*

### Refactor

- Généralise Keycloak → OIDC (specs + code + schéma) *(auth)*

### Contributors

- fchaussin

## [0.1.2] - 2026-06-10

### Features

- Schéma Prisma, migrations et PrismaService (P1-DATA-1) *(data)*

### Contributors

- fchaussin

## [0.1.1] - 2026-06-09

### Documentation

- Changelog 0.1.1 (outillage des fondations)

### Features

- Génère l'OpenAPI et le client REST Orval (TanStack Query) *(api)*

### Contributors

- fchaussin

## [0.1.0] - 2026-06-09

### Bug Fixes

- Rendre la stack opérationnelle (dev + prod) vérifiée end-to-end *(docker)*

### Documentation

- Changelog v0.1.0 (fondations)
- Spécifications de référence et organisation du dépôt

### Features

- Squelette React + Vite avec page d'accueil *(frontend)*
- Squelette NestJS avec /health et OpenAPI *(backend)*
- Package partagé d'énumérations et d'événements WS (dual ESM/CJS) *(contracts)*

### Contributors

- fchaussin


