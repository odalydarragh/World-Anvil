import { types } from './data.js'

/** @type {Record<string, string[]>} */
export const promptsByType = {
  People: [
    'What rumor follows them into every room they enter?',
    'Who would miss them first if they vanished tomorrow—and who would be relieved?',
    'What habit or gesture betrays their upbringing before they speak?',
    'What do they want that their public role makes impossible to ask for?',
    'Which old wound still decides their choices in crisis?',
    'What would their enemies get wrong about their motives?',
  ],
  'Places and landscape': [
    'What does a traveler smell or hear before they see it?',
    'What natural feature here was changed forever by a single event?',
    'Who claims this ground at night, when official maps go blank?',
    'What path through here is faster, but never taken—and why?',
    'What landmark do locals use instead of the place’s real name?',
    'What weather or light makes this site feel like another world?',
  ],
  History: [
    'Which side won the battle everyone remembers—and who actually paid the price?',
    'What document or artifact was lost, and what lie grew in the gap?',
    'Who benefits from the popular version of this story being incomplete?',
    'What ordinary Tuesday became a turning point only in hindsight?',
    'What treaty or oath from this era still binds the living?',
    'What do schoolchildren learn that elders quietly dispute?',
  ],
  Factions: [
    'What shared wound or ambition welded this group together?',
    'Who joins for ideology, and who joins for shelter or debt?',
    'What internal rivalry could split them without an enemy lifting a finger?',
    'What symbol or color do members recognize before names are spoken?',
    'What would they never sell—even under siege?',
    'Who outside the faction mistakes them for something they are not?',
  ],
  'Politics and law': [
    'Which law is enforced only when someone powerful needs it to be?',
    'Who writes the statutes, and who interprets them on the street?',
    'What office is ceremonial in name but deadly in practice?',
    'What trial or verdict still poisons public trust generations later?',
    'Where do formal courts end and private justice begin?',
    'What tax, tariff, or toll funds something nobody admits to?',
  ],
  Culture: [
    'What song, dish, or custom marks a stranger as outsider here?',
    'What art form flourished because another was forbidden?',
    'Which festival looks joyful on the surface but commemorates grief?',
    'What gesture means respect in one quarter and insult in the next?',
    'What taboo topic is discussed only through metaphor or story?',
    'What fashion or speech trend signals a generational break?',
  ],
  Religion: [
    'What miracle is believed locally but dismissed by the wider church?',
    'Which saint, spirit, or ancestor receives offerings in secret?',
    'What happens to the faith when the temple has no roof?',
    'Who profits from pilgrimage—and who guards the holiest silence?',
    'What heresy is tolerated because the faithful need its comfort?',
    'How does this belief explain suffering without blaming the sufferer?',
  ],
  'Climate and weather': [
    'What season reshapes travel, trade, and war plans every year?',
    'Which storm or drought is still spoken of like a living enemy?',
    'What microclimate makes one valley unlike its neighbors?',
    'How do people here predict weather without instruments?',
    'What natural rhythm do outsiders ignore at their peril?',
    'Which wind or fog carries superstition as well as chill?',
  ],
  Logistics: [
    'What single bridge, pass, or harbor makes an empire possible?',
    'Where does a convoy quietly change hands or papers?',
    'What delay costs more than the cargo itself?',
    'Who maintains the road no ledger admits exists?',
    'What supply runs only in darkness or certain moons?',
    'What bottleneck would starving the region take—one week or one?',
  ],
  Economy: [
    'What scarce resource drives smuggling or quiet treaties here?',
    'Who appears poor in public but controls the real ledger?',
    'What trade good is mundane elsewhere but currency here?',
    'Which guild or family sets prices without ever sitting in market?',
    'What debt cannot be forgiven without blood or scandal?',
    'What boom enriched many—and what bust is still remembered?',
  ],
  'Other lore': [
    'What truth is too small to be history but too sharp to forget?',
    'Which object in a junk drawer is actually a key to something vast?',
    'What phrase everyone uses, but no one can define?',
    'What would vanish from the world if one person stopped maintaining it?',
    'What legend do adults tell children to teach fear—and is it true?',
    'What question about your world keeps you awake at night?',
  ],
}

for (const type of types) {
  if (!promptsByType[type]?.length) {
    promptsByType[type] = promptsByType['Other lore']
  }
}

export function randomPrompt(type, index = Math.floor(Math.random() * 1e6)) {
  const prompts = promptsByType[type] ?? promptsByType['Other lore']
  return prompts[((index % prompts.length) + prompts.length) % prompts.length]
}