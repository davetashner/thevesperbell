# Changelog

All notable changes that players and site visitors can see are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Playtest builds will be versioned when the
first one ships; until then everything sits under Unreleased.

Engine, tooling, test and infrastructure work with no visible effect is not listed. A PR that touches
`src/{game,ui,render,audio,sim,content}/`, `src/main.ts`, `index.html` or `site/` adds a one-line note,
or carries the `no-changelog` label if nothing visible changes (CI's `changelog` check enforces this).

Do not add the note to this file. Put it in a new file, `changelog.d/<bead-id>.md` (see
[`changelog.d/README.md`](changelog.d/README.md)), so open PRs do not conflict here. `pnpm changelog:fold`
moves those notes under Unreleased at a release and now and then between releases; until then the
unreleased notes are the ones below plus the files in `changelog.d/`.

## [Unreleased]
- Running out of stamina now shows and sounds like it: the knight gasps, pants on a loop and hunches over, heaving with each breath, until his stamina comes back, then straightens up as the panting fades; pressing an attack or dodge with no stamina left gives a short strained grunt. [mw-e04.25]
- Guards now say what they think: a line floats over a guard's head when he notices something ("Who's there?"), is struck from the dark, loses the trail or gives up ("Must be rats."), fading with distance and silent beyond earshot, and a short stinger sounds each time a creature grows suspicious, is alerted, attacks or loses you. [mw-e09.13]
- Alarm bells remember being jammed across save and load. [mw-e11.29]
- Enemies now call for help: a Forgotten skeleton or Bridge Watch guard that is startled shouts once, and allies who hear it (muffled by closed doors) or see it alert come to look; a Watch guard will run to a working alarm bell and ring it to rouse the guards around it, or shout instead if the bell is jammed or gone. Silence the first one, or break the bell. [mw-e11.12]
- Basins and scale pans keep their water across save and load. [mw-e08.27]
- Doors can now be barred from one side: from the wrong side the prompt reads "Barred from the other side" and nothing opens them; reach the far side and "Lift bar" opens the door for good (it stays unbarred across save and load). Mage Hand can lift a bar it is allowed to reach. The mechanism test room has one at the end of its corridor. [mw-e42.3]
- The Bridge Watch no longer treats every traveller as a suspect: walk past or stand at the Watch post openly and the guards stay calm, with no alert sound and no remark. They still look twice at anyone sneaking, hiding, swinging a weapon or drawing a bow in their sight, and still come over for forbidden reading. [mw-e09.25]
- Areas with torches, lamps or other lights load faster on slower machines: their materials are now prepared once instead of twice when you arrive (Wendmouth Harbour loads about an eighth quicker under software rendering). [mw-e32.26]
- Blink now reaches 8 m (a ledge 7 m away and 3 m up) and steps you out of any hold: rooting and other restraints end when you land. [mw-e08.12]
- Areas open with the knight already in place: no grey-box stand-in for the first moments of a load or an area crossing, and no yellow start-point cone at your feet. [mw-e01.22]
- New forbidden spell, Animate Bones: with remains within 6 m, a skeleton rises to fight for you for 45 seconds, then crumbles back into remains you can raise again. No remains, no servant, and a lawful witness who sees you cast it will not forget it. Taught by the forbidden tome Animate Bones. [mw-e08.21]
- Wellspring, a new conjuration spell: conjure a burst of water where you aim, within 12 m. It soaks everything within 3 m and puts out burning things, leaves a puddle that keeps soaking for 15 s (wet things conduct lightning), fills basins and scale pans, and falls to the floor if aimed at the air; a botched conjuration now gives a stray splash, a soaking or a burst pipe, and the tome "Wellspring: A Cup That Does Not Empty" teaches it. [mw-e08.6]
- A Bridge Watch guard who sees you read forbidden magic now turns, walks over to within arm's reach and holds there to ask for the book, then goes back to his patrol; he never draws a weapon. [mw-e07.15]
- Forbidden magic now carries a social cost: a Bridge Watch guard who sees you study a forbidden book or openly cast a forbidden-school spell thinks worse of you and may want the book, and a forbidden book such as The Bone Ledger whispers at night, from 22:00 to 04:00, while you carry it. [mw-e07.6]
- Saving mid-fight now keeps your magic: mana, spell cooldowns, statuses, lingering fire and frost, and a summoned ally (same side, same time left) all come back when you load. A spell you were winding up or channelling is called off on load, and the mana it held is yours again. [mw-e06.18]
- Creatures now choose who to fight by who they are hostile to, not only you: a skeleton you summon fights the Forgotten, the Forgotten turn on it, and your summons never turn on you. [mw-e11.28]
- Spells can now summon temporary creatures: a summon fights for its caster (hostile creatures treat it as they treat you), the oldest is dismissed past its cap, it can need remains nearby and uses them up, and it fades when its time runs out. [mw-e06.10]
- Experimenting now teaches you things: freeze a soaked crate, set a spilled slick of oil alight, or send a bolt through wet things, and the sorcerer discovers an insight (a spell variant or verb) the first time you cause it yourself; a trap or a creature causing the same thing teaches nothing, and what you have discovered is kept in your save. The grimoire page to read them in comes later. [mw-e07.7]
- A botched spell now goes wrong in a way that fits its school instead of failing quietly: a late interruption or an over-cast can give a burst of heat at your feet that sets nearby straw alight, a thunder crack that wakes guards, or a shove that throws you back. It never takes more than a quarter of your health. [mw-e06.13]
- The debug AI overlay (`ai.debug on`) now draws each noise as a ring that expands to its audible range and fades over one second. [mw-e33.9]
- A creature hit by an arrow or blow from someone it cannot see is now alerted and hunts toward the shot, instead of carrying on as if nothing happened. [mw-e11.27]
- The Bridge Watch in Briar Glen now patrols: one day guard walks a loop of the lane, the night guard walks it end to end and back, and the other day guard watches from the bridge-end post; they walk over to look at unexplained noises, then return to their rounds, and keep walking past a traveller in plain sight. [mw-e09.24]
- Chandeliers and the supply tunnel's hanging roof section now shake loose from their ropes when a Thunderclap lands near them, but not from walking, sword blows or stray arrows. [mw-e08.26]
- Added a debug combat stress room (`?scene=perf-combat`): twelve Forgotten, thirty props and a scripted fight of Ember and Thunderclap, for measuring frame time in the heaviest moment of play. [mw-e32.13]
- A cone or wall of magic cast by anyone now draws pointing the way it actually struck, not toward the player's camera or due north. [mw-e06.27]
- Spell areas, cones, walls and reflecting beams now show on screen: a ring or cone of the spell's true size where it strikes, a beam drawn along every bounce, and a lingering patch that pulses each time it hurts (still in reduced motion, with no pulse). [mw-e06.26]
- Spells can now strike whole areas (spheres, cones, walls and ground patches, with falloff and cover from walls) and fire beams that bounce off mirrors, polished things and other reflective surfaces; volumes can pulse on a set interval. [mw-e06.7]
- While the knight blocks, his sword arm keeps its low-ready carry pose instead of dropping with the shield, so the blade no longer hangs low. [mw-e04.41]
- Blink, a new arcane spell: step up to 6 m to a point in sight, never into a wall, and fall if there is no floor there; the tome "Blink: A Step Between" teaches it. [mw-e06.12]
- Thunderclap, a new storm spell: a violent shockwave around you that knocks creatures down, shatters glass, shakes loose what hangs precariously, deafens everyone it reaches for 5 s and is heard far and wide; the tome "Thunderclap: The Struck Hour" teaches it. Creatures can now be knocked off their feet by any spell shove. [mw-e08.8]

### Added

- One shared painterly material now lights the greybox kit, the textured props, doors, items, creatures and townsfolk: soft banded light, shadows that lean dusk-violet instead of grey or black, a warm rim on silhouettes, and wet things that darken and shine.
- Rest at campfires, shrines and inn beds: light a campfire, pick how long to rest (until dawn, until dusk or a few hours), and the clock on the HUD moves on, you heal and the world resets what resets on rest; wolves or other trouble can wake you early with part of the healing. Rest is refused while enemies hunt you or the fire is out. [mw-e27.13]
- Books open into a two-page reader from the pack's new Open action: pages turn in pairs with the arrow keys, Q or the buttons, a torn-out page shows "Pages missing", a book in an unknown tongue reads as runes, and a Study button shows the time left and says why it is blocked when danger is near [mw-e07.9]
- The Glen Well hides a way down: climb (or drop) down the shaft, pull the loose rung and follow the old tunnel to a flooded cistern under Bellwater Priory. A stone dropped down the well lands twice. [mw-e24.10]
- The supply tunnel under Mooring's Watch is open: past its collapse it leads into the Deepworks' old galleries. Batter the rubble down, burn or shoot out the rotten prop to drop a step to climb from, or climb the rough face; once past, the shortcut stays open.
- The priory road out of Market Green's east gate is open: it leads into the Briarwood's west side and on through the trees to the road up to Bellwater Priory. [mw-0qcf]
- A scene can set its air temperature (`"air": { "temperature": -5 }`): ice stays frozen in a cold room and melts faster in a warm one, and the scales room is now a cold vault so its block of ice keeps its weight. [mw-e03.62]
- Melting ice loses weight: an ice block on a pressure plate shrinks as it thaws and lets the plate up once too little is left, a free timer puzzle (a wet crate that is only iced over keeps its weight). The chaos room has an ice block on a plate to try. [mw-e03.60]
- The chaos room has extra props for combos (an oil barrel and two crates in a row, a plate under the chandelier, a straw bale on a plate, an anvil beside a puddle and crates), and a catalogue of thirteen replayable emergent combos guards how fire, water, cold, charge, ropes and weight work together. [mw-e03.27.1]
- Wooden crates, straw, cloth, rope and paper now soak up water from rain, rivers and splashes, soaked wood freezes in the cold and will not catch fire, with no special set-up per crate. [mw-e03.59]
- A chaos room for testing element states (`?scene=chaos-room`): separate fire, water, freeze and charge stations and a row of six crates to set alight, soak, freeze or charge and tell apart at a glance. [mw-e03.54]
- Mags Oakum's barge also stops at Kestrel Lock: ride down from Briar Glen Quay in half a day, or up from the Wendmouth Stone Wharf in a day, for four crowns, each with its own narrated ride. [mw-e25.33]
- Mags talks to you as you ride: the knight, archer, sorcerer and thief each hear their own remark from her on every barge journey. [mw-e39.49]
- Wet things now read clearly: a glossy sheen, bigger and more frequent drips and a rippling puddle under them, and each element state (burning, wet, frozen, charged) has its own shape or motion cue beside its colour. [mw-e03.53]
- The Millweir sluice walk gap now has a hung plank bridge across it, and a climbing rope to tie at the far lip. [mw-e25.30.1]
- Mags Oakum's barge runs: in the morning (from the morning after your first night) she takes you from Briar Glen Quay or Kestrel Lock down to the Wendmouth Stone Wharf in a day, and back up to the quay in two, for four crowns, with a narrated ride card. A thief can pay five to lie under the tarpaulin, and she won't sail at night. [mw-e25.15]
- Services can now heal you, move the clock on and carry you to another place: the building blocks for the barge ride, where the fare, the days that pass and the arrival happen together or not at all. [mw-e20.14]
- The Millweir's mill pond is a real swim: turn the sluice wheel and the pond drains to a dry bed you can walk across, turn it back and it fills again to a deep pond you must swim (heavy armour sinks), and any pond that rises or falls now swims by its present depth. [mw-e25.29]
- Gold now buys things from people, not just from shelves: a service system lets an NPC sell a favour, fee or bribe for a price that can ease with how much they like you (Mother Kettleback's carrying fees, Old Reed's toll, a drink for Dot), paid and applied together or not at all. [mw-e20.9]
- Kestrel Lock looks the part: timber lock gates with balance beams swing with the paddles, and Old Reed's grey cottage is now a stone keeper's cottage with a mossy slate roof. [mw-e25.27]
- The river is one walk: from the Millweir's east end the towpath leads on to Kestrel Lock (six hours pass) and from there to the Stone Wharf. The old direct path from under the bridge to the lock is gone: the way downriver now passes the quay and the Millweir. [mw-e25.31, mw-e25.24]
- The Miners' Bridge now leads somewhere: a worn stone stair beside the Bridge Watch post drops off the bridge's town end onto the old miners' track, which runs to the boarded mine gate, and back up again. [mw-e25.23]
- Walking from one area into the next no longer reloads the page: the new area swaps in place, carrying what you hold and arriving at the same spawn, in a fraction of the old wait. [mw-ju8.28]
- Kestrel Lock, the halfway landmark on the towpath: a lock chamber whose water the two paddle levers raise and lower, gates that strain until the levels match, Old Reed's cottage with a cot to rest on, and towpath legs to the riverbank and the Wendmouth Stone Wharf that each take six game hours. Old Reed and the toll board now stand at the lock instead of the harbour. [mw-e25.14]
- The river below Briar Glen is walkable: a path through the wall under the Miners' Bridge leads down to Briar Glen Quay (Mags Oakum's barge Patient Ann moored at it, stacked glenstone blocks, a crane, a toll shed), on along the towpath to the Millweir, where a sluice wheel drains the mill pond to expose a stepping-stone path and a catwalk with a gap crosses the weir to the Briarwood far bank. The Deepworks' cutting hall now slides down to the quay, and only climbers can get back up. [mw-e25.11, mw-e25.12, mw-e25.24]
- Your four consumable quick slots now have buttons: F1-F4 on the keyboard, or hold LT and press the D-pad (Up, Right, Down, Left) on a controller. Each can be remapped. [mw-e17.17]
- The knight now holds his sword the way a hand really holds one: the fist closed around the grip with the elbow bent and the hand low by his hip, the blade pointing forward and a little out and down, instead of hanging straight down or sticking out as an extension of his arm; the wrist bends with the fist, and attacks, blocks and dodges start from and return to this stance (mw-a6t).
- The Wendmouth dock is now played end to end in a real browser by a test: sign on with Hesketh, open the gangway, walk aboard, climb into the Gilded Tern's hold and back out, and Tereza's route to the same token.
- A third way aboard the Gilded Tern: lose the high-stakes dice at the Tern crew's table in the Drowned Gull and you are shanghaied. You wake in the Tern's hold six hours later, and Captain Hesketh waits on deck to settle your articles and hand you the gangway token. Ordinary dice losses never do this. [mw-e40.30]
- Wendmouth Harbour comes alive on the waterfront: treadwheel cranes on the wharf piers, net-loft sheds and gull hoards on the rooftops, the Tidefair's gull boom, wooden gull targets, striped markers and bunting, bunting across the breakwater walk, five readable place signs (the Drowned Gull, Customs House, Tidemarket, net lofts, breakwater) and painted stone and plank walls on the buildings and block yards.
- The Gilded Tern has a hull ladder off the pool (swim, or walk the frozen pool, to it) and a walkable hold under the deck hatch, reached by a ladder, where the shanghai wake will place you. [mw-e40.29]
- Tereza Maelo's first-blood duel runs: accept her challenge and she draws a sabre, the first hit either side lands ends the bout with nobody hurt (and no grudge), and her dialogue then records who won; a win unlocks her debt-of-honour vouch for the Gilded Tern. Her arms stall also opens from her dialogue, selling blades, bucklers, a kite shield and a brigandine, with a finer tier under the counter once you have beaten her (mw-e40.31).
- You can board the Gilded Tern: Captain Hesketh hands over a brass gangway token, on Tereza's word or when you sign on as crew, and it opens the gangway gate to the deck.
- Characters now show their painted face in the dialogue box (Mags, Nell, Cray, Tereza, Quell, Oona, Old Reed, Hesketh and Ottilie), and Ottilie's portrait fills the shop window's frame; narrators, the player and anyone without art keep the silhouette.
- Wendmouth Harbour is dressed: the Gilded Tern (hull, masts and rigging, figurehead, springalds, pine stern cabin), barrels, chests, the hoist crate and deck fittings on the docks, painted stone quays and breakwater, harbour water, and tin (loud) and tar (quiet) net-loft roofs.
- The named harbour cast (Mags, Nell, Cray, Tereza, Quell, Oona, Old Reed, Hesketh) appear in the harbour as their own characters instead of capsules, and the customs scale, Cray's shelf, a ballast crate, the sunken serpent figurehead and the smugglers' sea-door are in place.
- A procedural sky in every open-air scene: a gradient that follows the time of day, the sun and moon on the game clock, stars at night and drifting painted clouds.
- The journal now lists the rumours you have heard, flags new entries with a toast and an unread mark on its tab, and a Quest tracker (Settings, Gameplay) pins the quest you are following to the corner of the screen.
- Rumours about the Briarwood, the Standing Horn, Mooring's Watch, the Glen Well, the Lamplit Stacks, the Weeping Adit and the Breakwater now resolve when you walk into those places, and the sea-serpent and Old Mooring rumours are put right by seeing the breakwater or the watch for yourself (mw-nh24). The Millweir stays a lead.
- A journal screen (J, or Journal in the pause menu) lists your active, completed and failed quests with their objectives, your heard rumours and your notes, and opens with your class's first entry in place of the generic arrival text (mw-e23.6, mw-1myt).
- Arrival volumes for the rumour target places that had none (mw-heoa): `briarwood` (the trail from the town gate) and `standing-horn` in the Briarwood, `mooring-watch` over the whole watch, `glen-well` and `lamplit-stacks` in Market Green, `weeping-adit` at the Deepworks adit arrival and `breakwater` on the Wendmouth breakwater. They are observed player volumes named for their area ids, ready for the rumour book's visit triggers. The Millweir has no scene yet, so no volume.
- Rumours now lead somewhere: a rumour you hear is remembered and its place, person or quest becomes a lead; going there (the Fold, the Undertow, the priory belfry, Vane, Clatter, Quillon, Cray, Hesketh or starting the quest it points at) marks it investigated, a false rumour is debunked by seeing for yourself or by asking Kettleback or Mags, and Dot now trades back her follow-up line once, under a new "I went and looked into one of your rumours" option. Places with no entrance trigger yet stay leads (mw-e22.11).
- Scheduled people walk: when their window ends they walk to the nearest door or way out of the scene and are gone there, and when it opens they come in by one and walk to their spot; a jump of the clock (waiting, resting, `time set`) still moves them at once, and creature routines can now switch by the hour of the game clock.
- Choosing a class at the title now opens a narration window: why your class came to Briar Glen, then its first journal entry. A class also sees its own text once when it takes its own way into the Deepworks and when it first reaches Wendmouth. E or X advances, Esc or B skips.
- The valley's rumours are written: fourteen lines (bible rumours 1-12, 19 and 20) with who tells them, whether they are true, half-true (Old Mooring's tower) or false (the goblins took them), and the place, person or quest each points at. Juniper now tells of the silent wolves and the stone horn that covers its ears, Dot adds the Glen Well, the priory bell, Mirela's shelf and the millpond, Snig and Mother Kettleback tell the goblin rumours, and Dot has a line to trade back once you have been there (mw-e39.12).
- Briar Glen keeps a daily routine: shops open and close with their keepers (the forge, the fletchery, the bakery and Marsh's store), Mirela, Hale, Vane, Oswin, Juniper and Ottilie are at their posts by day and elsewhere or at home at night, and ten townsfolk go from lane and green to the market at midday and the Sleeping Ox in the evening; people never pop in or out in front of you and finish a conversation before they leave.
- Three side quests of the wilds: The Watch Still Stands (the Hollow Sentinels of Mooring's Watch let you pass for the watchword on the keeper's last leaf, a knight's formal relief, an archer's shot at the bell cord, a sorcerer's dispelling, a thief's unseen walk or a long smashing), Framed in Brass (free Duggan Marl by force, the kettle or Kettleback's good word, or take his planting kit, then read Vane's ledger and confront him; Quell's foundry invoice makes it undeniable) and The Name on the Bones (a burnt psalter in the Ossuary, a pear tree Juniper grafts and the letter in the Pell Bible bring Clatter his name and the news that Tansy is family; he then joins you or rests; mw-e39.11).
- Clatter now stands in his mushroom garden among the Forgotten, Anselm's letter is a real item Hollis hands over (lent, or lifted by a thief) and Clatter takes, and the priory shows the pear in bloom and the psalter on the choir altar once the quest facts are set (mw-3n0f).
- Each class now has its own story text: four arrivals (the Oath for Hire, the Silent Wolves, the Letter from the Lamplit Stacks, a Commission from the City), a first journal entry, and class prompts for the first night, getting into the mine, Mooring's Watch, Wendmouth, Horn and the climb to the bell (32 pieces of text, not yet shown in game).
- When the main quest resolves, a full-screen epilogue slideshow now plays: the ending's card, then the slides your choices selected, one at a time. E or X (or the Next button) advances, Left goes back, and Esc, B or Skip ends it early; either way the epilogue quest completes and you can keep walking the valley. Debug builds can preview any ending with the console command `epilogue.preview <ending>` (mw-e39.40).
- Briar Glen has two side quests with several honest endings: The Bookshop Burglar (sit up in the Lamplit Stacks after ten, follow the ink footprints on Market Green to the Glen Well, then turn Snig in, broker reading lessons, sell him a book if you are a thief, or raise a light as a sorcerer) and The Captain's Boots (watch Captain Hale sleepwalk, then settle it with wakeful tea, a tied bed, a bell on his door or his own route, or give him the wrong draught and fetch him home from the mine gate; then keep his secret or tell Dot). New scenes between Mirela, Mortimer and Snig, Hale, Juniper and Dot, and two readable notes on Market Green. (mw-e39.10)
- The opening and the endings now have their text: the title card, the dusk arrival and the bounty board (500 crowns, then 800), the last room at the Sleeping Ox, three first-night variants (followed, lost her, blocked by wolves) that each end on the horned shadow, the barge rides to and from Wendmouth, a card for each of the four endings and 28 epilogue slides chosen by what you did (Horn, the abbot, Vane, the breach, Clatter, the goblins, Tansy, Captain Hale and the harbour crate); every ending now has at least three slides (mw-e39.16).
- The forest loop is closed: a new gap in Mooring's Watch's north wall opens on a ridge path that comes out at a second gap in the Briarwood's east wall, and from there you can walk west along the forest's edge to the priory road and up to Bellwater Priory's gate, then back the way you came (the hub to the priory road and the priory gate were already walkable inside the Briarwood)
- The Knot's inner half is now walkable: a doorway at the north end of the Chapel's landing opens into a vestibule and Horn's Hall (an 80 × 60 m arena of pillars and ear-covering Hornfolk statues), with a west doorway to the Fold (a dead-end vault of moss beds and chalk tallies), a sealed crypt passage, a corridor north to the Cradle (a round chamber of sixteen pillars and carved faces turned inward, with the last "friend below" note) and a door beyond it to the foot of the Sounding Shaft. A second way to the Cradle, a stone door in the hall's east wall sealed with a Hornfolk seal, stays a wall until the seal is dispelled; the main quest's Horn's Hall, Fold and Cradle areas now complete as you enter (mw-e26.10, mw-bj41, part of mw-5wg).
- You can now walk from the Deepworks breach into the Knot: a doorway at the end of Vane's gallery opens onto the Outer Ring (a looping corridor round the Scales room with rune bands and spider nests), the Ossuary Galleries (bone niches, the sunk Dark Crossing room, Clatter's mushroom garden; the hall and the far hall join three ways) and the Chapel of Echoes, whose portcullis falls for good if you cut, shoot or burn the counterweight rope; each pair of areas has two ways through, a vent or crawlspace among them. The main quest's Knot areas now complete as you enter, and the four "friend below" notes of the Knot can be read (mw-e26.9, mw-cqfn).
- Contraband Pages now uses real items: Mirela's crate of impounded books, Vane's writ (bought for 100 crowns), Mirela's forged Lantern writ and a romance novel for Cray are carried in the pack, handed over at the desk and taken by Cray or Mirela (mw-m97i).
- The folded note from "a friend below" now waits on the floor of your room at the Sleeping Ox, and a second one is pinned by the Deepworks mine gate; reading either counts toward the main quest (mw-nro9).
- Notes, notices and inscriptions placed in the world can now be read: Interact on one opens a reader window with its title and text (several pages turn with the arrow keys), Esc or Interact closes it, and the first read of a text records the evidence it proves so characters and quests can react to it (mw-kf4c).
- Wendmouth's harbour texts now have places to be read (the customs house, bay nine, the Stone Wharf, Cray's desk and the Kestrel Lock toll board; the reader itself is still to come), Nell tells the rumour about her cellar, and Dot repeats the six harbour rumours second-hand until you have been to Wendmouth (mw-18w, mw-ily9).
- Two Wendmouth side quests, "The Tidefair" (four contest events, a class-highlighted event for each of knight, archer, sorcerer and thief, win, cheat, throw the match or lose gracefully) and "Contraband Pages" (get Mirela's impounded books out of Inspector Cray's customs house by evidence, romance novel, Vane's writ, a forged seal, the strongroom or an inspector's coat), with new talk options for Oona, Nell, Cray, Mirela, Vane and Tereza (mw-e39.22).
- You can now walk to Wendmouth: a doorway in the east wall of the riverbank under the Miners' Bridge opens onto a short walled towpath, and its end leads downriver to the Stone Wharf, where the towpath gate in the harbour's south wall is now an open doorway back up the river (mw-e40.26). It is a stopgap until Briar Glen Quay, the Millweir and Kestrel Lock exist; the barge to the Patient Ann's berth is still to come, and the main quest never needs either.
- Reaching the boarded forecourt in front of the Deepworks' gate wall now completes "Follow Tansy Pell up the street" in the main quest (mw-sba).
- You can enter the Drowned Gull's contests and play them: ask Big Oona for a match (or use the dice table) and a window shows the entry fee, Nell's 2:1 odds on you and her offer to pay you to throw the match; then press F to push at the arm-wrestling table (four presses gain a push, first to five beats Oona) or to roll against the house at dice, H slips in a loaded die, N or walking away forfeits, and casting at the table counts as cheating that Nell and Oona catch only if they see you. A match in progress saves and loads with the game (mw-opf6).
- Wendmouth Harbour: the optional harbour town is now a level you can walk (debug entry ?scene=wendmouth-harbour until the barge and towpath scenes exist). A 200 by 160 metre grey-box with the Stone Wharf (Great Stair down to the barge berth, crane piers, block yards, the sealed Silver Quay gate), the columned Customs House with Cray's office and a locked strongroom, the covered Tidemarket, the Bonded Warehouse with bay nine sealed and skylights, the fish market over the Undertow vaults (two locked doors in), three net lofts with a climbable roof route to the Customs House roof, the breakwater to the Drowned Gull, and the pool with the Gilded Tern at anchor behind a locked gangway. Mags, Nell, Oona, Reed, Cray, Tereza, Quell and Hesketh stand at their places and can be talked to, and arriving writes wendmouth.visited (mw-e40.1, mw-e39.32).
- The main quest now starts and tracks in play: stepping off the Miners' Bridge into Briar Glen starts The Labyrinth Beneath Briar Glen, talking to Harrow Vane in the morning starts the investigation, and reaching the belfry deck at Bellwater Priory counts as visiting the priory (mw-e39.38).
- Contests are data the game can run: you pay to enter, rivals and your own hits and wins score points, the first to a target (or the clock) decides it, and winning, losing gracefully or being disqualified each have their own rewards; magic or a loaded die is always possible but costs you if the right person sees it, and even unseen it leaves a mark; Nell's book takes a stake on you or pays you to throw the match and holds a grudge if you win anyway. Oona's arm-wrestling table and the Drowned Gull's dice game are defined (mw-e40.5).
- The story books can be carried and read: each of the 18 books has its inventory item, with its title, author, pages, rarity and torn state, and Nine Sleeps is forbidden, unique and never sold (mw-e39.44).
- Wendmouth's gossip and paperwork: harbour rumours 13-18 (the sea serpent is false and can be debunked by diving at the breakwater or by asking Mags; Dot repeats them only second-hand), evidence tags on the manifests, invoice and dead clerk's seal, and the one readable line of Mr. S—'s sealed letter (mw-e39.23).
- You can now walk into the Deepworks: Market Green's south gate opens onto the mine road, a forecourt and a six-metre gate wall with four ways in (a padlocked front gate, rotted side boarding, a winch cage bay opened by shooting the pulley and an inner bar raised by a lever), then the winch house, the pillared old galleries, the goblins' cutting hall, the silver galleries a level down, Vane's sealed gallery, the breach and a flooded lower gallery with the Weeping Adit's arrival behind its channel; the winch lever or the shot pulley drops the cage lift, a shortcut to the silver level (mw-e26.2). The levels are bare greybox: no goblins, puzzles or breach seal yet.
- The Crate for Mr. S—, Wendmouth's heist side quest, is written as data: Vane's relic crate waits in bay nine before the Gilded Tern sails, and it can be taken by a ballast-swap heist (undetected or spotted), Cray's lawful seizure, an archer's cut net, a knight's dockside brawl (the Low Tide Company turns hostile and Cray arrives), a sorcerer's ice or Gust, or leverage on Quell; each yields the name-stone that wins Brother Horn's trust, and if the Tern sails first the customs copy of the manifest remains (mw-e39.21).
- The abbot's seven "friend below" notes are written: the folded page under your door, then chalk and pages at the Deepworks gate, in the Outer Ring, by the loom spiders, in the Ossuary, on the stair to the Warden and at the Cradle; each is genuinely helpful and reads differently once you know who wrote it (mw-e39.42).
- The valley's readable lore is written: the eight books of the story bible (The Vesperine Hours with the Vesper hymn, A Traveller's Account of the Glen, On the Silence of Goblins, The Ox Beneath the Hill, Keeper's Log, the Abbot's letters, Nine Sleeps, the Deepworks Ledger), ten more shelf books, nine notes (Hale's list of the missing, Duggan's instructions, the customs manifests, the Lantern Court notice, the foundry invoice, a sleepwalker's scrawls) and ten inscriptions (the Rules of the Mine, the Kestrel Lock toll board, the Standing Horn, the Vesper Bell's rim, the faces turned toward the Cradle), with torn and water-stained texts marked `[missing]` and `[illegible]`; the three big secrets each have a book, an object and a person who speak of them and disagree (mw-e39.13).
- The main quest, The Labyrinth Beneath Briar Glen, is written as data: the first night, an any-order investigation, six ways into the Deepworks, the Warden, the abbot, the Climb (with Horn, the goblins, Clatter or a chase holding the shaft), Vespers and the morning after, ending in one of four endings (Vespers Rung, The Last Warden, The Hireling's Silence, The Long Vespers) with their epilogue slides (mw-e39.4).
- Bellwater Priory: the Briarwood's priory road now ends at a gap in its north wall that opens on the ruined monastery on the hill, and the way back leads home. Past the gate wall stands the roofless nave with its colonnade, a walled garden with the dead pear tree, the choir with its singing-monk statues, a hidden door in its wall to the scriptorium, a stair down to a sealed crypt door, a barred door on the cistern, and the belfry: a nine metre tower you can take by the inner stair, or climb on its rough south face, to the deck above the nave where the Sounding Shaft opens (mw-e26.5).
- Brother Horn, the minotaur Warden, can now be talked to (in the debug conversation room until the Knot is built): he speaks slowly and plainly, greets each class differently, and has scenes for every way the player can reach him (beating him and sparing or finishing him, tricking him and being found in the Fold, humming the hymn, returning his mother's ring or name-stone, a goblin's or Clatter's word, lowering a weapon, the knight's Trial of Horns), his remarks as he carries the fallen to the Fold, his barks at the foot of the shaft and his words at the endings (mw-e39.7).
- The Sleepless Abbot can now be talked to (in the debug conversation room until the Cradle is built): his courteous Act III reveal, a temptation aimed at each class (the sorcerer's Lull, the knight's duty, the archer's hunt, the thief's treasure) that leaves a dreamer mark if accepted, and the Cradle's four ways to end it (fight, trick, persuade with Clatter's help, join). Brother Horn and Mirela now notice the mark (mw-e39.9).
- Wendmouth's officials and traders can now talk, ahead of their scene: Inspector Cray (searches sorcerers, every bribe is written in her ledger, romances soften her, evidence about bay nine opens a legal seizure), Tereza Maelo (a knight's first-blood duel, the foreign spellbook for a story, a way aboard the Tern), Jasper Quell (nervous denials, collapse under the foundry invoice or his honest manifest, a head start for the crate) and Captain Hesketh (crew hiring, the shanghai scene) (mw-e39.20).
- You can now talk to the river and harbour folk, ready for Wendmouth: Mags Oakum on the Patient Ann (morning barge rides, never at night, class deals for a tow-rope, herons, a Gust or a tarpaulin, and a humming at the Weeping Adit), Nell Gannet at the Drowned Gull (Low Tide jobs, the Undertow, bay nine, and the thief's commission drop: deliver, keep or fake the horn-coin), Big Oona at the arm-wrestling table and Old Reed at Kestrel Lock, who takes gossip for a toll; each greets every class differently, and Dot in the Sleeping Ox passes on hearsay of Mags and Nell until you have been to Wendmouth (mw-e39.19).
- You can now talk to Briar Glen's three hub characters: Dot Farrow in the Sleeping Ox (drinks for rumours, her missing barman Fitch, a stamped brass trinket, a sorcerer's hearth that can go wrong, a cellar that buys for thieves), Mirela Thorne at the door of the Lamplit Stacks (the restricted shelf, Mortimer's day-long bans lifted by ginger biscuits, and one book she will never sell) and Captain Hale at the Watch House (the missing-persons list, the jail, and what he will say before the council); each greets every class differently and reacts to how the story ends (mw-e39.5).
- Mooring's Watch: follow the Briarwood's spur trail east to the abandoned watchtower, with a goblin lookout camp below the walls, a courtyard, a four-floor tower you can take by the inner stair or by climbing the ivy outside, and a sealed cellar door to the supply tunnel.
- Tansy Pell now stands at Pell's Bakery once you have rescued her, and is not there before: characters can appear in and leave a scene as the story changes (mw-e24.22).
- You can now talk to people in Briar Glen: walk up to Juniper Fenn, Oswin Brand or Hollis Pell in the shop lane, or to Harrow Vane on Market Green, and press Interact to hear them. They greet each class differently, Hollis grieves for Tansy (or celebrates her return), Juniper confesses what her sleep-draughts may have done, Oswin offers to recast the Vesper Bell's tongue, and with Vane's ledger or Duggan Marl's word in hand you can confront the mine owner and make him confess, bribe you, flee or be exposed (mw-e39.6).
- You can now talk to Clatter the skeleton, Mother Kettleback and Snig the goblin scout in the debug conversation room (`?scene=conversation-room&debug=1`): Clatter's memories grow as The Name on the Bones progresses, Kettleback opens differently for hostile, wary and friendly goblins and negotiates with a captured player, and Snig cannot read until his lessons (mw-e39.8).
- Briar Glen is now a whole town: at the north end of the shop lane a gate opens on Market Green, with its notice board, the Glen Well, the three-storey Lamplit Stacks leaning on the forge yard, the Watch House, the schoolhouse, the lychgate cemetery and Vane House's tower on its rise (visible from across town); doors to buildings without interiors yet are shut, and the mine road and priory road gates are signposted but not open (mw-e24.2).
- Conversations now have a proper dialogue screen: a speaker name and portrait slot, lines that type out at a speed you choose (Enter shows the rest), replies you pick with 1 to 9, the arrows, a controller or the mouse, [Knight]-style tags, locked replies that say what they need, difficulty labels before a persuasion and its score breakdown after, and a history you open with H; text size, text background and the new Dialogue text speed and High contrast dialogue options apply to it (mw-e22.10).
- You can now talk to the greybox villager in the debug conversation room: walk up, press Interact, and she stops walking her route to chat, picking up where she left off when you say goodbye, walk away or danger turns up.
- Climbing now asks how hard the climb is: ladders, ropes and ivy are easy for everyone, rough stone and timber is for the thief (a knight who jumps at it is told it is too hard to climb), harder faces tire you faster, and running out of stamina on a wall drops you, with fall damage and a loud landing. Levels mark climbable surfaces, and a climbing rope can be tied off at a level's rope hooks (Interact) so everyone, creatures included, has a way up until it is untied; try the ladder, the rough face and the hook on the rafter platform in `?scene=vertical-hall` (mw-e10.9).
- You can now walk out of Briar Glen into the Briarwood: a woodside path at the north end of the shop lane leads to a 300 by 250 metre grey-box forest with its trails, clearings, bramble gates that burn open and a way back to town.
- The dungeon no longer ends at a dead end: past the exit vestibule a short passage leads out onto the mountain road (valley-01), and the slice-complete card now offers Continue on the mountain road, so a new game walks on through the valley to Briar Glen; the valley road's first gate leads back into the dungeon, which remembers its opened doors and looted chest (mw-e24.21).
- The shipped (release) build no longer carries the debug demos and probes (the animation, arrow, awareness, spell and effect demos, the F2 fly camera and the frame-time probe); they load only in debug builds, which keeps the first download smaller and the release free of developer tools.
- Every pull request is now checked against size budgets for the shipped build: the JavaScript the page loads first must stay under 1.5 MB gzipped, the whole download under 50 MB, each texture under 4 MB and each music or ambience loop under 3 MB, and no developer tool may be bundled; the job summary shows how the change compares with main, and one oversized loop and the demo tools still in the main chunk are waived with their own follow-up tasks (mw-e32.3).
- Puzzles now nudge a stuck player with a three-step hint ladder instead of leaving them to give up: after 3 minutes in a puzzle (or 3 failed attempts, such as three wrong chimes), then 6, then 10, the character mutters a short in-world line, the objects that matter are flagged to glint, and the last step also lets a townsperson pass the nudge on as a rumour. The lines suit what you can do (a sorcerer who knows Ember or Mage Hand hears a hint that uses it), hints come sooner or later with the puzzle-hints assist and never come at all when it is off, and a puzzle you solve first gets none. The six reference rooms carry ladders; the lines show in the debug readout until the HUD draws them (mw-e15.11).
- Every main-game puzzle is now audited for which classes can solve it: each class has a capability profile for the MVP milestone (`mvpCapabilities` in its class file, checked against the unlock chains), `pnpm puzzle:coverage` writes `docs/design/puzzle-coverage.md` (per puzzle and class: solvable yes, no or inconclusive, the fewest abilities needed, steps and routes), and CI fails when a main-game puzzle has fewer than two distinct validated solutions or fewer than three of the four classes can solve it, naming the puzzle and the missing classes (mw-e15.8).
- Three more greybox puzzle rooms complete the six puzzle archetypes, again with data alone: `?scene=watchers` (three hollow statues stare at the door; turn each twice by hand, turn them from across the room with Mage Hand, or smash the cracked one in the middle and turn the other two, and the portcullis opens), `?scene=dark-crossing` (a pit in near darkness with a one metre causeway: carry the burning barrel along it or light the three braziers beside it, with the barrel or with Ember from the bank, and walk to the far pad) and `?scene=chimes` (press the button to hear a hidden source chime high, low, mid, then ring the three bells across the pit in that order with a lobbed crate or one carried over by Mage Hand, or skip the listening if you already know the order; a wrong bell starts it over) (mw-e15.10).
- Three new greybox puzzle rooms show the puzzle kit working with data alone, each with several ways through: `?scene=sunbeam-hall` (turn two mirrors so a shaft of sunlight reaches a sensor, or light the brazier beside it by carrying a burning barrel or casting Ember), `?scene=frozen-channel` (a deep water channel splits the hall: freeze its surface and walk over, or lift a crate across with Mage Hand onto the far pad) and `?scene=scales-room` (two plates must each carry 20 to 100 kg: a crate or a body on each, a block of ice, or stand on one while Mage Hand sets a crate on the other; too heavy a block fails, and once solved the vault stays open whatever you take off the plates) (mw-e15.9).
- Puzzles can now ask you to listen, repeat and race: in the prefab gallery (`?scene=prefab-gallery`) a sound clue plays three chimes in order, a second apart, from a hidden spot when you press its button (the sound comes from where it is, and with sound captions on each chime shows as text with its direction, such as [High chime, left]); a bell sequence wants its three bells struck in order, a wrong bell starts it over with a wrong-chime clang and the right order rings a bright chime and stays solved; a plate timed door stays open while the plate is weighed and for eight seconds after, then shuts; and a book or scroll can now be marked as a clue to a puzzle, so reading it is remembered when that puzzle is solved (mw-e15.5).
- Puzzles recover when you lose a key object, in the world and never by loading an old save: in the brazier hall a torch barrel that burns out or is lost is replaced by a fresh burning one at its spot 10 seconds later (it waits while something else is standing there), a puzzle's key object that falls out of the level is back where it began within a moment, and a puzzle can have a reset lever that sets its doors and switches back as the level authored them; `pnpm puzzle:validate` now also reports puzzles where losing something for good could leave the goal out of reach (mw-e15.7).
- Designers can run `pnpm puzzle:validate` to prove every declared puzzle solution reachable before anyone plays it: a bounded search over the level reports the fewest actions, shortcuts that skip a class's ability and solutions the level cannot support, each solution's steps are replayed in the headless game (a failure names the step that went wrong), and CI fails when a main-game puzzle has a broken solution (mw-e15.6).
- A new demo room, `?scene=prefab-gallery`, lays out all 18 puzzle prefabs once: a statue that turns in steps, a mirror and lens on stands with a beam source and sensor, weighted crates of 5, 10, 20 and 40 kg, a brazier, a water basin with a valve (open it and the water drains, uncovering the plate on its floor), a counterweight lift, a sliding block, a bell, a crystal, a pair of scale plates, a timed door and a rune tile sequence; a crate now presses a floor plate by where its body rests, not its bounding sphere, and a drained basin no longer counts a point on its floor as under water (mw-e15.4).
- A new demo room, `?scene=brazier-hall`, shows puzzles running from data alone: light all three braziers (carry a burning barrel to them, or cast Ember at each from across the room, or any other flame) and keep them burning for a second and the portcullis to the vault rises; the puzzle is discovered when you step in, remembers how it was solved, and stays solved through a save and load (mw-e15.3).
- Options > Gameplay has Story, Adventurer and Veteran difficulty plus a Custom mode with assists for damage taken, parry and dodge timing, how fast enemies notice you, how long they search, puzzle hints and fall damage; you can change it mid-game and a save remembers it (mw-e31.10).
- Every menu works from the keyboard and a gamepad with a two-tone focus ring that never gets clipped, Back (Esc or B) on class selection returns to the title menu, the death screen no longer shows its save list under the choices, and the Save screen's slot rows are full-size again (mw-e31.11).
- Sound captions now sit below the target health bar and clear of the interact prompt at phone width and 200% text, their plate follows the Text background setting (never below 90%), and the direction arrow is larger; a cue sheet rule can be marked gameplay-critical and must then have a caption (mw-e31.5).
- Health, stamina and mana bars now each wear their own pattern, damage you take shows a minus sign, and Options > Accessibility has colour-blind palettes for the bars and alert markers, so nothing relies on colour alone (mw-e31.8).
- Options > Audio volume sliders now follow a perceptual curve, so 50% sounds about half as loud (-10 dB) instead of far quieter (mw-e31.9).
- Options > Accessibility has two new comfort switches, Reduce flashing (dims full-screen flashes such as the red hit vignette and never lets more than three through a second) and Reduce screen effects (turns off the hit vignette and the low-health colour drain); a system that asks for reduced motion now starts with camera shake at 0% and Reduce flashing on (mw-e31.7).
- Options > Camera now works: look sensitivity (mouse and right stick), invert horizontal and vertical look, and a 60 to 100 degree field of view all apply as soon as you return to the game, and a new Auto-centre switch eases the camera back to a level view while you run without touching the look controls (mw-e31.6).
- Options > Accessibility now scales all menu and HUD text from 80% to 200% (read out as a percentage), has a dyslexia-friendly font switch that changes the typeface at once, and a Text background slider that puts a dark plate behind prompts and target names; body text is 18 px on a 1080p screen. Large text now reflows instead of overflowing on a phone-width window: the options tabs wrap, and the shop, inventory and pickup toasts stack or widen, and a hidden options tab no longer shows below the visible one (mw-e31.4).
- Options > Controls now lets you choose Hold or Toggle for sprint, crouch, block and aim/draw, so you no longer need to keep a key pressed: a toggled action stays on until you press it again, and lets go when a menu opens, you die, or the window loses focus (mw-e31.3).
- Things in the world can now belong to someone: taking an item or emptying a chest that is Ottilie's (the loaf on her shelf and the box in the back of Marsh's store) without her leave marks the goods as stolen from her in your pack and records the theft, which saves with the game; putting stolen goods back into the owner's chest makes them clean again and settles the theft (mw-e27.9).
- Loading a save no longer brings back things that only last a moment: a fire that was burning when you saved has burnt out to char (or burnt away) by the time you load, and anything soaked loads dry; looted chests, opened doors and kills stay put however many times you rest, and the world can now be told to reset small changes on rest or after a set time (mw-e27.7).
- The world reacts to what you did: level spawns can appear, vanish or swap for another variant when a world fact changes (the variant room shows a miller who arrives once he is rescued), changing only while out of your view (mw-e27.8).
- Fire, water, frost and gas more than 40 m from you now update every fourth tick instead of every tick, so a big blaze across the valley costs less; nearby elements are unchanged (mw-e03.30).
- Spells can now look magical without any custom effects: a spell names a template for each moment of the cast (charging, release, flying bolt with a trail, impact, a rune ring on the ground sized to the spell's radius, a beam that stays attached to the caster's hand as they move, a loop on the target, and a summon that dissolves in) and picks a colour, and every spell gets a finished look from day one. Nothing in the game casts with them yet; to see them all, open `?scene=testbed&spells=demo` (or `&spells=area` or `&spells=beam` for one), and nothing flashes faster than twice a second (mw-e29.10).
- A burning thing that gets doused now lets off a puff of steam, a wet frozen thing reads as ice rather than damp, and when dozens of fires burn at once the farthest flames thin out to smaller fires before any vanish (mw-e29.8).
- Weapon reach now matters: spears and halberds reach 3 m, swords 2 m and maces 1.2 m, and a halberd sweep that hits a corridor wall before anything alive clangs off it with sparks and a clang and locks you out for half a second, while thrusts, overhead chops and shorter weapons never do; swords do not clang for now. The spear, mace and halberd exist as data but are not in any shop or chest and the left click still swings the sword, so you can only see the clang by opening `?scene=recoil-corridor&debug=1` and running `act halberd-sweep` in the console; the clang is still a placeholder sound (mw-e04.15).
- Arrows that stick in a wall or a body now stay there: press Interact near them to take back every whole arrow within a metre (the prompt reads "Take arrows (3)"), some break on landing (more often on stone and metal, always in fire), a creature's whole arrows drop with its loot, and at most 64 arrows lie about at once (the oldest out of sight go first).
- You can slip into a wardrobe, barrel or haystack to break line of sight (guards can't see you inside, and a burning haystack throws you out), stash bodies in a chest that has room, and broken chests spill their contents; for now this only exists in a new test scene, `?scene=hiding-room`, not in the shipped levels.
- The Sleeping Ox, Marsh's General Store and the riverbank under the bridge now have different floors you can see: carpet rugs muffle your steps, boards and creaky upstairs floorboards carry, and shingle crunches loudly.
- Your footsteps now make noise that guards can hear: creeping (crouched or slow-walking) is silent to them, running carries a few metres to the undead and across a street to anyone who is not your friend (shopkeepers and the watch do not mind you running past), sprinting carries further, gravel and plate armour make it worse, carpet makes it better, and a long fall is loud (mw-e09.5).
- Armor weight now changes how you fight: the heavier your armor against what your class can carry, the shorter and slower your dodge roll (light armor rolls farthest, heavy armor rolls 2.2 m and leaves you exposed longer), heavy armor slows how fast stamina comes back, and so much armor that you are overloaded turns the roll into a stumble and takes away sprinting. Armor pieces can also add flat damage absorption and poise, and the heavier your load the louder your footsteps are (mw-e04.16). The starting knight (mail and a wooden shield) is now a medium load, so his roll is a little slower than before: 40 ticks and 11 invulnerable ticks instead of 36 and 13.
- Creatures and you now burn, soak, freeze and shock by the same rules as everything else: fire spells set an enemy alight and it lights the grass it walks through, rain and water put the flames out and make a shock hit harder, cold stops an enemy in its tracks as a block of ice that a hard hit shatters (it still dies and drops its loot), and iron armor conducts. A passing torch still does not set anyone alight, and creatures that are immune to fire stay unburnt (mw-e03.24).
- The world now makes noise by what hits what: a dropped crate, a landing chandelier or a thrown flask is louder the harder it lands and the harder the surfaces (glass and iron ring, cloth thuds), a body splashing into water is heard, a door kicked open is four times the sound of one eased open, and a settling pile stays quiet, so guards can hear the room you disturb (mw-e03.25).
- Ropes and chains can now hold things up and let them go: a chandelier or an anvil hangs from a rope that arrows, fire and enough weight can break, and a rope bridge of planks comes down with everything on it when one of its ropes is cut or burnt, or when more than its 150 kg rating piles on. Only a test room has them so far (open the game with `?scene=chandelier-room`); no area of the game has a hanging chandelier or a rope bridge yet (mw-e03.13).
- You can now see how aware each creature is of you: a small marker floats over its head once it stirs, and its shape shows how alarmed it is (a disc that fills as it grows suspicious, then a diamond, a crescent, a triangle and a star for a full fight), so it reads without relying on colour. Two optional aids in Settings > Gameplay, both off by default, show a faint ghost where a creature thinks you are and a ripple for how far a noise carried, and a puff of smoke rises when a flame is put out (mw-e29.12).
- Arrows now show what they did: every arrow leaves a faint trail in its own colour (flames behind a fire arrow, drops behind a water one, fibres behind a rope arrow), a water arrow bursts and soaks a 1.5 m patch of wall or floor, a noise arrow sends out slow rings where it lands, a rope arrow unfurls its rope down from where it stuck, blunt arrows throw a heavy puff of dust, deflected arrows throw sparks, an arrow that sticks quivers for a moment and one that cannot be picked up again is left snapped; the rings never pulse faster than twice a second and hold still under reduced motion. Trick arrows are not in your quiver yet.
- Creatures that die now collapse and then dissolve away over a second and a bit, their bones breaking up along a cold cyan edge instead of lying where they fell for ever. The game also gains a shared set of magical looks for spells, summons and deaths: dissolve, rim glow, heat haze (on High graphics only), rune circles on the ground, pulsing glow and soft-edged puffs; nothing in them flashes faster than twice a second, and reduced motion holds them still.
- Burning, wet, frozen and charged things now read at a glance: flames rise off burning objects, soaked ones darken and drip, frozen ones turn icy with drifting frost, charged ones shimmer and throw sparks, and smoke and steam hang in the air as clouds.
- The knight now carries his sword at the low-ready, elbow bent and the blade angled out and away from his body, instead of hanging straight down beside his leg; attacks, blocks and dodges start from and return to it (mw-a6t).
- The battle music now begins on the first strong hit, 1.75 seconds into the track, instead of from its very start (mw-03t).
- The music now changes on the beat: going into a fight, the explore music crossfades into the battle music on the next bar line over one bar (equal-power, no abrupt cut or volume jump), and out of it over two bars once nothing has been fighting for 4 seconds. The adaptive music controller also supports tension and stealth layers and plays alert stingers on the next beat.
- The riverbank path in Briar Glen lane is easy to find: two blue pillars frame the gap in the east wall, a green path leads into the alley, a signpost stands at the mouth and a lantern and brazier light the alley by night. Sign markers are now flat boards at sign height and other placeholder markers small flat discs, instead of yellow cones floating in the air (mw-ju8.42).
- Light beams: sunlight shafts, crystals and spells cast a ray that mirrors bounce (up to 8 times), clear things like ice let through, lenses focus into heat that can ignite fuel, and opaque things or anyone stepping into the beam stop; light receivers switch on after the light has stayed at their threshold for a dwell time, optionally only for one colour (mw-e03.17)
- Mage Hand now holds objects with the spring-damper remote hold instead of teleporting them: a held crate swings after the aim point with a little weight, jams and drops if it is pushed into a wall, floats against the world's own gravity, and lets go when you are staggered, leave the scene or save. Objects over its weight limit report "overweight", and only levers flagged remotely actuable (the testbed and mechanism-room levers) can be pulled from afar.
- Torches, candles, sconces, braziers, lanterns and fireplaces go out when soaked, blown out by a gust stronger than they resist (a candle gutters, a brazier does not) or smothered silently by hand in a second, and relight from heat once dry; a lightChanged event says why and who
- Creatures have audio slots in their data (idle loop, footsteps, alert bark, attack telegraph, unblockable telegraph, hurt, poise break, death), and every creature must declare them: a creature's idle loop follows it until it dies (stopping within 100 ms), its bark plays where it stands when it turns Alerted or enters Combat (captioned "Alert bark"), and an unblockable move gets its own louder telegraph cue (captioned "Unblockable attack incoming"), checked at load to start at least 250 ms before the blow. Alert-state changes also emit `MusicStinger` hooks for the music system. The creature sounds themselves are still placeholders.
- Where you hit matters: headshots deal double damage, weak points triple (and double poise damage) and can switch off with a creature's state, armoured regions turn away arrows too weak to pierce them (no damage, a ricochet) while blunt arrows ignore the armour for half damage, and a head hit on an unaware humanoid staggers it whatever its poise; melee strikes use the same regions (mw-e05.6).
- Weapon swings leave a smoothed ribbon trail only during their active frames, tinted by the move's dominant damage type (a fire weapon trails orange), and a held heavy glows at the blade in three steps at 33%, 66% and 100% charge, bursting when the charge is ready (no burst under reduced motion). At most 8 trails show at once. Focused arrows will get a faint trail once the focus rule (a later bead) exists.
- The lock-on HUD is complete: the target bar gains a poise bar that appears after the first poise damage and flashes with "Poise broken" when it breaks, a "No effect" note for 800 ms when a hit does nothing, and the reticle and bar vanish the moment the target dies. A creature flagged boss gets a bar docked at the bottom with its name and health, and each landed hit shows a marker shaped for what it struck (normal, weak point, headshot, deflected). No creature is flagged boss yet.
- Shootable targets and cuttable ropes: an arrow at full draw on the archery wall's target lifts a gate, and a broadhead (not a blunt) through the rope drops the chandelier; thrown blades and spells that cut work the same (mw-e05.13).
- Impact switches answer to anything that hits them from afar, an arrow, a thrown object, a strike, a spell or a shove, if it passes their filter (energy, damage type, element, hit zone): a bullseye wants a piercing shot, a bell rings loudly for any impact and draws attention, a crystal wants charge or light, a counterweight is released by cutting its support; they drive signal levers like any switch.
- Scenes have ambience zones: a looping bed per zone that crossfades over 2 s as you move between zones, plus randomised positional one-shots (drips, gusts, birds, creaks) at random gaps and distances around you, all on the ambience volume slider. Only the mine gallery's existing drip bed is audible so far; the one-shot sounds wait on the ambience assets.
- Pressure plates weigh whatever rests on them, crates, bodies, actors and what they carry or wear, and switch on inside a weight window (too heavy fails) after an optional delay, momentary or latching until a signal resets them; a floating or spell-held object weighs nothing, and hidden plates drive trap signals.
- Key bindings in Settings > Controls: remap any keyboard or mouse action with a press-a-key capture (Esc cancels), swap or cancel when a key is already in use, clear or reset a binding, and keep Pause always bound. Your layout is saved in the browser.
- The knight can kick (K, or block and attack with no shield): it shoves crates and barrels up to 40 kg, tips a burning brazier into whatever can burn, slams an unlocked door open onto whoever stands behind it, bounces off a locked one with a thud, and knocks small creatures back, even over a ledge.
- Sound captions (Settings > Accessibility): important sounds within 20 m (creature footsteps, attack telegraphs, rattling noise arrows, doors, breaking objects) show as text such as "[Footsteps, behind left]" with an arrow relative to the camera, up to 4 at once, with a size setting.
- Hit feedback on screen: the camera shakes when you are hit (a light blow a little, a heavy one or a broken guard much more) and settles in about a third of a second, a red vignette flashes at the screen edges for 300 ms in proportion to the health you lost, and the colour drains from the screen below a quarter health. Options, Camera has a Camera shake slider (0 to 100; 0 turns it off), and the Motion setting in Accessibility (or your system's reduced-motion setting) turns the shake off too. Screen flashes never fire more than three times a second. Explosions will shake the camera by distance once they exist; the manual playtest of the default feel is still to do.
- The mix now shifts with the situation: sound effects come forward and ambience drops when a creature fights you, music sits back while enemies are stirring, the pause menu muffles effects and ambience, and a parry briefly ducks music and ambience so its ring cuts through. Your own volume sliders are never changed.
- Pushing and pulling heavy things: Interact on anything marked pushable (a crate, a statue) takes hold of it, walking pushes or pulls it, and Interact again lets go. How fast it moves depends on its weight and the floor (a heavy crate drags slowly on stone and runs lighter on ice, where it keeps sliding about a metre after you let go), you walk at its pace and can't sprint or jump, and a wall or another object stops it with you standing still. Statues can be set to a rail or a grid (they finish on the next cell centre when let go), and a rotatable mirror turns by its step (15 degrees) each time you use Rotate. Being staggered, leaving the area or saving lets go. No area has a pushable object yet, so you can't try it in play.
- Mixer options in Options, Audio: volume sliders for master, music, effects, ambience and interface sounds (each 0 to 100, on a perceptual curve where 0 is silent), Mute when hidden (on by default; the game goes quiet while its tab is in the background and comes back when you return), Mono audio and a Night mode that evens out loud and quiet sounds. Changes fade in over a twentieth of a second, and your saved mix is in place before the first sound plays.
- Magic can now hold and move liftable things from a distance, the groundwork for Telekinesis and Gravity Well: a held crate glides to where the caster wants it and hangs in the air (anything over the caster's strength is refused), lets go if it jams against a wall for over a second or becomes too heavy, and can be flung at a chosen speed. Zones can make loose liftable objects float or fall faster, and a point can draw them in. A lever flagged for remote use can be operated from range. No spell uses it yet, so you can't try it in play.
- A carried crate or body now behaves sensibly at the edges: being staggered, or leaving the area, puts it down at your feet, a save puts it down before writing (and loading never finds you still carrying), you can't grab a ladder, rope, ivy or ledge with your hands full ("Hands full"), and a quest-critical object a scene gives a recovery spot returns there if it falls out of the world. No area has a liftable object or a quest-critical one yet, so you can't try any of it in play.
- Mage Hand, an arcane spell: aim the cross at a crate, a key or a lever up to 15 m away and hold the cast button to take hold of it with an unseen hand. A held object up to 25 kg follows where you look and hangs in the air until you let go (it drops where it is), while a heavier one will not budge. A held lever, switch or door can be used from afar. The hand lets go if you lose sight of what you hold for more than half a second, it drifts out of reach, or the mana runs out (2 a second, 6 to start). You can read the Scroll of Mage Hand for one free grab. Press Interact (E, pad A) while holding to use the held lever or door from afar, and B (pad D-pad down) to let go; the cross says "Use" when the held thing can be used. The art and sounds are not in yet.
- Carrying things by hand: anything marked liftable and within your class's carry limit (25 kg for most) can be picked up with Interact, carried in front of you (a little slower; bodies on the shoulder at half speed with no jumping), dropped, set down with crouch held, or thrown by holding Throw to charge (a preview arc shows the path); thrown things hit, break if fragile and make noise, and something that catches fire in your hands burns you and is dropped. You can try it now: the testbed has a glass bottle, a clay pot and a small barrel to lift, and bottles, pots and barrels sit in the vertical slice (one clay pot near the skeleton, to lure it), the three valley scenes and the Briar Glen lane (a bottle by the watchmen).
- The debug console can now manage your pack: `item.give <id> [count] [--stolen owner]`, `item.remove`, `item.list [category]`, `equip <id>` and `gold <n>` (a dev-console command set), with item ids completing on Tab and the three closest ids suggested for a typo.
- The Forgotten brute swings its maul properly: a slow two-handed lift that hangs at the top before a crushing slam (and stays bent over the stuck maul, open to a punish), and a wide, low sweep it winds all the way round for and overextends on.
- The Forgotten archer now draws its bow properly: it raises the bow, pulls the string back to its cheek, holds an aimed beat and looses (the arrow leaves on the snap back), and shoves with the bow's stave when you close in, instead of reusing the miner's thrust.
- The Forgotten shield-bearer now moves like one: it hauls its rotted board shield up squarely in front of its chest when it guards (and lowers it again), rams you with it after drawing it back, and cocks its free arm back for the slow counter-swing while the shield stays up. The new poses are hand-keyed; in development builds, fight it in `?scene=skeleton-pen`.
- Marsh's General Store has its own music: a cosy shop theme plays throughout the store, upstairs and down. Opening Ottilie's shop window rings a short greeting, a deal (buying, selling or buying back) plays a warm cadence (at most once every 1.5 seconds), and closing the window plays a farewell. All of it follows the Music volume slider.
- Ottilie hums at her counter in Marsh's General Store: a soft, wordless hum that loops from where she stands, clear near the counter and fading as you walk away. It follows the Music volume slider.
- Fire works everywhere now: anything that can burn (wooden crates, doors, furniture, ivy, cloth) can be set alight by Ember or by a neighbouring flame in every scene, not just the testbed, and anything burning hurts whoever stands within its reach (2 fire damage every quarter second). The debug frame-data overlay shows it as "hazard".
- You can read a Scroll of Ember: open it in your pack and choose Read. Ember flies from you along the cross at the centre of the view, costs no mana, needs no lesson and works for any class, and the scroll is used up. (The Scroll of Firebolt cannot be read yet: its spell is not in the game.)
- A spell hotbar and quick-select wheel: once you know a spell it takes the first free slot of eight above the quick slots, showing its mana cost, a recharge sweep with the seconds left (in tenths) and a dimmed red cost when you lack the mana. Number keys 5-8 and the numpad 1-8 pick a slot, [ and ] step through them, and holding Z (the Guide button on a pad) opens a wheel: point with the mouse or right stick and let go to choose. The game slows to a quarter speed while the wheel is open (switch it off in Options, Accessibility). The bar is saved with the game. Dev console: `spell slot 3 ember` places a spell. The number row's 1-4 stay the class abilities for now.
- You can cast spells now. Once a spell is learned (Idris Quillon's lesson, or the debug console's `spell learn ember`), a cross at the centre of the view shows where it will go: V (D-pad up) casts it along the cross, holding V keeps a channelled spell going until you let go, and B (D-pad down) calls a cast off. A glowing bolt flies from you, Ember sets flammable things alight (wooden crates, torches' fuel burns down), and a small mana bar sits under stamina. Torches and lanterns now burn from a fuel supply and relight from heat, so putting one out takes cooling it as well as snuffing it.
- A robed teacher waits under the Miners' Bridge from dusk to dawn: a lit path past the Bridge Watch's post leads down to the riverbank, where Idris Quillon, struck off the Lantern Court's register, teaches Ember for 200 crowns. By day the bank is empty. The Bridge Watch now keep day and night shifts by the clock.
- You can study spellbooks: open a book in your pack and choose Study. Time passes as you read (a few seconds of play per half hour of the book); you learn its spell when you finish. An enemy turning on you, a blow, or walking away breaks it off, and you pick up where you left off. Sorcerers learn from any spellbook; others only from easy first-step ones.
- The Bridgeward College, at the far end of Briar Glen's lane: Sergeant Maud Garrick sells knight techniques (Shoulder Barge, Riposte, Shield Charge, Disarm) and Master Ewan Rooke sells archery trick shots (Pinning, Ricochet, Severing) for 100 to 400 crowns each, one step at a time. Nobody there teaches sorcery. Both instructors have placeholder bodies until you approve their looks.
- The world now has a clock: a game day passes in an hour of play, starting at 06:00 on day 1, with dawn, day, dusk and night. Time stands still in menus, dialogue and shops, and sleeping at the Sleeping Ox now passes the night hour by hour. Nothing on screen shows the time or changes with it yet.
- The Forgotten now look their parts: the brute is a bigger, armoured skeleton with a two-handed maul, the archer holds a bow and the shield-bearer carries a battered iron shield (the miner is unchanged). Stand-in models for now; they still move with the miner's animations.
- Ottilie, Dot the innkeeper and the Bridge Watch guards (one look for day and night) now have bodies instead of grey capsules. Placeholder models, standing still in one pose, until you approve their art; Hollis, Juniper and Oswin are still capsules.
- Hollis the baker, Juniper the fletcher and Oswin the smith now have bodies instead of grey capsules, finishing the Briar Glen townsfolk. Placeholder models, standing still in one pose, until you approve their looks.
- The Bridge Watch post at the town end of the Miners' Bridge: pillars, banner, lamp and brazier, with two day guards and one night guard standing watch (they greet nobody and fight nobody yet; the Watch is declared hostile to monsters, who do not cross anyway).

- The valley's skeletons return after you sleep: kill the 20 ordinary Forgotten, rest at the Sleeping Ox, walk back and they stand at their posts again with fresh loot, while the brute at the bridge stays dead and what you left on the ground stays put.
- The River Wend can now be waded and swum: water 0.5 to 1.2 m deep slows you to 60% of your run speed (and splashes your footsteps), deeper water is swum (crouch to dive) only with no or light armor, and any medium, heavy or overloaded armor load (the knight's mail and shield included) drags you under to walk the river bed at 40% speed instead; you have 20 seconds of breath underwater before you start to drown, and a breath meter appears while you are short of it. Water leaves you wet. The cliff overlook's river now has a ramp up each bank to climb out by. Not yet: ice and sliding, swimming animations, climbing out onto a bank, and the real drowning damage (placeholder numbers).
- Skeletons now roam the valley path: 21 Forgotten across the mountain path, the forest and the cliff overlook (6, 8 and 7), in miner, archer, shield-bearer and brute varieties, each standing at its habit until it sees you, then chasing only so far from its post. Never more than two fight you at once in the first two areas, three at the overlook; a shield-bearer stands by the iron-bound chest in the glade (optional fight), and a single brute bars the way to the bridge (skeletons never cross it). A full clear pays about 400 crowns with the chests, close to half of it from coins and gear you can sell to Brand. Skeletons do not come back after you rest yet. Dev builds only for now: walk the chain from `?scene=valley-01`.
- Selling gear and loot gets clearer: the Sell tab lists what a merchant will buy with the best price first, a Sell all button sells a whole stack, the merchant's remaining crowns are shown and a sale they cannot pay for says so, and worn gear cannot be sold until you take it off ("Unequip that first."). Stolen goods and quest items stay listed with the reason they are refused.
- Shops restock overnight: when you sleep (or a new day otherwise begins) shopkeepers' tills refill toward their reserve, restockable goods such as arrows, potions and bread come back on the shelf at their own pace, things you sold return to the shelf, and one-of-a-kind pieces never come back once bought. Loot-table shelves and quest-gated wares are supported in the engine; no shop uses them yet.
- Walking between areas: the valley path, the forest, the cliff overlook and the bridge into Briar Glen are now joined (valley-01, 02, 03, then the lane and Marsh's General Store through its front door), each by a gate or doorway you walk through, both ways. You arrive at a set spot facing into the area; crowns, pack, health, quest facts, shop stock and the time of day come with you, chests and doors you changed stay changed, and the game autosaves on arrival. The page reloads for each crossing (a loading screen with the area's name shows only if it takes over half a second), creatures never follow, including the Sleeping Ox's front door on the shop lane (an inn front with a stand-in hanging sign and a lantern, further up the west side than Marsh's).
- Treasure chests in the open valley: a plain wooden chest in a corner of the mountain path, another in the forest glade with a padlock key inside, an iron-bound chest across the glade that opens with that key, and a hidden chest in a corner of the cliff overlook behind two wooden barricades you must break. They hold crowns (8 to 25 in the wooden ones, 25 to 70 in the iron-bound, 70 to 180 in the hidden one) plus arrows, food, potions, ingredients, scrolls and gear. (Previewable in development builds only for now, with `?scene=valley-01`, `valley-02` or `valley-03`; the valley is not reachable in play until area transitions ship.)
- Three new Forgotten skeletons to fight beside the miner, each worth crowns and sometimes gear to sell: the archer keeps its distance, draws and looses arrows, and backs off or shoves when you close in; the shield-bearer holds a rotten board up against your frontal blows (a shield bash breaks it), then bashes and counter-swings slowly; the brute is big and slow, with long two-handed overhead and sweep swings and long recoveries. Every skeleton now drops crowns by strength (miner 1-4, archer and shield-bearer 3-8, brute 8-20) and the miner sometimes leaves scrap. Each has its own model, weapon and hand-keyed attacks. In development builds, load `?scene=skeleton-pen` to fight them.
- The Briar Glen shop lane: a cobbled street from the town end of the Miners' Bridge, past Marsh's General Store's door, to three open-fronted shops side by side, each with its keeper behind a counter that opens their shop: Oswin Brand's Forge (swords, knives, armour, helmets, gauntlets, boots, shields), Juniper Fenn's Fletchery & Simples (bows, arrows, staves, potions, ingredients, jars, spell scrolls) and Hollis Pell's Bakery (bread, pies, cheese, sausage). Marsh's General Store now also sells clothes, gloves, boots, bread, apples, rations and empty jars, and every shop window is headed by the keeper's name (Ottilie Marsh, not "Npc ottilie"). The doors and the bridge are only markers for now (no area transitions yet); in development builds, load `?scene=briar-glen-lane`.
- Village-shop stock: food (bread, cheese, sausage, apple, rations, hot pie), stronger healing and mana draughts, a stamina tonic, potion ingredients, glass jars that break when thrown or dropped hard, and three spell scrolls. Nothing sells them yet, and the scrolls do nothing until spells can be cast from them.
- A catalogue of gear for village shops: short and long swords, knives, staves, hunting bows, special arrows, helmets, gloves, boots, clothes, gambesons, brigandine and shields, each in a common and a fine grade with a price in crowns. Nothing stocks them yet, so none are for sale.
- A shop screen: a merchant's name and greeting, Buy, Sell and Buyback tabs with prices in crowns, why a price is what it is (hover or focus an item), quantities for stacks, a prompt before spending more than a quarter of your crowns, and a reason on anything a merchant refuses (stolen goods, quest items). No village has a shop yet; in development builds, load `?scene=shop-room` and talk to a counter to try it. Nothing to buy in the shipped game yet, and the Services tab is empty.
- Marsh's General Store, the first building in town, is built as a test interior: a two-floor timber shop with a long counter, shelves and barrels, the shopkeeper Ottilie Marsh waiting behind it, and her home up a wooden stair with a bed, table, desk and wardrobe. Talk to the counter and Ottilie's shop opens, so you can buy and sell there. (Previewable in development builds only for now, with `?scene=marsh-store`.)
- The Sleeping Ox, Briar Glen's inn, is built as a test interior with its keeper Dot Farrow, and you can pay 12 crowns for a room for the night on the shop's Services tab: you sleep until morning (6:00), wake with health, stamina and mana full, and the game autosaves. You cannot sleep while enemies are hunting you. It is the game's first clock: time of day moves only when you sleep, and nothing else changes with it yet. (Previewable in development builds only for now, with `?scene=sleeping-ox`.)
- Groundwork for village shops: buying, selling and buying back with a merchant whose stock and gold run out and are remembered across saves. No shop is open yet, so nothing changes in play.
- Groundwork for village shops: the economy design (what skeletons and chests pay, what wares cost), merchant data with price limits, and the price rules for buying and selling. No shop is open yet; two test merchants appear in development builds only.
- Three new outdoor test areas — a tight mountain path, a forest path and a fenced cliff overlook with a stone bridge — show painted mountain and forest vistas behind the walls, with distance fog. (Previewable in development builds only for now.)
- Sword swings now wind up behind the shoulder and cut down instead of sweeping up from the ground, with their own motions for the heavy attack, the second and third light attacks, the riposte and the skeleton's chops; the run no longer leans back, and footsteps sound once per drawn step instead of about twice as often.
- Hits now burst with an effect that matches what they hit — bone chips and dust off the skeleton, splinters off wood, grit off stone — wooden shields throw chips, a broken guard shatters in a ring, and a critical hit adds a bright burst. Struck creatures also flash white for a moment.
- The Forgotten skeleton now dies properly: it stops fighting the moment its health runs out, falls onto its back and stays there.
- Your knight now turns see-through while he stands between the camera and a nearby creature, so you can see what you are fighting.
- The Forgotten skeleton now moves: it idles, walks and swings its pick instead of sliding about as a statue.
- A health bar for the fighter you are locked onto (or last hit) now sits at the top of the screen with its name, and damage numbers show what you deal and take. Turn the numbers off under Settings → Gameplay → Damage numbers.
- Dying before any save exists and choosing "Restart area" now puts you back at the start of the slice as the class
  you chose, with its kit equipped and the world's facts reset; with no class chosen it returns to the title.
- You can now walk while swinging (at 60% speed; jump and sprint stay locked until the swing ends).
- Walking through the exit now ends the slice with a "Slice complete" card showing your run time and class and the
  state of the completion save, with Return to title focused (keyboard or controller) and the knight no longer
  moving.
- A Forgotten miner stands guard in the slice's arena by the second pillar. It wakes when it sees you or
  hears a clatter, fights you, and drops the rusted gallery key that opens the exit when it falls.
- The controller's combat layout moves to the shoulder buttons: RB attacks, RT is the strong attack, LB is
  your left hand (parry), LT holds your shield and Y locks on. Pressing the right stick toggles crouch;
  jumping or sprinting stands you back up.
- The slice's walls, floors and ledges are weathered glenstone blocks instead of flat grey, lit warmly by the
  torches and the brazier. It is a placeholder style probe until approved.
- The slice's chest, crate, pillars and ivy ledge look the part too: an iron-banded wooden chest in the
  alcove, a braced and bracketed crate, weathered stone block pillars in the arena, and ivy over the climbable
  ledge. They are placeholders until approved.
- The slice's torches, brazier and doors look the part: iron-and-wood torches on the walls, an iron brazier
  full of coals (its flame now burns in the bowl), a painted plank door with iron hinges in the first room,
  and a heavy riveted iron door at the exit. They are placeholders until approved.
- The slice has sound under it. A quiet dripping ambience loops through the mine gallery, a slow
  explore theme plays once as you start, and when the skeleton turns on you the combat music fades in
  and fades back out a few seconds after the fight ends. The Master, Music and Effects volume sliders now
  change the volume. The music and ambience are placeholders until the adaptive score lands.
- The skeleton in the arena has a model: a bony miner in a leather cap with a pick, with eyes that glow
  cold blue. There are four different looks, and each game picks one at random for each miner. They do not
  walk or swing yet (animation is still to come) and are placeholders until approved.
- The knight has a model. Your character now walks, crouches and fights as the armoured knight
  from the concept art instead of a grey box, with a separate sword in the right hand and the shield
  on the left arm. It is a placeholder until the final model is approved.
- You can pause. Esc, P or the controller's Menu button stops the game and opens the pause menu:
  Resume, Settings, Save, Load and Quit to Title. Save is greyed out with "Can't save during combat"
  while a fight is on. Quit to Title asks first if you have played on since your last save, then
  takes you back to the title, where Continue picks up from that save. The menu works with the
  keyboard, the mouse or a controller's d-pad.
- The vertical slice saves itself. Walking through the first door and reaching the end of the
  corridor each make an autosave, and so does finishing the slice. An autosave never happens
  mid-fight: it waits until the skeleton's fight is over. Close the game, press Continue on the
  title and you are back where you saved within moments, with a dead skeleton still dead and an
  emptied chest still empty. Save slots now show your class (a thief's save says Thief).
- The knight can bash with its shield: hold block and press attack (right click then left click, or
  LT then RT). The bash cuts a spellcaster's windup short and makes them flinch, knocks aside a foe
  guarding with only a blade so they reel for a second, shoves barrels and other light things across
  the floor (anything too heavy just thuds and stays put) and batters flimsy barricades. Without a
  shield the same buttons throw a kick.
- The knight has a heavy attack you can charge (ability 1: 1, Y or D-pad Up). Tap it for a slow,
  heavy overhead; hold it and the knight holds the blade high, building a charge that hits up to
  1.8 times as hard and breaks far more poise, full after a second and swung on its own if you keep
  holding. While it winds up and charges the knight shrugs off light blows, but a hard enough hit
  staggers it and the charge is lost. A full charge costs a little more stamina than a plain heavy.
- Creatures guarding a post chase you only so far. Run far enough from a leashed creature's post in
  the middle of a fight and it gives up at the edge of its ground, looks around for a moment, then
  lurches back to its post and stands guard again, still carrying every wound you gave it. Step
  back into its ground and the fight picks up where you left it.
- Loot in the vertical slice. The Rusted gallery key lies by the far pillar in the arena: take it
  and the iron exit door unlocks and opens with one press of Interact, straight from your keyring,
  so you can walk through and finish the slice. The key is a quest item and can't be dropped or
  lost. Up in the raised alcove, a chest holds a healing draught, a few coins and a miner's tally
  stick with a story of its own; once you have emptied it, it stays empty after a save and reload.
- Enemies fight like a team instead of a mob. In a fight, at most two take a swing at you at a time
  while the rest circle at their own striking distance, waiting their turn. Each picks a blow that
  can actually reach you from where it stands, a bold one favouring its heavy swings, and calls out
  where you are so the others keep up. Stagger one and it loses its swing and rethinks once it
  recovers. Climb somewhere it cannot follow and it waits below, then jeers at you instead of
  pacing back and forth.
- The game now opens on its title screen. New Game takes you to class selection and, once you
  confirm the Knight, straight into the vertical slice's spawn room with the knight's kit, no reload
  in between. Continue loads your most recent save (it stays greyed out with "No saves yet" until
  you have one) and Load lists every save. The build number shows under the menu, so playtest
  reports can say which build they came from.
- Creatures come alive in the grey-box levels. They now watch, listen and think while you play:
  a guard sees you by the light you stand in and the walls in the way, hears noises muffled by
  shut doors and stone, and walks its patrol through doorways and around pillars on the level's
  real paths instead of straight through walls. A guard that spots you shouts, and other guards
  nearby hear it.
- A perf stress room, `?scene=perf-baseline`: 64 crates kept tumbling by bursts of force under eight
  lamps, the scene every build's frame rate is measured in.
- Saves keep each creature's state of mind: how alert it is, how long it has been searching, where
  it last saw you, what it just heard, its morale and whether it is knocked out. A reload picks up
  exactly where you left off, so a guard hunting for you is still hunting the same spot with the
  same time left.
- A container window. Searching a chest, barrel or corpse now opens a small window listing what is
  inside, with icons. Take one thing, or press R (X on a controller) to Take All and close it in one
  go; Take All also has focus when the window opens, so Interact then confirm loots a chest. An empty
  container just says "Empty". Everything you pick up now shows a short note in the bottom-right
  corner: up to four at a time, with repeats of the same item merged into one note with a count.
  A unique artifact gets its own gold-edged "Discovery" note with its flavour line, which stays for
  six seconds. The notes follow the HUD scale and Text size settings.
- An inventory screen. Press I (View on a controller) to see everything you carry, sorted newest
  first, with tabs for Weapons & Armor, Tools, Consumables, Books, Keys and Quest & Artifacts. Each
  item has a card with its name, a line or two of flavour text, what it lets you do and what it's
  worth; stolen goods carry a red hand, and hovering or focusing them says whose they were. Pick an
  item to Use, Equip, Drop or Throw it, or put a potion in one of four quick slots, which now sit at
  the bottom of the screen showing what is in them and how many are left. The screen pauses the
  game, works fully with mouse, keyboard or controller, and follows the Text size setting, which
  now applies to the game's menus and HUD text.
- Guards no longer know where you are once they lose sight of you. A guard hunts where it last saw
  you, carried on a little way in the direction you were running, and not a step further, so
  ducking round a corner, doubling back or climbing out of view really does shake it off. Given
  long enough, it forgets you.
- Guards keep routines you can watch and time. A guard can walk a loop, pace back and forth, wander
  between spots at random, or stand at a post sweeping its gaze across an arc. It pauses at each
  stop for a set time, faces a set way, and may lean on a wall or warm its hands while it waits.
  After a search, it heads for whichever stop it can reach soonest, not the next one in line. When a
  locked door cuts off a stop, it skips that stop and carries on.
- A title menu with Continue, New Game and Load, plus Save and Load screens (for now reached with
  `?menu=title`, `?menu=save` or `?menu=load`). Continue picks up your most recent save. With no
  saves yet it is greyed out and says "No saves yet". Each slot shows a picture of where you saved,
  your area, playtime and how long ago you saved. Saving over a slot or deleting a save asks you to
  confirm first. Everything works with the keyboard or a gamepad alone, and if your browser is
  blocking storage the screens warn you that saves will not last.
- An AI debug overlay for debug builds (`ai.debug on` in the console). Each creature shows its sight
  cone tinted by alert state, its hearing range, the route it walks and where it thinks its target
  is, with a label giving its state and how long it has been in it, what it is doing and how aware
  it is of each thing it noticed. Noises ring where they were made. `ai.freeze` holds the game and
  `ai.step` advances it one tick; click a creature or type `ai.debug select` to see everything about
  it. Release builds do not include it.
- Health and stamina bars in the bottom-left corner. When you take a hit, the health you lost stays
  visible in a lighter colour for half a second before it drains away. The health bar pulses when
  you are below a quarter of your health, and the stamina bar flashes when you try something you
  don't have the stamina for. A hit from off screen shows a red arc pointing towards where it came
  from. A new HUD size option under Accessibility scales the bars from 75 % to 200 %.
- Dying now plays a short death beat before the death screen. Your controls stop responding, the
  camera pulls back over your body and the screen fades to dark for a second and a half. Then the
  death screen offers Load last save. Dying in the slice takes you back to your last save.
- The vertical slice has a level to play through, in grey box (`?scene=slice`). Open the wooden door
  out of the spawn room and walk a dim corridor, where ivy in a side alcove climbs to a torchlit
  ledge. The corridor opens into a pillared arena lit by torches and a brazier, with a loot alcove
  raised off one side. The way out is an iron door, and without its key it stays locked ("Locked.").
  Two checkpoints mark your progress on the way in, and stepping through the exit door finishes the
  slice. The skeleton, the key and the loot arrive next.
- Guards react in readable stages. Something catches a guard's eye and it stops to look, then goes
  to check the spot, then searches the area once it has lost you, and fights only when it can
  actually see you. If nothing new turns up for a few seconds, a wary guard relaxes again, so you
  can recover from a slip. A guard that loses you mid-fight searches where it last saw you instead
  of forgetting you. Afterwards it calms down but stays on edge for a while and spots you faster.
  Shoot a guard from the shadows and it raises the alarm and heads toward where the shot came from,
  not straight at you. The Forgotten skeleton follows the same rules.
- Creatures notice you gradually instead of all at once. A glimpse of you at the edge of a guard's
  vision builds its suspicion slowly, while standing in torchlight right in front of it gives you
  away fast, so you have time to back off into the dark. A loud noise puts a guard on edge at once.
  Once nothing more catches its attention, a guard stays wary for a couple of seconds and then slowly
  calms down. Bumping into a guard gives you away instantly, even in pitch darkness. Each creature
  remembers what caught its eye or ear, ready for future on-screen hints about why you were spotted.
- Chests can be looted. Search one to open it and take everything inside. What a chest holds is
  decided the first time anyone opens it and never changes after that, so reloading a save will not
  reroll it, and a looted chest stays empty. A locked chest needs its key or your lockpicks first,
  like a locked door. The testbed has a supply chest to try.
- The class select screen still shows all four classes, but in this build only the Knight can be
  chosen. Archer, Sorcerer and Thief are marked locked with "Not playable in this build yet", so you
  can see what's coming; they unlock in a later build. The Knight is selected first when the screen
  opens.
- Creatures now only know what their senses tell them. A guard sees you only inside its field of
  view, sees you better straight ahead than out of the corner of its eye, and struggles to make you
  out far away, crouched or in shadow. A wall between you hides you completely. Guards hear noises
  from the doorway the sound came through, not from where you really are behind the wall. Some
  creatures have stranger senses: the undead can feel the living through stone. Creatures in the
  game will start using this once their alertness and the game loop are wired up.
- Saves now keep the whole world, not just you: doors you opened, things you picked up and the
  story's facts come back exactly as you left them, and the changes to places you have already left
  are kept for when you return. A save made before a fact was renamed still loads with its value,
  and if part of a save is damaged, only that place starts over as built while the rest of your
  progress loads.
- Choose your class when you start a new game: Knight, Archer, Sorcerer or Thief, each card showing a
  short pitch, three signature verbs and the starting kit. Highlight a class and confirm, by mouse,
  keyboard or gamepad; you start with that class's abilities, gear (worn where it belongs) and gold,
  and a panel in the corner shows what you carry. For now the screen opens in the testbed with
  `?newgame`; the title screen leads to it later.
- Creatures can now find their way around a level. They go through doorways, up ramps and stairs,
  and down ledges. Climbers go up ivy and ladders, but a walker has to take the long way round. A
  locked door keeps them out until it is unlocked and opened, and a wolf cannot open a door at all.
  If you are somewhere a creature cannot reach, it comes as close as it can and stops there. Guards
  will use this once their patrols and searches move them.
- An options menu: settings for controls, camera, display, audio, accessibility and gameplay, one
  tab each, all reachable by keyboard or gamepad. Changes apply at once and are remembered by your
  browser; each tab can be reset to its defaults without touching the others. If your browser blocks
  storage the game still starts, and your settings last for that session. The menu opens from the
  pause menu once that arrives; the individual options take effect as their features land.
- Loot is now checked before the game ships: a chest that names an item or table that doesn't exist,
  tables that roll each other in a loop, or a one-of-a-kind artifact promised in two places fails the
  build instead of leaving you an empty chest or a second copy of a unique treasure.
- Sound now travels like it does in a building. Noise fades with distance, a shut door muffles it,
  an iron door more than a wooden one, and stone walls and floors swallow most of it. Someone in the
  next room hears where it came through the doorway, not where you are. Guards don't listen for it
  yet; their hearing comes next.
- The world can now remember what you did to it: smashed walls, charred crates, boxes you moved,
  doors and levers you left open, looted chests, dead creatures and items you dropped stay that way
  when a level is left and loaded again. Only the changes are kept, not the whole level. You will
  see it once area transitions and saves use it.
- How visible you are now depends on the light on your body, your stance, how fast you move and
  how far away a watcher is. Shadows hide you, sprinting through torchlight gives you away, and a
  dark figure against a bright window stands out.
- Saves keep your pack, gold, equipped gear and quick slots exactly as you left them, stolen goods
  still marked as stolen. If an update removes an item, a save holding it still loads; only that item
  is gone.
- Loot tables: chests and creatures can now be given handcrafted loot, with items that always
  drop plus weighted random finds, finds only some classes get, and unique treasures that never
  turn up twice. Nothing in the world uses them yet; containers and creature drops come next.
- Consumables and four quick slots: drink a draught or throw an oil flask without opening a menu.
  A slot refills from your next stack of the same item and shows as empty when you run out. A
  thrown oil flask lands as flammable oil that a flame sets alight, and the fire spreads from it
  through heat like any other. The slots have no keys yet (1–4 are your abilities).
- Keys work by themselves: walk up to a locked door holding its key and press Interact to unlock and
  open it, with no menu. Without the key the prompt is greyed and says why ("Locked. The key can't be
  far."). Some keys snap when used once; most stay on your keyring. The testbed's east wall now has a
  locked closet whose key lies on the floor nearby.
- Doors, locks, levers, buttons, cranks and wheels. Doors swing, slide, rise or drop open and stop
  against whatever is in their way; a dropping portcullis crushes what is weak and wedges on what is
  not. Wooden doors burn and break, iron ones do not. Locked doors open with the right key from your
  keyring or with lockpicks, and a frozen lever will not budge until it thaws. Try them in the new
  grey-box mechanism room (`?scene=mechanism-room`).
- Items lie in the world as physical objects: walk up to one and press Interact ("Take <name>") to
  put it in your pack, press G to drop the last item you picked up in front of you, or T to throw one
  along your look. Dropped and thrown items fall, bounce and make a noise when they land, louder the
  heavier they are. Quest items, such as keys you need, cannot be dropped or thrown. The testbed has
  a healing draught on the floor to try it with.
- A slow walk for sneaking: hold X to creep at 1.2 m/s, or push the left stick only lightly. It is
  the quietest way to move, standing or crouched. Sprinting while crouched now stands you up and
  sprints, unless a low ceiling keeps you down.
- The first creature: the Forgotten miner, a shambling skeleton with an overhead chop and a two-hit
  slash you can parry and riposte, and a lunging thrust you can only block. Clubs and maces hurt it
  more, arrows and thrusts less, and poison does nothing. It stands in as a grey-box capsule with
  bones until its model arrives.
- Hits, parries, impacts, breaks and fires now show visual effects, driven by the same events as
  their sounds: a clean hit puffs dust and metal on metal or stone throws sparks (both spraying back
  out of the struck surface, bigger for harder hits), a blocked blow sparks, a parry flashes a bright
  ring, a knocked prop or an arrow striking a wall kicks up dust, a breaking crate or wall throws
  shards and dust, and something that catches fire burns with flickering flames until it is put out
  or burns away. Effects use placeholder textures (soft glows, smoke, rings, shards and an animated
  flame) until the final VFX art lands under the same names.
- Creatures now attack by the knight's own rules: their swings can be parried (leaving them stunned
  and open to a riposte, just like the training dummy), blocked and staggered, and every attack
  winds up for at least 0.3 s with a readable telegraph, a sound and a glow on the creature (ember
  for a parryable swing, pale for one only a shield stops, red for one that cannot be blocked).
  The grey-box skeleton's three attacks are in: an overhead chop, a two-hit slash and a slower
  lunging thrust that cannot be parried.
- Movement feel can be tuned live: the debug console's `ctl.get`, `ctl.set runSpeed 6` and `ctl.dump`
  read and change the player's speeds, jump, gravity, ledge and climbing values from the next tick
  and print the edited controller file, and in `pnpm dev` saving that file retunes the player
  without a page reload. Controller data now holds per-class differences too: the thief crouches
  faster (2.6 m/s) once classes can be chosen.
- Dying now opens a death screen. "Load last save" (focused) takes you back to your most recent
  save of any kind, manual, autosave or quicksave, and "Load…" lets you pick an older one. Either
  rebuilds the area and puts you back in play within a few seconds. With no save yet, "Restart area"
  starts the area again from the beginning. A damaged save loads its backup and tells you so. In
  debug builds the console's `save [slot]` command saves the game (`manual-1` by default).
- Things can break: a new `?scene=weak-wall-room` has a cracked old wall the knight smashes with a
  heavy attack (debug console: `act sword-heavy`) to open a passage into the back room, leaving
  stone rubble that clears after a few seconds, and a crate that breaks open and spills a plank.
  Walls, crates and pots break by the kind of hit (blunt, slash, pierce, a blast), so arrows, thrown
  props and falls break fragile things too, and frozen things shatter more easily.
- The knight can shoot a bow in the testbed: press 4 to take the shortbow out, hold the left mouse
  button (RT) to draw and let go to loose an arrow, which flies, drops and sticks in what it hits
  (or glances off stone). The view narrows while you aim. Press 2 (RB) to switch between plain,
  broadhead and blunt arrows; `?frames` shows the selected type and how many are left. The testbed
  room has a wooden target board on its back wall to shoot at.
- You can climb: walk into a ladder, a rope or ivy to grab it and climb (1.2 m/s on a ladder, slower on
  ivy), hold forward at the top to pull yourself up onto the ledge, jump to push off or crouch to let
  go. Ivy that burns away drops you, frozen or burning holds slip after a second, and climbing
  drains stamina, so an empty bar makes you fall. The testbed room has an ivy-covered wall to try it.
- Your hands stay on the wall: dodging, attacking, blocking and drawing the bow do nothing while you
  are mantling, hanging from a ledge or climbing.
- Torches and fires now light the grey-box scenes the way the game's stealth light model sees
  them, with moonlight and ambient light from the scene: the new lighting room
  (`?scene=lighting-room`) shows wall torches, a burning crate and moonlight through a doorway, and
  the debug console's `prop` command changes an object's properties (`prop 12 burning false` puts a
  torch out).
- Debug builds can put creatures into the grey-box scenes from data: the new creature pen
  (`?scene=creature-pen`) places two test hounds, a patrolling guard and a sentinel as placeholder
  capsules, and the debug console spawns any creature by id (`spawn fixture-hound 3`, or
  `at-cursor` to drop them where the view centre looks) and clears them with `despawn all`.
  Creatures can be struck and locked on to; they have no AI yet and stand where they spawn.
- The world can hurt you: falls from more than about 4 m cost health (a 14 m drop is fatal), being
  thrown into a wall hurts the same way, and heavy objects falling on you crush. Blasts now throw the
  knight back and up. In the testbed, `?frames` shows your health and the latest fall or blow the
  world dealt you; with the debug console, `blast` sets one off in front of you.
- You can lock on to the training dummy in the testbed room and to the combat sandbox's dummies
  (including ones the debug console spawns), and the knight's sword swings now turn toward the
  locked target as they wind up. Defeating the room dummy releases the lock.
- The knight can parry: press 3 (LB on a pad) just before a blow lands and a well-timed parry
  (a 10-tick window, about 1/6 s) deflects it with a ringing clang, costs you nothing and leaves
  the attacker reeling for 1.5 s; attack while it reels within 2 m in front of you for a riposte
  that deals triple damage. Mistime it and blows land harder (×1.25) while you recover. The combat
  sandbox's frame-data overlay shows the parry window, the stun and when a riposte is ready.
- Hits have weight: when a blade connects, the attacker and the one struck freeze for a few frames
  (a light hit 3, a heavy 5, a charged heavy 6) while everything else keeps moving. The combat
  sandbox's frame-data overlay shows the freeze counting down in a new Hit-stop column.
- Combat and footsteps sound richer in the testbed: sword, club and point hits sound different on
  flesh, bone, metal, wood and stone; a hit on your raised shield plays a block instead of a hit, a
  guard break clangs, every swing whooshes, a dodged swing whiffs past you, and your footsteps change
  with the ground (stone, wood, earth, shallow water), quieter crouching and louder sprinting, with
  landings that thud harder the further you fall. All still placeholder sounds.
- Climb onto things: walk into a crate up to 1 m high and you pull yourself onto it; jump at a ledge
  up to 1.6 m and you mantle up. In the testbed you can also grab ledges up to 2.2 m, hang, shimmy
  sideways (across small gaps), pull up with jump, jump back off the wall or drop with crouch, and
  crouch-walk off an edge to lower yourself into a hang. A ledge that freezes or catches fire makes
  you let go after a second. Timings are placeholders to tune.
- The testbed has sound: after your first click or key press, sword hits on the training dummy,
  staggers, deaths, running out of stamina and props thudding into things play placeholder sounds
  that come from where they happen and follow the camera. They are simple synthesised stand-ins
  until the real sound effects arrive.
- A combat sandbox for tuning fights: open `?scene=combat-sandbox` for an arena with a training dummy
  and an attacker dummy that swings every 2 s. F3 shows live frame data (move, phase, tick, i-frames,
  hyperarmor, reactions, health, poise, DPS) with hitboxes; F4 plays in 0.25× slow motion; the debug
  console spawns and retunes dummies. The knight can now be hit: blocked hits never flinch you, and a
  guard break plays a one-second stagger.
- The knight can fight in the testbed: left click (RT) swings a three-hit sword chain, and holding
  right click (LT) raises a wooden shield that blocks frontal hits at half walking speed. Running out
  of stamina behind the shield breaks your guard and staggers you. A training dummy stands in front of
  the start to practise on.
- The game page now opens onto a 3D view (a placeholder scene) and loads physics in the background,
  with a "Loading physics…" notice while it downloads. Browsers without WebGL 2 or WebAssembly get a
  readable "this browser cannot run The Vesper Bell" screen instead of a blank page.
- The game now runs its simulation at a fixed 60 steps per second under the 3D view, with smooth
  motion at any display refresh rate. It pauses while the tab is hidden and resumes without a
  fast-forward burst when you come back.
- The game now opens onto a greybox testbed (a room, a corridor and an arena) built from a colour-coded
  level kit, instead of the placeholder scene. Add `?scene=<name>` to the URL to open another scene;
  an unknown name shows the list of scenes to pick from. The scene name and build are shown in the
  corner, and F2 toggles a free-fly debug camera (WASD, Q/E, Shift, drag to look).
- Scenes are now solid: level geometry is loaded into the game's physics simulation, which runs in
  lockstep with the rest of the game rules. The scene appears once physics has loaded, and if physics
  fails to load the page says so instead of breaking.
- You can now walk around the testbed: click the view to take control of a placeholder capsule and
  move it with WASD, turn with the mouse, jump with Space, sprint with Shift and crouch with C (Esc
  lets go). Walls stop you, and a simple camera follows from behind. F2's fly camera still works and
  hands control back when you turn it off.
- The testbed camera is now a proper third-person orbit camera: move the mouse to look around and up
  or down (−70° to +60°), and use the wheel to zoom between 2 and 6 m. It sits over the right
  shoulder, pulls in instantly instead of clipping into walls and pillars, and eases back out once the
  way is clear. The testbed's corridor now has pillars to squeeze past.
- You can now play with a controller (Xbox layout; PlayStation pads work too). The left stick moves
  and the right stick looks around. A jumps, B crouches and a left-stick click toggles sprint, and no
  click is needed to start. Keyboard and mouse still work alongside it, and the on-screen controls
  hint switches to controller buttons when you pick the pad up. Pulling the controller out lets go of
  everything it was holding.
- Add `?hitboxes` to the URL to draw the combat hit volumes as wireframes: each swing's sweep from
  its last pose to its current one, and every body's hit zones coloured by region (weak point, head,
  torso, limb; armored ones in grey). Nothing swings in the testbed yet; knight attacks bring it to life.
- The testbed arena now has two animated grey-box characters: a humanoid with a sword and a
  four-legged beast. Each one loops through standing, walking a circle, attacking and flinching from
  a hit. The game simulation drives their timing, so each attack's swing lands on the move's
  active frame.
- Particle effects are in: sparks, flames, smoke and glowing motes, kept within a particle budget so a
  busy fight can't tank the frame rate. Add `?vfx=demo` to the testbed URL to see twenty test effects
  and a stats overlay (`?vfx` shows the overlay alone).
- The testbed's loose crate and the arena plank are now real physics objects: they rest on the floor
  and fall, tumble and stack like wood, and the player bumps into them instead of walking through.
- Look at an object and press Interact (E, or X on a controller) to use it: a prompt under the view
  names what you can do and shows the key to press. Things you can't use yet stay listed, greyed, with
  the reason ("Locked — needs Iron Key"). The testbed room has a lever to try it on.
- A developer console: press the backtick key (`` ` ``) in a dev build, or add `?debug=1` to the URL
  of a playtest build, to type commands such as `spawn testprop-crate 3`, `god`, `noclip`,
  `tp player-start`, `timescale 0.5`, `scene kit-gallery` and `help`. Tab completes, Up/Down recall
  earlier commands, and Esc closes it. Without the flag nothing loads.
- Crates and other movable props spawned from the developer console are now physics objects like the
  scene's own: `spawn testprop-crate 3` drops three wooden crates that fall, stack and tumble.
- Lock-on: press Q (middle click, or the right-stick click) to lock on to the target nearest the
  centre of the view, shown by a gold ring. While locked you face it and circle it with A/D, and the
  camera frames you both. Tab, a quick mouse swipe or a right-stick flick switches to the next target
  left or right; the lock breaks beyond 25 m or after a second out of sight. The testbed arena has
  three training dummies to practise on.

- The landing page at [thevesperbell.com](https://thevesperbell.com) with the title key art and the
  rest-lamp icon.
- An opt-in main theme player on the landing page: off by default, and nothing downloads until the
  visitor presses play.
- The public backlog at [thevesperbell.com/backlog.html](https://thevesperbell.com/backlog.html),
  rebuilt on every merge, showing each bead's status and the pull requests that close it.
- Dodge: press R (B on a controller) to roll 3 m in the direction you are holding, relative to the
  camera, or to backstep with no direction held. A roll costs 20 stamina and a backstep 12; both
  have short invulnerability windows that attacks pass straight through. On a controller, crouch
  moves to D-pad Down.
- The player in the testbed is now an animated grey-box figure instead of a capsule: it stands
  idle, walks, runs and sprints with its speed, crouches, jumps, falls, lands and rolls, following
  exactly what the game's movement is doing.

### Changed

- Sound no longer cuts out and restarts when you walk into the next area: one audio context and its loaded sounds carry across the crossing. [mw-ju8.47]
- Areas with burning lanterns and braziers run more smoothly. [mw-e32.20]
- Fires and lanterns cost less to simulate. [mw-e32.21]
- Smoke and calm air around steady fires cost far less, so areas full of braziers hold a smoother frame rate. [mw-e32.23]
- Crossing into a new area keeps the game window and mouse capture, so you no longer click again after every crossing, the camera faces the way you arrive, and the swap is quicker. [mw-ju8.44]
- Wendmouth harbour: the blue cargo blocks on the wharf now read as painted crates with ropes and kegs on top, and each net loft has a framed door, an awning, shuttered windows, a stone plinth and a corner of crates and barrels (mw-e40.34).

### Fixed

- Walking between areas no longer piles up memory in debug builds: each crossing used to keep the area you left alive, which cost about 4.6 MB a crossing. [mw-e32.12]
- The Millweir sluice gate now faces the mill pond with its planked gate between stone piers, instead of showing a stone side on to the river. [mw-e25.30]
- The knight raises his shield into a guard when you block: the shield comes up in front of his chest and holds there, then drops when you let go (it stayed at his side before). [mw-t4s]
- The knight's backhand (second light swing) now cuts at hip height as it crosses in front of him, so the whole light combo connects with short creatures like hounds. [mw-e04.40]
- The knight's first light swing is now a diving diagonal slash that ends low, so it connects with short creatures like hounds as well as tall ones. [mw-e04.38]
- Skeletons no longer cut or shoot each other down: the Forgotten are one faction now, so their swings and arrows pass through their own kind, while fire, falling objects and your own attacks still hurt them. [mw-qfx]
- The development build starts again: since areas began swapping in place it stopped on its title screen with a script error, and a dev server run from an agent worktree now picks up code changes. [mw-ju8.46]
- The Gilded Tern no longer looks like a boat inside a crate: the plank-textured box around the hull, the block over the stern, the green climb pillars and the plates sticking out past the bow and stern are gone, so you see only the ship. The boarding ladder down to the pool and the ladder out of the hold are now real ladders, the figurehead sits against the bow, and the hold still looks enclosed from inside. [mw-e40.36]
- The Gilded Tern's rope looks like rope: the lumpy braided shrouds are replaced by thin shrouds with evenly spaced ratlines down to deadeyes on the bulwarks, stays between the masts and a rope ladder up the mainmast's climb, the hold grating is a slatted hatch, and the hull's deck lumps and the mast's crude foot are cleaned away (mw-e40.27).
- The dialogue box, its history and the screen-reader announcements now label an NPC's lines with their name ("Mags") instead of the dialogue's internal speaker id ("mags"); the narrator and you keep your labels (mw-2ute).
- The new-game narration and the epilogue now sit on a readable parchment card over a dark backdrop, instead of dark text drawn straight on the game (mw-jxew).
- People standing on a raised or sunken floor, like Mags on the barge landing in Wendmouth, now get a Talk prompt: the reach check no longer ends inside the floor under their feet (mw-j6el).
- Talking to someone now frees the mouse and holds the game's controls: with a conversation open, clicking a reply works without first freeing the cursor, and pressing A on a controller or clicking a reply no longer swings your weapon, interacts or jumps as well; everything works as before when you say goodbye (mw-e22.19).
- An arrow stuck in a wall can now be taken back when you stand right up against that wall: the wall no longer hides it from reach, so "Take arrow" no longer shows with nothing to take, or fails to show at all (mw-fh5, mw-5h9).
- A chandelier, anvil or other heavy thing dropped on a creature or a training dummy now hurts it, and so does standing in fire: until now only the knight took crush and fire damage from the world, and whoever cut the rope gets the blame (mw-aps).
- Walking past lights no longer sets you on fire: lanterns and glazed sconces never burn anyone, and open flames (torches, candles, braziers, fireplaces) burn only when you actually step into the flame, instead of within three quarters of a metre of anything alight. A burning crate or a kicked brazier still burns as before.
- The knight's body no longer stretches into red ribbons and spikes when the sword arm swings up for a strong attack, and the sword now sits in the knight's hand.
- If you fall out of the level, you are put back at the start instead of falling forever.
- A hinged door you open while standing right up against it now swings open away from you,
  instead of stopping as if something were in its way. A door still stops against anyone standing
  where it swings.
- A wall or other level piece that burns away (an ivy-covered wall, say) no longer leaves an
  invisible wall behind: you can walk and see through where it stood. The debug console's `tp` now
  moves physics props (crates) too, instead of leaving them where they were.
- A stealth grey-box course (?scene=stealth-course): eight labelled stations in a row, one for each thing that makes you seen or heard (light, surfaces, doors, climbing, hiding, distractions, guard patrols and the alarm bell), with `tp station-<n>` to jump to any of them. [mw-e09.15]
