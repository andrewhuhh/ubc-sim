import { DEGREES, FACULTIES, PROGRAMS } from './programdata.js';

export const STANDINGS = Object.freeze({
  year1: '1st year', year2: '2nd year', year3: '3rd year', year4: '4th year', year5plus: '5th year or later',
  alum: 'Alum', exchange: 'Exchange student', visitor: 'Visitor / guest', prospective: 'Prospective student',
  grad: 'Graduate student', staff: 'Faculty / staff', other: 'Other',
});
export const PRONOUNS = Object.freeze({ 'he/him': 'he/him', 'she/her': 'she/her', 'they/them': 'they/them', other: 'Other' });
export const pronounTag = (v) => v !== 'other' && Object.hasOwn(PRONOUNS, v) ? v : '';
const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));
export const PROGRAM = byId(PROGRAMS), DEGREE = byId(DEGREES), FACULTY = byId(FACULTIES);
export const programLabel = (p) => [p.name, DEGREE[p.degreeId]?.short].filter(Boolean).join(' · ');
