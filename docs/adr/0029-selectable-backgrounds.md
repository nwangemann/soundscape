# 29. Selectable backgrounds and a segmented control

- Status: accepted
- Date: 2026-12-07

## Context

Since December 2026 the page has drawn the analysed file's loudness outline behind the results, as a glowing, breathing waveform. That background is tied to the song and shows nothing before a file is analysed. Four animated background techniques from CodeFronts (an animated dot grid, a cursor spotlight, a 3D ring of panels and press-to-ripple water; MIT licensed) suited the app's dark, glassy panels and could make the page feel alive from the first visit. A fifth CodeFronts technique, a segmented control whose thumb travels along an arc, suited one small choice in the interface.

The app's rules constrain how they can be used: it makes no requests to other hosts, every bundled asset needs a licence, and motion must respect the system's reduced-motion setting.

## Decision

**The background becomes a choice.** Six settings, in cycle order: Waveform, Dots, Spotlight, Ring, Ripple and Off.

- **Waveform stays the default.** Nothing changes for a listener who never touches the control. It still shows nothing until a file is analysed; the other four show from page load.
- **Off is a setting.** It gives a plain page to anyone who finds motion behind text tiring, beyond what the reduced-motion setting does.
- **One button, fixed bottom-right, whose label is the state** ("Background: Dots"). A click or Enter moves to the next setting and wraps. A segmented picker of six was considered and turned down: the button takes less room and is never in the way of the results. The choice is kept in `localStorage` under `soundscape.backdrop`, the app's first stored preference, on the device only. An unknown value, or storage that throws (private browsing), reads as Waveform.
- **One contract for every background.** Each is a component in `src/ui/backdrops/` that draws into one fixed layer behind the page: no pointer events, hidden from assistive technology and from print, and still under reduced motion. Text never sits on a background directly: it sits on the existing translucent, blurred panels.
- **No images.** The spotlight and ring demos use photographs from other hosts, and the water demo a photograph under an SVG filter. Runtime requests are not allowed and bundled photographs would need licences, so the spotlight uncovers a brighter, coloured grid, the ring's panels are gradient cards, and the water is gradients only.
- **The ring is a ring.** The source page is eight panels on a circle turning slowly; only that is taken, not its header, player bar or theme toggle.
- **Pointer input is read on the window, only while that background is chosen.** Spotlight writes the pointer position as two registered custom properties that CSS eases over 0.45 s, and runs a slow orbit when the pointer rests, leaves or is a finger. Ripple sends three rings out from any press; a drag leaves a wake only when it began on bare background, so scrubbing a slider or the timeline leaves one burst, not a trail. Touch gets the press only, since a drag scrolls.
- **Under reduced motion every background holds still.** The spotlight rests at the centre and follows without easing, the ring stops turned a little so it reads as a ring, and no ripples spawn, although the source keeps them as a direct response to a press.

Two parts changed from the source while building:

- **Ring geometry.** The source's tight ring, with the no-overlap radius of 1.2071 panel widths, sat behind the centred column of panels: either hidden or a wall. The cards are now 13% of the window's width on a radius of 42% (220–720 px, never under the no-overlap minimum), and the ring's centre is pushed back one radius so the nearest card is drawn at its own size. The cards then orbit past the column rather than standing behind it. Dimming the ring over results was planned and dropped: the panels cover all but the edges.
- **Ripple rings grow and fade on separate curves.** With one ease-out curve the rings had faded before they spread. Growth and fade are two animations with their own timing. The water's caustics are soft ring layers with a 3 px blur instead of the source's full-screen SVG turbulence filter, which was the most expensive layer in the plan.

**A segmented control, for one-of-few choices only.** `src/ui/SegmentedControl.tsx` is a row of real radio inputs with a glowing thumb that travels along a shallow arc to the checked one and a blurred tail that arrives 0.3 s later. It needs a state to rest on, so it is not used for actions (the drop zone, "Try a sample", Print, Download MIDI, Apply, Half-time and the like), for independent on/off switches (Click, Chords), for sliders, or for long lists (twelve tonics, seven modes, chord qualities). Its one use is "Beats per bar" in the meter editor, which was a drop-down of four. The background picker stays a button.

- The source hard-codes four stops at equal percentages of the path and picks one with `:has()`. Here the arc is built from the option count and segment width, so any count works, and each stop is measured along the curve: equal percentages of a cubic's length do not fall over equal steps in x. The component sets the checked stop as a custom property.
- Arrow keys, focus and names are the radios' own. Under reduced motion the thumb takes a straight line in 0.2 s and the tail is hidden; where `offset-path` is not supported it is placed with `translate`.

Every technique is credited, with its source page and licence, in `THIRD_PARTY_NOTICES.md`. The CSS is written fresh for this app, but key values and structure come from the demos.

## Measured

Frame intervals over 300 animation frames with the sample analysed, in headless Chromium on the GPU: 16.7 ms median and 16.7 ms at the 95th percentile for all six settings. The blurred panels over moving layers did not drop frames there.

## Consequences

- The page has motion from the first visit unless the listener picks Off or has reduced motion set. The choice is per device.
- Smoothness on phones and in Safari and Firefox, where blurred panels over moving layers, eased registered properties and the ring's 3D cost more, has not been measured. Browsers without registered custom properties follow the pointer without easing.
- A background must keep the contract above. A new one is a component and a setting in `src/ui/backdrops/choice.ts`.
- The segmented control is available for other short choices, under the same rule: a state to rest on and only a few options.
