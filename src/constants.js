/* Shared constants and DOM helpers. */
export const $  = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const PRIORITIES = { urgent:'Urgent', high:'High', medium:'Medium', low:'Low' };
export const PRIORITY_RANK = { urgent:0, high:1, medium:2, low:3 };

export const LABELS = [
  { name:'Design',   color:'#6C5CE7', bg:'#EFECFF' },
  { name:'Frontend', color:'#3C8DF0', bg:'#E7F1FE' },
  { name:'Backend',  color:'#00B894', bg:'#E1F7F1' },
  { name:'Bug',      color:'#FF5C68', bg:'#FFE8EA' },
  { name:'Research', color:'#F0A93B', bg:'#FDF1DF' },
  { name:'Content',  color:'#E84393', bg:'#FDE9F3' },
  { name:'QA',       color:'#00A8B5', bg:'#E0F5F7' }
];
export const labelStyle = n => LABELS.find(l => l.name === n) || { color:'#5A5F73', bg:'#F5F6FA' };

export const MEMBERS = [
  { id:'u1', name:'Ahmed Zaki',   color:'#6C5CE7' },
  { id:'u2', name:'Sara Nabil',   color:'#00B894' },
  { id:'u3', name:'Omar Hassan',  color:'#3C8DF0' },
  { id:'u4', name:'Lina Farouk',  color:'#E84393' },
  { id:'u5', name:'Yusuf Adel',   color:'#F0A93B' }
];
export const member = id => MEMBERS.find(m => m.id === id) || null;
export const initials = n => n.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
export const COL_DOTS = ['#9096AB','#3C8DF0','#00B894','#6C5CE7','#F0A93B','#E84393'];
