import { normalizeArchive } from './archive.js'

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
    entries: entries.map((entry, index) => ({ ...entry, region: worldName, updated: now - index * 60000 })),
    inbox: [
      { id: 'idea-linnet', text: 'Draw the cabin of the Linnet. Where would @Mara Pell have slept as a child?' },
      { id: 'idea-glass', text: 'A baker finds a small, perfectly green pear among the day’s @River pennies.' },
    ],
    graph: { nodes, edges },
  })
}
