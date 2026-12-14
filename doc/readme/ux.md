# UX principles and vocabulary

Decided in the round-1 concept review (2026-10) and the feedback on it. The running app is the reference from now on:
review sections in the app, not in mockups. Design tokens live in `packages/app/src/renderer/src/styles.css`.

## Navigation

Top tabs, in plain words: **Write, Library, Queue, Music**. There is no Shots tab: shots belong to the script they come
from (see below). Write has a scene (or song section) list on the
left, the text in the middle, and an "In this scene" panel on the right. Other sections follow the same
three-column rhythm: a list, the work, the details.

- **Scene list** is grouped under acts (`# Act One` lines in the script), can be folded and searched (by title, heading,
  act or any name in the scene), and the app reopens on the scene and place you left. Items show a small filmstrip of that scene's shots. Shots that do not exist yet are dashed empty frames,
  so the list is useful before any footage exists and fills in as the film does.
- - **Shots live in Write.** Every action paragraph and every spoken line is a shot, planned automatically, with a small
  numbered tab in the margin (dashed: not made, teal: ready to review, green with a check: accepted). The right panel
  shows the shot under the cursor: footage in context (previous, next, play the whole scene), what it shows, who is in it,
  and its direction. A storyboard overview across the whole film may come later; editing stays in Write.
- **Adding structure never needs syntax.** "+ Act" and "+ Scene" in the scene list, "Add line" (a spoken line) in the
  shot panel, the "Insert" menu above the script and the right-click menu in the script (scene, act, dialogue line,
  parenthetical, action, transition, direction, private note) write the right text in the right place and select the
  placeholder to type over: a new scene goes after the current one inside the same act, a new act (with a first scene)
  at the end, a new line after the shot and any direction written under it (so the direction stays with its shot). A
  parenthetical is only offered inside a spoken line. A new act becomes the selected one and scrolls into view.
- **Scenes and acts have menus** (right-click, or the "⋯" button): add a scene, start an act at a scene, rename or delete.
  Deleting always asks first, names the scenes, shots and videos affected (the video files stay in the project folder),
  focuses Cancel, and can be undone with Ctrl or Command and Z. An act can be deleted alone (its scenes stay) or with its
  scenes. An act with no scene stays in the list.
- **The script is the only place to write.** The shot panel never edits text: clicking a shot's text or its direction
  jumps to it in the script, and the panel says so once. This keeps one source of truth and avoids a second editor
  that could change the wording footage is matched by.
- **Direction** is optional writing for how a shot looks: a note `[[direction: slow push-in, thick fog]]` under the shot
  it directs. The app writes the note for you ("Add direction"), shows it in violet, sends it to the video model, and
  leaves it out when you export the script. Plain notes `[[like this]]` are private reminders and go nowhere.
- **Two ways to make a shot, one switch.** By default a shot goes straight to the final ("Make this shot") and drafts
  are out of sight: no draft buttons, tags or takes. "Work with drafts first" (remembered per project and computer)
  adds a quick draft before each final; once a draft is accepted, the final keeps its framing (same prompt, pictures and
  seed), and says so. Either way, "Make all shots" in the panel's "This scene" block starts every shot that has nothing
  yet, so pressing it again only fills gaps; time and cost are said before and the time left while it runs. Takes show a
  small preview to compare in the player; "Use this one instead" swaps the accepted take (the old one is kept).
- **The cast gets its look in the panel.** Each character, place or prop of the scene opens to a description, pictures
  made from it or brought in (click a picture to use it, click again to stop; several can be in use, the first is the
  main one, "make main" changes it; "Make angles" draws profile and full-body views from the main one), and for
  characters a voice: their own, described in words or brought in as a recording with its words, with samples to listen
  to and choose from, or one of the built-in voices, listed apart (one is picked for them until they get a voice). The
  pictures in use go with every shot it is in; a shot whose people have no picture
  says so, because they will look different from shot to shot.
- **The Library** (decided 2026-12-13) is where stars are built at length, before or without a scene: everyone and
  everything in the film in a searchable list (Cast, Places, Things, each saying what it still needs), the same look and
  voice as the scene panel but larger, and **screen tests**: a few seconds on film drawn from the chosen picture, the way
  shots are made, with an optional "what happens". "Keep in the reel" accepts one; "Play the reel" plays the kept ones
  in a row. Stars can be renamed (the old name stays an alias, so the script is untouched), merged ("the same as") and
  deleted with everything made of them, after a question that says what goes. The right column says whether it is
  ready for the film and where it appears; a scene there opens it in Write. Write and Library share one project state
  and Write stays mounted, so switching never loses the cursor or undo history.
- **Costumes and times of day** (decided 2026-12-14): a character's costumes and a place's times of day are built in
  the Library, each drawn from the main picture so the person or place stays the same. The script says which one a
  scene uses: a place follows its heading (`- NIGHT` uses the version "night"); otherwise the "wears" / "Time at"
  choice in the scene panel writes `[[look: Maria = Evening dress]]`, so nobody types it. A choice holds for that
  scene only, never carried to the next: what a scene sends is readable in the scene itself.
- **Anything made can be deleted** with the red × in its corner (shown on hover): pictures, takes, lines, music,
  scenes. Accepted work and the picture or voice in use ask first. Hover text says what a click does.
- **Failures are said where they happen** and above the script, grouped by reason, with "Try again".
- **Sound.** A spoken line is read aloud in its speaker's voice as soon as its shot is made ("Read it again" in the
  panel); a speaker who is not in the cast cannot be read. A scene's music is a `[[music: ...]]` note in the script
  ("Add music" writes it), made with the scene's shots.
- **Make the film** (top bar) is always available: it says what is missing (shots shown as black, silent lines, scenes
  without music), puts everything together in script order and plays the result, so a rough cut can be watched early.
- Names in the text are marked: known ones with a teal underline, unknown ones with a dashed amber underline. A small
  card offers to add an unknown one on the spot; nothing else interrupts writing.

## Words the user sees (never internal state names)

| Internal state | Shown as |
|---|---|
| draft | Not made yet |
| approved, queued | Waiting (Needs your approval before that) |
| running | Making it |
| rendered | Ready to review |
| accepted | Accepted (a lock icon) |
| failed | Something went wrong (with a plain reason and what to do) |

## Principles

1. **Costs and time are written as sentences**, before approval: "This will cost nothing", "About $1.20 for both". Paid
   services show a hard limit and never exceed it.
2. **Accept means keep exactly as is.** It is drawn as a lock and explained once in words: other takes are never
   deleted, and it can be unlocked later.
3. **Review always happens in context.** A clip is never shown alone: the player can step to the previous and next shot
   of the scene (including accepted ones) and play the clip right after its predecessor, because a take can only be
   judged against what surrounds it.
4. **Practice mode is marked clearly and separately.** Practice clips are placeholders, not the user's film. Every
   practice clip carries a visible "Sample" tag in lists and in the player, the mode is shown in the top bar, and the
   app offers "replace samples with real shots" once a real engine is set up. Users can learn the whole interface in it,
   but nothing made in it can be mistaken for a result.
5. **Simple by default.** Provider names, seeds and raw prompts live in an Advanced view; plain wording is edited
   instead ("say what to change").
6. **Keyboard first, screen-reader friendly:** real buttons and labels, visible focus, text 4.5:1 contrast, states never
   conveyed by colour alone (each has a word or icon), everything reachable without a mouse.

## Look

Calm light surfaces (warm grey page, white cards), teal as the single primary colour, amber for "needs your
attention", violet for "being made", green for accepted, coral for problems. UI font Figtree; screenplays and lyrics in
Courier Prime to feel like a script. Dark mode and the Advanced view are still to be designed.

## Process

Since 2026-12-13 the whole process is built first, rough everywhere, and the human walks through it in the running app
(write, cast, shots, lines, music, film); refinements follow from that walkthrough. Before that, sections were built and
reviewed one at a time, which narrowed the perspective. Feedback is applied in the plan file before it is deleted.
