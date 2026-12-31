/*
 * The team shown on /about. The section stays hidden while this list is empty.
 *
 * To add someone:
 * 1. Put their photo in client/public/team/ as .webp, a 4:5 portrait (640×800), face near the top:
 *    the card shows it as a small circle cropped from the top.
 * 2. Add them here. `id` names their text in translations.ts:
 *    aboutPage.team.<id>Role, aboutPage.team.<id>Bio and aboutPage.team.<id>Quote (all required;
 *    the quote is their own words, one or two short sentences).
 * Without a photo the card shows their initials; without `linkedin`, no link.
 *
 * Example:
 *   { id: 'jane', name: 'Jane Doe', photo: '/team/jane.webp', linkedin: 'https://www.linkedin.com/in/jane-doe' },
 */

export type TeamMember = {
  id: string;
  name: string;
  photo?: string;
  linkedin?: string;
};

export const TEAM: TeamMember[] = [
  { id: 'fiston', name: 'Irene Fiston Hirwa', photo: '/team/fiston.webp', linkedin: 'https://www.linkedin.com/in/irene-fiston-hirwa-0771b225b/' },
  { id: 'joseph', name: 'Joseph Maniragaba', photo: '/team/joseph.webp', linkedin: 'https://www.linkedin.com/in/joseph-maniragaba-5b6415383/' },
  { id: 'telesphore', name: 'Telesphore Uwabera', photo: '/team/telesphore.webp', linkedin: 'https://www.linkedin.com/in/telesphoreuwabera/' },
  { id: 'shina', name: 'Shina Atete Mpeta', photo: '/team/shina.webp', linkedin: 'https://www.linkedin.com/in/shina-atete-mpeta/' },
  { id: 'remy', name: 'Remy Kwizera Mugabo', photo: '/team/remy.webp', linkedin: 'https://www.linkedin.com/in/kwizera-mugabo-remy-b7637a456/' },
];
