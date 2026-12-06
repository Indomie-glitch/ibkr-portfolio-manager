// Texts for the person page (#281): the ⓘ explainers on every tile and panel
// (components/risk/InfoButton.jsx: what it is, what to consider).
export const PERSON_EXPLAINERS = {
  boards: {
    title: 'Current boards',
    what: 'How many company boards this person sits on now: the boards read from company documents, plus the other boards those documents name for them and boards Wikidata lists without an end date. Listed means a ticker is known.',
    consider: 'Only boards we’ve read or seen named are counted, so the real number can be higher. A document can be up to a year old.',
  },
  holdings: {
    title: 'Your holdings',
    what: 'How many of the stocks you own this person has a current role at: on the board, or as an executive.',
    consider: 'A board seat at a company you own is worth knowing about, not a reason to buy or sell. Named boards are matched to your holdings by company name.',
  },
  years: {
    title: 'Years on boards',
    what: 'Years since the earliest board seat on record for them: the start year a document gives, or a start date on Wikidata.',
    consider: 'Many documents don’t say when a director joined, so this can be shorter than their real time on boards. A dash means no start year is on record.',
  },
  roles: {
    title: 'Roles',
    what: 'Their current and past roles: board seats from the company documents read (proxy statements and annual reports), executive titles from Yahoo Finance, other boards those documents name, and positions held on Wikidata. Rows in amber are companies you own.',
    consider: 'Click a listed company to open its stock page. Organisations without a ticker (ORG) show their name only, unless they match one of your holdings.',
  },
  other: {
    title: 'Other connections',
    what: 'Links worth knowing: people beside them on a board who also sit on another board we’ve read, the committees they serve on, and boards Wikidata lists that aren’t in the roles.',
    consider: 'A shared board is a link the documents make, not a judgement about the people. Same names on different boards only count when a document or Wikidata ties them together.',
  },
  about: {
    title: 'About',
    what: 'The opening of their English Wikipedia article when they were matched on Wikidata, with their birth year, education and employers from Wikidata. Otherwise a description put together from their roles.',
    consider: 'People are matched carefully: when more than one person could fit, none is picked, so some well-known people have no article here. A photo is shown only when its licence allows it, with the credit.',
  },
}
