# Mobile & PWA rules

Signalform ships as an installed, standalone PWA and is used on a phone first.
That combination removes safety nets a normal website has, and most of the
rules below exist because one of them was already violated once.

This file is a review checklist as much as a build guide: if a change touches
layout, navigation, or input, every rule here should have an obvious answer.

## 1. The app is a shell, not a document

`App.vue` is `h-dvh … overflow-hidden`. The document never scrolls. Every
screen puts its scrolling content in exactly **one** inner container.

- **One vertical scroll container per screen.** Two same-axis scrollers on one
  screen is a defect, not a layout choice — see rule 2.
- The invariant is about the **settled** state. `App.vue` wraps the routed
  component in a `<Transition>`, so mid-push the outgoing screen is still
  mounted and its scroller is genuinely on screen. A test must wait for the
  outgoing view to detach (assert its testid has count 0) before counting
  scrollers, or it passes and fails on timing alone.
- `document.documentElement` overflow is therefore structurally always 0.
  Measuring it proves nothing. Measure the inner scroller.
- Verify with `expectVerticallyReachable` / `expectNoInnerHorizontalOverflow`
  in `e2e/helpers/phoneLayout.ts`. jsdom cannot measure geometry — a
  `*.layout.test.ts` class assertion is a tripwire, never the proof.

## 2. Two scrollers on one axis is a bug

On touch there is no persistent scrollbar, so nothing tells the user which
container their thumb will move. `overscroll-contain` (which every inner
scroller here sets, correctly) stops scroll chaining, so reaching the end of
the inner one kills the gesture instead of continuing. Two flex siblings also
compete for height and one collapses.

Different **axes** are fine — a horizontal carousel inside a vertical scroller
has no ambiguity. Same axis is not.

A multi-line `<textarea>` is also fine and is not what this rule is about: it
scrolls its own text, the user put the caret in it deliberately, and it has a
visible boundary. The rule targets _layout_ containers that scroll page
content. The e2e scroller census counts declared scrollers, so a textarea does
not trip it either.

If a section is large enough to need its own scrolling, it is not a section.
It is a screen. Go to rule 3.

## 3. Navigation model — push, sheet, or tab

Derived from Apple's HIG, and consistent with what this app already does.

| Use                     | When                                                                                                                     | In this app                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Tab**                 | A top-level destination the user returns to constantly.                                                                  | The four items in `BottomNavBar` / `MainNavBar`. Adding a fifth is a real cost — the nav's no-overflow behaviour is under test.          |
| **Push** (route + back) | A destination in a hierarchy. Has depth, may itself contain lists and sub-navigation. The user drills in and comes back. | `/playlists`, `/album/:albumId`, `/artist/unified`, `/now-playing`. Use `<PageHeader :show-back="true" />`, which calls `router.back()`. |
| **Sheet / modal**       | A self-contained task entered and left, usually ending in commit or cancel. Shallow by definition.                       | Rare here.                                                                                                                               |

Rules of thumb:

- A sheet must not contain a deep hierarchy or a long scrolling list.
  Swipe-to-dismiss fights inner scrolling.
- A destination that merely _replaces_ what is on screen is a push, not a
  sheet, even when it is opened from a menu.
- Never inline a whole destination as an expanding block next to existing
  content. That is what produces rule 2's defect.

## 4. Standalone has no browser chrome

`manifest.json` sets `display: standalone` and `index.html` sets
`apple-mobile-web-app-capable`. Installed, there is **no browser back button
and no URL bar**.

- Every pushed route needs an in-app back affordance. `PageHeader` with
  `:show-back="true"` is the established one — use it, do not invent another.
  During a push two `page-header-back` buttons exist at once (rule 1's
  transition overlap), so scope any test locator to one screen rather than
  matching the testid globally.
- Do not rely on the iOS edge-swipe back gesture. It is unreliable in
  standalone mode and absent on other platforms.
- A dead end in standalone means force-quitting the app. Treat a missing back
  control as a release blocker, not a polish item.

## 5. Do not reintroduce `viewport-fit=cover`

`index.html` deliberately ships `width=device-width, initial-scale=1.0` with
**no** `viewport-fit=cover`. It was the cause of the iOS standalone layout
regression fixed in v0.16.12.

The consequence is that `env(safe-area-inset-*)` resolves to `0` on iOS. Code
using those insets (e.g. the queue list's bottom padding) is therefore
harmless but inert — do not "fix" it by turning `viewport-fit` back on. If
safe-area handling is genuinely needed one day, that is its own change, with
the v0.16.12 regression re-tested first.

## 6. Inputs

- **Font size below 16px makes iOS Safari zoom the page on focus.** The
  viewport meta intentionally does not set `maximum-scale` or
  `user-scalable=no` (suppressing zoom is an accessibility violation), so the
  auto-zoom is not suppressed. Every form control that shows text —
  text inputs, `<textarea>`, `<select>` — carries `text-base` (16px), not
  `text-sm`. Checkboxes, radios and sliders show none and are exempt. Verify
  on a real device — WebKit in Playwright does not reproduce iOS auto-zoom.
- The on-screen keyboard shrinks the visual viewport, not the layout viewport.
  A focused input inside a scroller with sticky chrome can end up behind the
  keyboard. Check any new form on a phone with the keyboard open.
- Every control is at least 44×44 (`min-h-11 min-w-11`) — icon buttons, links,
  switches, text fields and sliders alike, except links inside running text.
  What counts is the area that takes the tap, not the visible shape: a 4px
  slider track is fine inside a 44px target. `e2e/journeys/touch-targets.spec.ts`
  measures the screens listed in `e2e/helpers/appScreens.ts`; add every new
  screen there. That scan skips sliders, checkboxes and radios, so a new one
  needs its own case.
- No hover-only affordance — `pnpm check:hover-focus-opacity` enforces it.

## 7. Scroll position across navigation

The router has **no `scrollBehavior`**, and adding the default one would not
help — for two separate reasons, both of which have to hold:

- Vue Router restores `window.scrollY`, but this app scrolls inside a `div`.
- More fundamentally, `App.vue` keys the routed component by `route.path`, so
  the outgoing screen is **destroyed** on navigation. Even a component that
  kept its own scroller would lose the position, because the component itself
  is gone. Restoring means persisting the number outside the component.

Any screen that needs its position back after a push-and-return uses
`createPushReturnMemory` (`src/app/pushReturnMemory.ts`); the queue
(`useQueueScrollMemory`) and home (`useHomeScrollMemory`) are the worked
examples. It takes care of two constraints that are easy to miss:

- **The restore is scoped to a push return** (`route.meta.depth > 1`, read in
  `onBeforeUnmount` where the route is already the destination). An
  unconditional restore silently disables a screen's own arrival behaviour —
  the queue's "centre the current track" broke exactly this way.
- **Read and clear.** A saved position belongs to one round trip. Keeping it
  makes every later arrival snap back to a stale offset.

The screen itself still has to pick the moment: restore only once the content
is tall enough to scroll that far, and only if that content is still the one
shown — the user may have started a search in the meantime.

Decide this explicitly per screen. Silently losing a list position after
drilling in and coming back is a regression the tests will not catch.

## 8. Focus on route change

A pushed route leaves screen-reader focus where it was. Move focus to the new
screen's heading on entry, so a route change is perceivable without sight.

**Applies to every pushed route.** `PlaylistsView`, `AlbumDetailView`,
`UnifiedArtistView` and `NowPlayingView` do this — the artist screen also when
only the artist in the query changes.

Use `PageHeader`'s exposed `focusTitle()` — the `<h1>` carries `tabindex="-1"`
for it. Like rule 4's `:show-back`, this is the one mechanism; do not add a
second.

## 9. Tapping a track row plays it

A track row is one target: tapping it plays the track, tapping the current row
pauses or resumes. Beside it sits exactly one more target, the "more" menu
(`QueueMenu`). No separate play button.

Signalform controls one shared player, so a tap must never cost someone else
their queue:

- A tapped track is inserted after the current one and started
  (`insertAndPlay`); the rest of the queue stays.
- In an album, the tracks after the tapped one are inserted along with it, so
  the album plays on from there.
- Only an explicit action ("Play album", loading a playlist) replaces the queue.

The menu holds what a tap does not do: "Play next" and "Add to end of queue",
and on the album page "Play only this track". Albums carry the same menu. None
of its queue actions starts or interrupts playback.

Use `TrackRow` with `useTrackRowPlayback` for every row that plays on tap. The
queue has its own row because it also reorders and removes; the track lists of
a playlist do not play on tap.

## Verification checklist

For any change touching layout, navigation, or input:

- [ ] Still exactly one vertical scroller on the screen?
- [ ] If a new destination: push with `PageHeader :show-back`, not an inline block?
- [ ] Reachable at 375×812 — proven with `expectVerticallyReachable`, not jsdom classes?
- [ ] No new horizontal overflow at 375px (`expectNoInnerHorizontalOverflow`)?
- [ ] Text inputs, `<textarea>` and `<select>` at `text-base`?
- [ ] Every new control at least 44×44, its screen listed in `appScreens.ts`?
- [ ] A track row plays on tap without replacing the queue?
- [ ] `viewport-fit` untouched?
- [ ] Scroll restoration decided (either implemented or explicitly not needed)?
- [ ] Focus moved on route entry?
