import { normalizeArchive } from './archive.js'
import { sampleFantasyCalendar } from './calendar.js'

// The chart is self-contained so the sample also travels in offline backups.
const chart = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1260" height="800" viewBox="0 0 1260 800">
  <title>The Glass-Tide Reach — a pilot’s chart of Wrenmouth</title>
  <defs>
    <radialGradient id="paper" r=".73"><stop stop-color="#fff1cb"/><stop offset=".8" stop-color="#edd5a0"/><stop offset="1" stop-color="#bb895b"/></radialGradient>
    <linearGradient id="sea" x2="1" y2=".3"><stop stop-color="#a9cab2"/><stop offset="1" stop-color="#69a39d"/></linearGradient>
    <pattern id="grain" width="63" height="47" patternUnits="userSpaceOnUse">
      <path d="M6 3h8M2 14h2m19 5h4m6 13h2M12 40h1M48 7h3m-2 17h7m-9 20h3" stroke="#865624" opacity=".17"/>
      <path d="M3 25h8m16-19h4m7 13h2M16 35h7m31-1h5" stroke="#fff8da" opacity=".45"/>
    </pattern>
    <pattern id="ripples" width="116" height="53" patternUnits="userSpaceOnUse">
      <path d="M8 16q7 4 14 0q7 4 14 0m30 22q9 4 18 0q9 4 18 0M40 41h8" fill="none" stroke="#e1f2d9" opacity=".5"/>
    </pattern>
    <path id="reach" d="M-50 344Q58 324 127 347T264 330Q291 317 330 349T445 379L477 367 541 388 583 374 645 381 690 357 758 350Q812 329 852 259T962 211L1006 218 1026 197Q1061 209 1083 189T1160 157L1208 167 1310 119V668Q1240 652 1183 697T1050 704L979 666 936 671 905 637Q853 645 787 587T684 551L633 566 552 524Q488 516 425 466T280 452L224 471 183 461Q113 430-50 466Z"/>
    <g id="reed" fill="none" stroke="#716837" stroke-width="2">
      <path d="M0 0q1-13-3-21M0 0q4-17 11-19M0 0q-4-14-13-13M-14 3h30m-23 4h7"/>
    </g>
    <g id="terrace" stroke="#704427" stroke-linejoin="round">
      <path d="M0 0h180l-7 10H-8Z" fill="#e3b879"/>
      <path d="M12 0v-11l8-7 8 7V0m3 0v-9h18V0m17 0v-12l7-6 7 6V0m24 0v-10h25V0m7 0v-13l10-7 10 7V0" fill="#fff1cf"/>
      <path d="M10-10l10-9 10 9m0 1l4-6h14l4 6m11-2 10-8 10 8m18 2 7-7h18l6 7m1-3 13-10 13 10" fill="#ad5939"/>
      <path d="M19 0v-6m53 6v-6m73 6v-7" stroke-width="4"/>
    </g>
    <g id="stake" stroke="#4b3b32" fill="none">
      <path d="M-9 1q9 3 18 0" /><path d="M0 0l-2-17" stroke-width="4"/>
    </g>
    <g id="ray" stroke="#443827"><path d="M-9 0L0-59 9 0Z" fill="#fff0c5"/><path d="M0 0v-59L9 0" fill="#a24930"/></g>
  </defs>
  <rect width="1260" height="800" fill="url(#paper)"/>
  <g stroke-linejoin="round">
    <use xlink:href="#reach" stroke="#b88f55" stroke-width="36" fill="none" stroke-dasharray="1 6"/>
    <use xlink:href="#reach" stroke="#51462f" stroke-width="5" fill="url(#sea)"/>
    <use xlink:href="#reach" stroke="#f4e0ac" stroke-width="2" fill="url(#ripples)"/>
  </g>
  <rect width="1260" height="800" fill="url(#grain)"/>
  <path id="rhumb" d="M0 590H1260M1110 0V800M0 35L1260 665M0 743L1260 569M520 0L1260 740M850 0L1203 800M1260 290L1005 800M420 800L1260 544" fill="none" stroke="#573c2a" opacity=".28"/>
  <g stroke="#544832" stroke-width="2" fill="none">
    <path d="M48 396Q208 441 319 393T531 449Q660 525 845 472T1220 371" stroke-dasharray="3 9" stroke-linecap="round"/>
    <path d="M135 521Q325 448 422 520T694 604T882 701M389 557Q439 550 501 594T658 634M814 249Q859 146 1012 163T1193 111" opacity=".4"/>
    <path d="M868 117q10-8 22 4q7-14 20-10m-7 24q8-8 16 1q6-11 15-9M206 586q9-9 19 3q10-12 21-10"/>
  </g>
  <use xlink:href="#reed" x="130" y="306"/><use xlink:href="#reed" x="157" y="299"/>
  <use xlink:href="#reed" x="337" y="507"/><use xlink:href="#reed" x="369" y="520"/>
  <use xlink:href="#reed" x="809" y="659"/><use xlink:href="#reed" x="836" y="668"/>
  <g id="seven-terraces">
    ${Array.from({ length: 7 }, (_, i) => `<use xlink:href="#terrace" x="${389 + 14 * i}" y="${229 + 21 * i}"/>`).join('')}
  </g>
  <g stroke="#663f2d" stroke-width="2">
    <path d="M620 240h20v19h20v19h20v19h20v19h20v19h20" fill="none" stroke-width="6"/>
    <path d="M719 340v-16l12-14 12 14v16Z" fill="#fff1c1"/>
    <path d="M715 324l16-17 16 17Z" fill="#a64a32"/><path d="M731 340v-10" stroke-width="5"/>
    <path d="M370 275l37-10M631 229l32-49M621 456l34 50" fill="none" stroke-width="1"/>
  </g>
  <g transform="translate(568 441) rotate(-12)">
    ${Array.from({ length: 6 }, (_, i) => `<use xlink:href="#stake" x="${i * 17}" y="${i % 2 * 4}"/>`).join('')}
  </g>
  <g transform="translate(858 448)" stroke="#3c4134" stroke-width="2">
    <path d="M-36-4h73L20 6h-45Z" fill="#835239"/>
    <path d="M-3-6v-59M-8-56Q-9-25-32-12h24ZM2-57Q22-44 26-13H2Z" fill="#fff1c5"/>
    <path d="M-3-65l18 4-18 5Z" fill="#ae482e"/>
  </g>
  <g font-family="Georgia, serif" fill="#493522">
    <text x="62" y="77" font-size="16" letter-spacing="5">THE NINE OARS · PILOT CHART</text>
    <text x="59" y="136" font-size="53">The Glass-Tide Reach</text>
    <path d="M64 158h433m7 0 7-6 7 6-7 6Z" stroke="#89472d"/>
    <text x="205" y="274" font-size="27">Wrenmouth</text>
    <g font-size="22" font-style="italic">
      <text x="672" y="181">East stair</text><text x="615" y="529">Old ferry stakes</text>
      <text x="518" y="698">The Mussel Beds</text>
      <text x="69" y="434" font-size="19">Up to the orchards</text>
      <text transform="translate(952 365) rotate(-12)" fill="#214b47" letter-spacing="4" font-size="29">Glasswater</text>
    </g>
    <g id="compass" transform="translate(1110 590)" text-anchor="middle" font-size="17">
      <circle r="45" fill="#e6dbab" stroke="#443827"/><circle r="39" fill="none" stroke="#443827" stroke-dasharray="1 3"/>
      ${Array.from({ length: 8 }, (_, i) => `<use xlink:href="#ray" transform="rotate(${i * 45}) scale(${i % 2 ? .56 : 1})"/>`).join('')}
      <circle r="6" fill="#483827"/><text y="-68">N</text><text y="80">S</text><text x="-74" y="6">W</text><text x="74" y="6">E</text>
    </g>
    <g transform="translate(65 711)" font-size="18">
      <path d="M0 0h270v9H0Z" fill="#fff1c1" stroke="#493522"/><path d="M0 0h90v9H0Zm180 0h90v9h-90Z"/>
      <text y="-9">0</text><text x="85" y="-9">3</text><text x="175" y="-9">6</text><text x="265" y="-9">9 leagues</text>
      <text y="36" font-style="italic">Chart width · 42 leagues</text>
    </g>
  </g>
  <g fill="none" stroke="#624628"><rect x="18" y="18" width="1224" height="764" stroke-width="3"/><rect x="25" y="25" width="1210" height="750"/></g>
</svg>`
const chartSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(chart)}`

export function createSampleWorld() {
  const worldName = 'The Glass-Tide Reach'
  const entries = [
    {
      id: 'mara', name: 'Mara Pell', type: 'People', status: 'Established', pinned: true,
      aliases: ['Aunt Salt', 'The Eastward Pilot'], tags: ['pilots', 'family'],
      description: 'At sixty-three, Mara can still thread a laden barge through @Wrenmouth in the dark. She steers by the sound of the houses. The bakehouse has a low, hollow note; the steps below @The Chapel of Small Things ring like a spoon in a cup.',
      notes: 'She keeps one drawer of the chart table locked. A little sand works out round the keyhole, however often she brushes it away.',
      relations: [
        { kind: 'Keeps the night watch for', target: 'The Nine Oars', when: 'Since the accord' },
        { kind: 'Gave evidence at', target: 'The Bread Accord' },
      ],
      questions: ['Whose house does Mara hear in the middle of the channel?'],
      profile: {
        givenName: 'Mara', titles: ['Eastward pilot', 'Keeper of the spare oar'], vitalStatus: ['Living'],
        birth: 'Aboard the flour lighter Linnet, 18th year of the Soundings', ages: ['63'],
        gender: 'Woman', height: 'Five feet and a thumb', hairColor: 'Iron grey, bleached at the ends',
        relatives: ['Fen Pell, younger brother, missing since @The Long Ebb'],
        occupations: ['River pilot', 'Mender of small clocks'], affiliations: ['@The Nine Oars'],
        abilities: ['Sounds a channel by ear', 'Reads the old bakers’ marks'],
        flaw: 'Will promise a passage home even when she knows the tide has turned.',
        appearance: 'The cuffs of her green coat are faced with sailcloth where the wet rope runs.',
        personality: 'Patient with children and machinery. In company she peels apples in one long strip and gives the peel to whoever has spoken least.',
        background: 'She learned the river delivering loaves for her father. On the day of @The Long Ebb she walked the route in her stocking feet, carrying her brother’s boots.',
        trivia: ['Never eats the heel of a loaf.', 'Sings the bass part of @The Returning Song quite badly.'],
      },
    },
    {
      id: 'wren', name: 'Wrenmouth', type: 'Places and landscape', status: 'Established', pinned: true,
      aliases: ['The Stairs'], tags: ['estuary', 'harbour'],
      description: 'The town descends in seven flights of steps to a river paved with green glass. Each flood lays down a skin as fine as onion paper. At the turn of the tide it breaks, and for a quarter of an hour no one in @The Stairs can hear a word said indoors.',
      notes: 'The oldest charts put a pear orchard where @Aunt Salt now moors her boat.',
      relations: [{ kind: 'Harbour tended by', target: 'The Nine Oars' }],
      questions: ['What grows beneath the glass where the orchard stood?'],
    },
    {
      id: 'oars', name: 'The Nine Oars', type: 'Factions', status: 'Draft',
      aliases: ['Oarwives'], tags: ['pilots', 'labour'],
      description: 'Nine river households share the towing fees at @Wrenmouth. An oar hangs above each kitchen door. If the household cannot put a boat out it lays the oar across the threshold, and the next family sends two.',
      notes: 'There have been eight occupied houses since @The Long Ebb. The ninth share is still paid in full.',
      relations: [{ kind: 'Employs', target: 'Mara Pell' }, { kind: 'Bound by', target: 'The Bread Accord' }],
      questions: ['Who collects the ninth share, and in what currency?'],
    },
    {
      id: 'ebb', name: 'The Long Ebb', type: 'History', status: 'Established', pinned: true,
      date: '3–14 Pearfall, 57', era: 'The Soundings', order: 57.8, tags: ['tides', 'disappearances'],
      description: 'For eleven days the tide went out. People walked from @Wrenmouth to the old ferry stakes to cut mussels, then on to the roofs beyond them. On the twelfth morning the beds in nine houses had been made up with clean sheets. Nobody came back to sleep in them.',
      notes: 'In her deposition @Mara Pell insists that the last sound from the flats was a handbell calling people in for tea.',
      relations: [{ kind: 'Preceded', target: 'The Bread Accord', when: 'By one winter' }],
      questions: ['Who made the beds?'],
    },
    {
      id: 'accord', name: 'The Bread Accord', type: 'History', status: 'Draft',
      date: 'First thaw, 58', era: 'The Soundings', order: 58.1, tags: ['labour', 'bread'],
      description: 'After the winter of thin flour, @The Nine Oars agreed to carry grain before passengers, even at a loss. In exchange the bakers would honour @Glass Money by weight. The agreement was pressed into nine rounds of unbaked dough.',
      notes: 'Eight rounds survive at @The Chapel of Small Things. The ninth was eaten at the signing.',
      relations: [{ kind: 'Witnessed by', target: 'Mara Pell' }],
      questions: ['Does the agreement hold if the last loaf crumbles?'],
    },
    {
      id: 'chapel', name: 'The Chapel of Small Things', type: 'Religion', status: 'Established',
      aliases: ['Small Things'], tags: ['devotion', 'lost-and-found'],
      description: 'A room under the east stair, open at all hours. Worshippers leave what they have found in the streets of @Wrenmouth: brass buttons, a child’s glove, the ivory wheel of a clock. To claim an object one must tell the keeper how it came to be lost.',
      notes: 'Every spring @Aunt Salt comes to ask for a pair of boots. Every spring the keeper hears her story through to the end.',
      relations: [{ kind: 'Houses the loaves of', target: 'The Bread Accord' }],
      questions: ['What story would be good enough to claim a person?'],
    },
    {
      id: 'glass', name: 'Glass Money', type: 'Economy', status: 'Draft',
      aliases: ['River pennies'], tags: ['bread', 'trade'],
      description: 'Children gather the thick green curls that wash up on the lower steps of @Wrenmouth. A baker weighs them against a heel of yesterday’s bread. At dusk the glass goes into the ovens, where it melts to a glaze that keeps the clay from cracking.',
      notes: 'A clear shard will buy nothing. Since @The Long Ebb almost all the glass has come in clear.',
      relations: [{ kind: 'Accepted under', target: 'The Bread Accord' }],
      questions: ['How long can the bakers keep taking green glass at the old rate?'],
    },
    {
      id: 'song', name: 'The Returning Song', type: 'Culture', status: 'Idea',
      aliases: ['Count Them In'], tags: ['music', 'family'],
      description: 'The boat crews sing a verse for each light they see coming up the river. From the kitchens a second voice answers with the name of whoever has kept supper warm. A long rest after the eighth verse lets the singers take a breath.',
      notes: 'Before @The Long Ebb there was no rest. The copy held at @Small Things has a grease mark where the ninth name ought to be.',
      relations: [{ kind: 'Sung by', target: 'The Nine Oars' }],
      questions: ['What would the kitchens sing if a ninth light appeared?'],
    },
  ]

  const positions = [
    ['mara', 'person', 170, 310], ['wren', 'place', 170, 100],
    ['oars', 'heart', 480, 100], ['ebb', 'book', 170, 520],
    ['accord', 'book', 480, 310], ['chapel', 'place', 790, 310],
    ['glass', 'note', 790, 100], ['song', 'heart', 790, 520],
  ]
  const nodes = positions.map(([entryId, shape, x, y]) => ({
    id: `node-${entryId}`, entryId, shape, x, y, label: entries.find(entry => entry.id === entryId).name,
  }))
  const edges = [
    ['mara', 'wren', 'pilots at night'], ['oars', 'wren', 'tend the harbour'],
    ['mara', 'ebb', 'lost her brother'], ['mara', 'accord', 'witnessed'],
    ['oars', 'accord', 'signed'], ['accord', 'chapel', 'kept at'],
    ['accord', 'glass', 'sets the price'], ['song', 'chapel', 'copied at'],
    ['ebb', 'song', 'left a silence in'],
  ].map(([from, to, label]) => ({ id: `${from}-${to}`, from: `node-${from}`, to: `node-${to}`, label }))

  const now = Date.now()
  return normalizeArchive({
    worldName,
    calendar: sampleFantasyCalendar(),
    maps: [{
      id: 'reach', name: 'The Glass-Tide Reach', src: chartSrc, source: 'The Nine Oars',
      era: 'The Clear-Glass Tide', year: 81, scaleWidth: 42, scalePerWidth: 42, scaleUnit: 'leagues',
      description: 'A pilot’s chart of the seven terraces, the east stair and the old ferry stakes at low water.',
      pins: [
        { id: 'wren', x: 40, y: 32, note: 'Seven terraces down to the glass.' },
        { id: 'chapel', x: 58, y: 42, note: 'Under the east stair. Open at all hours.' },
      ],
    }],
    entries: entries.map((entry, index) => ({ ...entry, region: worldName, updated: now - index * 60000 })),
    inbox: [
      { id: 'idea-linnet', text: 'Draw the cabin of the Linnet. Where would @Mara Pell have slept as a child?' },
      { id: 'idea-glass', text: 'A baker finds a small, perfectly green pear among the day’s @River pennies.' },
    ],
    graph: { nodes, edges },
  })
}
