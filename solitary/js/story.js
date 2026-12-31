// All the words. Tess's log, radio scripts, places, endings. Data only.
export const LOG = {
  wake: ['Sol 212, afternoon', 'Something about the size of a delivery van came apart eleven kilometres up. The air here is thin enough that quite a lot of it kept going. I was outside, fixing a dust cover. The dust cover is fine.'],
  inside: ['Sol 212, indoors', 'Inside, on station air. "Inside" is generous. The gauge reads nine kilopascals and I can hear the walls, which you should not be able to do.'],
  breaches: ['Sol 212, three patches', 'Three holes, the largest about as wide as my thumb. A hole that size does not suck you out of anything. It just leaks, politely, until you stop being able to think. Patched. Pressure is climbing.'],
  power: ['Sol 212, solar field', 'Each panel gives about 900 watts on a clean noon, because sunlight here is 43 percent of what the brochure was written for. Dust takes the rest. My most advanced instrument this week is a brush.'],
  oxygen: ['Sol 212, making air', 'The oxygenator pulls carbon dioxide off the wind, heats it to 800 degrees and splits an oxygen atom off each molecule. The first one flown here managed twelve grams an hour on a very good day. This one does ninety. I use thirty five. I find that margin comforting and I plan to stare at it.'],
  silence: ['Sol 212, the arithmetic', 'The mast is down and the relay orbiter is not answering. Wayfarer is already falling toward Mars with five people in it. On Sol 224 they choose: brake and stay, or swing past and go home. If nobody here says anything, the rules say go home. I wrote some of those rules.'],
  water: ['Sol 213, clay', 'Clay remembers water. It holds it between its layers, and if you heat it past 300 degrees it lets go. About a tenth of each bag, by weight. Jezero was a lake once, so the ground here is mostly regret and minerals.'],
  greenhouse: ['Sol 213, mustard', 'The seedlings on the germination rack lived. The soil is mine: crushed basalt, compost, and one long rinse, because the dirt here is up to one percent perchlorate and that is not a vitamin. It washes out. Six trays of mustard greens. It is a very aggressive salad and I love it.'],
  pods: ['Airmail', 'Three cargo pods came down ahead of the last crew and nobody ever had time to fetch them. The pods have parachutes, radar and crushable feet. The address label is written in marker pen.'],
  amp: ['Donor', 'The old rover drove for eleven years on a warranty of two. Its radio still has a good power amplifier. I explained what I needed it for. I realise it is a rover.'],
  relay: ['Relay', 'Mast, dish, board, amplifier. Wayfarer is coming in low over the north west, which is precisely where the delta cliffs are. Radio does not go through seventy metres of rock. So the relay has to go on top of them. So do I.'],
  storm0: ['Barometer', 'Pressure has dropped all afternoon and the west has gone the colour of a paper bag. Dust storm. The wind is not the problem: air this thin at a hundred kilometres an hour pushes about as hard as a light breeze at home. The problem is that it eats the sun.'],
  storm1: ['Storm, first night', 'Noon looked like the inside of a teapot. The panels made less than I use to complain about it. I have turned off everything that does not keep me alive, and then one thing that does, for a while, to see how it felt.'],
  storm2: ['Storm, second night', 'Ran a cable out to the Mule and borrowed its battery. It took it well. Dust grains rub together in the wind and build up charge, so the storm flickers now and then, very faintly, all by itself. Nobody was awake to see it but me. I was awake.'],
  storm3: ['After', 'The sky is back. Everything I own is the same colour. Going to dig out the panels, then I am going to walk up a cliff.'],
  climb: ['Top of the delta', 'A river built this, one flood at a time, about three and a half billion years ago. Each pale band is a season somebody could have stood in. I set a radio on top of it. It seemed rude not to say something first, so I said hello to the river.'],
  contact: ['Contact', 'They heard me. Seven months of silence is only what the schedule calls a quiet cruise, and twelve sols is not long at all. My hands are still shaking. Dr Haddad had money on me. I have not asked how much, or at what odds.'],
  pad: ['The list', 'Clear the pad and light it. An engine exhaust at that range turns a pebble into a rifle round, so every loose piece goes. Six lamps in a ring, so they can find the one flat place in forty five kilometres of crater.'],
  burn: ['Sol 224', 'I said go. Somewhere past the sky an engine lit and burned for eleven minutes, and I could not hear it, or see it, or help. Then the radio said "captured" and I sat down on the floor.'],
  noburn: ['Sol 224', 'I told them to go home. It was the honest answer and I will be having an argument with it for twenty six months. They are sending a pod.'],
  landing: ['Sol 226', 'Tidied the station. Swept the airlock. It is an airlock on Mars, it has never once been swept. Wind is picking up.'],
  end: ['Sol 226, evening', 'Station pressure is normal. Crew: six.'],
};

// spoken captions. key -> text
export const SAY = {
  wake0: 'Ow. Right. Start with the noise.',
  wake1: 'Glove seal. That hiss is my air, leaving.',
  sealed: 'Holding. Now walk. Slowly, like someone with a plan.',
  airlock: 'Outer door. Good door. Lovely door.',
  inside: 'Tank is filling. I can hear three separate leaks. I will be taking them in order.',
  patched1: 'One.', patched2: 'Two.', patched3: 'Three. Listen to that. Nothing.',
  field: 'Two panels standing. I had eight this morning.',
  field2: 'Well. The dust cover survived.',
  powerok: 'That will do. Now for something to breathe.',
  oxy: 'Fans, heater, stack at eight hundred degrees. Go on, then.',
  oxyok: 'Oxygen. Ninety grams an hour of it.',
  clay1: 'Pale, soft, layered. That is the good mud.',
  clay3: 'Sixty kilos of clay. It weighs twenty three here, and complains like sixty when I turn.',
  oven: 'Three hours at three hundred and fifty. Like a very bad roast.',
  ovendone: 'Oven is finished. That is real water in the tank.',
  plant1: 'Rinse, drain, rinse. Then the seedling goes in and we both pretend this is normal.',
  plant6: 'Six trays. Somebody else is alive in here.',
  mule: 'Morning, Mule.',
  pod0: 'Food, water, cable. Whoever packed this folded the parachute tag into a heart.',
  pod1: 'Folding dish and a spare transmitter board. Oh, you beautiful box.',
  pod2: 'Lamps, cells, two air bottles. That is all three.',
  amp: 'Got it. Thank you. Truly. Rest now.',
  relay: 'Sixteen kilos. It looks like a crab that went to university.',
  storm: 'Barometer is falling. That is not a good curve.',
  shed: 'Under one kilowatt. Quiet enough to hear the dust.',
  seam: 'Pressure alarm. A seam has gone. Of course it is two in the morning.',
  link: 'Sorry, Mule. I will give it back.',
  stormout: 'Hand on the guide line. Do not let go of the guide line.',
  after: 'There is a sun. It is that slightly brighter bit.',
  cliff: 'Leave the Mule here. The rest is legs.',
  half: 'Halfway. Do not look at the gauge. Look at the gauge.',
  top: 'Oh. That is the whole lake.',
  planted: 'Legs down, dish up. Now I have to find one small ship in a very large sky.',
  sidesun: 'That is the sun. Very loud, nothing to say.',
  sidelobe: 'Something there, but thin. That is an echo off the edge of the dish. Keep going.',
  lock: 'There you are.',
  debris: 'Out you go.',
  beacons: 'Six lit. If they miss that I will take it personally.',
  incoming: 'Light in the west. Moving. That is not a star.',
  sunset: 'Blue sunset. Fine dust throws blue light forward, so the glow sits right around the sun. Earth has it the wrong way round.',
  night: 'Minus sixty and falling. The suit battery is doing all the work now.',
  devil: 'Dust devil. They clean panels for free, if they feel like it.',
  lamp: 'Lamp on. L, for future reference, since I am apparently talking to the suit.',
};

export const PLACES = [
  { id: 'view_0', name: 'The delta front', at: 'overhang', text: 'Tilted beds under flat ones: a river ran into standing water here and dropped its sand at the edge, over and over. That is how you know there was a lake, and which way it deepened.' },
  { id: 'view_1', name: 'Little Bowl', at: 'littleBowlRim', text: 'A simple impact crater, about three hundred and forty metres across. Fresh ones are a fifth as deep as they are wide. This one is shallower. It has been filling with sand for a very long time and is in no hurry.' },
  { id: 'view_2', name: 'The Anvil', at: 'anvilBase', text: 'A flat-topped butte, cut off on its own. The same layers as the cliff, at the same heights. The delta used to reach all the way out here, and wind took everything in between.' },
  { id: 'view_3', name: 'Top of the delta', at: 'relaySite', text: 'Jezero is forty five kilometres across. Channels run in from the north and west and one runs out to the east, which means the lake filled, overtopped the rim and drained. The name means "lake" in several Slavic languages. They named it before they were sure.' },
  { id: 'view_5', name: 'The long spur', at: 'spurView', text: 'The delta frays into fingers out here. Old river beds were harder than the mud between them, so when the wind came for the mud the rivers were left standing up. The low ground became the high ground. It just took a while.' },
  { id: 'view_4', name: 'The ripples', at: 'ripples', text: 'Not dunes, quite. These are capped with grains too coarse for today\'s wind to shift often, so they sit still for thousands of years. Mine are the only fresh marks on them. Sorry.' },
];

export const FINDS = [
  { id: 'tube_0', kind: 'tube', name: 'Sample tube', at: [-150, 128], text: 'A titanium tube, sealed, with a finger of rock inside. A rover left a line of ten of these out here in the twenties for somebody to collect. Nobody has. I put it back exactly where it was, and then I moved it slightly, so they would know.' },
  { id: 'tube_1', kind: 'tube', name: 'Witness tube', at: [262, 96], text: 'This one is empty on purpose. A witness tube: you open it, close it, and send it home so the lab can tell Mars from their own dirt. Best job on the mission. Do nothing, very cleanly.' },
  { id: 'log_0', kind: 'note', name: 'Note in the oven housing', at: [25.6, 22.4], text: '"If you are reading this the oven has jammed. Kick the left side. Not hard. It knows. O. Lindqvist, first crew."' },
  { id: 'log_1', kind: 'note', name: 'Note under a rock', at: [-96, 84], text: '"Rock no. 1 of the Cairn. House rule: every crew adds one before they leave. Do not take one away, whatever the geologist says. P. Anand, first crew."' },
  { id: 'log_2', kind: 'note', name: 'Weathered data card', at: 'oldRover+6', text: '"Last command sent to the rover: a drive of zero metres. It reported success. We all clapped. Then we went and had lunch and nobody said very much. O.L."' },
  { id: 'log_3', kind: 'note', name: 'Card taped to a survey stake', at: 'littleBowlRim+9', text: '"Echo test at Little Bowl. Shouted into the suit mic for a full minute. Sound does 240 metres a second here and the high notes get there slightly before the low ones. No echo. Carbon dioxide swallows it. P.A."' },
];

// who: 'us' | 'them'. choices are arrays. {dist} {delay} {press} {water} {air} are filled in from state.
export const RADIO = {
  contact: {
    who: 'Wayfarer',
    lines: [
      { sys: 'Carrier locked. Range {dist} million kilometres. {delay} seconds each way.' },
      { us: ['Wayfarer, this is Cairn Station. One caretaker, eight solar panels, everything slightly bent.', 'Wayfarer, Cairn Station. I am alive. Please do not go home.'] },
      { them: 'Cairn, Wayfarer. This is Adeyemi. We hear you. Say again your status? Sorry, the whole cabin is shouting.' },
      { us: ['Status is alive. The station is holding air on the second try.', 'Status is talking to a person. Give me a moment, I am out of practice.'] },
      { them: 'Copy alive. Dr Haddad would like it on the record that she had money on you.' },
      { cross: ['Go ahead.', 'No, go ahead.', 'Sorry, you go.'] },
      { them: 'This delay is going to kill us before anything else does. I will talk, you nod. The burn decision is Sol 224, noon, your clock. We have had a swing-by loaded since the station went quiet.' },
      { us: ['Unload it. What do you need from me?', 'I had other plans, but a storm ate them. What do you need?'] },
      { them: 'A pad with nothing loose on it, six lights in a ring, and a station that can hold six people. Can you do that by yourself?' },
      { us: ['I have been doing everything by myself. Ask me something hard.', 'Yes. Bring coffee.'] },
      { them: 'We have been drinking this coffee for seven months. We will bring you what is left as a warning. Wayfarer out. It is very good to hear you, Tess.' },
    ],
  },
  burn: {
    who: 'Wayfarer',
    lines: [
      { them: 'Cairn, Wayfarer. Burn poll. Engine is chilled, five of us are strapped in and nobody is making jokes. Pad?' },
      { us: ['Pad is clear. Six lamps ready to go in the ground.'] },
      { them: 'Station?' },
      { us: ['Pressure {press} kilopascals, {water} litres in the tank, {air} kilos of oxygen in reserve.'] },
      { them: 'Copy. Then it is your call, Cairn. If we light this engine we are staying. Go or no go?' },
      { decide: [['go', 'Go.'], ['no', 'No go. Swing by, and send a pod.']] },
    ],
    go: [
      { them: 'Go is received. Igniting. See you Sol 226.' },
      { sys: 'Eleven minutes of nothing.' },
      { them: 'Cairn, Wayfarer. Captured. We are in orbit around Mars, and Adeyemi is crying on the instruments.' },
    ],
    no: [
      { them: 'Copy, no go.' },
      { them: 'That cannot have been easy to say. We are sending the supply pod down on its own and we will be back on the next window. Twenty six months. Keep the lights on, Tess.' },
    ],
  },
};

export const DEATH = {
  air:   ['Out of air', 'The notch on the air gauge is the amount you need to walk to the nearest air. Turn round before the arc reaches it, and carry a spare bottle.'],
  cold:  ['Too cold', 'Suit heat runs on the suit battery. Be inside by dusk, or carry heat packs.'],
  water: ['Thirst', 'Six bags of clay make twelve litres. The oven does the rest.'],
  food:  ['Hunger', 'The first cargo pod has five meals in it. The greenhouse makes more.'],
  fall:  ['A long way down', 'Gravity is a third of Earth\'s. That only means you have longer to think about it.'],
  missed: ['Wayfarer went by', 'Noon on Sol 224 passed with nothing on the radio, so they followed the rules and swung for home. Rewind to an earlier morning and get the relay up sooner.'],
};

export const ENDINGS = {
  landed: { title: 'Cairn Station, crew of six', lines: ['The hatch opens. Someone very tall gets the last step wrong.', '"Permission to come in?" says Dr Haddad.', '"Wipe your feet," says Tess.'] },
  alone: { title: 'The long way round', lines: ['A light crosses the north west, right on time, and does not stop.', 'Four sols later a pod comes down with food, spare seals and a jar of truly terrible coffee.', 'Tess puts a stone on the cairn. Then she goes in to water the mustard.'] },
};
export const POOL = [ // morning lines for sols without their own entry
  'Slept. Checked the pressure before I opened my eyes, which is a sound you can learn.',
  'A sol is thirty nine minutes and thirty five seconds longer than a day. I have spent every one of those minutes on the to-do list.',
  'Frost on the airlock window, gone by the time I found the camera. It went straight from ice to nothing. Efficient.',
  'Did the sums on water again. They came out the same. I do not know what I expected.',
  'Breakfast was labelled "paella". I respect the ambition.',
];
