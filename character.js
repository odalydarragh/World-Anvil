export const characterGroups = [
  ['Names and status', [
    ['givenName', 'Given name'], ['titles', 'Titles', 'list'], ['vitalStatus', 'Vital status', 'list'],
    ['causeOfDeath', 'Cause of death'], ['birth', 'Birth'], ['ages', 'Age', 'list'],
  ]],
  ['Physical description', [
    ['gender', 'Gender'], ['race', 'Race', 'list'], ['height', 'Height'], ['hairColor', 'Hair color'],
  ]],
  ['Relationships and affiliation', [
    ['relatives', 'Relatives', 'list'], ['loveInterests', 'Love interests', 'list'],
    ['friends', 'Friends', 'list'], ['teachers', 'Teachers', 'list'], ['allies', 'Allies', 'list'],
    ['enemies', 'Enemies', 'list'], ['occupations', 'Occupation', 'list'], ['affiliations', 'Affiliation', 'list'],
  ]],
  ['Powers and progression', [
    ['trueName', 'True name'], ['rank', 'Rank', 'list'], ['core', 'Core'], ['soulSea', 'Soul sea'],
    ['attributes', 'Attributes', 'list'], ['aspect', 'Aspect'], ['aspectRank', 'Aspect rank'],
    ['innateAbility', 'Innate ability'], ['aspectAbilities', 'Aspect abilities', 'list'],
    ['sourceElement', 'Source element'], ['flaw', 'Flaw'], ['sorcery', 'Sorcery'],
    ['abilities', 'Abilities', 'list'],
  ]],
  ['Locations and anchors', [
    ['gateway', 'Gateway location'], ['dreamAnchor', 'Dream anchor'], ['citadel', 'Citadel', 'list'],
    ['dreamGate', 'Dream gate'], ['tethers', 'Tether', 'list'],
  ]],
  ['First appearance', [
    ['firstAppearance', 'First appearance', 'list'],
  ]],
]

export const characterSections = [
  ['appearance', 'Appearance'],
  ['personality', 'Personality'],
  ['background', 'Background'],
  ['trivia', 'Trivia', 'list'],
]

export function profileValues(profile = {}) {
  return Object.values(profile).flat().filter(Boolean)
}
