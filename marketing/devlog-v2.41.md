# Devlog title
v2.41 — Jam the radars, a gentler Easy mode, and a faster Situation Room

# Devlog body

The build on this page has jumped from v2.36 to v2.41. Here's what changed.

## Electronic warfare (Hard)

Until now the only way to stop a SAM site shooting was to destroy it, and destroyed sites come back out of Iran's reserve after a few quiet nights. On Hard you can now order a jamming mission instead. There are three profiles:

- **Stand-off barrier:** modest, guaranteed suppression, and nobody flies into the threat.
- **Escort jamming:** stronger suppression, but the jammers fly with the package and can be shot down.
- **Network attack:** a gamble. It can blind most of the belt for a night, and each attempt makes the next one less likely to work.

Each mission costs a slot on the tasking order, and the suppression lasts only that night. Jamming can open the sky for fourth-generation fighters, but it will never win air superiority on its own: only destroying Iran's fighter bases releases the heavy bombers. On Easy and Normal your staff flies a lighter version for you automatically.

## The globe behind the map

Zoom out past the theater and the whole world is there, rolling from a flat chart onto a globe. Zooming back in now stays where you point it: spin to another continent, zoom in, and the camera no longer snaps back to the Gulf. Press RESET to return home.

## Easier to read, easier to play

- **Easy mode speaks plainly.** The briefings, recovery cards and walkthrough on Easy were rewritten in plainer language.
- **Comfortable reading.** A new toggle on the title screen and in the top bar enlarges the small print.
- **Keyboard and screen reader support.** Every dialog traps and returns focus correctly, buttons say whether they're on or off, and Hard's strike planning can be reached without a mouse.
- **Phones, tablets and 200% zoom** were checked screen by screen, and the layout no longer overflows sideways.

## Faster start

Sound and video now wait until you actually start playing. The title screen used to fire off 32 media downloads before you could press anything; it now fires none, and on desktop it loads about a third less data.

## Under the hood

Every campaign now runs on a seeded random stream, so any war can be replayed exactly from its seed. The seed is shown on the after-action screen. The in-game feedback report now includes the seed and a replay token, so a bug report lets me reproduce your war turn for turn.

Thanks for playing, and keep the reports coming.
